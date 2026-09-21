/**
 * Geometry helpers for the trail build. Coordinates are `[lon, lat]` throughout.
 *
 * Two distance models on purpose:
 * - `geodesicLength` is the WGS84 ellipsoid (GeographicLib), used for every length
 *   that ships: it is the number a hiker reads.
 * - Everything else (snapping, overlap, simplification) works in a local planar frame
 *   around the feature. Over a trail's extent the error is centimetres, and it makes
 *   point-to-segment distance cheap enough to run millions of times.
 */
import geographiclib from 'geographiclib-geodesic';

const WGS84 = geographiclib.Geodesic.WGS84;
const DISTANCE = geographiclib.Geodesic.DISTANCE;
const EARTH_R = 6371008.8;
const RAD = Math.PI / 180;

/** Ellipsoidal distance between two `[lon, lat]` points, in metres. */
export function geodesic(a, b) {
  return WGS84.Inverse(a[1], a[0], b[1], b[0], DISTANCE).s12;
}

/** Ellipsoidal length of a polyline, in metres. */
export function geodesicLength(coords) {
  let sum = 0;
  for (let i = 1; i < coords.length; i++) sum += geodesic(coords[i - 1], coords[i]);
  return sum;
}

/** Fast spherical distance, for indexing and thresholds rather than shipped figures. */
export function haversine(a, b) {
  const dLat = (b[1] - a[1]) * RAD;
  const dLon = (b[0] - a[0]) * RAD;
  const s =
    Math.sin(dLat / 2) ** 2 + Math.cos(a[1] * RAD) * Math.cos(b[1] * RAD) * Math.sin(dLon / 2) ** 2;
  return 2 * EARTH_R * Math.asin(Math.min(1, Math.sqrt(s)));
}

/**
 * A local equirectangular frame (metres) centred on `origin`. Returns project/unproject.
 * Accurate to well under 0.1% within a few tens of km, which covers any single trail.
 */
export function localFrame(origin) {
  const kx = Math.cos(origin[1] * RAD) * EARTH_R * RAD;
  const ky = EARTH_R * RAD;
  return {
    project: (c) => [(c[0] - origin[0]) * kx, (c[1] - origin[1]) * ky],
    unproject: (p) => [origin[0] + p[0] / kx, origin[1] + p[1] / ky],
    /** metres per degree, for sizing search boxes */
    kx,
    ky,
  };
}

/** Squared distance from point p to segment ab, all in the same planar frame. */
export function pointSegDist2(p, a, b) {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const len2 = dx * dx + dy * dy;
  let t = len2 === 0 ? 0 : ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / len2;
  t = Math.max(0, Math.min(1, t));
  const x = a[0] + t * dx - p[0];
  const y = a[1] + t * dy - p[1];
  return x * x + y * y;
}

/**
 * Points along a polyline at most `stepM` apart (planar interpolation between
 * vertices, which is exact enough at these spacings). Keeps every original vertex.
 */
export function densify(coords, stepM) {
  if (coords.length < 2) return coords.slice();
  const out = [coords[0]];
  for (let i = 1; i < coords.length; i++) {
    const a = coords[i - 1];
    const b = coords[i];
    const d = haversine(a, b);
    const n = Math.ceil(d / stepM);
    for (let k = 1; k < n; k++) {
      const t = k / n;
      out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
    }
    out.push(b);
  }
  return out;
}

/** `[west, south, east, north]` of a list of coordinate arrays. */
export function bboxOf(lines) {
  let w = Infinity;
  let s = Infinity;
  let e = -Infinity;
  let n = -Infinity;
  for (const line of lines) {
    for (const [x, y] of line) {
      if (x < w) w = x;
      if (x > e) e = x;
      if (y < s) s = y;
      if (y > n) n = y;
    }
  }
  return [w, s, e, n];
}

/**
 * Uniform grid over segments, keyed by degree cells. Answers "which segments come
 * within r metres of this point" without comparing against every line in Taiwan.
 */
export class SegmentGrid {
  constructor(cellDeg = 0.01) {
    this.cell = cellDeg;
    this.cells = new Map();
  }

  key(ix, iy) {
    return ix * 100000 + iy;
  }

