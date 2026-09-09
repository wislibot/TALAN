/**
 * CHECKPOINT 1 — the arithmetic of a track, against 20,000 synthetic points.
 *
 * Runs in plain Node, on purpose. Every number a hiker reads at the end of a walk is
 * decided by `fold.ts`, and a regression there is a wrong distance on a finished
 * trip — not something to discover in the field. The pure core (constants → stats →
 * filter → fold) has no imports outside itself precisely so this can exist.
 *
 * The insert-rate check uses `node:sqlite` with the SAME schema and the SAME insert
 * statement as `db.ts`. That validates the schema, the index and the transaction
 * shape — it does NOT measure expo-sqlite on a phone, which is what the on-device
 * benchmark in the dev probe is for. Two different questions.
 *
 *   npm run track:check
 */
import { DatabaseSync } from 'node:sqlite';

import { ASCENT_HYST_M, MIN_MOVE_M, WARMUP_MS } from '../lib/tracking/constants';
import type { RawFix } from '../lib/tracking/filter';
import { foldBatch, type FoldState } from '../lib/tracking/fold';
import {
  DEFAULT_TRIM_M,
  MAX_ROUTE_POINTS,
  prepareRoute,
  simplify,
  simplifyToBudget,
  trimEnds,
  type Coord,
} from '../lib/tracking/simplify';
import {
  CASING_W,
  CORE_W,
  HALO_W,
  LINE_STYLES,
} from '../lib/share/lineStyle';
import {
  STICKER_BRAND_Y,
  STICKER_H,
  STICKER_LABEL_SIZE,
  STICKER_ROUTE_TOP,
  STICKER_STAT_LABEL_Y,
  STICKER_STAT_VALUE_Y,
  STICKER_W,
  TEXT_CASING,
  TEXT_CASING_W,
} from '../lib/share/stickerLayout';
import { boundsOfCoords, projectTrack } from '../lib/tracking/project';
import { smoothTrack } from '../lib/tracking/smooth';
import { ADDED_COLUMNS, CREATE_SQL, EXTENT_SQL } from '../lib/tracking/schema';
import { haversineM } from '../lib/tracking/stats';

const START = 1_700_000_000_000;
/** Yushan-ish, so latitudes are realistic for the app's actual users. */
const LAT0 = 23.47;
const LNG0 = 120.957;

let failures = 0;

function check(name: string, pass: boolean, detail: string) {
  const mark = pass ? 'PASS' : 'FAIL';
  if (!pass) failures += 1;
  console.log(`  [${mark}] ${name}\n         ${detail}`);
}

function freshState(startedAt = START): FoldState {
  return {
    startedAt,
    anchor: null,
    ascent: { refM: null, ascentM: 0 },
    altWindow: [],
    distanceM: 0,
    movingMs: 0,
    pointCount: 0,
    nextSeq: 0,
  };
}

/** Metres of latitude in degrees, near enough at this scale. */
const M_PER_DEG_LAT = 111_320;

function fix(
  i: number,
  opts: { northM?: number; altM?: number | null; accM?: number; speedMs?: number; dtMs?: number } = {},
): RawFix {
  const dt = opts.dtMs ?? 3_000;
  return {
    // Past the warm-up window, or everything is dropped before it is measured.
    at: START + WARMUP_MS + 1_000 + i * dt,
    lat: LAT0 + (opts.northM ?? 0) / M_PER_DEG_LAT,
    lng: LNG0,
    altM: opts.altM === undefined ? 1000 : opts.altM,
    accM: opts.accM ?? 8,
    speedMs: opts.speedMs ?? 3,
  };
}

console.log('\n=== CHECKPOINT 1 — track arithmetic ===\n');

// ---------------------------------------------------------------- correctness
console.log('Correctness');

// (b) A phone sitting on a table must not walk anywhere overnight.
{
  const fixes = Array.from({ length: 2_000 }, (_, i) => fix(i, { northM: 0 }));
  const out = foldBatch(freshState(), fixes);
  check(
    'stationary phone adds no distance',
    out.state.distanceM === 0,
    `${fixes.length} identical fixes over ${((fixes.length * 3) / 60).toFixed(0)} min → ` +
      `${out.state.distanceM.toFixed(3)} m, ${out.points.length} kept, ${out.dropped} dropped as jitter`,
  );
}

// Bounded GNSS drift is jitter. Note the invariant this pins down: the anchor is
// the last ACCEPTED point, not the last fix, so drift that never gets 4 m from the
// anchor is discarded forever — while genuine slow movement still accumulates,
// because its displacement from the anchor keeps growing. The next case guards the
// other half of that, and dropping it would silently delete slow hikers.
{
  let x = 0;
  const fixes = Array.from({ length: 500 }, (_, i) => {
    // Deterministic wander inside +/-1.5 m, i.e. never MIN_MOVE_M from the anchor.
    x = Math.sin(i * 2.399963) * 1.5;
    return fix(i, { northM: x });
  });
  const out = foldBatch(freshState(), fixes);
  check(
    'bounded drift is dropped, not accumulated',
    out.state.distanceM === 0 && out.points.length === 1,
    `+/-1.5 m wander over ${fixes.length} fixes -> ${out.points.length} kept, ` +
      `${out.dropped} dropped, ${out.state.distanceM.toFixed(3)} m`,
  );
}

