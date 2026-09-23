/**
 * Draw-time smoothing for a recorded track.
 *
 * The recorded line wanders 15-20 m off the road in a city. Nothing in the pipeline
 * is wrong — the coordinate path is bit-exact — it is raw GNSS drawn vertex for
 * vertex, and urban multipath is that big. This makes it *look* like what it is
 * without pretending to know better than the receiver.
 *
 * Three rules, and the first two are the important ones:
 *
 * **It never snaps to a road or path.** Map matching would place a walker on a way
 * they did not use. On a street that is cosmetic; off-trail it is dangerous, and this
 * app's tracks are meant to be followable by someone else. CalTopo takes the same
 * position and does no smoothing at all rather than risk it.
 *
 * **It never touches the stored points.** Raw points are immutable — decision #3 of
 * the build brief. This runs between SQLite and MapLibre, so a better algorithm later
 * re-renders old tracks correctly instead of inheriting today's mistakes.
 *
 * **It is weighted by reported accuracy.** A fix that says +/-30 m has earned less
 * influence than one that says +/-5 m. That is the receiver's own opinion of itself
 * and it is the only signal available about which vertices to trust.
 *
 * **And it only runs where there is noise to remove.** Smoothing unconditionally was
 * the wrong trade on a good day: measured over synthetic switchbacks, a 5-point
 * average at 15 m spacing moves a hairpin apex ~19 m, and with fixes reporting +/-2 m
 * the drawn line ended up *further* from the walked path (3.7 m mean) than the raw
 * fixes were (1.8 m) — the corner it rounded off was real. So the strength of the
 * smoothing at each point is the receiver's own uncertainty measured against the
 * distance to its neighbours: when the error is small next to the bend, the bend is
 * real and the point is left exactly where the receiver put it; when the error is as
 * large as the spacing, the wander is noise and it is averaged away. A smoothed point
 * also never moves further than its own accuracy — the line may be corrected within
 * the circle the receiver drew, never outside it.
 *
 * **And it never reaches across a break.** Fixes either side of a pause, a resume or
 * a long silence are not neighbours; averaging one into the other bends the line at
 * the place a walker is most likely to be looking at. Points carrying an `at` are
 * split into stretches, and each stretch is smoothed on its own.
 */

import { haversineM } from './stats';

export interface SmoothInput {
  lat: number;
  lng: number;
  /** Reported accuracy in metres, or null when the platform gave none. */
  accM: number | null;
  /**
   * When the fix was taken. Optional, and only used to find breaks: without it a
   * whole track is treated as one continuous stretch, which is what it was before.
   */
  at?: number;
}

/**
 * A silence longer than this ends a stretch: a pause, a resume's warm-up, a phone in
 * a pack with no sky, a battery saver asleep. Whatever happened, the fixes either
 * side are not neighbours, and averaging one into the other drags the line sideways
 * at exactly the place a walker looks — where they stopped.
 *
 * A minute, because fixes arrive every few seconds while recording, so anything this
 * long is an interruption rather than slow walking.
 */
const GAP_BREAK_MS = 60_000;

/**
 * Half-width of the smoothing window, in points.
 *
 * Deliberately small. A wide window is what turns a switchback into a curve and eats
 * the short sharp geometry that matters most on a mountain — exactly the detail a
 * hiking app must not invent away.
 */
const WINDOW = 2;

/**
 * Accuracy assumed when the platform reports none.
 *
 * Mid-range on purpose: treating an unknown fix as excellent would let it drag the
 * line, and treating it as terrible would discard a point that may be fine.
 */
const ASSUMED_ACC_M = 15;

/**
 * Accuracy below which extra precision stops earning extra influence.
 *
 * Without a floor, a fix reporting 1 m gets 25x the weight of one reporting 5 m and
 * the "smoothing" becomes a hard snap to whichever vertex was luckiest.
 */
const BEST_ACC_M = 5;

/**
 * Where smoothing fades in and out, as the ratio of a fix's own accuracy to the
 * distance between it and its neighbours.
 *
 * Below half the spacing the receiver is surer of itself than the shape it would
 * blur, so the point stands. At parity and above, the wander could be entirely noise
 * and the average is the better guess. Between the two it fades, so a walk does not
 * change character at a threshold.
 */
