/**
 * Track storage. Real tables, one row per point.
 *
 * NOT `expo-sqlite/kv-store`. `state/TripContext.tsx` re-serialises its whole array
 * to a single JSON string on every change, which is right for a log capped at 200
 * entries and quadratic for a track. At 1 Hz a six-hour hike is ~21,600 points, and
 * rewriting a growing blob once per second makes the app unusable somewhere in hour
 * three — on the descent, which is the worst moment it could pick.
 *
 * This module is imported from BOTH JS contexts: the React tree and the background
 * task, which share no memory. Each gets its own connection to the same file, which
 * is why WAL is not optional here — without it the UI's 1 Hz read and the task's
 * write collide and one of them fails with `database is locked`.
 */
import * as SQLite from 'expo-sqlite';

import type { Activity } from './activity';
import { ALT_SMOOTH_N } from './constants';
import type { RawFix } from './filter';
import { foldBatch, warmupFromSession, type FoldState } from './fold';
import { ADDED_COLUMNS, CREATE_SQL, EXTENT_SQL } from './schema';

const DB_NAME = 'talan-tracks.db';

export type SessionStatus = 'recording' | 'paused' | 'saved' | 'discarded';

export interface TrackSession {
  id: string;
  started_at: number;
  ended_at: number | null;
  status: SessionStatus;
  reference_track_id: string | null;
  name: string | null;
  point_count: number;
  distance_m: number;
  ascent_m: number;
  moving_ms: number;
  last_lat: number | null;
  last_lng: number | null;
  last_alt_m: number | null;
  last_at: number | null;
  /** The held baseline for weak-signal stretches. Null before the first point. */
  measure_lat: number | null;
  measure_lng: number | null;
  measure_at: number | null;
  measure_acc_m: number | null;
  /**
   * When the task last delivered a batch, whether or not anything survived the gate.
   *
   * Without this, a resting hiker and a killed service look identical on disk: the
   * jitter gate drops every fix from a phone that is not moving, and dropped points
   * are never written. A 40-minute lunch stop and a 40-minute crash both read as a
   * 40-minute hole. This is the only thing that separates them.
   */
  last_batch_at: number | null;
  /**
   * When the location service last started for this session — a fresh start, a resume, or
   * a crash recovery. GNSS warm-up is measured from here rather than from `started_at`,
   * because every one of those starts a cold lock. Null on rows that predate the column.
   */
  service_started_at: number | null;
  /**
   * What the walker said this was, or null for every track recorded before the picker
   * existed — and for anyone who never touched it. Read by exactly one stat cell.
   */
  activity: Activity | null;
}