// The other half: steady slow progress must survive the jitter gate.
{
  const STEP_M = MIN_MOVE_M - 1.5;
  const fixes = Array.from({ length: 500 }, (_, i) => fix(i, { northM: i * STEP_M }));
  const out = foldBatch(freshState(), fixes);
  const truth = (fixes.length - 1) * STEP_M;
  check(
    'steady slow movement is still recorded',
    out.state.distanceM > truth * 0.9,
    `${STEP_M} m per fix over ${fixes.length} fixes -> ${out.state.distanceM.toFixed(0)} m ` +
      `of a real ${truth.toFixed(0)} m, ${out.points.length} points kept`,
  );
}

// (c) A known climb must produce a known ascent.
{
  const STEPS = 40;
  const RISE_M = 5;
  const fixes = Array.from({ length: STEPS + 1 }, (_, i) =>
    fix(i, { northM: i * 10, altM: 1000 + i * RISE_M }),
  );
  const out = foldBatch(freshState(), fixes);
  const truth = STEPS * RISE_M;
  const err = Math.abs(out.state.ascent.ascentM - truth);
  check(
    'known climb reports the known ascent',
    err <= 20,
    `truth ${truth} m → measured ${out.state.ascent.ascentM.toFixed(1)} m (err ${err.toFixed(1)} m, ` +
      `median-smoothing lag at the ends accounts for it)`,
  );
}

// The hysteresis reference must move DOWN on a descent, or a there-and-back walk
// counts its one climb twice.
{
  const up = Array.from({ length: 21 }, (_, i) => fix(i, { northM: i * 10, altM: 1000 + i * 5 }));
  const down = Array.from({ length: 21 }, (_, i) =>
    fix(21 + i, { northM: 210 + i * 10, altM: 1100 - i * 5 }),
  );
  const out = foldBatch(freshState(), [...up, ...down]);
  check(
    'there-and-back does not double-count the climb',
    out.state.ascent.ascentM < 130,
    `up 100 m then down 100 m → ${out.state.ascent.ascentM.toFixed(1)} m ascent ` +
      `(a stranded reference would report ~200)`,
  );
}

// Altitude noise inside the hysteresis band is not a hill.
{
  const fixes = Array.from({ length: 400 }, (_, i) =>
    fix(i, { northM: i * 10, altM: 1000 + (i % 2 === 0 ? ASCENT_HYST_M - 1 : 0) }),
  );
  const out = foldBatch(freshState(), fixes);
  check(
    'flat walk with noisy altitude reports ~no climb',
    out.state.ascent.ascentM < 10,
    `±${ASCENT_HYST_M - 1} m jitter over 4 km → ${out.state.ascent.ascentM.toFixed(1)} m ascent`,
  );
}

// A degraded fix is kept for the line but must not move the distance total.
{
  const fixes = [
    fix(0, { northM: 0 }),
    fix(1, { northM: 20 }),
    fix(2, { northM: 5000, accM: 400 }), // multipath teleport across the ridge
    fix(3, { northM: 40 }),
  ];
  const out = foldBatch(freshState(), fixes);
  const kept = out.points.length;
  const invalid = out.points.filter((p) => p.valid === 0).length;
  check(
    'multipath jump is kept but excluded from distance',
    invalid >= 1 && out.state.distanceM < 200,
    `${kept} points kept, ${invalid} flagged invalid, distance ${out.state.distanceM.toFixed(1)} m ` +
      `(a 5 km jump would dominate if it counted)`,
  );
}

// Warm-up fixes are dropped entirely.
{
  const early: RawFix[] = [
    { at: START + 1_000, lat: LAT0, lng: LNG0, altM: 1000, accM: 8, speedMs: 0 },
    { at: START + 8_000, lat: LAT0 + 0.001, lng: LNG0, altM: 1000, accM: 8, speedMs: 1 },
  ];
  const out = foldBatch(freshState(), early);
  check(
    'pre-settle fixes are dropped',
    out.points.length === 0 && out.dropped === 2,
    `${out.dropped} fixes inside the ${WARMUP_MS / 1000} s warm-up window discarded`,
  );
}

// Distance must agree with the geometry it came from.
{
  const fixes = Array.from({ length: 101 }, (_, i) => fix(i, { northM: i * 10 }));
  const out = foldBatch(freshState(), fixes);
  const truth = haversineM(LAT0, LNG0, LAT0 + 1000 / M_PER_DEG_LAT, LNG0);
  const err = Math.abs(out.state.distanceM - truth);
  check(
    'straight-line distance matches haversine',
    err < 1,
    `1 km walk → ${out.state.distanceM.toFixed(2)} m vs ${truth.toFixed(2)} m (err ${err.toFixed(3)} m)`,
  );
}

// ---------------------------------------------------- vehicle speed and smoothing
console.log('\nVehicle speed and smoothing');
{
  // A bus at 15 m/s used to be flagged invalid by MAX_SPEED_MS = 8 and silently
  // excluded from distance. It must count now.
  const BUS_MS = 15;
  const STEP_M = BUS_MS * 3; // 3s between fixes
  const fixes = Array.from({ length: 40 }, (_, i) => fix(i, { northM: i * STEP_M }));
  const out = foldBatch(freshState(), fixes);
  const invalid = out.points.filter((p) => p.valid === 0).length;
  const truth = (fixes.length - 1) * STEP_M;
  check(
    'a bus ride counts toward distance',
    invalid === 0 && out.state.distanceM > truth * 0.9,
    BUS_MS + ' m/s (' + (BUS_MS * 3.6).toFixed(0) + ' km/h) -> ' + out.state.distanceM.toFixed(0) +
      ' m of a real ' + truth.toFixed(0) + ' m, ' + invalid + ' flagged invalid',
  );
}

