/**
 * Why did an agency trail not match? Look at *every* OSM highway way along its line —
 * named or not, in a relation or not — and report what is there. This separates "OSM
 * has the path but not its name" (a naming gap) from "OSM does not have the path"
 * (a mapping gap), which call for different fixes.
 *
 * Costs three extra scans (bbox nodes → ways → coordinates), so it runs only for the
 * agency trails that need explaining.
 */
import { openPbf } from './pbf.mjs';
import { SegmentGrid, densify, geodesicLength } from './geo.mjs';

/**
 * @param {string} pbfPath
 * @param {{id:string, name:string, lines:number[][][]}[]} agency  trails to explain
 * @returns Map agencyId -> { geomKm, coveredShare, namedShare, ways: [...] }
 */
export function diagnoseAgency(pbfPath, agency, radiusM = 50) {
  const pad = 0.002;
  const boxes = agency.map((a) => {
    let w = Infinity;
    let s = Infinity;
    let e = -Infinity;
    let n = -Infinity;
    for (const l of a.lines) {
      for (const [x, y] of l) {
        w = Math.min(w, x);
        e = Math.max(e, x);
        s = Math.min(s, y);
        n = Math.max(n, y);
      }
    }
    return [w - pad, s - pad, e + pad, n + pad];
  });

  const osm = openPbf(pbfPath);
  const relOf = new Map();
  osm.scan({
    relation(id, tags, members) {
      if (tags.type !== 'route') return;
      for (const m of members) {
        if (m.type !== 'way') continue;
        if (!relOf.has(m.ref)) relOf.set(m.ref, []);
        relOf.get(m.ref).push(`${tags.route}:${tags.name ?? '?'}`);
      }
    },
  });
  // 0.01-degree cells touched by any box: one Set lookup per node instead of testing
  // every node in Taiwan against every box.
  const CELL = 0.01;
  const cellKey = (lon, lat) => Math.floor(lon / CELL) * 100000 + Math.floor(lat / CELL);
  const cells = new Set();
  for (const [w, s, e, n] of boxes) {
    for (let x = Math.floor(w / CELL); x <= Math.floor(e / CELL); x++) {
      for (let y = Math.floor(s / CELL); y <= Math.floor(n / CELL); y++) cells.add(x * 100000 + y);
    }
  }
  const inBox = new Set();
  osm.scan({
    node(id, lon, lat) {
      if (cells.has(cellKey(lon, lat))) inBox.add(id);
    },
  });
  const ways = [];
  osm.scan({
    wayFilter: (_id, tags) => !!tags.highway,
    way(id, tags, refs) {
      if (refs.some((r) => inBox.has(r))) ways.push({ id, tags, refs });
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
  ways.forEach((w, i) => {
    w.coords = w.refs.map((r) => coord.get(r)).filter(Boolean);
    grid.addLine(i, w.coords);
  });

  const out = new Map();
  for (const a of agency) {
    const samples = a.lines.flatMap((l) => densify(l, 25));
    const hit = new Map();
    let covered = 0;
    let named = 0;
    for (const s of samples) {
      const near = grid.nearest(s, radiusM);
      if (near.size) covered++;
      if ([...near.keys()].some((i) => ways[i].tags.name || relOf.has(ways[i].id))) named++;
      for (const [i] of near) hit.set(i, (hit.get(i) ?? 0) + 1);
    }
    out.set(a.id, {
      geomKm: +(a.lines.reduce((sum, l) => sum + geodesicLength(l), 0) / 1000).toFixed(2),
      coveredShare: +(covered / samples.length).toFixed(2),
      namedShare: +(named / samples.length).toFixed(2),
      ways: [...hit]
        .sort((x, y) => y[1] - x[1])
        .slice(0, 5)
        .map(([i, n]) => ({
          osmId: `w${ways[i].id}`,
          highway: ways[i].tags.highway,
          name: ways[i].tags.name ?? null,
          relations: relOf.get(ways[i].id) ?? [],
          share: +(n / samples.length).toFixed(2),
        })),
    });
  }
  return out;
}
