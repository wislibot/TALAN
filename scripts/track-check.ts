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

import { asActivity, formatPace, formatSpeed } from '../lib/tracking/activity';
import { ASCENT_HYST_M, MIN_MOVE_M, WARMUP_MS } from '../lib/tracking/constants';
import type { RawFix } from '../lib/tracking/filter';
import { foldBatch, warmupFromSession, type FoldState } from '../lib/tracking/fold';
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
  MARKER_CASING_W,
  MARKER_R,
} from '../lib/share/lineStyle';
import {
  INK_PAD,
  ROUTE_PAD,
  ROUTE_SIZE,
  STICKER_BRAND_Y,
  STICKER_H,
  STICKER_INK_GAP,
  STICKER_LABEL_SIZE,
  STICKER_STAT_LABEL_Y,
  STICKER_STAT_VALUE_Y,
  STICKER_W,
  TEXT_CASING,
  TEXT_CASING_W,
  stickerLayout,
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
    warmupFrom: startedAt,
    anchor: null,
    measure: null,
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

// ------------------------------------------------- measuring through a weak signal
//
// A drive inside a car reports 50-100 m accuracy — a metal roof and metallised
// windscreen cost the phone its view of the sky. Every such fix fails ACC_DEGRADED_M,
// and when `valid` alone decided what counted, a 10 km drive added exactly 0 m and the
// trip read as though recording had stopped. These four pin down the replacement: a
// displacement is measured when it is unambiguously larger than the error bars on it,
// whatever those error bars are, and not otherwise.
{
  // 60 km/h with 60 m accuracy: each 3 s step is 50 m, smaller than its own error bar,
  // but three of them are not.
  const CAR_MS = 60 / 3.6;
  const STEP_M = CAR_MS * 3;
  const fixes = Array.from({ length: 60 }, (_, i) =>
    fix(i, { northM: i * STEP_M, accM: 60, speedMs: CAR_MS }),
  );
  const out = foldBatch(freshState(), fixes);
  const truth = (fixes.length - 1) * STEP_M;
  check(
    'a drive through a weak signal still counts toward distance',
    out.state.distanceM > truth * 0.85,
    `${(CAR_MS * 3.6).toFixed(0)} km/h at 60 m accuracy → ${out.state.distanceM.toFixed(0)} m ` +
      `of a real ${truth.toFixed(0)} m (was 0 m when the accuracy gate decided this)`,
  );
}

{
  // The same weak signal, standing still. Wander inside the error bars is not travel,
  // and this is the case the old flat gate existed to protect.
  const fixes = Array.from({ length: 2_000 }, (_, i) =>
    fix(i, { northM: Math.sin(i * 2.399963) * 50, accM: 60, speedMs: 0 }),
  );
  const out = foldBatch(freshState(), fixes);
  check(
    'a parked phone on a weak signal still travels nowhere',
    out.state.distanceM < 50,
    `±50 m of wander at 60 m accuracy over ${((fixes.length * 3) / 60).toFixed(0)} min → ` +
      `${out.state.distanceM.toFixed(1)} m`,
  );
}

{
  // Drift that does escape the error bars, but takes ten minutes to do it. A bias that
  // creeps is still not a journey, and displacement alone cannot tell them apart.
  const fixes = Array.from({ length: 200 }, (_, i) =>
    fix(i, { northM: i * 0.75, accM: 60, speedMs: 0 }), // 150 m over 10 min = 0.25 m/s
  );
  const out = foldBatch(freshState(), fixes);
  check(
    'slow drift beyond the error bars is still not travel',
    out.state.distanceM === 0,
    `150 m over 10 min (0.25 m/s) at 60 m accuracy → ${out.state.distanceM.toFixed(1)} m`,
  );
}

{
  // The baseline has to outlive a batch, which is the entire reason it is a column on
  // the session row. The OS hands over five fixes at a time; a baseline that reset on
  // each delivery would never see a displacement big enough to credit, and the drive
  // above would silently go back to measuring nothing.
  const CAR_MS = 60 / 3.6;
  const STEP_M = CAR_MS * 3;
  const fixes = Array.from({ length: 60 }, (_, i) =>
    fix(i, { northM: i * STEP_M, accM: 60, speedMs: CAR_MS }),
  );
  const whole = foldBatch(freshState(), fixes);

  let state = freshState();
  for (let i = 0; i < fixes.length; i += 5) state = foldBatch(state, fixes.slice(i, i + 5)).state;

  check(
    'a weak-signal baseline survives the batch boundary',
    Math.abs(state.distanceM - whole.state.distanceM) < 1,
    `${(fixes.length / 5).toFixed(0)} batches of 5 → ${state.distanceM.toFixed(0)} m, ` +
      `one batch of ${fixes.length} → ${whole.state.distanceM.toFixed(0)} m`,
  );
}

{
  // The guard that matters most: a walk the receiver was confident about must be
  // measured exactly as it was before any of this existed.
  const STEP_M = 9;
  const fixes = Array.from({ length: 120 }, (_, i) => fix(i, { northM: i * STEP_M, accM: 8 }));
  const out = foldBatch(freshState(), fixes);
  const truth = (fixes.length - 1) * STEP_M;
  check(
    'a confident walk is measured step by step, unchanged',
    Math.abs(out.state.distanceM - truth) < truth * 0.005 && out.points.every((p) => p.valid === 1),
    `${truth} m walked at 8 m accuracy → ${out.state.distanceM.toFixed(2)} m, ` +
      `${out.points.filter((p) => p.valid === 0).length} flagged`,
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

{
  // A bend a confident receiver reported is a bend, not noise: leave it alone.
  const M_PER_DEG_LNG = M_PER_DEG_LAT * Math.cos((LAT0 * Math.PI) / 180);
  const hairpin = (accM: number) => {
    const pts: { lat: number; lng: number; accM: number }[] = [];
    for (let d = -60; d <= 0; d += 15) pts.push({ lat: LAT0 + d / M_PER_DEG_LAT, lng: LNG0, accM });
    for (let d = 15; d <= 60; d += 15) pts.push({ lat: LAT0 - d / M_PER_DEG_LAT, lng: LNG0 + 12 / M_PER_DEG_LNG, accM });
    return pts;
  };
  const apexShift = (accM: number) => {
    const raw = hairpin(accM);
    const out = smoothTrack(raw);
    return Math.max(...raw.map((p, i) => haversineM(p.lat, p.lng, out[i].lat, out[i].lng)));
  };
  const trusted = apexShift(5);
  const doubted = apexShift(30);
  check(
    'a switchback stands where a confident receiver drew it',
    trusted < 0.001 && doubted > 2,
    'hairpin at 15 m spacing: fixes reporting +/-5 m move ' + trusted.toFixed(2) +
      ' m, the same shape reporting +/-30 m moves ' + doubted.toFixed(1) + ' m',
  );
}

{
  // Whatever the smoothing decides, it may only correct a fix within its own error bar.
  const M_PER_DEG_LNG = M_PER_DEG_LAT * Math.cos((LAT0 * Math.PI) / 180);
  // A wandering walk with the accuracy varying the way a real one does. However the
  // rule decides, a point may only ever be corrected within its own error bar.
  const raw = Array.from({ length: 80 }, (_, i) => ({
    lat: LAT0 + (Math.sin(i * 2.399963) * 9) / M_PER_DEG_LAT,
    lng: LNG0 + ((i * 9) + Math.cos(i * 1.7) * 4) / M_PER_DEG_LNG,
    accM: 6 + (i % 7) * 6,
  }));
  const out = smoothTrack(raw);
  const moves = raw.map((p, i) => haversineM(p.lat, p.lng, out[i].lat, out[i].lng));
  const withinOwnError = moves.every((m, i) => m <= (raw[i].accM ?? 15) + 1e-6);
  const smoothedSome = moves.filter((m) => m > 0.5).length;
  check(
    'a smoothed point never leaves the circle the receiver drew',
    withinOwnError && smoothedSome > 0,
    smoothedSome + ' of ' + moves.length + ' points were corrected, the furthest by ' +
      Math.max(...moves).toFixed(1) + ' m, none beyond its own +/-6 to 42 m',
  );
}

{
  // A pause splits a track. Fixes either side are not neighbours, and averaging one
  // into the other bends the line exactly where the walker stopped.
  const M_PER_DEG_LNG = M_PER_DEG_LAT * Math.cos((LAT0 * Math.PI) / 180);
  const leg = (fromM: number, at0: number) =>
    Array.from({ length: 6 }, (_, i) => ({
      lat: LAT0 + fromM / M_PER_DEG_LAT,
      lng: LNG0 + (i * 10) / M_PER_DEG_LNG,
      accM: 30,
      at: at0 + i * 4000,
    }));
  // A rest under trees: the walk resumes 30 m along and ten minutes later, with the
  // fixes doubting themselves enough that smoothing would otherwise run right through.
  const raw = [...leg(0, START), ...leg(30, START + 600_000)];
  const out = smoothTrack(raw);
  const moved = raw.map((p, i) => haversineM(p.lat, p.lng, out[i].lat, out[i].lng));
  const acrossTheGap = Math.max(moved[5], moved[6]);
  const joined = smoothTrack(raw.map((p) => ({ lat: p.lat, lng: p.lng, accM: p.accM })));
  const ifJoined = Math.max(
    haversineM(raw[5].lat, raw[5].lng, joined[5].lat, joined[5].lng),
    haversineM(raw[6].lat, raw[6].lng, joined[6].lat, joined[6].lng),
  );
  check(
    'smoothing never reaches across a pause',
    acrossTheGap < 0.001 && ifJoined > 10,
    'the fixes either side of a 10-minute gap move ' + acrossTheGap.toFixed(2) +
      ' m; treated as one stretch they would move ' + ifJoined.toFixed(0) + ' m',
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

  // C and D used to assert fixed baselines against a fixed canvas. Both of those relationships
  // now come out of `stickerLayout`, so they are asserted against the function in the crop block
  // below rather than against the constants it derives from.

  // E — the sticker shares the card's width so every x-constant in card.tsx is reused rather
  // than duplicated. Changing this silently un-centres the route and all three stat columns.
  check(
    'the sticker is the same width as the card',
    STICKER_W === 1080,
    `${STICKER_W}px, so the route translate and the three column centres carry over unchanged`,
  );
}

console.log('\nShare sticker crop — the canvas follows the route, not the other way round');
{
  // `projectTrack` centres a route in its box, so a wide walk left ~480px of transparent nothing
  // between the line and the stats — 39% of the canvas, on an image whose point is having no
  // background. These assert the crop closes that without ever cutting into the drawing.

  const BOX = { width: ROUTE_SIZE, height: ROUTE_SIZE, padTop: ROUTE_PAD, padRight: ROUTE_PAD, padBottom: ROUTE_PAD, padLeft: ROUTE_PAD };

  /** A route of a given width:height, as a rectangle traced at the equator. */
  const shaped = (aspect: number): Coord[] => [
    [0, 0],
    [aspect, 0],
    [aspect, 1],
    [0, 1],
    [0, 0],
  ];

  const inkOf = (pts: { x: number; y: number }[]) => ({
    top: Math.min(...pts.map((q) => q.y)) - INK_PAD,
    bottom: Math.max(...pts.map((q) => q.y)) + INK_PAD,
  });

  // A — the visible gap is the same for every route shape. This is the assert that fails if the
  // quantising remainder ever leaks back in above the stats instead of below the wordmark.
  let gapWorst = '';
  let gapOff = 0;
  for (const aspect of [6, 4, 2, 1, 0.5]) {
    const coords = shaped(aspect);
    const pts = projectTrack(coords, boundsOfCoords(coords)!, BOX);
    const layout = stickerLayout(pts);
    const gap = layout.valueY - (inkOf(pts).bottom - layout.routeDy);
    if (Math.abs(gap - STICKER_INK_GAP) > Math.abs(gapOff)) {
      gapOff = gap - STICKER_INK_GAP;
      gapWorst = `${aspect}:1 off by ${gapOff.toFixed(1)}`;
    }
  }
  check(
    'the route-to-stats gap is identical whatever the route shape',
    Math.abs(gapOff) < 0.001,
    gapOff === 0 ? `exactly ${STICKER_INK_GAP}px for every shape tested` : gapWorst,
  );

  // B — that gap is DERIVED from the layout it replaced, not typed in. Moving a baseline or the
  // route padding cannot silently change the spacing somebody sees.
  check(
    'the gap is derived from the layout, not a magic number',
    STICKER_INK_GAP === STICKER_STAT_VALUE_Y - (ROUTE_SIZE - ROUTE_PAD) - INK_PAD,
    `${STICKER_INK_GAP} = ${STICKER_STAT_VALUE_Y} - ${ROUTE_SIZE - ROUTE_PAD} - ${INK_PAD}`,
  );

  // C — ink is measured, not points. The MARKERS reach further than the line: r18 with a 14-wide
  // casing is 25, against the line casing's 14. Fails the moment somebody enlarges a marker.
  check(
    'the crop measures drawn ink, not path points',
    INK_PAD === MARKER_R + MARKER_CASING_W / 2 && INK_PAD >= CASING_W / 2,
    `${INK_PAD}px — the marker (${MARKER_R} + ${MARKER_CASING_W / 2}) reaches past the line casing (${CASING_W / 2})`,
  );

  // D — nothing is ever clipped, at either end, for any shape.
  let clipped = '';
  for (const aspect of [6, 4, 2, 1, 0.5]) {
    const coords = shaped(aspect);
    const pts = projectTrack(coords, boundsOfCoords(coords)!, BOX);
    const layout = stickerLayout(pts);
    const ink = inkOf(pts);
    if (layout.routeDy < 0 || ink.top - layout.routeDy < 0) clipped = `${aspect}:1`;
  }
  check(
    'no route is ever cropped into',
    clipped === '',
    clipped === '' ? 'ink top stays at or below zero after the shift, every shape' : `clipped at ${clipped}`,
  );

  // E — the canvas is quantised, ordered, and NEVER taller than the fixed layout it replaces,
  // which is what keeps every contrast and clearance figure measured against the old one valid.
  const MARK_DESCENT = 64 * 0.27;
  let bad = '';
  const heights: number[] = [];
  // Out to the extremes: nothing clamps the height any more, so this sweep IS the ceiling.
  for (const aspect of [100, 20, 6, 4, 2, 1, 0.5, 0.1, 0.01]) {
    const coords = shaped(aspect);
    const pts = projectTrack(coords, boundsOfCoords(coords)!, BOX);
    const l = stickerLayout(pts);
    heights.push(l.height);
    const ordered = l.valueY < l.labelY && l.labelY < l.brandY && l.brandY < l.height;
    const clears = l.brandY + MARK_DESCENT + TEXT_CASING_W.mark / 2 < l.height;
    if (l.height % 120 !== 0 || l.height > STICKER_H || !ordered || !clears) bad = `${aspect}:1`;
  }
  check(
    'the canvas is quantised, ordered, and never grows',
    bad === '',
    bad === '' ? `heights ${heights.join(', ')} — all multiples of 120, all <= ${STICKER_H}` : `wrong at ${bad}`,
  );

  // F — it actually crops. A wide route is the case that motivated this; if it still comes back
  // near the old fixed height the whole change is inert.
  const wide = shaped(4);
  const widePts = projectTrack(wide, boundsOfCoords(wide)!, BOX);
  const wideH = stickerLayout(widePts).height;
  check(
    'a wide route yields a visibly shorter sticker',
    wideH <= 840,
    `4:1 route gives ${wideH}px against the old fixed ${STICKER_H}px`,
  );

  // G — a track with nothing drawable still produces a valid sticker rather than a special case.
  const empty = stickerLayout([]);
  check(
    'a routeless track still lays out',
    empty.height % 120 === 0 && empty.valueY < empty.brandY && empty.brandY < empty.height,
    `stats-and-wordmark only, ${empty.height}px tall`,
  );
}

console.log('\nMoving time — a stop must not be credited as motion');
{
  // The jitter gate drops stationary fixes WITHOUT advancing the anchor, so the first fix after
  // a rest arrives with the whole rest behind it. `verdict.moving` takes the max of the Doppler
  // reading and the implied speed — right for labelling a point, wrong for paying out the
  // interval behind it — so a rest used to be certified as walking by the single fix that ended
  // it. Nothing divided by movingMs until a pace tile did, which is why it went unseen.

  const WALK_MS = 1.4;
  const STEP_M = WALK_MS * 3;
  const REST_M = 19 * STEP_M;

  // Walk 57 s, stand 60 s, walk 57 s. The standing fixes wander 0.8 m, well under MIN_MOVE_M, so
  // every one of them is dropped — while the phone still reports a Doppler speed, as it does
  // when somebody shifts their weight waiting at a light.
  const fixes: RawFix[] = [
    ...Array.from({ length: 20 }, (_, i) => fix(i, { northM: i * STEP_M, speedMs: WALK_MS })),
    ...Array.from({ length: 20 }, (_, i) =>
      fix(20 + i, { northM: REST_M + (i % 2 ? 0.8 : -0.8), speedMs: 0.9 }),
    ),
    ...Array.from({ length: 20 }, (_, i) =>
      fix(40 + i, { northM: REST_M + (i + 1) * STEP_M, speedMs: WALK_MS }),
    ),
  ];

  const movingS = foldBatch(freshState(), fixes).state.movingMs / 1000;
  check(
    'a 60 s rest is not counted as moving time',
    movingS <= 140,
    `${movingS.toFixed(0)} s credited across a 177 s stop-and-go walk — crediting on the fix's ` +
      `own speed paid the rest out in full and returned 177`,
  );

  // The other half, and the assert that fails if the gate or the cap is ever tightened too far:
  // this is a correction to stopped time, not a tax on moving time.
  check(
    'real walking is still credited',
    movingS >= 100,
    `${movingS.toFixed(0)} s — 114 s of walking plus the 3 s it took to cover the fix that ended the rest`,
  );

  const solid = Array.from({ length: 60 }, (_, i) =>
    fix(i, { northM: i * STEP_M, speedMs: WALK_MS }),
  );
  const solidS = foldBatch(freshState(), solid).state.movingMs / 1000;
  check(
    'an unbroken walk is credited in full',
    solidS >= 170,
    `${solidS.toFixed(0)} s of the 177 s walked without stopping`,
  );

  // A delivery gap somebody walked straight through — a screen lock, a service restart. The
  // implied speed across it is a walking speed, so all of it is motion, and it has to be
  // credited in FULL: a pace tile divides this interval's 200 m by whatever time is credited
  // for it. An earlier version capped the interval at 30 s and kept the distance, which turned
  // a two-minute lock into 6.7 m/s on a hike.
  const before = Array.from({ length: 20 }, (_, i) =>
    fix(i, { northM: i * STEP_M, speedMs: WALK_MS }),
  );
  const after = { ...fix(20, { northM: REST_M + 200, speedMs: WALK_MS }), at: fix(19).at + 120_000 };
  const gapOut = foldBatch(freshState(), [...before, after]).state;
  const gapS = gapOut.movingMs / 1000;
  const gapRate = gapOut.distanceM / gapS;
  check(
    'a gap walked through is credited in full, so the pace stays possible',
    Math.abs(gapS - 177) < 1 && gapRate < 2,
    `${gapS.toFixed(0)} s for 57 s walked + a 120 s lock, averaging ${gapRate.toFixed(2)} m/s over ${gapOut.distanceM.toFixed(0)} m`,
  );

  // A steep, slow climb: 10 m of progress every 23 s while the fix's own Doppler reads 0.8 m/s.
  // Implied speed is under the threshold on EVERY interval, so crediting on it alone recorded
  // an hour of climbing as no moving time at all. Each interval is now credited the time its
  // distance takes at the Doppler speed, so the rate comes out as exactly what the phone read.
  const climb = Array.from({ length: 30 }, (_, i) =>
    fix(i, { northM: i * 10, speedMs: 0.8, dtMs: 23_000 }),
  );
  const climbOut = foldBatch(freshState(), climb).state;
  const climbRate = climbOut.distanceM / (climbOut.movingMs / 1000);
  check(
    'a slow climb below the threshold is still credited, at the speed the phone read',
    climbOut.movingMs > 0 && Math.abs(climbRate - 0.8) < 0.01,
    `${(climbOut.movingMs / 1000).toFixed(0)} s over ${climbOut.distanceM.toFixed(0)} m -> ${climbRate.toFixed(3)} m/s against a Doppler of 0.8`,
  );
}

console.log('\nPace and speed — a rate is shown only when it means something');
{
  // These replace ONE stat cell for a run or a ride. Their whole job is dividing by
  // moving time, so they inherit every degenerate case that division has, and the app's
  // standing rule is that a figure the source does not carry does not appear.

  const KM = 1000;

  check(
    'a run pace reads in minutes per kilometre',
    formatPace(5 * KM, 25 * 60_000) === '5:00 /km' && formatPace(KM, 5.5 * 60_000) === '5:30 /km',
    `5 km in 25:00 -> ${formatPace(5 * KM, 25 * 60_000)}, 1 km in 5:30 -> ${formatPace(KM, 5.5 * 60_000)}`,
  );

  check(
    'a ride speed reads in kilometres per hour',
    formatSpeed(20 * KM, 60 * 60_000) === '20.0 km/h' && formatSpeed(30 * KM, 90 * 60_000) === '20.0 km/h',
    `20 km in an hour and 30 km in 90 min both -> ${formatSpeed(20 * KM, 60 * 60_000)}`,
  );

  // Seconds are rounded before the split. `Math.round(sec % 60)` gives `5:60 /km` at
  // 5:59.6, which is not a time.
  check(
    'a pace never renders sixty seconds',
    !/:60/.test(
      Array.from({ length: 4000 }, (_, i) => formatPace(KM, 300_000 + i * 37)).join(' '),
    ),
    '4000 paces across a 2.5-minute sweep, none of them ending :60',
  );

  // The degenerate set. Zero distance and zero time are the first second of every
  // recording; a negative or NaN is what a corrupted row would hand over.
  const degenerate: [string, number | null, number | null][] = [
    ['no distance yet', 0, 60_000],
    ['under the 50 m floor', 40, 60_000],
    ['no moving time yet', 5000, 0],
    ['null distance', null, 60_000],
    ['null moving time', 5000, null],
    ['negative distance', -100, 60_000],
    ['NaN distance', NaN, 60_000],
  ];
  const bad = degenerate.filter(
    ([, d, m]) => formatPace(d, m) !== '—' || formatSpeed(d, m) !== '—',
  );
  check(
    'every degenerate input renders an em dash, not a number',
    bad.length === 0,
    bad.length === 0
      ? `${degenerate.length} cases: ${degenerate.map(([n]) => n).join(', ')}`
      : `leaked a number for: ${bad.map(([n]) => n).join(', ')}`,
  );

  // Only the PACE is capped, and only because `600:00 /km` is a wider cell that says the
  // same nothing as an em dash. A speed has no such ceiling: 0.1 km/h is a slow reading,
  // not an unreadable one, and against moving time it is a real thing to have measured.
  check(
    'a walking pace past the cap dashes, while the same speed still reads',
    formatPace(100, 60 * 60_000) === '—' && formatSpeed(100, 60 * 60_000) === '0.1 km/h',
    `100 m in an hour -> pace ${formatPace(100, 60 * 60_000)}, speed ${formatSpeed(100, 60 * 60_000)}`,
  );

  // The 50 m floor exists so the first two fixes of a run do not swing the tile between
  // 2:00 and 20:00 while somebody watches. Just past it, a real figure must appear.
  check(
    'a rate appears as soon as there is enough distance for one',
    formatPace(60, 20_000) !== '—' && formatSpeed(60, 20_000) !== '—',
    `60 m in 20 s -> ${formatPace(60, 20_000)}, ${formatSpeed(60, 20_000)}`,
  );

  // The label is picked, never inferred, and a stored value can outlive the version that
  // wrote it — so anything unrecognised has to degrade to null rather than reach a UI.
  check(
    'an unknown stored activity degrades to null',
    asActivity('run') === 'run' &&
      asActivity('ski') === null &&
      asActivity(null) === null &&
      asActivity(undefined) === null,
    `'run' kept, 'ski' from some future build dropped, null and undefined pass through`,
  );
}

console.log('\nWarm-up — measured from the last service start, not the session start');
{
  // Pause stops the location service and resume restarts it, so the GNSS lock is cold again
  // hours into a session. Gating warm-up on `started_at` let the first post-resume fixes
  // through, and the first of them became the new anchor. These fold one real pause and
  // resume, deriving the warm-up reference from the session ROW exactly as db.ts does.

  const WALK = 1.4;
  const STEP = WALK * 3;

  // Walk for a minute past the session's own warm-up, then stop.
  const leg = Array.from({ length: 20 }, (_, i) => fix(i, { northM: i * STEP, speedMs: WALK }));
  const paused = foldBatch(freshState(), leg).state;
  const stoppedM = 19 * STEP;
  const resumeAt = leg[leg.length - 1].at + 2 * 3_600_000;

  // A cold lock after the restart. Good-looking accuracy, well inside ACC_DEGRADED_M, and
  // wandering 60–70 m in 3 s — about 23 m/s, under the 35 m/s gate. Nothing but warm-up can
  // catch these: they pass every other test the filter has.
  const cold: RawFix[] = [2, 5, 8, 11, 14].map((s, k) => ({
    ...fix(0, { northM: stoppedM + (k % 2 ? -10 : 60), speedMs: 0, accM: 8 }),
    at: resumeAt + s * 1_000,
  }));
  // Then settled, walking on from where they stopped.
  const settled: RawFix[] = Array.from({ length: 10 }, (_, i) => ({
    ...fix(0, { northM: stoppedM + (i + 1) * STEP, speedMs: WALK }),
    at: resumeAt + WARMUP_MS + 1_000 + i * 3_000,
  }));

  // The session row after the resume stamped it, and the same row from a database that
  // predates the column.
  const resumedRow = { started_at: START, service_started_at: resumeAt };
  const legacyRow = { started_at: START, service_started_at: null };

  const resumed = foldBatch({ ...paused, warmupFrom: warmupFromSession(resumedRow) }, [
    ...cold,
    ...settled,
  ]);
  const coldKept = resumed.points.filter((p) => p.at - resumeAt < WARMUP_MS).length;
  const addedM = resumed.state.distanceM - paused.distanceM;

  check(
    'fixes inside the warm-up after a resume are dropped',
    coldKept === 0,
    `${cold.length} cold-lock fixes in the first ${WARMUP_MS / 1000} s after resuming -> ${coldKept} kept`,
  );

  check(
    'the walk after the warm-up is still recorded',
    resumed.points.length === settled.length && Math.abs(addedM - settled.length * STEP) < 0.5,
    `${resumed.points.length} of ${settled.length} settled fixes kept, adding ${addedM.toFixed(1)} m ` +
      `for ${(settled.length * STEP).toFixed(1)} m walked`,
  );

  // The contrast, which is what makes the two checks above mean anything: the SAME fixes,
  // measured from the session start, sail through and invent distance.
  const legacy = foldBatch({ ...paused, warmupFrom: START }, [...cold, ...settled]);
  const legacyAddedM = legacy.state.distanceM - paused.distanceM;
  check(
    'measured from the session start, the same fixes would have invented distance',
    legacy.points.some((p) => p.at - resumeAt < WARMUP_MS) && legacyAddedM > addedM + 100,
    `from started_at: +${legacyAddedM.toFixed(0)} m for the same ${(settled.length * STEP).toFixed(0)} m walked`,
  );

  // A row written before the column existed — including a recording that was already open
  // when the app updated — must behave exactly as it did before, not lose its warm-up.
  check(
    'a row that predates the column falls back to the session start',
    warmupFromSession(legacyRow) === START && warmupFromSession(resumedRow) === resumeAt,
    `null -> started_at (${START}); stamped -> the resume (${resumeAt})`,
  );

  // A cached last-known position the OS hands over at start is stamped BEFORE the service
  // started. It is not fresh, and must not become the anchor either.
  const cached = { ...fix(0, { northM: stoppedM + 300, speedMs: 0 }), at: resumeAt - 90_000 };
  const cachedOut = foldBatch({ ...paused, warmupFrom: resumeAt }, [cached]);
  check(
    'a fix timestamped before the service started is dropped',
    cachedOut.points.length === 0 && cachedOut.state.distanceM === paused.distanceM,
    `a position from 90 s before the restart, 300 m away -> ${cachedOut.points.length} kept`,
  );
}

console.log(`\n=== ${failures === 0 ? 'ALL CHECKS PASSED' : `${failures} CHECK(S) FAILED`} ===\n`);
process.exit(failures === 0 ? 0 : 1);