const SMOOTH_FROM = 0.5;
const SMOOTH_FULL = 1;

/** How much of the neighbourhood average a point takes, 0 (none) to 1 (all). */
function strengthFor(accM: number, spacingM: number): number {
  // Coincident fixes: no geometry to protect, so let the average stand.
  if (spacingM <= 0) return 1;
  const ratio = accM / spacingM;
  if (ratio <= SMOOTH_FROM) return 0;
  if (ratio >= SMOOTH_FULL) return 1;
  return (ratio - SMOOTH_FROM) / (SMOOTH_FULL - SMOOTH_FROM);
}

function weightFor(accM: number | null): number {
  const acc = Math.max(accM ?? ASSUMED_ACC_M, BEST_ACC_M);
  // Inverse variance: the standard weighting for combining measurements whose errors
  // are independent and whose magnitudes are known.
  return 1 / (acc * acc);
}

/**
 * Smooth a run of points, preserving both ends exactly.
 *
 * The endpoints are left alone on purpose: the first point is where the walker
 * started and the last is where they are now. Moving the newest vertex would make
 * the line lag behind the position puck, which reads as a bug even when the average
 * is more accurate.
 */
export function smoothTrack<T extends SmoothInput>(points: T[]): { lat: number; lng: number }[] {
  const n = points.length;
  if (n <= 2) return points.map((p) => ({ lat: p.lat, lng: p.lng }));

  const out: { lat: number; lng: number }[] = new Array(n);
  out[0] = { lat: points[0].lat, lng: points[0].lng };
  out[n - 1] = { lat: points[n - 1].lat, lng: points[n - 1].lng };

  // Where each point's stretch starts and ends. Both ends of a stretch are pinned
  // exactly, the way the ends of the whole track are.
  const stretchStart = new Array<number>(n);
  const stretchEnd = new Array<number>(n);
  let start = 0;
  for (let i = 0; i < n; i++) {
    const prev = points[i - 1];
    const here = points[i];
    if (i > 0 && prev.at !== undefined && here.at !== undefined && here.at - prev.at > GAP_BREAK_MS) {
      for (let j = start; j < i; j++) stretchEnd[j] = i - 1;
      start = i;
    }
    stretchStart[i] = start;
  }
  for (let j = start; j < n; j++) stretchEnd[j] = n - 1;

  for (let i = 1; i < n - 1; i++) {
    if (i === stretchStart[i] || i === stretchEnd[i]) {
      out[i] = { lat: points[i].lat, lng: points[i].lng };
      continue;
    }
    const here = points[i];
    const raw = { lat: here.lat, lng: here.lng };
    const accM = here.accM ?? ASSUMED_ACC_M;

    // The bend this point describes, measured against the error bar on it.
    const spacingM =
      (haversineM(points[i - 1].lat, points[i - 1].lng, here.lat, here.lng) +
        haversineM(here.lat, here.lng, points[i + 1].lat, points[i + 1].lng)) /
      2;
    const strength = strengthFor(accM, spacingM);
    if (strength === 0) {
      out[i] = raw;
      continue;
    }

    const from = Math.max(stretchStart[i], i - WINDOW);
    const to = Math.min(stretchEnd[i], i + WINDOW);

    let wSum = 0;
    let latSum = 0;
    let lngSum = 0;
    for (let j = from; j <= to; j++) {
      const w = weightFor(points[j].accM);
      wSum += w;
      latSum += points[j].lat * w;
      lngSum += points[j].lng * w;
    }
    if (wSum <= 0) {
      out[i] = raw;
      continue;
    }

    const moved = {
      lat: raw.lat + (latSum / wSum - raw.lat) * strength,
      lng: raw.lng + (lngSum / wSum - raw.lng) * strength,
    };

    // Never outside the circle the receiver drew around itself.
    const shiftM = haversineM(raw.lat, raw.lng, moved.lat, moved.lng);
    out[i] =
      shiftM <= accM
        ? moved
        : {
            lat: raw.lat + (moved.lat - raw.lat) * (accM / shiftM),
            lng: raw.lng + (moved.lng - raw.lng) * (accM / shiftM),
          };
  }

  return out;
}
