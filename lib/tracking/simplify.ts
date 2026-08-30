/**
 * Turning a recorded track into a route somebody else can follow.
 *
 * Two operations, both of which must happen ON THE DEVICE before anything is uploaded:
 * trimming, because the untrimmed line says where its author lives, and simplification,
 * because a four-hour walk is thousands of fixes and nobody needs a vertex every three
 * seconds to walk a ridge.
 *
 * Pure by design — no expo, no database, no React. That is what lets `scripts/track-check.ts`
 * exercise the real functions rather than a copy of them, the way it already does for the
 * fold and the extent SQL.
 */
import { haversineM } from './stats';

/** A point on a route. `[lng, lat]`, the order Mapbox and GeoJSON both use. */
export type Coord = [number, number];

/**
 * How close a dropped point must be to the line that replaces it.
 *
 * Five metres is roughly the honest accuracy of a consumer GNSS fix under trees, so
 * below this the detail being preserved is noise rather than a bend in the path.
 */
export const SIMPLIFY_TOLERANCE_M = 5;

/**
 * The ceiling on a published route.
 *
 * At ~24 bytes per coordinate pair this keeps a route around 12 KB — small enough to
 * fetch when a post is opened, detailed enough that a 20 km traverse still reads as the
 * shape of a path rather than a sketch of one.
 */
export const MAX_ROUTE_POINTS = 500;

/** Metres removed from each end by default. See `trimEnds` for why this is not zero. */
export const DEFAULT_TRIM_M = 200;

/**
 * Perpendicular distance from `p` to the segment `a`–`b`, in metres.
 *
 * The lat/lng grid is projected to a local flat one first: longitude degrees are scaled
 * by cos(latitude) so a degree east measures the same as a degree north. Over the few
 * kilometres a single segment spans, the error from ignoring curvature is far below the
 * five-metre tolerance this feeds.
 */
function segmentDistanceM(p: Coord, a: Coord, b: Coord): number {
  const latRad = (a[1] * Math.PI) / 180;
  const mPerDegLat = 111_320;
  const mPerDegLng = mPerDegLat * Math.cos(latRad);

  const px = (p[0] - a[0]) * mPerDegLng;
  const py = (p[1] - a[1]) * mPerDegLat;
  const bx = (b[0] - a[0]) * mPerDegLng;
  const by = (b[1] - a[1]) * mPerDegLat;

  const lenSq = bx * bx + by * by;
  // A zero-length segment is a point: the two endpoints coincide, which happens whenever
  // somebody stood still long enough for two fixes to land on the same spot.
  if (lenSq === 0) return Math.hypot(px, py);

  // Clamped, so a point beyond either end measures to the endpoint rather than to the
  // infinite line the segment sits on.
  const t = Math.max(0, Math.min(1, (px * bx + py * by) / lenSq));
  return Math.hypot(px - t * bx, py - t * by);
}

/**
 * Douglas–Peucker.
 *
 * Chosen over the nth-point decimation in `components/record/LiveTrackLayer.tsx`, and the
 * difference matters here. Decimation is fine for drawing — dropping every other point of
 * a line nobody will walk changes nothing visible. But it drops points by *position in the
 * array*, so it is as likely to delete a switchback apex as a straight, and a route with
 * its corners rounded off is a route that leads people off the path. Douglas–Peucker keeps
 * whatever is furthest from the line and discards what is closest, which is precisely the
 * corners-over-straights rule a follower needs.
 *
 * Iterative rather than recursive: a multi-day track can be tens of thousands of points,
 * and the naive recursion blows the JS stack on exactly the tracks worth sharing.
 */
export function simplify(points: Coord[], toleranceM = SIMPLIFY_TOLERANCE_M): Coord[] {
  if (points.length <= 2) return [...points];

  const keep = new Array<boolean>(points.length).fill(false);
  keep[0] = true;
  keep[points.length - 1] = true;

  const stack: [number, number][] = [[0, points.length - 1]];
  while (stack.length > 0) {
    const [first, last] = stack.pop()!;
    let furthest = -1;
    let furthestAt = -1;

    for (let i = first + 1; i < last; i += 1) {
      const d = segmentDistanceM(points[i], points[first], points[last]);
      if (d > furthest) {
        furthest = d;
        furthestAt = i;
      }
    }

    if (furthest > toleranceM && furthestAt > 0) {
      keep[furthestAt] = true;
      stack.push([first, furthestAt], [furthestAt, last]);
    }
  }

  return points.filter((_, i) => keep[i]);
}

