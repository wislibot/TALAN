/**
 * Read a recorded session back and describe what actually happened.
 *
 * "Point count > 0" proves a write landed. It does not prove the things the field
 * test matrix in `FREEROAM_RECORDING_FLOW.md` §9 actually asks about — whether the
 * track went continuous through a screen lock, whether the OS is batching fixes the
 * way `deferredUpdates*` asked it to, or whether half the points arrived too
 * inaccurate to measure with. Those are all answerable from the rows already on
 * disk, and on a release build the database cannot be pulled off the phone, so the
 * reading has to happen in the app.
 *
 * Dev/checkpoint builds only, via the probe.
 */
import { getDb } from './db';

export interface SessionDiagnosis {
  points: number;
  /** Wall-clock from first to last fix. */
  spanMs: number;
  medianGapMs: number;
  maxGapMs: number;
  /** When the largest gap started — the screen-lock suspect. */
  maxGapAtMs: number | null;
  /**
   * Gaps beyond a minute.
   *
   * These are NOT proof the service stalled, and an earlier version of this file
   * said they were. A phone that is not moving produces no points at all — the
   * jitter gate drops every fix below 4 m from the anchor, and dropped fixes are
   * never written. A lunch stop and a killed service leave the identical hole.
   * `heartbeatAfterMaxGap` is what tells them apart.
   */
  longGaps: number;
  /**
   * True when the task delivered a batch AFTER the largest gap began — so the
   * service was alive through it and the hiker was simply still.
   *
   * Null when the session predates the heartbeat column, i.e. unknowable.
   */
  heartbeatAfterMaxGap: boolean | null;
  medianAccM: number | null;
  invalidPct: number;
  stillPct: number;
}

const LONG_GAP_MS = 60_000;

function median(sorted: number[]): number {
  if (sorted.length === 0) return 0;
  const mid = sorted.length >> 1;
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

export async function diagnoseSession(sessionId: string): Promise<SessionDiagnosis | null> {
  const db = await getDb();
  const session = await db.getFirstAsync<{ last_batch_at: number | null }>(
    `select last_batch_at from track_sessions where id = ?`,
    [sessionId],
  );
  const rows = await db.getAllAsync<{
    at: number;
    acc_m: number | null;
    moving: number;
    valid: number;
  }>(`select at, acc_m, moving, valid from track_points where session_id = ? order by seq`, [
    sessionId,
  ]);
  if (rows.length === 0) return null;

  const gaps: number[] = [];
  let maxGap = 0;
  let maxGapAt: number | null = null;
  let longGaps = 0;

  for (let i = 1; i < rows.length; i++) {
    const gap = rows[i].at - rows[i - 1].at;
    gaps.push(gap);
    if (gap > maxGap) {
      maxGap = gap;
      maxGapAt = rows[i - 1].at;
    }
    if (gap > LONG_GAP_MS) longGaps += 1;
  }

  const accs = rows.map((r) => r.acc_m).filter((a): a is number => a !== null);

  return {
    points: rows.length,
    spanMs: rows[rows.length - 1].at - rows[0].at,
    medianGapMs: median([...gaps].sort((a, b) => a - b)),
    maxGapMs: maxGap,
    maxGapAtMs: maxGapAt,
    longGaps,
    heartbeatAfterMaxGap:
      session?.last_batch_at == null || maxGapAt === null
        ? null
        : session.last_batch_at > maxGapAt,
    medianAccM: accs.length ? median([...accs].sort((a, b) => a - b)) : null,
    invalidPct: (rows.filter((r) => r.valid === 0).length / rows.length) * 100,
    stillPct: (rows.filter((r) => r.moving === 0).length / rows.length) * 100,
  };
}

/** One-line-per-fact summary for the probe. */
export function describeDiagnosis(d: SessionDiagnosis): string[] {
  const mins = (ms: number) => (ms / 60000).toFixed(1);
  return [
    `${d.points} pts over ${mins(d.spanMs)} min`,
    `gap median ${(d.medianGapMs / 1000).toFixed(0)}s · max ${(d.maxGapMs / 1000).toFixed(0)}s` +
      (d.maxGapAtMs ? ` at ${new Date(d.maxGapAtMs).toLocaleTimeString()}` : ''),
    d.longGaps === 0
      ? 'no gap over 60s — continuous'
      : d.heartbeatAfterMaxGap === true
        ? `${d.longGaps} gap(s) over 60s — service stayed alive, so you were still`
        : d.heartbeatAfterMaxGap === false
          ? `${d.longGaps} gap(s) over 60s — no batch after the gap, service stalled`
          : `${d.longGaps} gap(s) over 60s — cause unknown (still vs stalled)`,
    `accuracy median ${d.medianAccM === null ? '?' : `${d.medianAccM.toFixed(0)}m`} · ` +
      `${d.invalidPct.toFixed(0)}% unusable · ${d.stillPct.toFixed(0)}% standing still`,
  ];
}
