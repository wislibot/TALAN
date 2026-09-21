/**
 * WKT for the bundled trails: LINESTRING / MULTILINESTRING, "lon lat", no Z — the exact
 * shapes components/map/route/trails.ts already parses, so the app needs no change.
 */

/** Shortest decimal string at `dp` places ("121.5", not "121.500000"). */
function num(x, dp) {
  return String(+x.toFixed(dp));
}

/**
 * Round a line to `dp` decimals and drop the zero-length steps rounding creates. The
 * app's parser drops them too, but shipping them wastes bytes.
 */
export function roundLine(coords, dp) {
  const out = [];
  for (const [x, y] of coords) {
    const p = [+x.toFixed(dp), +y.toFixed(dp)];
    const prev = out.at(-1);
    if (prev && prev[0] === p[0] && prev[1] === p[1]) continue;
    out.push(p);
  }
  return out;
}

/** Parts → WKT. One part is a LINESTRING; several are a MULTILINESTRING. */
export function toWkt(parts, dp) {
  const body = (line) => line.map(([x, y]) => `${num(x, dp)} ${num(y, dp)}`).join(',');
  if (parts.length === 1) return `LINESTRING(${body(parts[0])})`;
  return `MULTILINESTRING(${parts.map((p) => `(${body(p)})`).join(',')})`;
}

/**
 * Parse our own WKT back, mirroring trails.ts: consecutive duplicates collapsed, parts
 * with fewer than two points dropped. Used by the validator, so it checks what the app
 * will actually see.
 */
export function fromWkt(wkt) {
  const parts = [];
  const groups = wkt.startsWith('MULTILINESTRING') ? wkt.match(/\([^()]*\)/g) ?? [] : [wkt.slice(wkt.indexOf('('))];
  for (const g of groups) {
    const pts = [];
    for (const tok of g.replace(/[()]/g, '').split(',')) {
      const [x, y] = tok.trim().split(/\s+/).map(Number);
      if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
      const prev = pts.at(-1);
      if (prev && prev[0] === x && prev[1] === y) continue;
      pts.push([x, y]);
    }
    if (pts.length >= 2) parts.push(pts);
  }
  return parts;
}
