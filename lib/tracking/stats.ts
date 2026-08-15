/**
 * The arithmetic of a track. Pure functions, no I/O, no SQLite — so this is the
 * part that can be tested on a laptop rather than up a mountain.
 */
import { ALT_SMOOTH_N, ASCENT_HYST_M } from './constants';

const EARTH_R_M = 6_371_008.8; // IUGG mean radius

/**
 * Great-circle distance in metres.
 *
 * Haversine rather than a flat-earth approximation: it is a handful of trig calls
 * per point and it stays correct at the poles and across the antimeridian, where
 * equirectangular quietly does not.
 */
export function haversineM(
  aLat: number,
  aLng: number,
  bLat: number,
  bLng: number,
): number {
  const φ1 = (aLat * Math.PI) / 180;
  const φ2 = (bLat * Math.PI) / 180;
  const dφ = φ2 - φ1;
  const dλ = ((bLng - aLng) * Math.PI) / 180;

  const s =
    Math.sin(dφ / 2) ** 2 + Math.cos(φ1) * Math.cos(φ2) * Math.sin(dλ / 2) ** 2;
  return 2 * EARTH_R_M * Math.asin(Math.min(1, Math.sqrt(s)));
}

/** Median of a non-empty list. Does not mutate the input. */
export function median(values: number[]): number {
  if (values.length === 0) throw new Error('median of empty list');
  const sorted = [...values].sort((a, b) => a - b);
  const mid = sorted.length >> 1;
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

/**
 * Smoothed altitude from a rolling window of raw GNSS altitudes.
 *
 * Median, not mean: GNSS altitude error is spiky rather than gaussian, and a single
 * 40 m outlier drags a mean far enough to invent a hill. A median ignores it.
 *
 * The window is the last `ALT_SMOOTH_N` readings including the current one; a short
 * window at the start of a track is fine and simply smooths less.
 */
export function smoothAltitude(window: number[]): number {
  const recent = window.slice(-ALT_SMOOTH_N);
  return median(recent);
}

export interface AscentState {
  /** Altitude the next climb is measured against. Not the last altitude seen. */
  refM: number | null;
  /** Metres climbed so far. */
  ascentM: number;
}

/**
 * Fold one smoothed altitude into a running ascent total, with hysteresis.
 *
 * The reference moves in BOTH directions, which is the part that is easy to get
 * wrong. Only advancing it upward means a descent leaves the reference stranded at
 * the high point, and the next climb back up is counted a second time — a there-
 * and-back walk reports double its real ascent. Moving it down on a confirmed
 * descent makes the total the sum of genuine climbs.
 *
 * Changes smaller than `ASCENT_HYST_M` move nothing at all: that band is noise, and
 * summing it turns a flat walk into a few hundred metres of imaginary climb.
 */
export function accumulateAscent(state: AscentState, smoothedM: number): AscentState {
  if (state.refM === null) return { refM: smoothedM, ascentM: state.ascentM };

  const delta = smoothedM - state.refM;
  if (delta > ASCENT_HYST_M) {
    return { refM: smoothedM, ascentM: state.ascentM + delta };
  }
  if (delta < -ASCENT_HYST_M) {
    return { refM: smoothedM, ascentM: state.ascentM };
  }
  return state;
}
