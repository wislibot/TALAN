/**
 * Drivable roads near a set of points — the "which end can you drive to" evidence for
 * choosing a trailhead. Only the neighbourhood of trail ends is loaded: Taiwan's road
 * network is millions of nodes, and the question is only ever asked a few hundred
 * metres from a trail end.
 */
import { openPbf } from './pbf.mjs';
import { SegmentGrid } from './geo.mjs';

/**
 * @param {string} pbfPath
 * @param {number[][]} points   `[lon, lat]` trail ends
 * @param {{ radiusM: number, highways: string[] }} cfg
 * @returns {{ distance(pt): { any: number, major: number }, ways: number }}
 *   metres to the nearest drivable road and to the nearest major one (tertiary and up),
 *   Infinity when none is within `radiusM`
 */
export function loadRoadsNear(pbfPath, points, cfg) {
  const CELL = 0.01; // ~1 km: comfortably larger than any search radius used
  const key = (lon, lat) => Math.floor(lon / CELL) * 100000 + Math.floor(lat / CELL);
  const cells = new Set();
  for (const [lon, lat] of points) {
    const cx = Math.floor(lon / CELL);
    const cy = Math.floor(lat / CELL);
    for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) cells.add((cx + dx) * 100000 + (cy + dy));
  }
  const drivable = new Set(cfg.highways);
  const MAJOR = /^(motorway|trunk|primary|secondary|tertiary)(_link)?$/;

  const osm = openPbf(pbfPath);
  osm.scan({ relation() {} }); // index blobs so the next scans skip what they do not need
  const near = new Set();
  osm.scan({
    node(id, lon, lat) {
      if (cells.has(key(lon, lat))) near.add(id);
    },
  });
  const ways = [];
  osm.scan({
    wayFilter: (_id, tags) => drivable.has(tags.highway) && tags.access !== 'no' && tags.access !== 'private',
    way(id, tags, refs) {
      if (refs.some((r) => near.has(r))) ways.push({ refs, major: MAJOR.test(tags.highway) });
    },
  });
  const need = new Set(ways.flatMap((w) => w.refs));
  const coord = new Map();
  osm.scan({
    node(id, lon, lat) {
      if (need.has(id)) coord.set(id, [lon, lat]);
    },
  });
  osm.close();

  const grid = new SegmentGrid(0.005);
  ways.forEach((w, i) => grid.addLine(i, w.refs.map((r) => coord.get(r)).filter(Boolean)));

  return {
    ways: ways.length,
    distance(pt) {
      let any = Infinity;
      let major = Infinity;
      for (const [i, d] of grid.nearest(pt, cfg.radiusM)) {
        if (d < any) any = d;
        if (ways[i].major && d < major) major = d;
      }
      return { any, major };
    },
  };
}