{
  // The gate must still catch a genuine teleport.
  const fixes = [
    fix(0, { northM: 0 }),
    fix(1, { northM: 20 }),
    fix(2, { northM: 5000 }), // 5 km in 3 s = 1666 m/s
    fix(3, { northM: 40 }),
  ];
  const out = foldBatch(freshState(), fixes);
  check(
    'a physically impossible jump is still excluded',
  out.points.filter((p) => p.valid === 0).length >= 1 && out.state.distanceM < 200,
    out.points.filter((p) => p.valid === 0).length + ' flagged invalid, distance ' +
      out.state.distanceM.toFixed(0) + ' m',
  );
}

{
  // Smoothing must reduce cross-track wander without moving the endpoints.
  const N = 60;
  const truthLat = LAT0;
  const noisy = Array.from({ length: N }, (_, i) => ({
    lat: truthLat + (Math.sin(i * 2.399963) * 18) / M_PER_DEG_LAT,
    lng: LNG0 + (i * 10) / (M_PER_DEG_LAT * Math.cos((LAT0 * Math.PI) / 180)),
    accM: 20,
  }));
  const smoothed = smoothTrack(noisy);
  const dev = (pts: { lat: number }[]) =>
    pts.reduce((a, p) => a + Math.abs(p.lat - truthLat) * M_PER_DEG_LAT, 0) / pts.length;
  const before = dev(noisy);
  const after = dev(smoothed);
  const endsFixed =
    smoothed[0].lat === noisy[0].lat &&
    smoothed[N - 1].lat === noisy[N - 1].lat &&
    smoothed[0].lng === noisy[0].lng &&
    smoothed[N - 1].lng === noisy[N - 1].lng;
  check(
    'smoothing reduces wander and pins both endpoints',
    after < before * 0.75 && endsFixed,
    'mean cross-track ' + before.toFixed(1) + ' m -> ' + after.toFixed(1) + ' m; endpoints ' +
      (endsFixed ? 'unchanged' : 'MOVED'),
  );
}

{
  // An inaccurate fix must pull the line less than an accurate one.
  const base = { lat: LAT0, lng: LNG0 };
  const off = 30 / M_PER_DEG_LAT;
  const mk = (accM: number) => [
    { lat: base.lat, lng: base.lng, accM: 5 },
    { lat: base.lat, lng: base.lng + 0.0001, accM: 5 },
    { lat: base.lat + off, lng: base.lng + 0.0002, accM: accM },
    { lat: base.lat, lng: base.lng + 0.0003, accM: 5 },
    { lat: base.lat, lng: base.lng + 0.0004, accM: 5 },
  ];
  const pullTrusted = Math.abs(smoothTrack(mk(5))[2].lat - base.lat) * M_PER_DEG_LAT;
  const pullDoubted = Math.abs(smoothTrack(mk(50))[2].lat - base.lat) * M_PER_DEG_LAT;
  check(
    'a doubtful fix moves the line less than a trusted one',
    pullDoubted < pullTrusted,
    'same 30 m excursion: at +/-5 m it pulls ' + pullTrusted.toFixed(1) +
      ' m, at +/-50 m only ' + pullDoubted.toFixed(1) + ' m',
  );
}

// ------------------------------------------------------------------ fold cost
console.log('\nFold cost — 20,000 points in realistic batches');
{
  const TOTAL = 20_000;
  const BATCH = 20;
  let state = freshState();
  const marks: { at: number; msPerK: number }[] = [];
  let sinceMark = process.hrtime.bigint();

  for (let i = 0; i < TOTAL; i += BATCH) {
    const batch = Array.from({ length: BATCH }, (_, j) =>
      fix(i + j, { northM: (i + j) * 10, altM: 1000 + Math.sin((i + j) / 50) * 60 }),
    );
    state = foldBatch(state, batch).state;

    if ((i + BATCH) % 5_000 === 0) {
      const now = process.hrtime.bigint();
      marks.push({ at: i + BATCH, msPerK: Number(now - sinceMark) / 1e6 / 5 });
      sinceMark = now;
    }
  }

  for (const m of marks) {
    console.log(`  after ${String(m.at).padStart(6)} pts: ${m.msPerK.toFixed(2)} ms / 1000 points`);
  }
  const first = marks[0].msPerK;
  const last = marks[marks.length - 1].msPerK;
  check(
    'fold cost per point does not grow with track length',
    last < first * 3 + 1,
    `first 5k ${first.toFixed(2)} ms/1k → last 5k ${last.toFixed(2)} ms/1k; ` +
      `final total ${(state.distanceM / 1000).toFixed(2)} km, ${state.pointCount} points`,
  );
}

