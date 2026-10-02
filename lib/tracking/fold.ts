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
import { ALT_SMOOTH_N, MAX_SPEED_MS, MEASURE_ACC_K, STILL_SPEED_MS } from './constants';
import { classify, type AnchorPoint, type RawFix } from './filter';
import { accumulateAscent, haversineM, smoothAltitude, type AscentState } from './stats';

/**
 * The baseline a weak-signal stretch is measured from.
 *
 * Separate from `AnchorPoint`, which advances on every kept fix. This one is HELD while
 * the receiver is unsure of itself, so a displacement can be compared against the error
 * bars on it rather than being summed step by step inside its own noise. It carries the
 * accuracy of the fix it was taken from, because the uncertainty in a displacement
 * belongs to both of its ends.
 */
export interface MeasurePoint {
  at: number;
  lat: number;
  lng: number;
  accM: number | null;
}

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
  /**
   * When the location service last started; fixes inside the warm-up window after it are
   * dropped. Not the session start — see `warmupFromSession`.
   */
  warmupFrom: number;
  anchor: AnchorPoint | null;
  /**
   * The held baseline for weak-signal stretches. Null before the first kept point, and
   * restored from the session row between batches like the anchor — a drive is longer
   * than one batch, and a baseline that reset every 15 s would measure nothing.
   */
  measure: MeasurePoint | null;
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

/**
 * The warm-up reference for a stored session.
 *
 * Its last service start, because that is when the GNSS lock went cold: pause stops the
 * service and resume and crash recovery restart it, hours after `started_at`. Falls back
 * to the session start for a row written before `service_started_at` existed — including
 * a recording that was already open when the app updated, which then behaves exactly as
 * it did before.
 *
 * Here rather than inline in `db.ts` so `scripts/track-check.ts` can run it under node:
 * this line is the entire fix, and reading `started_at` again is the regression.
 */
export function warmupFromSession(s: { started_at: number; service_started_at: number | null }): number {
  return s.service_started_at ?? s.started_at;
}

export function foldBatch(state: FoldState, fixes: RawFix[]): FoldOutput {
  let { anchor, measure, ascent, distanceM, movingMs, pointCount, nextSeq } = state;
  const altWindow = [...state.altWindow];
  const points: NewPoint[] = [];
  let dropped = 0;

  for (const fix of fixes) {
    const verdict = classify(fix, anchor, state.warmupFrom);
    if (!verdict.keep) {
      dropped += 1;
      continue;
    }

    // Distance and moving time are measured only across trustworthy pairs. A
    // degraded point still lands in the table and still draws — the gap in the line
    // is honest — but a multipath jump must not be added to the number on screen.
    if (verdict.valid && anchor !== null) {
      // A confident fix resets the baseline, so the next weak stretch is measured from
      // here rather than from wherever the last one left it. Any displacement still
      // pending at that moment is dropped rather than credited — it never proved itself,
      // and under-reporting a few metres is the right way to be wrong about a distance
      // somebody may plan a walk out on.
      measure = { at: fix.at, lat: fix.lat, lng: fix.lng, accM: fix.accM };
      distanceM += verdict.movedM;

      // Moving time is credited per interval, and NOT on `verdict.moving`.
      //
      // `moving` takes the max of the fix's own Doppler reading and the implied speed, because
      // Android reports a structural 0.0 for a fix that carries no speed — see filter.ts. That is
      // right for labelling the point, and wrong for paying out the interval behind it: standing
      // at a light, every fix is dropped by the jitter gate WITHOUT advancing the anchor, so the
      // one fix that finally moves arrives with a healthy Doppler reading and a 40-second gap
      // behind it. Taking the max credited all forty seconds as walking.
      //
      // So the two readings answer different questions. Implied speed is distance over the WHOLE
      // interval: when it clears the threshold the stretch was, on average, motion, and all of it
      // is credited — including a screen-lock gap somebody walked straight through. When it does
      // not but the fix's own Doppler does, the walker is moving NOW after mostly not moving, and
      // the honest credit is the time it takes to cover this interval's distance at the speed the
      // fix reports: a rest then 4 m at 1.4 m/s buys 3 s, not the rest.
      //
      // Either way the credited time is the one the interval's distance was covered in, which
      // is the property a pace tile needs. An earlier version capped the interval at 30 s instead;
      // that clipped the time and kept the distance, so a ten-minute lock walked through came out
      // as 500 m in 30 s — an impossible pace on a headline number.
      const dtMs = fix.at - anchor.at;
      // Clamped so a one-off Doppler spike cannot shrink the credit to nothing.
      const doppler = Math.min(fix.speedMs ?? 0, MAX_SPEED_MS);
      if ((verdict.impliedSpeedMs ?? 0) >= STILL_SPEED_MS) movingMs += dtMs;
      else if (doppler >= STILL_SPEED_MS) {
        // `min` for a zero-length interval, where implied speed is null rather than large.
        movingMs += Math.min(dtMs, Math.round((verdict.movedM / doppler) * 1000));
      }
    } else if (measure !== null && verdict.speedOk && !verdict.accOk) {
      // A weak signal, measured over a longer ruler instead of thrown away.
      //
      // `accOk` failing does not mean the walker did not move — a phone inside a car
      // reports 50-100 m because it cannot see the sky, and the drive is real. What it
      // means is that any ONE step is smaller than its own error bar and summing those
      // steps would sum the noise with them. So the displacement is taken from a HELD
      // baseline, and credited only once it is unambiguous.
      //
      // Note `speedOk` is still required. Poor accuracy is a real displacement waiting
      // for a longer ruler; a multipath teleport across a ridge is not, and no baseline
      // makes it one.
      const dispM = haversineM(measure.lat, measure.lng, fix.lat, fix.lng);
      // The worse of the two ends, because the uncertainty in a displacement belongs to
      // both. A null on the baseline simply does not raise the bar — the current fix is
      // non-null here, or `accOk` would have passed.
      const refAccM = Math.max(measure.accM ?? 0, fix.accM ?? 0);
      const dtMs = fix.at - measure.at;

      // Displacement alone is not enough. A bias that creeps 150 m over ten minutes
      // clears any distance threshold eventually, and it is still not a journey; what
      // separates it from a car is that the car covered the same ground in seconds.
      const baselineSpeedMs = dtMs > 0 ? (dispM / dtMs) * 1000 : 0;
      if (dispM >= MEASURE_ACC_K * refAccM && baselineSpeedMs >= STILL_SPEED_MS) {
        distanceM += dispM;
        // The whole span, because every fix inside it was credited nothing.
        movingMs += dtMs;
        measure = { at: fix.at, lat: fix.lat, lng: fix.lng, accM: fix.accM };
      }
    }

    // The first point kept in a session is where both rulers start.
    if (measure === null) {
      measure = { at: fix.at, lat: fix.lat, lng: fix.lng, accM: fix.accM };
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
      warmupFrom: state.warmupFrom,
      anchor,
      measure,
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
