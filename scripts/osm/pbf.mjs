/**
 * A small streaming reader for OpenStreetMap .osm.pbf files.
 *
 * Why not a package: every OSM PBF reader on npm is either unmaintained since 2022
 * (osm-pbf-parser, osm-read), a native addon with no Windows/Node 20 build (osmium), or
 * decodes the whole file into memory (tiny-osmpbf) — which for a 330 MB extract is
 * gigabytes of objects. The format itself is small: length-prefixed zlib blobs holding
 * protobuf messages. `pbf` decodes the protobuf, `node:zlib` inflates, and this file is
 * the glue. Spec: https://wiki.openstreetmap.org/wiki/PBF_Format
 *
 * Callers pass only the callbacks they need. A pass that wants relations still has to
 * inflate every blob once to learn what it holds, so the first scan records a blob index
 * (offset + kind) and later scans read only the blobs of the kinds they asked for.
 */
import { Buffer } from 'node:buffer';
import { closeSync, fstatSync, openSync, readSync } from 'node:fs';
import { inflateSync } from 'node:zlib';

import { PbfReader as Pbf } from 'pbf';

const MEMBER_TYPES = ['node', 'way', 'relation'];

/** Read exactly `length` bytes at `position`, or throw on a truncated file. */
function readExact(fd, length, position) {
  const buf = Buffer.allocUnsafe(length);
  let done = 0;
  while (done < length) {
    const n = readSync(fd, buf, done, length - done, position + done);
    if (n === 0) throw new Error(`Truncated PBF at byte ${position + done}`);
    done += n;
  }
  return buf;
}

function parseBlobHeader(buf) {
  const p = new Pbf(buf);
  const h = { type: '', datasize: 0 };
  let tag;
  while ((tag = p.nextField())) {
    if (tag === 1) h.type = p.readString();
    else if (tag === 3) h.datasize = p.readVarint();
  }
  return h;
}

function parseBlob(buf) {
  const p = new Pbf(buf);
  let raw = null;
  let zlib = null;
  let unsupported = null;
  let tag;
  while ((tag = p.nextField())) {
    if (tag === 1) raw = p.readBytes();
    else if (tag === 3) zlib = p.readBytes();
    else if (tag === 4 || tag === 6 || tag === 7) unsupported = tag;
  }
  if (raw) return raw;
  if (zlib) return inflateSync(zlib);
  throw new Error(`Unsupported PBF blob compression (field ${unsupported ?? '?'})`);
}

/** Decode the OSMHeader block: required/optional features and replication timestamp. */
function parseHeaderBlock(buf) {
  const p = new Pbf(buf);
  const h = {
    requiredFeatures: [],
    optionalFeatures: [],
    writingProgram: '',
    replicationTimestamp: null,
    replicationSequence: null,
  };
  let tag;
  while ((tag = p.nextField())) {
    if (tag === 4) h.requiredFeatures.push(p.readString());
    else if (tag === 5) h.optionalFeatures.push(p.readString());
    else if (tag === 16) h.writingProgram = p.readString();
    else if (tag === 32) h.replicationTimestamp = p.readVarint(true);
    else if (tag === 33) h.replicationSequence = p.readVarint(true);
  }
  return h;
}

function tagsOf(keys, vals, strings) {
  if (keys.length === 0) return null;
  const tags = {};
  for (let i = 0; i < keys.length; i++) tags[strings[keys[i]]] = strings[vals[i]];
  return tags;
}

/**
 * Walk one PrimitiveBlock and dispatch to the callbacks. Returns what the block held
 * ('node' | 'way' | 'relation' | 'mixed' | 'empty') so the caller can index it.
 */