// ------------------------------------------------------------------- extent query
console.log('\nTrack extent — the shipped EXTENT_SQL, via node:sqlite');
{
  const db = new DatabaseSync(':memory:');
  db.exec(CREATE_SQL);
  db.prepare(
    `insert into track_sessions (id, started_at, status) values ('s1', 0, 'saved')`,
  ).run();
  const ins = db.prepare(
    `insert into track_points (session_id, seq, at, lat, lng, alt_m, acc_m, speed_ms, moving, valid)
     values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  );
  // A tidy little box, plus one multipath excursion a whole degree away — the case the
  // bounds must ignore or the summary frames itself around its worst measurement.
  ins.run('s1', 0, 0, 24.8, 121.0, null, 10, null, 1, 1);
  ins.run('s1', 1, 1000, 24.81, 121.01, null, 10, null, 1, 1);
  ins.run('s1', 2, 2000, 25.8, 122.0, null, 90, null, 1, 0);
  // A second session must not leak into the first one's numbers.
  db.prepare(`insert into track_sessions (id, started_at, status) values ('s2', 0, 'saved')`).run();
  ins.run('s2', 0, 0, 10, 10, null, 5, null, 1, 1);

  const row = db.prepare(EXTENT_SQL).get('s1') as {
    west: number | null;
    south: number | null;
    east: number | null;
    north: number | null;
    total: number;
    invalid: number;
  };

  const boundsRight =
    row.west === 121.0 && row.south === 24.8 && row.east === 121.01 && row.north === 24.81;
  check(
    'the extent ignores flagged points and stays inside one session',
    boundsRight && row.total === 3 && row.invalid === 1,
    `bounds [${row.west}, ${row.south}, ${row.east}, ${row.north}], ` +
      `${row.total} points of which ${row.invalid} flagged`,
  );

  // A session whose every point is flagged has nothing to frame. The four mins must
  // come back null rather than 0 — a 0/0 box is the Gulf of Guinea.
  db.prepare(`insert into track_sessions (id, started_at, status) values ('s3', 0, 'saved')`).run();
  ins.run('s3', 0, 0, 24.8, 121.0, null, 200, null, 1, 0);
  const none = db.prepare(EXTENT_SQL).get('s3') as { west: number | null; total: number };
  check(
    'a session with no trustworthy point reports no bounds',
    none.west === null && none.total === 1,
    `west is ${String(none.west)} over ${none.total} point(s)`,
  );
  db.close();
}

// -------------------------------------------------------------- schema/migration
console.log('\nSchema');
{
  // CREATE_SQL must be valid SQL. A syntax error here is a crash on first launch,
  // and nothing else in this file would catch it.
  const fresh = new DatabaseSync(':memory:');
  fresh.exec(CREATE_SQL);
  const cols = (fresh.prepare('pragma table_info(track_sessions)').all() as { name: string }[]).map(
    (c) => c.name,
  );
  check(
    'CREATE_SQL is valid and carries every added column',
    ADDED_COLUMNS.every((a) => cols.includes(a.column)),
    'track_sessions has ' + cols.length + ' columns incl. ' +
      ADDED_COLUMNS.map((a) => a.column).join(', '),
  );
  fresh.close();

  // The upgrade path. `create table if not exists` does nothing to a table that
  // already exists, so a database already on a phone must gain the column by
  // ALTER or every write to it throws — which is exactly what shipped once.
  const old = new DatabaseSync(':memory:');
  old.exec('create table track_sessions (id text primary key, started_at integer not null, status text not null, point_count integer not null default 0)');
  let added = 0;
  for (const a of ADDED_COLUMNS) {
    const have = (old.prepare('pragma table_info(' + a.table + ')').all() as { name: string }[]).map(
      (c) => c.name,
    );
    if (!have.includes(a.column)) {
      old.exec(a.ddl);
      added += 1;
    }
  }
  const after = (old.prepare('pragma table_info(track_sessions)').all() as { name: string }[]).map(
    (c) => c.name,
  );
  check(
    'a database predating the column gains it by migration',
    ADDED_COLUMNS.every((a) => after.includes(a.column)),
    added + ' column(s) added; now: ' + after.join(', '),
  );
  old.close();
}

// ---------------------------------------------------------------- insert cost
console.log('\nInsert cost — same schema and statement as db.ts, via node:sqlite');
{
  const db = new DatabaseSync(':memory:');
  // The REAL schema, not a copy of it. A duplicated schema in a test is the setup
  // where the copy drifts and the test keeps passing against something the app has
  // never had.
  db.exec(CREATE_SQL);
  db.exec(`insert into track_sessions (id, started_at, status) values ('s', ${START}, 'recording')`);

  const ins = db.prepare(
    `insert into track_points (session_id, seq, at, lat, lng, alt_m, acc_m, speed_ms, moving, valid)
     values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  );
  const upd = db.prepare(
    `update track_sessions set point_count = ?, distance_m = ?, ascent_m = ?, moving_ms = ?,
       last_lat = ?, last_lng = ?, last_alt_m = ?, last_at = ? where id = ?`,
  );
  const maxSeq = db.prepare(`select max(seq) as m from track_points where session_id = ?`);
  const tail = db.prepare(
    `select alt_m from track_points where session_id = ? and alt_m is not null order by seq desc limit 4`,
  );

  const TOTAL = 20_000;
  const BATCH = 20;
  const marks: { at: number; msPerK: number }[] = [];
  let sinceMark = process.hrtime.bigint();

  for (let i = 0; i < TOTAL; i += BATCH) {
    // Mirror the per-batch reads db.ts does, so the measurement includes them.
    maxSeq.get('s');
    tail.all('s');
    db.exec('begin');
    for (let j = 0; j < BATCH; j++) {
      const n = i + j;
      ins.run('s', n, START + n * 3000, LAT0 + n / 1e5, LNG0, 1000, 8, 3, 1, 1);
    }
    upd.run(i + BATCH, 0, 0, 0, LAT0, LNG0, 1000, START, 's');
    db.exec('commit');

    if ((i + BATCH) % 5_000 === 0) {
      const now = process.hrtime.bigint();
      marks.push({ at: i + BATCH, msPerK: Number(now - sinceMark) / 1e6 / 5 });
      sinceMark = now;
    }
  }

  for (const m of marks) {
    console.log(`  after ${String(m.at).padStart(6)} rows: ${m.msPerK.toFixed(2)} ms / 1000 inserts`);
  }
  const first = marks[0].msPerK;
  const last = marks[marks.length - 1].msPerK;
  const rows = db.prepare(`select count(*) as c from track_points`).get() as { c: number };
  check(
    'insert cost stays flat as the table grows',
    last < first * 3 + 1,
    `first 5k ${first.toFixed(2)} ms/1k → last 5k ${last.toFixed(2)} ms/1k over ${rows.c} rows`,
  );
  db.close();
}

