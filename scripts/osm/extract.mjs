/**
 * Three passes over the PBF — relations, then ways, then nodes — keeping only what the
 * trail build can use. Order matters: route relations name the ways we need, and ways
 * name the nodes. Everything else in the 25 M-node extract is skipped as it streams.
 */
import { openPbf } from './pbf.mjs';

/**
 * Coordinates for a known set of node ids, in typed arrays rather than a Map: a Map of
 * a few million `[lon, lat]` arrays costs hundreds of MB, this costs 24 bytes a node.
 */
class NodeStore {
  constructor(idList) {
    const sorted = Float64Array.from(idList).sort();
    let n = 0;
    for (let i = 0; i < sorted.length; i++) if (i === 0 || sorted[i] !== sorted[i - 1]) sorted[n++] = sorted[i];
    this.ids = sorted.subarray(0, n);
    this.coords = new Float64Array(n * 2).fill(NaN);
    this.cursor = 0;
  }

  indexOf(id) {
    let lo = 0;
    let hi = this.ids.length - 1;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      const v = this.ids[mid];
      if (v === id) return mid;
      if (v < id) lo = mid + 1;
      else hi = mid - 1;
    }
    return -1;
  }

  /** Streaming fill. With an id-sorted file this is a merge-join: O(nodes), no search. */
  offer(id, lon, lat, sorted) {
    let i;
    if (sorted) {
      while (this.cursor < this.ids.length && this.ids[this.cursor] < id) this.cursor++;
      if (this.ids[this.cursor] !== id) return;
      i = this.cursor;
    } else {
      i = this.indexOf(id);
      if (i < 0) return;
    }
    this.coords[i * 2] = lon;
    this.coords[i * 2 + 1] = lat;
  }

  get(id) {
    const i = this.indexOf(id);
    if (i < 0 || Number.isNaN(this.coords[i * 2])) return null;
    return [this.coords[i * 2], this.coords[i * 2 + 1]];
  }

  get size() {
    return this.ids.length;
  }
}

const LIFECYCLE = ['abandoned', 'disused', 'proposed', 'construction', 'razed', 'demolished', 'removed', 'was'];

/** Lifecycle state of a way, or null if it is a live feature. */
export function lifecycleOf(tags) {
  if (tags.highway === 'proposed' || tags.highway === 'construction') return tags.highway;
  for (const k in tags) {
    const colon = k.indexOf(':');
    if (colon > 0 && LIFECYCLE.includes(k.slice(0, colon)) && k.slice(colon + 1) === 'highway') {
      return k.slice(0, colon);
    }
  }
  for (const p of LIFECYCLE) if (tags[p] === 'yes') return p;
  return null;
}

/** Does a tagged node/way match any `{ key: [values] }` selector in the config? */
function matchesAny(tags, selectors) {
  for (const [k, vals] of Object.entries(selectors)) if (tags[k] !== undefined && vals.includes(tags[k])) return true;
  return false;
}

/**
 * @param {string} pbfPath
 * @param {object} cfg  the `extract` section of scripts/osm-trails.config.json
 */