function decodeBlock(buf, cb) {
  const p = new Pbf(buf);
  const strings = [];
  const groups = [];
  let granularity = 100;
  let latOffset = 0;
  let lonOffset = 0;

  // Top level first: the string table and group spans. Groups are decoded after,
  // because granularity and the offsets are allowed to come later in the message.
  let tag;
  while ((tag = p.nextField())) {
    if (tag === 1) {
      const end = p.readVarint() + p.pos;
      let t;
      while ((t = p.nextField(end))) if (t === 1) strings.push(p.readString());
    } else if (tag === 2) {
      const len = p.readVarint();
      groups.push([p.pos, p.pos + len]);
      p.pos += len;
    } else if (tag === 17) granularity = p.readVarint();
    else if (tag === 19) latOffset = p.readVarint(true);
    else if (tag === 20) lonOffset = p.readVarint(true);
  }

  const geo = { scale: granularity * 1e-9, lat0: latOffset * 1e-9, lon0: lonOffset * 1e-9 };
  const kinds = new Set();

  for (const [start, end] of groups) {
    p.pos = start;
    while ((tag = p.nextField(end))) {
      const fieldEnd = p.readVarint() + p.pos;
      if (tag === 2) {
        kinds.add('node');
        if (cb.node) decodeDense(p, fieldEnd, strings, geo, cb.node);
      } else if (tag === 1) {
        kinds.add('node');
        if (cb.node) decodeNode(p, fieldEnd, strings, geo, cb.node);
      } else if (tag === 3) {
        kinds.add('way');
        if (cb.way) decodeWay(p, fieldEnd, strings, cb.wayFilter, cb.way);
      } else if (tag === 4) {
        kinds.add('relation');
        if (cb.relation) decodeRelation(p, fieldEnd, strings, cb.relation);
      }
      p.pos = fieldEnd;
    }
  }
  if (kinds.size === 0) return 'empty';
  return kinds.size === 1 ? [...kinds][0] : 'mixed';
}

function decodeDense(p, end, strings, geo, onNode) {
  let ids = null;
  let lats = null;
  let lons = null;
  let kv = null;
  let tag;
  while ((tag = p.nextField(end))) {
    if (tag === 1) ids = p.readPackedSVarint([]);
    else if (tag === 8) lats = p.readPackedSVarint([]);
    else if (tag === 9) lons = p.readPackedSVarint([]);
    else if (tag === 10) kv = p.readPackedVarint([]);
  }
  if (!ids) return;
  let id = 0;
  let lat = 0;
  let lon = 0;
  let k = 0;
  for (let i = 0; i < ids.length; i++) {
    id += ids[i];
    lat += lats[i];
    lon += lons[i];
    let tags = null;
    if (kv) {
      while (k < kv.length && kv[k] !== 0) {
        (tags ??= {})[strings[kv[k]]] = strings[kv[k + 1]];
        k += 2;
      }
      k++; // the 0 that closes this node's run
    }
    onNode(id, geo.lon0 + lon * geo.scale, geo.lat0 + lat * geo.scale, tags);
  }
}

function decodeNode(p, end, strings, geo, onNode) {
  let id = 0;
  let lat = 0;
  let lon = 0;
  const keys = [];
  const vals = [];
  let tag;
  while ((tag = p.nextField(end))) {
    if (tag === 1) id = p.readSVarint();
    else if (tag === 2) p.readPackedVarint(keys);
    else if (tag === 3) p.readPackedVarint(vals);
    else if (tag === 8) lat = p.readSVarint();
    else if (tag === 9) lon = p.readSVarint();
  }
  onNode(id, geo.lon0 + lon * geo.scale, geo.lat0 + lat * geo.scale, tagsOf(keys, vals, strings));
}