// ── Route preparation — the real functions, not a copy ─────────────────────────
//
// These run on every published route and decide two things nobody can check by eye: what
// a follower will actually be walking, and how much of the author's start point was
// removed before it left the phone.
console.log('\nRoute preparation — the shipped simplify/trim, on known geometry');
{
  /** Metres east of a fixed origin, as a lng/lat pair. Flat enough at this scale. */
  const M_PER_DEG_LAT_LOCAL = 111_320;
  const at = (eastM: number, northM: number): Coord => [
    LNG0 + eastM / (M_PER_DEG_LAT_LOCAL * Math.cos((LAT0 * Math.PI) / 180)),
    LAT0 + northM / M_PER_DEG_LAT_LOCAL,
  ];

  // A dead-straight 1 km line sampled every 10 m. Every interior point sits ON the line
  // between the two ends, so a correct implementation keeps exactly the two endpoints.
  const straight: Coord[] = [];
  for (let m = 0; m <= 1000; m += 10) straight.push(at(m, 0));
  const straightOut = simplify(straight);
  check(
    'a straight line collapses to its two endpoints',
    straightOut.length === 2,
    `${straight.length} points in, ${straightOut.length} out`,
  );

  // An L-shape: 500 m east, then 500 m north. The corner is 250 m from the chord joining
  // the ends, so no tolerance this code would ever use may discard it. Decimation could.
  const corner: Coord[] = [];
  for (let m = 0; m <= 500; m += 10) corner.push(at(m, 0));
  for (let m = 10; m <= 500; m += 10) corner.push(at(500, m));
  const cornerOut = simplify(corner);
  const keptCorner = cornerOut.some((c) => {
    const [lng, lat] = at(500, 0);
    return Math.abs(c[0] - lng) < 1e-9 && Math.abs(c[1] - lat) < 1e-9;
  });
  check(
    'a corner survives simplification',
    keptCorner && cornerOut.length === 3,
    `${corner.length} points in, ${cornerOut.length} out, corner kept: ${keptCorner}`,
  );

  // Endpoints are what a follower starts and finishes on. They must survive every pass.
  check(
    'endpoints are never dropped',
    cornerOut[0][0] === corner[0][0] &&
      cornerOut[cornerOut.length - 1][0] === corner[corner.length - 1][0],
    'first and last coordinates preserved',
  );

  // A dense wiggle that no single tolerance would cut to size in one pass — the budget
  // loop has to raise the tolerance until it fits.
  const wiggly: Coord[] = [];
  for (let i = 0; i < 6000; i += 1) wiggly.push(at(i * 2, Math.sin(i / 3) * 40));
  const budgeted = simplifyToBudget(wiggly, MAX_ROUTE_POINTS);
  check(
    'simplifyToBudget respects the point ceiling',
    budgeted.length <= MAX_ROUTE_POINTS && budgeted.length > 2,
    `${wiggly.length} points in, ${budgeted.length} out (ceiling ${MAX_ROUTE_POINTS})`,
  );

  // ── trimming: the privacy half ──────────────────────────────────────────────
  // 2 km straight, 200 m off each end. What is left must start at least 200 m along.
  const walk: Coord[] = [];
  for (let m = 0; m <= 2000; m += 10) walk.push(at(m, 0));
  const trimmed = trimEnds(walk, DEFAULT_TRIM_M);
  const startOffset = haversineM(walk[0][1], walk[0][0], trimmed[0][1], trimmed[0][0]);
  const endOffset = haversineM(
    walk[walk.length - 1][1],
    walk[walk.length - 1][0],
    trimmed[trimmed.length - 1][1],
    trimmed[trimmed.length - 1][0],
  );
  check(
    'trimming removes at least the requested distance from the start',
    startOffset >= DEFAULT_TRIM_M - 0.5,
    `first kept point is ${startOffset.toFixed(0)} m along (asked for ${DEFAULT_TRIM_M})`,
  );
  check(
    'trimming removes at least the requested distance from the end',
    endOffset >= DEFAULT_TRIM_M - 0.5,
    `last kept point is ${endOffset.toFixed(0)} m from the finish`,
  );

  // A walk shorter than the trim from both ends has nothing publishable left. Returning
  // the whole thing here would publish exactly the doorstep the trim exists to hide.
  const stroll: Coord[] = [];
  for (let m = 0; m <= 300; m += 10) stroll.push(at(m, 0));
  check(
    'a walk shorter than the trim yields nothing rather than everything',
    trimEnds(stroll, DEFAULT_TRIM_M).length === 0,
    `300 m walk, ${DEFAULT_TRIM_M} m trim per end -> ${trimEnds(stroll, DEFAULT_TRIM_M).length} points`,
  );

  // Order matters: trim the raw fixes, then simplify. Simplifying first would move the
  // points the 200 m is measured along.
  const prepared = prepareRoute(walk, DEFAULT_TRIM_M);
  const preparedOffset = haversineM(
    walk[0][1],
    walk[0][0],
    prepared.coords[0][1],
    prepared.coords[0][0],
  );
  check(
    'prepareRoute trims before it simplifies',
    preparedOffset >= DEFAULT_TRIM_M - 0.5 && prepared.trimmedM === DEFAULT_TRIM_M,
    `start ${preparedOffset.toFixed(0)} m in, ${prepared.pointCount} points, ~${prepared.distanceM.toFixed(0)} m`,
  );

  check(
    'trimming off leaves the track alone',
    trimEnds(walk, 0).length === walk.length,
    'trim of 0 returns every point',
  );
}