export function extract(pbfPath, cfg, log = () => {}) {
  const osm = openPbf(pbfPath);
  const t0 = Date.now();

  // ── Pass 1: relations ──────────────────────────────────────────────────────
  const relations = new Map();
  const admin = [];
  osm.scan({
    relation(id, tags, members) {
      const isRoute = tags.type === 'route' || tags.type === 'superroute';
      if (isRoute || members.some((m) => m.type === 'relation')) relations.set(id, { id, tags, members });
      if (tags.boundary === 'administrative' && (tags.type === 'boundary' || tags.type === 'multipolygon')) {
        admin.push({ id, level: Number(tags.admin_level), name: tags.name ?? null, tags, members });
      }
    },
  });

  const isTrailRoute = (r) => r.tags.type === 'route' && cfg.routeValues.includes(r.tags.route);
  const routeIds = [...relations.values()].filter(isTrailRoute).map((r) => r.id);

  // Children (relation members) and the parents that hold them, a few levels deep.
  const parents = new Map();
  for (const r of relations.values()) {
    for (const m of r.members) {
      if (m.type !== 'relation') continue;
      if (!parents.has(m.ref)) parents.set(m.ref, []);
      parents.get(m.ref).push(r.id);
    }
  }
  const neededWays = new Set();
  const visit = (id, depth) => {
    const r = relations.get(id);
    if (!r || depth > 4) return;
    for (const m of r.members) {
      if (m.type === 'way') neededWays.add(m.ref);
      else if (m.type === 'relation') visit(m.ref, depth + 1);
    }
  };
  for (const id of routeIds) visit(id, 0);
  const adminLevels = new Set(cfg.adminLevels);
  for (const a of admin) {
    if (!adminLevels.has(a.level)) continue;
    for (const m of a.members) if (m.type === 'way') neededWays.add(m.ref);
  }
  log(`relations: ${relations.size} kept, ${routeIds.length} trail routes, ${admin.length} admin (${Date.now() - t0} ms)`);

  // ── Pass 2: ways ───────────────────────────────────────────────────────────
  const t1 = Date.now();
  const ways = new Map();
  const candidateHighways = new Set(cfg.wayHighways);
  const poiWays = [];
  osm.scan({
    wayFilter(id, tags) {
      if (neededWays.has(id)) return true;
      if (candidateHighways.has(tags.highway) && tags.name) return true;
      // Unnamed candidates are only interesting as counts, not geometry.
      if (candidateHighways.has(tags.highway)) ways.set(id, { id, tags, refs: null });
      if (matchesAny(tags, cfg.poiSelectors) || tags.highway === 'trailhead') return true;
      return false;
    },
    way(id, tags, refs) {
      if (matchesAny(tags, cfg.poiSelectors) || tags.highway === 'trailhead') poiWays.push(id);
      ways.set(id, { id, tags, refs });
    },
  });
  log(`ways: ${ways.size} kept (${Date.now() - t1} ms)`);

  // ── Pass 3: nodes ──────────────────────────────────────────────────────────
  const t2 = Date.now();
  const wanted = [];
  for (const w of ways.values()) if (w.refs) for (const r of w.refs) wanted.push(r);
  const nodes = new NodeStore(wanted);
  wanted.length = 0;
  const pois = [];
  const sorted = osm.sorted;
  osm.scan({
    node(id, lon, lat, tags) {
      nodes.offer(id, lon, lat, sorted);
      if (tags && (tags.highway === 'trailhead' || matchesAny(tags, cfg.poiSelectors))) {
        pois.push({ osm: `n${id}`, lon, lat, tags });
      }
    },
  });
  // POIs mapped as areas (a car park, a toilet block): use the ring's vertex centroid.
  for (const id of poiWays) {
    const w = ways.get(id);
    const pts = w.refs.map((r) => nodes.get(r)).filter(Boolean);
    if (pts.length === 0) continue;
    const lon = pts.reduce((s, p) => s + p[0], 0) / pts.length;
    const lat = pts.reduce((s, p) => s + p[1], 0) / pts.length;
    pois.push({ osm: `w${id}`, lon, lat, tags: w.tags });
  }
  log(`nodes: ${nodes.size} resolved, ${pois.length} POIs (${Date.now() - t2} ms)`);

  const header = {
    timestamp: osm.header.replicationTimestamp
      ? new Date(osm.header.replicationTimestamp * 1000).toISOString()
      : null,
    sequence: osm.header.replicationSequence,
    writingProgram: osm.header.writingProgram,
  };
  osm.close();

  return { header, relations, routeIds, parents, admin, ways, nodes, pois };
}

/** Resolve a way's node list to coordinates; null if any node is missing. */
export function wayCoords(model, way) {
  if (!way?.refs) return null;
  const out = new Array(way.refs.length);
  for (let i = 0; i < way.refs.length; i++) {
    const c = model.nodes.get(way.refs[i]);
    if (!c) return null;
    out[i] = c;
  }
  return out;
}
