/**
 * Elevation from AWS Terrain Tiles (Terrarium PNG encoding), cached on disk.
 *
 *   elevation = R * 256 + G + B / 256 - 32768   (metres)
 *
 * Deliberately not Mapbox terrain: its terms forbid bundling or redistributing the data
 * (MAP_STACK.md), and a trail's high point is derived data we ship in the app.
 *
 * Tiles land in data/source/osm/dem/<z>/<x>/<y>.png (gitignored) and are fetched once;
 * rebuilds read the cache. Sampling is bilinear across tile edges.
 */
import { Buffer } from 'node:buffer';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

import { PNG } from 'pngjs';

const TILE = 256;

function worldPixel(lon, lat, z) {
  const n = 2 ** z * TILE;
  const x = ((lon + 180) / 360) * n;
  const s = Math.sin((lat * Math.PI) / 180);
  const y = (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * n;
  return [x, y];
}

/**
 * @param {{ dir: string, url: string, zoom: number, userAgent: string, concurrency: number }} opts
 */
export function createDem(opts, log = () => {}) {
  const { dir, url, zoom, userAgent } = opts;
  const decoded = new Map();
  const missing = new Set();
  const pathOf = (x, y) => join(dir, String(zoom), String(x), `${y}.png`);

  function tile(x, y) {
    const key = `${x}/${y}`;
    if (decoded.has(key)) return decoded.get(key);
    if (missing.has(key)) return null;
    const p = pathOf(x, y);
    if (!existsSync(p)) {
      missing.add(key);
      return null;
    }
    const png = PNG.sync.read(readFileSync(p));
    const elev = new Float32Array(TILE * TILE);
    for (let i = 0; i < TILE * TILE; i++) {
      const r = png.data[i * 4];
      const g = png.data[i * 4 + 1];
      const b = png.data[i * 4 + 2];
      elev[i] = r * 256 + g + b / 256 - 32768;
    }
    // A few hundred tiles at 256 KB each is fine; bound it anyway for a larger build.
    if (decoded.size > 1500) decoded.delete(decoded.keys().next().value);
    decoded.set(key, elev);
    return elev;
  }

  function pixel(px, py) {
    const tx = Math.floor(px / TILE);
    const ty = Math.floor(py / TILE);
    const t = tile(tx, ty);
    if (!t) return NaN;
    return t[(py - ty * TILE) * TILE + (px - tx * TILE)];
  }

  /** Tiles (x, y) that bilinear sampling at these points will read. */
  function tilesFor(points) {
    const set = new Set();
    for (const [lon, lat] of points) {
      const [x, y] = worldPixel(lon, lat, zoom);
      for (const px of [Math.floor(x - 0.5), Math.floor(x - 0.5) + 1]) {
        for (const py of [Math.floor(y - 0.5), Math.floor(y - 0.5) + 1]) {
          set.add(`${Math.floor(px / TILE)}/${Math.floor(py / TILE)}`);
        }
      }
    }
    return [...set].map((k) => k.split('/').map(Number));
  }

  /** Download whatever the cache lacks. Returns counts; failures are listed, not thrown. */
  async function ensure(points) {
    const need = tilesFor(points);
    const todo = need.filter(([x, y]) => !existsSync(pathOf(x, y)));
    log(`dem: ${need.length} tiles at z${zoom}, ${need.length - todo.length} cached, ${todo.length} to fetch`);
    const failed = [];
    let done = 0;
    let bytes = 0;
    const worker = async () => {
      for (;;) {
        const job = todo.pop();
        if (!job) return;
        const [x, y] = job;
        const src = url.replace('{z}', zoom).replace('{x}', x).replace('{y}', y);
        let ok = false;
        for (let attempt = 1; attempt <= 3 && !ok; attempt++) {
          try {
            const res = await fetch(src, { headers: { 'User-Agent': userAgent } });
            if (!res.ok) throw new Error(`HTTP ${res.status}`);
            const buf = Buffer.from(await res.arrayBuffer());
            const p = pathOf(x, y);
            mkdirSync(dirname(p), { recursive: true });
            writeFileSync(p, buf);
            bytes += buf.length;
            ok = true;
          } catch (e) {
            if (attempt === 3) failed.push({ x, y, error: String(e.message ?? e) });
            else await new Promise((r) => setTimeout(r, 500 * attempt));
          }
        }
        done++;
        if (done % 250 === 0) log(`dem: fetched ${done} tiles (${(bytes / 1e6).toFixed(1)} MB)`);
      }
    };
    await Promise.all(Array.from({ length: opts.concurrency }, worker));
    missing.clear();
    return { tiles: need.length, fetched: done - failed.length, bytes, failed };
  }

  /** Bilinear elevation in metres at `[lon, lat]`, or NaN where no tile covers it. */
  function elevation([lon, lat]) {
    const [x, y] = worldPixel(lon, lat, zoom);
    const x0 = Math.floor(x - 0.5);
    const y0 = Math.floor(y - 0.5);
    const fx = x - 0.5 - x0;
    const fy = y - 0.5 - y0;
    const a = pixel(x0, y0);
    const b = pixel(x0 + 1, y0);
    const c = pixel(x0, y0 + 1);
    const d = pixel(x0 + 1, y0 + 1);
    return a * (1 - fx) * (1 - fy) + b * fx * (1 - fy) + c * (1 - fx) * fy + d * fx * fy;
  }

  return { ensure, elevation };
}