console.log('\nProjection — fitting a track into a rectangle without a map');
{
  // A wrong projection does not throw. It draws a line, and the line looks like a route. So
  // every check below uses geometry whose correct answer is known in advance, rather than
  // asserting that the output merely exists.

  /** No padding, so the expected coordinates are arithmetic rather than approximate. */
  const SQUARE = { width: 100, height: 100, padTop: 0, padRight: 0, padBottom: 0, padLeft: 0 };

  // At the equator Mercator's latitude stretch is negligible, so a square of degrees really is
  // a square. That is what gives this case an answer you can do in your head.
  const square: Coord[] = [
    [0, 0],
    [1, 0],
    [1, 1],
    [0, 1],
  ];
  const squareBounds = boundsOfCoords(square)!;
  const pts = projectTrack(square, squareBounds, SQUARE);

  check(
    'corners land on the corners',
    Math.abs(pts[0].x) < 0.6 &&
      Math.abs(pts[1].x - 100) < 0.6 &&
      Math.abs(pts[2].y) < 0.6 &&
      Math.abs(pts[0].y - 100) < 0.6,
    `SW ${pts[0].x.toFixed(1)},${pts[0].y.toFixed(1)} to NE ${pts[2].x.toFixed(1)},${pts[2].y.toFixed(1)}`,
  );

  check(
    'north is up',
    pts[3].y < pts[0].y,
    `lat 1 draws at y=${pts[3].y.toFixed(1)}, lat 0 at y=${pts[0].y.toFixed(1)}`,
  );

  // THE regression this module exists to prevent. An earlier RouteSketch took y from Mercator
  // and x from raw degrees, which differ by 180/PI, so every route came out flattened into a
  // horizontal streak. A wide track in a square box must stay wide.
  const wide: Coord[] = [
    [120.9, 23.47],
    [121.1, 23.47],
    [121.1, 23.52],
    [120.9, 23.52],
  ];
  const wp = projectTrack(wide, boundsOfCoords(wide)!, SQUARE);
  const drawnW = Math.max(...wp.map((q) => q.x)) - Math.min(...wp.map((q) => q.x));
  const drawnH = Math.max(...wp.map((q) => q.y)) - Math.min(...wp.map((q) => q.y));
  const aspect = drawnW / drawnH;
  check(
    'a wide track is not stretched to fill a square box',
    aspect > 3.4 && aspect < 4.0,
    `drawn ${aspect.toFixed(2)}:1 — 0.2 deg by 0.05 deg, less than 4:1 because latitude is the stretched axis`,
  );

  check(
    'the wide track fills the axis it is widest on',
    Math.abs(drawnW - 100) < 0.6,
    `width ${drawnW.toFixed(1)} of 100`,
  );

  // Mercator stretches latitude by 1/cos(lat). At 23.47 deg that is about 1.09, so a box of
  // equal degrees is NOT square on screen. This is what separates a real projection from a
  // linear scale that happens to look plausible in Taiwan.
  const degSquare: Coord[] = [
    [120.9, 23.42],
    [121.0, 23.42],
    [121.0, 23.52],
    [120.9, 23.52],
  ];
  const dp = projectTrack(degSquare, boundsOfCoords(degSquare)!, SQUARE);
  const dw = Math.max(...dp.map((q) => q.x)) - Math.min(...dp.map((q) => q.x));
  const dh = Math.max(...dp.map((q) => q.y)) - Math.min(...dp.map((q) => q.y));
  const stretch = dh / dw;
  const predicted = 1 / Math.cos((23.47 * Math.PI) / 180);
  check(
    'latitude is Mercator-stretched, not scaled linearly',
    Math.abs(stretch - predicted) < 0.02,
    `0.1 deg square draws ${stretch.toFixed(3)}:1, Mercator predicts ${predicted.toFixed(3)}:1`,
  );

  // Padding is where the share card puts its stats and the preview card puts its buttons. The
  // drawing has to move away from that chrome, not merely shrink inside the whole rectangle.
  const padded = projectTrack(square, squareBounds, {
    width: 100,
    height: 100,
    padTop: 20,
    padRight: 10,
    padBottom: 0,
    padLeft: 10,
  });
  const minX = Math.min(...padded.map((q) => q.x));
  const maxX = Math.max(...padded.map((q) => q.x));
  const minY = Math.min(...padded.map((q) => q.y));
  const maxY = Math.max(...padded.map((q) => q.y));
  check(
    'padding is honoured on every edge',
    minX >= 9.4 && maxX <= 90.6 && minY >= 19.4 && maxY <= 100.6,
    `x ${minX.toFixed(1)}..${maxX.toFixed(1)} inside 10..90, y ${minY.toFixed(1)}..${maxY.toFixed(1)} inside 20..100`,
  );

  check(
    'the drawing is centred in the padded box, not the whole rectangle',
    Math.abs((minY + maxY) / 2 - 60) < 0.6,
    `centre y ${((minY + maxY) / 2).toFixed(1)}, padded box spans 20..100`,
  );

  // A stationary recording: every fix rounds to one coordinate. A zero span would divide to
  // NaN and draw nothing, which on screen is indistinguishable from a crash.
  const still: Coord[] = [
    [121.0, 23.5],
    [121.0, 23.5],
    [121.0, 23.5],
  ];
  const sp = projectTrack(still, boundsOfCoords(still)!, SQUARE);
  check(
    'a track that never moved projects to a finite point',
    sp.every((q) => Number.isFinite(q.x) && Number.isFinite(q.y)),
    `all three fixes at ${sp[0].x.toFixed(1)},${sp[0].y.toFixed(1)}`,
  );

  // Padding wider than the box would give a negative width, which silently mirrors the
  // drawing rather than failing.
  const crushed = projectTrack(square, squareBounds, {
    width: 20,
    height: 20,
    padTop: 30,
    padRight: 30,
    padBottom: 30,
    padLeft: 30,
  });
  check(
    'padding wider than the box does not invert the drawing',
    crushed[1].x >= crushed[0].x && crushed.every((q) => Number.isFinite(q.x)),
    `east ${crushed[1].x.toFixed(1)} is not left of west ${crushed[0].x.toFixed(1)}`,
  );

  check(
    'boundsOfCoords encloses every point',
    (() => {
      const b = boundsOfCoords(wide)!;
      return wide.every(([lng, lat]) => lng >= b[0] && lng <= b[2] && lat >= b[1] && lat <= b[3]);
    })(),
    'west/south/east/north contain the whole track',
  );

  check('boundsOfCoords of nothing is null', boundsOfCoords([]) === null, 'empty input returns null');
}

