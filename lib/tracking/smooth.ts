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
 */

export interface SmoothInput {
  lat: number;
  lng: number;
  /** Reported accuracy in metres, or null when the platform gave none. */
  accM: number | null;
}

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

  for (let i = 1; i < n - 1; i++) {
    const from = Math.max(0, i - WINDOW);
    const to = Math.min(n - 1, i + WINDOW);

    let wSum = 0;
    let latSum = 0;
    let lngSum = 0;
    for (let j = from; j <= to; j++) {
      const w = weightFor(points[j].accM);
      wSum += w;
      latSum += points[j].lat * w;
      lngSum += points[j].lng * w;
    }

    out[i] = wSum > 0 ? { lat: latSum / wSum, lng: lngSum / wSum } : { lat: points[i].lat, lng: points[i].lng };
  }

  return out;
}