function decodeWay(p, end, strings, wayFilter, onWay) {
  let id = 0;
  const keys = [];
  const vals = [];
  let refsStart = -1;
  let refsEnd = -1;
  let tag;
  while ((tag = p.nextField(end))) {
    if (tag === 1) id = p.readVarint(true);
    else if (tag === 2) p.readPackedVarint(keys);
    else if (tag === 3) p.readPackedVarint(vals);
    else if (tag === 8) {
      // Defer the node list: most ways fail the filter, and refs are the bulk of a
      // way block. Remember the span and decode it only for wanted ways.
      refsEnd = p.readVarint() + p.pos;
      refsStart = p.pos;
      p.pos = refsEnd;
    }
  }
  const tags = tagsOf(keys, vals, strings) ?? {};
  if (wayFilter && !wayFilter(id, tags)) return;
  const refs = [];
  if (refsStart >= 0) {
    p.pos = refsStart;
    let ref = 0;
    while (p.pos < refsEnd) {
      ref += p.readSVarint();
      refs.push(ref);
    }
  }
  onWay(id, tags, refs);
}

function decodeRelation(p, end, strings, onRelation) {
  let id = 0;
  const keys = [];
  const vals = [];
  const roles = [];
  const memids = [];
  const types = [];
  let tag;
  while ((tag = p.nextField(end))) {
    if (tag === 1) id = p.readVarint(true);
    else if (tag === 2) p.readPackedVarint(keys);
    else if (tag === 3) p.readPackedVarint(vals);
    else if (tag === 8) p.readPackedVarint(roles, true);
    else if (tag === 9) p.readPackedSVarint(memids);
    else if (tag === 10) p.readPackedVarint(types);
  }
  const members = new Array(memids.length);
  let ref = 0;
  for (let i = 0; i < memids.length; i++) {
    ref += memids[i];
    members[i] = { type: MEMBER_TYPES[types[i]], ref, role: strings[roles[i]] ?? '' };
  }
  onRelation(id, tagsOf(keys, vals, strings) ?? {}, members);
}

/**
 * Open a PBF for repeated passes.
 *
 *   const osm = openPbf(path);
 *   osm.header                                   // { replicationTimestamp, … }
 *   osm.scan({ relation(id, tags, members) {} });
 *   osm.scan({ wayFilter(id, tags) {}, way(id, tags, refs) {} });
 *   osm.scan({ node(id, lon, lat, tags) {} });
 *   osm.close();
 */
export function openPbf(path) {
  const fd = openSync(path, 'r');
  const size = fstatSync(fd).size;
  let index = null;

  function* blobs() {
    let pos = 0;
    while (pos < size) {
      const headerLen = readExact(fd, 4, pos).readUInt32BE(0);
      const bh = parseBlobHeader(readExact(fd, headerLen, pos + 4));
      yield { offset: pos, headerLen, dataSize: bh.datasize, type: bh.type };
      pos += 4 + headerLen + bh.datasize;
    }
  }

  const inflateAt = (b) => parseBlob(readExact(fd, b.dataSize, b.offset + 4 + b.headerLen));

  const first = blobs().next().value;
  if (!first || first.type !== 'OSMHeader') {
    closeSync(fd);
    throw new Error('PBF does not start with an OSMHeader blob');
  }
  const header = parseHeaderBlock(inflateAt(first));
  for (const f of header.requiredFeatures) {
    if (f !== 'OsmSchema-V0.6' && f !== 'DenseNodes') {
      closeSync(fd);
      throw new Error(`PBF requires unsupported feature "${f}"`);
    }
  }

  function scan(cb) {
    if (!index) {
      // First scan: visit every data blob and record what each one held.
      index = [];
      for (const b of blobs()) {
        if (b.type !== 'OSMData') continue;
        index.push({ ...b, kind: decodeBlock(inflateAt(b), cb) });
      }
      return;
    }
    const want = new Set(['mixed']);
    if (cb.node) want.add('node');
    if (cb.way) want.add('way');
    if (cb.relation) want.add('relation');
    for (const b of index) if (want.has(b.kind)) decodeBlock(inflateAt(b), cb);
  }

  return {
    header,
    get sorted() {
      return header.optionalFeatures.includes('Sort.Type_then_ID');
    },
    scan,
    close: () => closeSync(fd),
  };
}
