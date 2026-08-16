/**
 * CHECKPOINT 1, on-device half.
 *
 * `scripts/track-check.ts` proves the arithmetic and proves the SQL shape, but it
 * runs against `node:sqlite` on a laptop. This runs the real `appendPoints` against
 * real expo-sqlite on the real phone, because those are different questions: a
 * laptop SSD says nothing about how a mid-range Android handles 20,000 fsync-backed
 * inserts, and the phone is where the six-hour hike actually happens.
 *
 * Dev/checkpoint builds only — reached through the probe in Profile.
 */
import * as Location from 'expo-location';

import { TRACK_TASK, WARMUP_MS } from './constants';
import {
  appendPoints,
  createSession,
  finishSession,
  getSessionStats,
  resetAllTracks,
} from './db';
import type { RawFix } from './filter';

const LAT0 = 23.47;
const LNG0 = 120.957;
const M_PER_DEG_LAT = 111_320;

export interface BenchMark {
  at: number;
  msPerThousand: number;
}

export interface BenchResult {
  marks: BenchMark[];
  totalMs: number;
  accepted: number;
  dropped: number;
  distanceKm: number;
  ascentM: number;
  flat: boolean;
}

/**
 * Feed `total` synthetic fixes through the real write path in realistic batches.
 *
 * Destructive: drops every track first, so the measurement is not polluted by an
 * earlier run. Never call it on a device holding a track anyone cares about.
 *
 * Refuses to run while the location service is live, and discards its own session
 * afterwards. Both are scar tissue. The first version did neither, and on a phone
 * the result was genuinely misleading: the service was still recording, the
 * benchmark's session was the only one open, so real GPS fixes were appended into
 * a synthetic dataset. Its fabricated timestamps run 16.7 simulated hours into the
 * future, so the real fixes landed with SMALLER `at` values than rows before them —
 * `at` stopped being monotonic in `seq`, and every gap statistic computed from it
 * was nonsense. It read as "service stalled" when nothing had stalled.
 */
export async function runStorageBenchmark(
  total = 20_000,
  batchSize = 20,
  onProgress?: (done: number, of: number) => void,
): Promise<BenchResult> {
  if (await Location.hasStartedLocationUpdatesAsync(TRACK_TASK)) {
    throw new Error('stop the recording first — a live service would write into this run');
  }
  await resetAllTracks();

  const startedAt = Date.now();
  const sessionId = `bench-${startedAt}`;
  await createSession(sessionId, startedAt);

  const marks: BenchMark[] = [];
  const markEvery = Math.max(batchSize, Math.floor(total / 4));
  let accepted = 0;
  let dropped = 0;

  const t0 = Date.now();
  let sinceMark = t0;

  for (let i = 0; i < total; i += batchSize) {
    const batch: RawFix[] = Array.from({ length: batchSize }, (_, j) => {
      const n = i + j;
      return {
        // Clear of the warm-up window, or the gate discards the whole run.
        at: startedAt + WARMUP_MS + 1_000 + n * 3_000,
        lat: LAT0 + (n * 10) / M_PER_DEG_LAT,
        lng: LNG0,
        altM: 1000 + Math.sin(n / 50) * 60,
        accM: 8,
        speedMs: 3,
      };
    });

    const res = await appendPoints(sessionId, batch);
    accepted += res.accepted;
    dropped += res.dropped;

    const done = i + batchSize;
    if (done % markEvery === 0) {
      const now = Date.now();
      marks.push({ at: done, msPerThousand: ((now - sinceMark) / markEvery) * 1000 });
      sinceMark = now;
      onProgress?.(done, total);
    }
  }

  const totalMs = Date.now() - t0;
  const stats = await getSessionStats(sessionId);

  // Close it as discarded so nothing downstream mistakes 20,000 fabricated fixes
  // for a walk, and so a service started later cannot adopt it.
  await finishSession(sessionId, 'discarded');

  const first = marks[0]?.msPerThousand ?? 0;
  const last = marks[marks.length - 1]?.msPerThousand ?? 0;

  return {
    marks,
    totalMs,
    accepted,
    dropped,
    distanceKm: (stats?.distance_m ?? 0) / 1000,
    ascentM: stats?.ascent_m ?? 0,
    // Generous: the question is whether cost GROWS with table size, not whether the
    // phone is fast. A leading index or a scan would show up as a multiple, not 30%.
    flat: last < first * 3 + 50,
  };
}