  /** Register every segment of `coords` under an owner id. */
  addLine(owner, coords) {
    for (let i = 1; i < coords.length; i++) {
      const a = coords[i - 1];
      const b = coords[i];
      const x0 = Math.floor(Math.min(a[0], b[0]) / this.cell);
      const x1 = Math.floor(Math.max(a[0], b[0]) / this.cell);
      const y0 = Math.floor(Math.min(a[1], b[1]) / this.cell);
      const y1 = Math.floor(Math.max(a[1], b[1]) / this.cell);
      for (let ix = x0; ix <= x1; ix++) {
        for (let iy = y0; iy <= y1; iy++) {
          const k = this.key(ix, iy);
          let bucket = this.cells.get(k);
          if (!bucket) this.cells.set(k, (bucket = []));
          bucket.push(owner, a, b);
        }
      }
    }
  }

  /**
   * Nearest distance (metres) from `pt` to each owner within `radiusM`.
   * Returns a Map owner -> metres.
   */
  nearest(pt, radiusM) {
    const frame = localFrame(pt);
    const rx = radiusM / frame.kx;
    const ry = radiusM / frame.ky;
    const x0 = Math.floor((pt[0] - rx) / this.cell);
    const x1 = Math.floor((pt[0] + rx) / this.cell);
    const y0 = Math.floor((pt[1] - ry) / this.cell);
    const y1 = Math.floor((pt[1] + ry) / this.cell);
    const best = new Map();
    const p = [0, 0];
    const r2 = radiusM * radiusM;
    for (let ix = x0; ix <= x1; ix++) {
      for (let iy = y0; iy <= y1; iy++) {
        const bucket = this.cells.get(this.key(ix, iy));
        if (!bucket) continue;
        for (let i = 0; i < bucket.length; i += 3) {
          const d2 = pointSegDist2(p, frame.project(bucket[i + 1]), frame.project(bucket[i + 2]));
          if (d2 > r2) continue;
          const owner = bucket[i];
          const prev = best.get(owner);
          if (prev === undefined || d2 < prev) best.set(owner, d2);
        }
      }
    }
    for (const [k, v] of best) best.set(k, Math.sqrt(v));
    return best;
  }
}

/** Linear-interpolated quantiles of a numeric array (sorted copy). */
export function quantiles(values, qs) {
  const s = [...values].sort((a, b) => a - b);
  if (s.length === 0) return qs.map(() => null);
  return qs.map((q) => {
    const pos = (s.length - 1) * q;
    const lo = Math.floor(pos);
    const hi = Math.ceil(pos);
    return s[lo] + (s[hi] - s[lo]) * (pos - lo);
  });
}

/**
 * Douglas–Peucker simplification with a tolerance in metres. Endpoints are always kept,
 * so a trailhead never moves. Iterative, so a 5,000-vertex ridge line cannot overflow
 * the stack.
 */
export function simplifyLine(coords, tolM) {
  if (coords.length <= 2) return coords.slice();
  const frame = localFrame(coords[0]);
  const pts = coords.map(frame.project);
  const keep = new Uint8Array(coords.length);
  keep[0] = 1;
  keep[coords.length - 1] = 1;
  const tol2 = tolM * tolM;
  const stack = [[0, coords.length - 1]];
  while (stack.length) {
    const [a, b] = stack.pop();
    let maxD = -1;
    let idx = -1;
    for (let i = a + 1; i < b; i++) {
      const d = pointSegDist2(pts[i], pts[a], pts[b]);
      if (d > maxD) {
        maxD = d;
        idx = i;
      }
    }
    if (idx >= 0 && maxD > tol2) {
      keep[idx] = 1;
      stack.push([a, idx], [idx, b]);
    }
  }
  return coords.filter((_, i) => keep[i]);
}

/** Union–find over arbitrary keys. */
export class DisjointSet {
  constructor() {
    this.parent = new Map();
  }

  find(x) {
    if (!this.parent.has(x)) this.parent.set(x, x);
    let root = x;
    while (this.parent.get(root) !== root) root = this.parent.get(root);
    while (this.parent.get(x) !== root) {
      const next = this.parent.get(x);
      this.parent.set(x, root);
      x = next;
    }
    return root;
  }

  union(a, b) {
    const ra = this.find(a);
    const rb = this.find(b);
    if (ra !== rb) this.parent.set(ra, rb);
  }
}