console.log('\nShare card line — the shipped LINE_STYLES, against representative terrain');
{
  // A line that vanishes into a photograph is not a bug that throws. It is a card somebody
  // posts once and never posts again. These assert the layering actually separates, using
  // the same constants the renderer draws with.

  const lin = (c: number) => {
    const s = c / 255;
    return s <= 0.04045 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  const rgb = (hex: string): [number, number, number] => {
    const h = hex.replace('#', '');
    return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
  };
  const luminance = (hex: string) => {
    const [r, g, b] = rgb(hex);
    return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
  };
  const contrast = (a: string, b: string) => {
    const [x, y] = [luminance(a), luminance(b)].sort((m, n) => n - m);
    return (x + 0.05) / (y + 0.05);
  };
  /** Flatten `rgba(0,0,0,0.55)` onto an opaque background, since that is what the eye sees. */
  const composite = (rgba: string, bg: string) => {
    const m = rgba.match(/rgba?\(([^)]+)\)/);
    if (!m) return rgba;
    const parts = m[1].split(',').map((v) => parseFloat(v.trim()));
    const alpha = parts.length > 3 ? parts[3] : 1;
    const [br, bg_, bb] = rgb(bg);
    const mix = (f: number, b: number) => Math.round(f * alpha + b * (1 - alpha));
    const hex = (n: number) => n.toString(16).padStart(2, '0');
    return `#${hex(mix(parts[0], br))}${hex(mix(parts[1], bg_))}${hex(mix(parts[2], bb))}`;
  };

  // Representative Taiwan hiking ground, bright to dark. Tune freely — the assert is the point.
  const TERRAIN: [string, string][] = [
    ['pure white', '#FFFFFF'],
    ['bright sky', '#9DC6E8'],
    ['pale limestone', '#C9C2B6'],
    ['wet rock', '#6B6862'],
    ['forest', '#2E4A2E'],
  ];

  // A — SOMETHING in the stack has to separate from the photo. Not necessarily the core:
  // on a bright photo it is the casing that carries the whole line.
  let worstName = '';
  let worst = Infinity;
  for (const [key, style] of Object.entries(LINE_STYLES)) {
    for (const [land, bg] of TERRAIN) {
      const cased = composite(style.casing, bg);
      const layers = [cased, style.halo, style.core].filter(Boolean) as string[];
      const best = Math.max(...layers.map((l) => contrast(l, bg)));
      if (best < worst) {
        worst = best;
        worstName = `${key} on ${land}`;
      }
    }
  }
  check(
    'every line colour separates from every background',
    worst >= 3,
    `weakest is ${worstName} at ${worst.toFixed(2)}:1 — drop the casing and white-on-white becomes 1.00`,
  );

  // B — the core has to separate from whatever is directly under it, or the line reads as one
  // fat smudge. This is the assert that catches "lighten the brand green": #5CC97A scores 2.08
  // against the white halo. A alone would not catch it, because the casing carries A.
  let innerWorst = Infinity;
  let innerName = '';
  for (const [key, style] of Object.entries(LINE_STYLES)) {
    const beneath = style.halo ?? composite(style.casing, '#FFFFFF');
    const r = contrast(style.core, beneath);
    if (r < innerWorst) {
      innerWorst = r;
      innerName = key;
    }
  }
  check(
    'the core separates from the layer beneath it',
    innerWorst >= 3,
    `weakest is ${innerName} at ${innerWorst.toFixed(2)}:1 (a lifted #5CC97A green would score 2.08 and fail)`,
  );

  // The halo is not decoration. Without it the green line fails on wet rock specifically,
  // and passes everywhere else — which is exactly the kind of hole a spot check misses.
  const noHalo = Math.max(
    contrast(composite(LINE_STYLES.green.casing, '#6B6862'), '#6B6862'),
    contrast(LINE_STYLES.green.core, '#6B6862'),
  );
  check(
    'the white halo is what saves the green line on wet rock',
    noHalo < 3,
    `without it green would be ${noHalo.toFixed(2)}:1 there, while every other background still passed`,
  );

  // C — one footprint for both colourways, so switching colour never reflows the drawing.
  const widths = Object.values(LINE_STYLES).map(() => CASING_W);
  check(
    'the stack is ordered and the footprint is shared',
    CASING_W > HALO_W && HALO_W > CORE_W && new Set(widths).size === 1,
    `casing ${CASING_W} > halo ${HALO_W} > core ${CORE_W}, one footprint for every colour`,
  );
}

