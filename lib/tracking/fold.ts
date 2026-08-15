/**
 * The batch fold: fixes in, points and updated running totals out.
 *
 * Split out of `db.ts` deliberately. This is where every number the user reads is
 * decided — distance, ascent, moving time — and keeping it free of SQLite means the
 * arithmetic can be tested on a laptop with 20,000 synthetic points instead of by
 * walking up a mountain and hoping. A regression here is a wrong distance on a
 * finished hike, which is not something to find out in the field.
 *
 * Pure: no I/O, no clock, no randomness. Same input, same output, always.
 */
import { ALT_SMOOTH_N } from './constants';
import { classify, type AnchorPoint, type RawFix } from './filter';
import { accumulateAscent, smoothAltitude, type AscentState } from './stats';

/** A point ready to insert. Mirrors the table, minus the session id. */
export interface NewPoint {
  seq: number;
  at: number;
  lat: number;
  lng: number;
  alt_m: number | null;
  acc_m: number | null;
  speed_ms: number | null;
  moving: number;
  valid: number;
}

/**
 * Everything the fold needs to continue where the last batch stopped.
 *
 * Reconstructed from the session row plus a bounded read of recent altitudes, so no
 * state lives in memory between batches — which is required, because the background
 * task may be a fresh JS context every time it fires.
 */
export interface FoldState {
  startedAt: number;
  anchor: AnchorPoint | null;
  ascent: AscentState;
  /** Raw altitudes for the median window, oldest first, at most ALT_SMOOTH_N. */
  altWindow: number[];
  distanceM: number;
  movingMs: number;
  pointCount: number;
  nextSeq: number;
}

export interface FoldOutput {
  state: FoldState;
  points: NewPoint[];
  dropped: number;
}

export function foldBatch(state: FoldState, fixes: RawFix[]): FoldOutput {
  let { anchor, ascent, distanceM, movingMs, pointCount, nextSeq } = state;
  const altWindow = [...state.altWindow];
  const points: NewPoint[] = [];
  let dropped = 0;

  for (const fix of fixes) {
    const verdict = classify(fix, anchor, state.startedAt);
    if (!verdict.keep) {
      dropped += 1;
      continue;
    }

    // Distance and moving time are measured only across trustworthy pairs. A
    // degraded point still lands in the table and still draws — the gap in the line
    // is honest — but a multipath jump must not be added to the number on screen.
    if (verdict.valid && anchor !== null) {
      distanceM += verdict.movedM;
      if (verdict.moving) movingMs += fix.at - anchor.at;
    }

    if (fix.altM !== null && Number.isFinite(fix.altM)) {
      altWindow.push(fix.altM);
      if (altWindow.length > ALT_SMOOTH_N) altWindow.shift();
      if (verdict.valid) ascent = accumulateAscent(ascent, smoothAltitude(altWindow));
    }

    points.push({
      seq: nextSeq++,
      at: fix.at,
      lat: fix.lat,
      lng: fix.lng,
      alt_m: fix.altM,
      acc_m: fix.accM,
      speed_ms: fix.speedMs,
      moving: verdict.moving ? 1 : 0,
      valid: verdict.valid ? 1 : 0,
    });

    anchor = { at: fix.at, lat: fix.lat, lng: fix.lng };
    pointCount += 1;
  }

  return {
    state: {
      startedAt: state.startedAt,
      anchor,
      ascent,
      altWindow,
      distanceM,
      movingMs,
      pointCount,
      nextSeq,
    },
    points,
    dropped,
  };
}