export interface TrackPoint {
  session_id: string;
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

let dbPromise: Promise<SQLite.SQLiteDatabase> | null = null;

/**
 * The connection for whichever context asked. Memoised per context, so the task and
 * the UI each open once rather than per call.
 */
export function getDb(): Promise<SQLite.SQLiteDatabase> {
  if (!dbPromise) {
    dbPromise = (async () => {
      const db = await SQLite.openDatabaseAsync(DB_NAME);
      // WAL lets the UI read while the task writes. foreign_keys is off by default
      // in SQLite, and without it the ON DELETE CASCADE below is decorative.
      await db.execAsync('PRAGMA journal_mode = WAL;');
      await db.execAsync('PRAGMA foreign_keys = ON;');
      await migrate(db);
      return db;
    })();
    // A failed open must not be memoised. In the background task that would turn one bad
    // moment into every remaining batch of the recording failing, with nothing on screen.
    dbPromise.catch(() => {
      dbPromise = null;
    });
  }
  return dbPromise;
}

async function migrate(db: SQLite.SQLiteDatabase): Promise<void> {
  await db.execAsync(CREATE_SQL);

  // Applied only where absent — see ADDED_COLUMNS for why a create-table alone is
  // not enough once a database exists on someone's phone.
  const cols = await db.getAllAsync<{ name: string }>(`pragma table_info(track_sessions)`);
  const present = new Set(cols.map((c) => c.name));
  for (const add of ADDED_COLUMNS) {
    if (add.table === 'track_sessions' && !present.has(add.column)) {
      try {
        await db.execAsync(add.ddl);
      } catch (e) {
        // The UI and the background task each open their own connection and each migrate,
        // so both can see the column missing and both add it. The loser's "duplicate column
        // name" means the column is there, which is all this loop exists to ensure.
        if (!String(e).includes('duplicate column')) throw e;
      }
    }
  }
}

export async function createSession(
  id: string,
  startedAt: number,
  referenceTrackId: string | null = null,
  activity: Activity | null = null,
): Promise<void> {
  const db = await getDb();
  await db.runAsync(
    `insert into track_sessions (id, started_at, status, reference_track_id, activity)
     values (?, ?, 'recording', ?, ?)`,
    [id, startedAt, referenceTrackId, activity],
  );
}

/**
 * Record that the location service is being started for this session.
 *
 * Called immediately BEFORE `startLocationUpdatesAsync`, never after: the task reads this
 * per batch, and a first batch processed ahead of the write would measure warm-up from the
 * previous start and let the cold fixes through.
 */
export async function markServiceStarted(sessionId: string, at: number): Promise<void> {
  const db = await getDb();
  await db.runAsync(`update track_sessions set service_started_at = ? where id = ?`, [
    at,
    sessionId,
  ]);
}

/** The session a crash left behind. `status` surviving a launch IS the recovery signal. */
export async function getOpenSession(): Promise<TrackSession | null> {
  const db = await getDb();
  return db.getFirstAsync<TrackSession>(
    `select * from track_sessions
      where status in ('recording','paused')
      order by started_at desc
      limit 1`,
  );
}

/** Most recent session of any status — what the probe shows after a walk. */
export async function getLatestSession(): Promise<TrackSession | null> {
  const db = await getDb();
  return db.getFirstAsync<TrackSession>(
    `select * from track_sessions
      where status != 'discarded'
      order by started_at desc limit 1`,
  );
}

/**
 * Every finished track, newest first.
 *
 * The query the app was missing. Recordings were being written correctly and read by
 * nothing: `getOpenSession` and `getLatestSession` are both singular, and the only
 * caller of the latter was the dev probe, so a saved track was reachable from nowhere
 * in a release build.
 *
 * Discarded sessions are excluded — the user said to throw those away.
 */
export async function getSavedSessions(limit = 200): Promise<TrackSession[]> {
  const db = await getDb();
  return db.getAllAsync<TrackSession>(
    `select * from track_sessions
      where status = 'saved'
      order by started_at desc
      limit ?`,
    [limit],
  );
}

/** `[west, south, east, north]`, in degrees. */
export interface TrackBounds {
  west: number;
  south: number;
  east: number;
  north: number;
}

export interface TrackExtent {
  /** Null when the session has no trustworthy point to frame — a 15-second start. */
  bounds: TrackBounds | null;
  pointCount: number;
  /** Points kept but flagged — the dashed stretches. */
  invalidCount: number;
}

/**
 * Everything a summary screen needs about a track's shape, in one table scan.
 *
 * Computed by SQLite rather than by loading the points: a six-hour hike is ~21,600
 * rows, and framing a camera needs four numbers, not 21,600 objects crossing the
 * bridge.
 *
 * The bounds ignore flagged points on purpose. One multipath fix across the ridge
 * would otherwise widen the box by a kilometre and zoom the real track down to a
 * squiggle — the summary would be framed around the worst measurement in it.
 */
/**
 * Share of a track's fixes the filter threw away, as a whole percent.
 *
 * Lives here rather than in either screen because two surfaces now show it — the summary
 * after the walk and the record sheet during it — and a safety app that reports 3% in one
 * place and 4% in the other has lied about its own GPS quality.
 */
export function degradedPct(extent: TrackExtent): number {
  return extent.pointCount > 0 ? Math.round((extent.invalidCount / extent.pointCount) * 100) : 0;
}

export async function getSessionExtent(sessionId: string): Promise<TrackExtent> {
  const db = await getDb();
  const row = await db.getFirstAsync<{
    west: number | null;
    south: number | null;
    east: number | null;
    north: number | null;
    total: number;
    invalid: number;
  }>(
    EXTENT_SQL,
    [sessionId],
  );

  const framable =
    row != null && row.west != null && row.south != null && row.east != null && row.north != null;

  return {
    bounds: framable
      ? { west: row!.west!, south: row!.south!, east: row!.east!, north: row!.north! }
      : null,
    pointCount: row?.total ?? 0,
    invalidCount: row?.invalid ?? 0,
  };
}

/**
 * How many samples an elevation profile is drawn from.
 *
 * The chart is a few hundred pixels wide, so more points than this cannot be seen and
 * would only cost rows to read. Sampling happens in SQL rather than by pulling every row
 * and throwing most away — a six-hour walk is ~21,600 points and this screen has no
 * reason to touch them all.
 */
const PROFILE_SAMPLES = 120;

export interface TrackProfile {
  /** Heights normalised 0..1 across the session's own range, start to end. */
  samples: number[];
  minM: number;
  maxM: number;
}

/**
 * Altitude across the track, ready to draw.
 *
 * Only `valid` points contribute, for the same reason they are the only ones counted in
 * distance: a multipath fix that jumps across a ridge takes its altitude with it, and one
 * bad sample would set the range for the whole chart.
 *
 * Returns null when there is nothing to draw — fewer than two heights, or a session whose
 * device reported no altitude at all. A flat line is a claim about the ground; absence is
 * the honest rendering of "not measured".
 */
export async function getSessionProfile(sessionId: string): Promise<TrackProfile | null> {
  const db = await getDb();
  const rows = await db.getAllAsync<{ alt_m: number }>(
    `select alt_m from track_points
      where session_id = ? and valid = 1 and alt_m is not null
        and seq % max(1, (
          select count(*) / ? from track_points
            where session_id = ? and valid = 1 and alt_m is not null
        )) = 0
      order by seq`,
    [sessionId, PROFILE_SAMPLES, sessionId],
  );
  if (rows.length < 2) return null;

  const heights = rows.map((r) => r.alt_m);
  const minM = Math.min(...heights);
  const maxM = Math.max(...heights);
  const span = maxM - minM;

  return {
    // A dead-flat walk has span 0, and dividing by it would be NaN across the board. Half
    // height draws the flat line it actually was rather than a chart full of holes.
    samples: heights.map((h) => (span > 0 ? (h - minM) / span : 0.5)),
    minM,
    maxM,
  };
}

/** Lifetime or year-to-date — the same four numbers either way. */
export interface TrackTotalGroup {
  distanceM: number;
  movingMs: number;
  ascentM: number;
  count: number;
}

export interface TrackTotals {
  lifetime: TrackTotalGroup;
  /** The current calendar year in the device's own local time — see `getTrackTotals`. */
  year: TrackTotalGroup;
  records: {
    longestDistanceM: number;
    biggestAscentM: number;
    /**
     * First fix to last fix — not moving time, and deliberately not `ended_at`.
     *
     * `finishSession` stamps `ended_at` with `Date.now()` at the moment somebody taps
     * Finish, which for a session recovered after a crash is whenever they next opened
     * the app. A three-hour walk saved the following morning would post a fourteen-hour
     * personal best. `last_at` is the last fix the recorder accepted, which is the last
     * moment anyone was demonstrably out there.
     */
    longestDurationMs: number;
  };
  /**
   * Metres walked per calendar month of the current year, index 0 = January.
   *
   * ALWAYS length 12, zeros included. It feeds a sparkline, and a sparse array would
   * make the x-axis mean one thing in January and another in December — the same
   * twelve slots every month of the year is the only way the shape is readable.
   */
  monthly: number[];
}

/** Column shape the lifetime and year aggregates share. */
interface TotalsRow {
  distance_m: number;
  moving_ms: number;
  ascent_m: number;
  session_count: number;
}

/**
 * The four aggregates both total groups need.
 *
 * One string, used twice, because a lifetime figure and a year figure that were
 * summed by two slightly different expressions is a bug nobody would ever look for.
 */
const TOTALS_SELECT = `coalesce(sum(distance_m), 0) as distance_m,
            coalesce(sum(moving_ms), 0)  as moving_ms,
            coalesce(sum(ascent_m), 0)   as ascent_m,
            count(*)                     as session_count`;

/** `getFirstAsync` is typed nullable, but an aggregate over zero rows still returns a row. */
function toGroup(row: TotalsRow | null): TrackTotalGroup {
  return {
    distanceM: row?.distance_m ?? 0,
    movingMs: row?.moving_ms ?? 0,
    ascentM: row?.ascent_m ?? 0,
    count: row?.session_count ?? 0,
  };
}

/**
 * Everything the profile screen shows about a walking life: totals, records, a year.
 *
 * Aggregated by SQLite, not by reducing sessions in JS. The screen wants eleven numbers
 * and twelve buckets; reading every saved session across the bridge to produce them
 * costs a list that only ever grows, and it grows for the user who walks the most —
 * exactly the person this screen exists for. `getSessionProfile` samples in SQL for the
 * same reason.
 *
 * Only `status = 'saved'` counts. A discarded track was thrown away on purpose, and a
 * recording or paused one has not finished happening — neither is part of anyone's
 * record. A lifetime total that quietly includes the walk you are still on is a number
 * the user cannot reconcile with anything.
 *
 * SUM over zero rows is NULL in SQLite, not 0, so a fresh install would render blanks
 * where it owes the user zeros. Every sum and max is coalesced here rather than at each
 * call site, because one forgotten `?? 0` in the UI shows an empty stat card.
 */
export async function getTrackTotals(): Promise<TrackTotals> {
  const db = await getDb();

  // Year bounds come from JS Date arithmetic rather than SQLite's date functions.
  // `started_at` is epoch MILLIseconds, so every SQLite route would have to divide it,
  // declare it 'unixepoch', then convert to 'localtime' — three chances to file a
  // 1 January hike under the previous year on a device that is not on UTC, which here
  // is every device: Taiwan is UTC+8.
  const year = new Date().getFullYear();
  const yearStart = new Date(year, 0, 1).getTime();
  const yearEnd = new Date(year + 1, 0, 1).getTime();

  const lifetime = await db.getFirstAsync<
    TotalsRow & {
      longest_distance_m: number;
      biggest_ascent_m: number;
      longest_duration_ms: number;
    }
  >(
    // Records ride along with the lifetime sums: same rows, same scan, one round trip.
    //
    // `last_at` first, `ended_at` only as a fallback. `ended_at` is stamped when the
    // user taps Finish, so a session recovered after a crash carries every hour the app
    // spent closed — a three-hour walk saved the next morning would take the record at
    // fourteen. `last_at` is the last fix the recorder accepted and cannot outrun the
    // walk. The fallback covers a session that produced no usable fix at all.
    //
    // The `> started_at` comparisons guard two cases at once: an unfinished or fixless
    // session, where comparing against NULL is not true so the CASE yields NULL and MAX
    // skips the row; and a clock that jumped backwards mid-hike, which would otherwise
    // post a negative duration as somebody's personal best.
    `select ${TOTALS_SELECT},
            coalesce(max(distance_m), 0) as longest_distance_m,
            coalesce(max(ascent_m), 0)   as biggest_ascent_m,
            coalesce(max(case when last_at  > started_at then last_at  - started_at
                              when ended_at > started_at then ended_at - started_at end), 0)
              as longest_duration_ms
       from track_sessions
      where status = 'saved'`,
  );

  const ytd = await db.getFirstAsync<TotalsRow>(
    `select ${TOTALS_SELECT}
       from track_sessions
      where status = 'saved' and started_at >= ? and started_at < ?`,
    [yearStart, yearEnd],
  );

  // Month edges from the same clock as the year window above — bucket boundaries and
  // the year filter cannot disagree if they were computed by the same arithmetic. Rows
  // are already inside the year, so eleven boundaries separate twelve months and
  // anything past the last one is December.
  const monthStarts = Array.from({ length: 12 }, (_, m) => new Date(year, m, 1).getTime());
  const buckets = monthStarts
    .slice(1)
    .map((_, i) => `when started_at < ? then ${i}`)
    .join('\n                 ');

  const months = await db.getAllAsync<{ month: number; distance_m: number }>(
    `select case ${buckets} else 11 end as month,
            coalesce(sum(distance_m), 0) as distance_m
       from track_sessions
      where status = 'saved' and started_at >= ? and started_at < ?
      group by month`,
    [...monthStarts.slice(1), yearStart, yearEnd],
  );

  // A month with nothing recorded produces no group at all, which is why the array is
  // filled with zeros first and the rows are scattered into it rather than collected.
  const monthly = new Array<number>(12).fill(0);
  for (const m of months) monthly[m.month] = m.distance_m;

  return {
    lifetime: toGroup(lifetime),
    year: toGroup(ytd),
    records: {
      longestDistanceM: lifetime?.longest_distance_m ?? 0,
      biggestAscentM: lifetime?.biggest_ascent_m ?? 0,
      longestDurationMs: lifetime?.longest_duration_ms ?? 0,
    },
    monthly,
  };
}

/**
 * Give a track a name, or clear it back to unnamed.
 *
 * Separate from `finishSession` because naming does not have to happen at the moment of
 * saving. The build brief put it in the summary step, but a name you think of a day later
 * is worth as much as one you type while still catching your breath — and every track
 * saved before this existed is unnamed and deserves the same chance.
 *
 * An empty string clears rather than storing "", so `name || date` in the UI keeps
 * working and there is one representation of "no name" instead of two.
 */
export async function renameSession(sessionId: string, name: string): Promise<void> {
  const db = await getDb();
  const trimmed = name.trim();
  await db.runAsync(`update track_sessions set name = ? where id = ?`, [
    trimmed.length > 0 ? trimmed : null,
    sessionId,
  ]);
}

/** Remove one track and, by cascade, its points. */
export async function deleteSession(sessionId: string): Promise<void> {
  const db = await getDb();
  // The cascade only fires because `PRAGMA foreign_keys = ON` is set in getDb().
  await db.runAsync(`delete from track_sessions where id = ?`, [sessionId]);
}

export async function getSessionStats(sessionId: string): Promise<TrackSession | null> {
  const db = await getDb();
  return db.getFirstAsync<TrackSession>(`select * from track_sessions where id = ?`, [sessionId]);
}

/** Points after `afterSeq`, for feeding the live line without re-reading the track. */
export async function getPointsSince(
  sessionId: string,
  afterSeq: number,
): Promise<TrackPoint[]> {
  const db = await getDb();
  return db.getAllAsync<TrackPoint>(
    `select * from track_points where session_id = ? and seq > ? order by seq`,
    [sessionId, afterSeq],
  );
}

export async function finishSession(
  sessionId: string,
  status: Extract<SessionStatus, 'saved' | 'discarded'>,
  name: string | null = null,
): Promise<void> {
  const db = await getDb();
  // Stats are already on the row — there is nothing to compute at the end, which is
  // the whole point of accumulating incrementally.
  await db.runAsync(
    `update track_sessions set status = ?, ended_at = ?, name = coalesce(?, name) where id = ?`,
    [status, Date.now(), name, sessionId],
  );
}

export async function setSessionStatus(
  sessionId: string,
  status: SessionStatus,
): Promise<void> {
  const db = await getDb();
  await db.runAsync(`update track_sessions set status = ? where id = ?`, [status, sessionId]);
}

export interface AppendResult {
  accepted: number;
  dropped: number;
  distanceAddedM: number;
  ascentAddedM: number;
}

/**
 * Write a batch of fixes and fold them into the session's running totals.
 *
 * Called from the background task with `data.locations`, which is an ARRAY — the OS
 * coalesces fixes once `deferredUpdates*` is set, and code written for a single
 * object silently drops most of a track while appearing to work.
 *
 * Cost per point is one INSERT. Everything else is per BATCH: one read of the
 * session row, one bounded read of the altitude tail, one compiled statement, one
 * UPDATE. Nothing here scans the points table, so hour six costs what minute one did.
 */
export async function appendPoints(sessionId: string, fixes: RawFix[]): Promise<AppendResult> {
  const empty: AppendResult = { accepted: 0, dropped: 0, distanceAddedM: 0, ascentAddedM: 0 };
  if (fixes.length === 0) return empty;

  const db = await getDb();
  let result = empty;

  const stmt = await db.prepareAsync(
    `insert into track_points
       (session_id, seq, at, lat, lng, alt_m, acc_m, speed_ms, moving, valid)
     values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  );

  try {
    // EVERYTHING is inside the transaction, reads included. Reading `max(seq)` and
    // the session row outside it is a read-modify-write race: two writers can pick
    // the same seq (one batch then dies on the primary key) or both add to the same
    // `point_count` (one increment silently lost). That is not hypothetical — it
    // showed up on a phone as a session row claiming 18,600 points over a table
    // holding 18,588. Production has a single writer today, but "today" is not a
    // guarantee worth betting a recorded hike on.
    await db.withTransactionAsync(async () => {
      const session = await db.getFirstAsync<TrackSession>(
        `select * from track_sessions where id = ?`,
        [sessionId],
      );
      if (!session) return;

      const seqRow = await db.getFirstAsync<{ max_seq: number | null }>(
        `select max(seq) as max_seq from track_points where session_id = ?`,
        [sessionId],
      );

      // The smoothing window has to survive across batches, and the schema keeps
      // only the ascent REFERENCE on the session row. Re-read the tail of raw
      // altitudes rather than adding a column: one bounded indexed read per batch.
      const tail = await db.getAllAsync<{ alt_m: number | null }>(
        `select alt_m from track_points
          where session_id = ? and alt_m is not null
          order by seq desc limit ?`,
        [sessionId, ALT_SMOOTH_N - 1],
      );

      const state: FoldState = {
        warmupFrom: warmupFromSession(session),
        anchor:
          session.last_lat !== null && session.last_lng !== null && session.last_at !== null
            ? { at: session.last_at, lat: session.last_lat, lng: session.last_lng }
            : null,
        measure:
          session.measure_lat !== null &&
          session.measure_lng !== null &&
          session.measure_at !== null
            ? {
                at: session.measure_at,
                lat: session.measure_lat,
                lng: session.measure_lng,
                accM: session.measure_acc_m,
              }
            : null,
        ascent: { refM: session.last_alt_m, ascentM: session.ascent_m },
        altWindow: tail.map((r) => r.alt_m as number).reverse(),
        distanceM: session.distance_m,
        movingMs: session.moving_ms,
        pointCount: session.point_count,
        nextSeq: (seqRow?.max_seq ?? -1) + 1,
      };

      const { state: next, points, dropped } = foldBatch(state, fixes);

      // Stamp liveness first and unconditionally. A batch where every fix was
      // dropped still proves the service is alive, and that is exactly the case
      // where nothing else would be written.
      const batchAt = fixes[fixes.length - 1]?.at ?? Date.now();
      await db.runAsync(`update track_sessions set last_batch_at = ? where id = ?`, [
        batchAt,
        sessionId,
      ]);

      if (points.length === 0) {
        result = { ...empty, dropped };
        return;
      }

      for (const p of points) {
        await stmt.executeAsync([
          sessionId,
          p.seq,
          p.at,
          p.lat,
          p.lng,
          p.alt_m,
          p.acc_m,
          p.speed_ms,
          p.moving,
          p.valid,
        ]);
      }

      const last = points[points.length - 1];
      await db.runAsync(
        `update track_sessions
            set point_count = ?, distance_m = ?, ascent_m = ?, moving_ms = ?,
                last_lat = ?, last_lng = ?, last_alt_m = ?, last_at = ?,
                measure_lat = ?, measure_lng = ?, measure_at = ?, measure_acc_m = ?
          where id = ?`,
        [
          next.pointCount,
          next.distanceM,
          next.ascent.ascentM,
          next.movingMs,
          last.lat,
          last.lng,
          next.ascent.refM,
          last.at,
          // The baseline, which is NOT `last` — it is held across every fix the receiver
          // was unsure of, and only moves when a displacement has proved itself.
          next.measure?.lat ?? null,
          next.measure?.lng ?? null,
          next.measure?.at ?? null,
          next.measure?.accM ?? null,
          sessionId,
        ],
      );

      result = {
        accepted: points.length,
        dropped,
        distanceAddedM: next.distanceM - session.distance_m,
        ascentAddedM: next.ascent.ascentM - session.ascent_m,
      };
    });
  } finally {
    await stmt.finalizeAsync();
  }

  return result;
}

/** Test seam: drops every table so a benchmark starts from nothing. */
export async function resetAllTracks(): Promise<void> {
  const db = await getDb();
  await db.execAsync('drop table if exists track_points; drop table if exists track_sessions;');
  await migrate(db);
}
