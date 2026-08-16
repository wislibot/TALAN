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
import { ADDED_COLUMNS, CREATE_SQL } from '../lib/tracking/schema';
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

console.log(`\n=== ${failures === 0 ? 'ALL CHECKS PASSED' : `${failures} CHECK(S) FAILED`} ===\n`);
process.exit(failures === 0 ? 0 : 1);