console.log('\nShare sticker — white text on no background at all');
{
  // The card can rely on its scrim. The sticker is pasted onto a photograph nobody has seen,
  // so every guarantee has to come from the glyph itself.

  const lin = (c: number) => {
    const s = c / 255;
    return s <= 0.04045 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  const rgb = (hex: string): [number, number, number] => {
    const h = hex.replace('#', '');
    return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
  };
  const luminance = (hex: string) => {
    const [r, g, b] = rgb(hex);
    return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
  };
  const contrast = (a: string, b: string) => {
    const [x, y] = [luminance(a), luminance(b)].sort((m, n) => n - m);
    return (x + 0.05) / (y + 0.05);
  };
  const composite = (rgba: string, bg: string) => {
    const m = rgba.match(/rgba?\(([^)]+)\)/);
    if (!m) return rgba;
    const parts = m[1].split(',').map((v) => parseFloat(v.trim()));
    const alpha = parts.length > 3 ? parts[3] : 1;
    const [br, bg_, bb] = rgb(bg);
    const mix = (f: number, b: number) => Math.round(f * alpha + b * (1 - alpha));
    const hex = (n: number) => n.toString(16).padStart(2, '0');
    return `#${hex(mix(parts[0], br))}${hex(mix(parts[1], bg_))}${hex(mix(parts[2], bb))}`;
  };

  // A — the casing carries white text over the brightest thing a photo can be.
  // This is the assert that would fail if somebody swapped the stroke for a drop shadow: a
  // blurred shadow gives half its alpha at the glyph edge, which lands at 3.37:1 and fails.
  const onWhite = composite(TEXT_CASING, '#FFFFFF');
  const r = contrast('#FFFFFF', onWhite);
  check(
    'cased text clears 4.5:1 on a pure-white photo',
    r >= 4.5,
    `white on the casing over white is ${r.toFixed(2)}:1 (a 0.70 drop shadow would be 3.37 and fail)`,
  );

  // The casing has to work over a dark photo too, where white is already safe but the casing
  // must not swallow the glyph.
  const onBlack = composite(TEXT_CASING, '#000000');
  check(
    'the same casing still reads over a dark photo',
    contrast('#FFFFFF', onBlack) >= 4.5,
    `white on the casing over black is ${contrast('#FFFFFF', onBlack).toFixed(2)}:1`,
  );

  // B — the label has to survive its own stroke. A 4px stroke bites 2px in from each side, and
  // Noto Sans TC counters at 30px are 4-5px across, so they close into blobs.
  check(
    'the label is large enough for the stroke that dilates it',
    STICKER_LABEL_SIZE - TEXT_CASING_W.label * 2 >= 28,
    `${STICKER_LABEL_SIZE}px less a ${TEXT_CASING_W.label}px stroke both sides leaves ${STICKER_LABEL_SIZE - TEXT_CASING_W.label * 2}px of counter`,
  );

  // C — geometry. The route box is 880 tall and sits at the top; everything after it has to
  // clear it in order and still fit on the canvas.
  const ROUTE_BOTTOM = STICKER_ROUTE_TOP + 880;
  check(
    'the sticker is ordered and fits its canvas',
    ROUTE_BOTTOM < STICKER_STAT_VALUE_Y &&
      STICKER_STAT_VALUE_Y < STICKER_STAT_LABEL_Y &&
      STICKER_STAT_LABEL_Y < STICKER_BRAND_Y &&
      STICKER_BRAND_Y < STICKER_H,
    `route ends ${ROUTE_BOTTOM}, values ${STICKER_STAT_VALUE_Y}, labels ${STICKER_STAT_LABEL_Y}, mark ${STICKER_BRAND_Y}, canvas ${STICKER_H}`,
  );

  // D — the wordmark's descender plus its stroke must not fall off the bottom edge.
  const MARK_DESCENT = 64 * 0.27;
  check(
    'the wordmark clears the bottom edge',
    STICKER_BRAND_Y + MARK_DESCENT + TEXT_CASING_W.mark / 2 < STICKER_H,
    `mark baseline ${STICKER_BRAND_Y} + descender + stroke sits ${(STICKER_H - STICKER_BRAND_Y - MARK_DESCENT - TEXT_CASING_W.mark / 2).toFixed(0)}px above ${STICKER_H}`,
  );

  // E — the sticker shares the card's width so every x-constant in card.tsx is reused rather
  // than duplicated. Changing this silently un-centres the route and all three stat columns.
  check(
    'the sticker is the same width as the card',
    STICKER_W === 1080,
    `${STICKER_W}px, so the route translate and the three column centres carry over unchanged`,
  );
}

console.log(`\n=== ${failures === 0 ? 'ALL CHECKS PASSED' : `${failures} CHECK(S) FAILED`} ===\n`);
process.exit(failures === 0 ? 0 : 1);
