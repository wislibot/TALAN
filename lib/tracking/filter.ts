/**
 * The gate and the classifier: which fixes get written, and how each is labelled.
 *
 * Pure functions. The split matters — a point is either dropped entirely (it was
 * never real) or kept with flags (it happened, we are just unsure about it). Once
 * written, a point is immutable; only the flags are derived, and flags can be
 * recomputed later if the rules improve. That is why quality is two booleans and
 * not a segment table.
 */
import {
  ACC_DEGRADED_M,
  MAX_SPEED_MS,
  MIN_MOVE_M,
  STILL_SPEED_MS,
  WARMUP_MS,
} from './constants';
import { haversineM } from './stats';

/** A fix as it arrives, flattened out of expo-location's LocationObject. */
export interface RawFix {
  at: number;
  lat: number;
  lng: number;
  altM: number | null;
  accM: number | null;
  speedMs: number | null;
}

/** The last point actually written, which the gate measures against. */
export interface AnchorPoint {
  at: number;
  lat: number;
  lng: number;
}

export type DropReason = 'nonfinite' | 'warmup' | 'jitter';

export type Verdict =
  | { keep: false; reason: DropReason }
  | {
      keep: true;
      /** 0 when standing still — the difference between elapsed and moving time. */
      moving: boolean;
      /**
       * 0 when the fix is not trustworthy enough to draw as a confident line.
       *
       * This is a statement about the FIX, and it is what the map reads. It is no longer
       * what decides whether the point counts toward distance: see `accOk` below and the
       * baseline in `fold.ts`.
       */
      valid: boolean;
      /**
       * Whether the fix's own reported accuracy is good enough to measure step by step.
       *
       * Separated from `valid` so the fold can treat a weak stretch as something to
       * measure over a longer baseline rather than something to discard — a drive with a
       * poor sky view is a real journey, not an error.
       */
      accOk: boolean;
      /**
       * Whether the step from the anchor is physically possible.
       *
       * A multipath teleport must not be measured with at ANY baseline — unlike poor
       * accuracy, a jump across a ridge is not a real displacement waiting for a longer
       * ruler.
       */
      speedOk: boolean;
      /** Metres from the anchor. 0 for the first point of a session. */
      movedM: number;
      /** m/s implied by anchor→fix, or null when there is no anchor. */
      impliedSpeedMs: number | null;
    };

/**
 * Decide the fate of one fix.
 *
 * Order is deliberate: cheap structural checks first, then warm-up, then movement.
 * The movement test is last because it is the only one that needs an anchor, and a
 * session's first point has none.
 */
export function classify(
  fix: RawFix,
  anchor: AnchorPoint | null,
  /** When the location service last started. See `warmupFromSession` in fold.ts. */
  warmupFrom: number,
): Verdict {
  if (!Number.isFinite(fix.lat) || !Number.isFinite(fix.lng)) {
    return { keep: false, reason: 'nonfinite' };
  }

  // A cold GNSS lock wanders for the first several seconds. Those fixes are real
  // readings of a position the walker was never at, and they land at the trailhead
  // where the track is most looked at — or, after a resume, at the rest stop.
  //
  // Measured from the last SERVICE start, not the session start. Pause stops the
  // service and resume restarts it, so the lock is cold again hours into a session;
  // gating on `started_at` let those first fixes through as a new anchor. A fix
  // stamped BEFORE the service started — a cached last-known position — comes out
  // negative here and is dropped with them.
  if (fix.at - warmupFrom < WARMUP_MS) {
    return { keep: false, reason: 'warmup' };
  }

  if (anchor === null) {
    // First accepted point: the anchor everything else is measured from. Nothing to
    // compare against, so it is kept and trusted on accuracy alone.
    const firstAccOk = fix.accM === null || fix.accM <= ACC_DEGRADED_M;
    return {
      keep: true,
      moving: (fix.speedMs ?? 0) >= STILL_SPEED_MS,
      valid: firstAccOk,
      accOk: firstAccOk,
      // Nothing to measure against yet, so nothing to disprove.
      speedOk: true,
      movedM: 0,
      impliedSpeedMs: null,
    };
  }

  const movedM = haversineM(anchor.lat, anchor.lng, fix.lat, fix.lng);
  if (movedM < MIN_MOVE_M) {
    // Jitter. A phone on a table drifts a few metres forever; summed, it walks
    // kilometres overnight and every one of them is a lie.
    return { keep: false, reason: 'jitter' };
  }

  const dtS = (fix.at - anchor.at) / 1000;
  const impliedSpeedMs = dtS > 0 ? movedM / dtS : null;

  // The BEST evidence of motion, not the preferred source.
  //
  // Doppler speed is genuinely better than differencing two noisy positions, so an
  // earlier version wrote `fix.speedMs ?? impliedSpeedMs ?? 0` — but on Android that
  // is a trap. `Location.getSpeed()` returns 0.0f when a fix carries no speed at all
  // (expo maps it unconditionally: LocationResults.kt `speed = location.speed`), and
  // `0 ?? x` is `0`, not `x`. So the fallback was defeated in exactly the case it
  // existed for, and `moving_ms` could never grow on such a device.
  //
  // Taking the maximum is the honest reading of two independent measurements: this
  // point already passed the MIN_MOVE_M gate, so it demonstrably moved. A false
  // "still" throws away moving time that really happened; a false "moving" costs
  // nothing but a second.
  const speedForMoving = Math.max(fix.speedMs ?? 0, impliedSpeedMs ?? 0);

  const accOk = fix.accM === null || fix.accM <= ACC_DEGRADED_M;
  // A multipath reflection in a gorge teleports the fix across the ridge. The point
  // is kept — the gap in the line is honest — but it must not be measured with.
  const speedOk = impliedSpeedMs === null || impliedSpeedMs <= MAX_SPEED_MS;

  return {
    keep: true,
    moving: speedForMoving >= STILL_SPEED_MS,
    valid: accOk && speedOk,
    accOk,
    speedOk,
    movedM,
    impliedSpeedMs,
  };
}