/**
 * Simplify to at most `max` points, keeping as much detail as that allows.
 *
 * A fixed tolerance cannot promise a size: five metres over a tight gorge scramble keeps
 * far more vertices than five metres over a forest road. So the tolerance is searched
 * for rather than chosen.
 *
 * The obvious version of this — double the tolerance until it fits — is wrong, and
 * wrong in a way that ships a dangerous route rather than an ugly one. Douglas–Peucker
 * falls off a cliff once the tolerance passes a track's own amplitude: on a measured
 * example, 20 m kept 638 points and 100 m kept **two**. Doubling walks straight over
 * that edge and publishes a line running dead straight through whatever the walker was
 * going around.
 *
 * So: double only to find an upper bound, then binary search between the two for the
 * SMALLEST tolerance that fits — the most detailed route the budget allows rather than
 * the first one that happens to be small enough. Every candidate is kept and the best is
 * returned, so a non-monotonic step cannot make the result worse than one already seen.
 *
 * Endpoints survive every pass by construction, so the route always starts and ends
 * where the walk did — after trimming, which happens first.
 */
export function simplifyToBudget(points: Coord[], max = MAX_ROUTE_POINTS): Coord[] {
  if (points.length <= max) return simplify(points);

  /** The most detailed result seen that still fits. */
  let best: Coord[] | null = null;
  const consider = (candidate: Coord[]) => {
    if (candidate.length <= max && (best === null || candidate.length > best.length)) {
      best = candidate;
    }
  };

  let lo = SIMPLIFY_TOLERANCE_M;
  let hi = lo;
  let out = simplify(points, lo);
  consider(out);

  // Find any tolerance that fits. 12 doublings takes 5 m past 20 km, beyond any track.
  for (let i = 0; i < 12 && out.length > max; i += 1) {
    lo = hi;
    hi *= 2;
    out = simplify(points, hi);
    consider(out);
  }
  if (out.length > max) return out; // nothing fits; the caller gets the coarsest available

  // Narrow onto the smallest tolerance that still fits. Sixteen halvings resolve a
  // 20 km span to well under a metre, far finer than the geometry justifies.
  for (let i = 0; i < 16 && hi - lo > 0.5; i += 1) {
    const mid = (lo + hi) / 2;
    const candidate = simplify(points, mid);
    consider(candidate);
    if (candidate.length > max) lo = mid;
    else hi = mid;
  }

  return best ?? out;
}

/**
 * Drop `metres` from each end of a route.
 *
 * This exists because of where tracks begin. A recording is started at a car park, a
 * doorstep, a hotel — and a published line that starts at a doorstep publishes the
 * doorstep. Strava added privacy zones after people were located at home from their
 * activity, and Talan has a stronger version of the same duty: it already knows where its
 * users sleep, because it is the app they open before walking away from it.
 *
 * So this is on by default rather than offered. The person who most needs it is the one
 * who will never open a settings screen to find it.
 *
 * Returns an empty array when the whole walk is shorter than the trim from both ends —
 * the caller must treat that as "nothing publishable", not as an error. A 300 m stroll
 * genuinely has nothing left to share once 200 m is removed from each end, and that is
 * the correct answer rather than a bug.
 */
export function trimEnds(points: Coord[], metres = DEFAULT_TRIM_M): Coord[] {
  if (metres <= 0 || points.length < 3) return [...points];

  const cumulative: number[] = [0];
  for (let i = 1; i < points.length; i += 1) {
    cumulative.push(
      cumulative[i - 1] +
        haversineM(points[i - 1][1], points[i - 1][0], points[i][1], points[i][0]),
    );
  }
  const total = cumulative[cumulative.length - 1];
  if (total <= metres * 2) return [];

  const from = cumulative.findIndex((d) => d >= metres);
  // Walked backwards rather than searched forwards: the cutoff is measured from the END,
  // and finding the first point within `metres` of the finish means scanning from there.
  let to = points.length - 1;
  while (to > from && total - cumulative[to] < metres) to -= 1;

  return points.slice(from, to + 1);
}

/** What `prepareRoute` produced, and what it cost. */
export interface PreparedRoute {
  coords: Coord[];
  pointCount: number;
  /** Metres removed from each end. Stored so the map can say the ends are hidden. */
  trimmedM: number;
  /** Length of what is left, not of the original walk. */
  distanceM: number;
}

/**
 * Trim, then simplify, in that order — and the order is not arbitrary.
 *
 * Simplifying first would let a vertex near the start survive as an endpoint of the
 * simplified line, and trimming afterwards would then measure along a line whose points
 * had already moved. Trimming the raw fixes means the 200 m is 200 m of walking.
 */
export function prepareRoute(
  points: Coord[],
  trimM = DEFAULT_TRIM_M,
  max = MAX_ROUTE_POINTS,
): PreparedRoute {
  const trimmed = trimEnds(points, trimM);
  const coords = simplifyToBudget(trimmed, max);

  let distanceM = 0;
  for (let i = 1; i < coords.length; i += 1) {
    distanceM += haversineM(coords[i - 1][1], coords[i - 1][0], coords[i][1], coords[i][0]);
  }

  return { coords, pointCount: coords.length, trimmedM: coords.length > 0 ? trimM : 0, distanceM };
}
