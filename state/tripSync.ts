/**
 * Pushing local trips to Supabase.
 *
 * One rule shapes everything here: **this module may never make the app worse when
 * it fails.** No function throws, none of them are awaited by a render, and every
 * one returns a plain boolean the caller is free to ignore. An unconfigured
 * project, a dead connection, and a three-day gap in coverage are all the same
 * case — nothing happened, try again later.
 *
 * Sync is one-way for now: device → server. The device is the only writer, so
 * there is no conflict to resolve, and pulling would introduce a way for a stale
 * server row to overwrite a trip someone is actually on.
 */
import { parseDate } from '@/components/trip/DatePickerSheet';
import type { Json } from '@/lib/database.types';
import { ensureSession, supabase } from '@/lib/supabase';
import type { CheckInRecord, SavedTrip } from '@/state/TripContext';

/**
 * Widen an interface to `Json` for a jsonb column.
 *
 * `Trail` is entirely strings, numbers and arrays of them, so it *is* valid JSON —
 * but the generated `Json` type is an index signature, and a plain interface never
 * satisfies one no matter how JSON-safe its fields are. This is that gap, isolated
 * to a single line, rather than an index signature bolted onto the app's own type
 * to satisfy the database's.
 */
function toJson<T>(value: T): Json {
  return value as unknown as Json;
}

/**
 * Development breadcrumb.
 *
 * This layer swallows every failure on purpose, which also means a broken schema,
 * a missing RLS policy and a flat tyre all look identical: nothing happens. In dev
 * builds say which, because otherwise the only way to find out is to go and read
 * the table. Stripped from release builds along with everything else behind
 * `__DEV__`.
 */
function trace(message: string, detail?: unknown): void {
  if (__DEV__) console.log(`[sync] ${message}`, detail ?? '');
}

/** `null` when the string is unparseable or empty — the column is nullable. */
function instant(formatted: string): string | null {
  const d = parseDate(formatted);
  return d ? d.toISOString() : null;
}

function millis(value: number | null | undefined): string | null {
  return value ? new Date(value).toISOString() : null;
}

/**
 * A trip as the `trips` table wants it.
 *
 * `local_id` carries the device's own id. The unique constraint on
 * (user_id, local_id) is what makes a retried push an update rather than a
 * duplicate — which matters because a retry after a dropped connection is the
 * normal case here, not the exceptional one.
 */
function toRow(trip: SavedTrip, userId: string) {
  return {
    user_id: userId,
    local_id: trip.id,
    trail: toJson(trip.trail),
    trip_name: trip.tripName || null,
    trusted_contact: trip.trustedContact || null,
    start_text: trip.startDate || null,
    return_text: trip.returnDate || null,
    start_at: instant(trip.startDate),
    return_at: instant(trip.returnDate),
    grace_hours: trip.graceHours,
    extra_hours: trip.extraHours,
    status: trip.status,
    check_in_count: trip.checkInCount,
    last_check_in_at: millis(trip.lastCheckIn),
    completed_at: millis(trip.completedAt),
  };
}

/**
 * Upsert every trip, then every check-in that has a trip to hang off.
 *
 * Trips go first because check-ins reference them, and the whole set goes in one
 * request each because someone coming back into signal at a trailhead has a short,
 * unreliable window — better one round trip than five.
 */
export async function pushTrips(trips: SavedTrip[]): Promise<boolean> {
  if (!supabase || trips.length === 0) return false;

  const userId = await ensureSession();
  if (!userId) {
    trace('no session — offline, or anonymous sign-in is disabled in the dashboard');
    return false;
  }

  try {
    const { data, error } = await supabase
      .from('trips')
      .upsert(trips.map((t) => toRow(t, userId)), { onConflict: 'user_id,local_id' })
      .select('id, local_id');

    if (error || !data) {
      trace('trips upsert failed', error?.message);
      return false;
    }

    // Server ids, keyed by the local id the device knows the trip as.
    const idByLocal = new Map(data.map((r) => [r.local_id as string, r.id as string]));
    await pushCheckIns(trips, idByLocal, userId);
    trace(`pushed ${data.length} trip(s)`);
    return true;
  } catch (e) {
    trace('trips push threw', e instanceof Error ? e.message : e);
    return false;
  }
}

/**
 * The check-in log.
 *
 * Append-only and idempotent on (trip_id, local_id), so re-pushing the whole log
 * after a week offline inserts only what is missing. `ignoreDuplicates` keeps the
 * already-stored rows untouched rather than rewriting them — a recorded position
 * is a historical fact and should never be edited by a later sync.
 */
async function pushCheckIns(
  trips: SavedTrip[],
  idByLocal: Map<string, string>,
  userId: string
): Promise<void> {
  if (!supabase) return;

  const rows = trips.flatMap((trip) => {
    const tripId = idByLocal.get(trip.id);
    if (!tripId) return [];
    return (trip.checkIns ?? []).map((c) => ({
      trip_id: tripId,
      user_id: userId,
      local_id: c.id,
      checked_in_at: new Date(c.at).toISOString(),
      lat: c.lat ?? null,
      lng: c.lng ?? null,
      accuracy_m: c.accuracyM ?? null,
      altitude_m: c.altitudeM ?? null,
    }));
  });

  if (rows.length === 0) return;

  try {
    const { error } = await supabase
      .from('trip_checkins')
      .upsert(rows, { onConflict: 'trip_id,local_id', ignoreDuplicates: true });
    if (error) trace('check-ins upsert failed', error.message);
    else trace(`pushed ${rows.length} check-in(s)`);
  } catch (e) {
    // The trips themselves landed, which is the part the contact's page needs.
    trace('check-ins push threw', e instanceof Error ? e.message : e);
  }
}

/**
 * The share token for a trip, creating one on first ask.
 *
 * One token per trip for the life of the trip: a link someone gave their mother
 * before leaving has to keep working for the whole trip, so this never rotates on
 * its own. Revoking is a separate, deliberate act.
 */
export async function ensureShareToken(localTripId: string): Promise<string | null> {
  if (!supabase) return null;

  const userId = await ensureSession();
  if (!userId) return null;

  try {
    const { data: trip } = await supabase
      .from('trips')
      .select('id')
      .eq('user_id', userId)
      .eq('local_id', localTripId)
      .maybeSingle();

    if (!trip) return null;

    const { data: existing } = await supabase
      .from('trip_shares')
      .select('token, revoked_at')
      .eq('trip_id', trip.id)
      .maybeSingle();

    if (existing && !existing.revoked_at) return existing.token as string;

    const { data: created, error } = await supabase
      .from('trip_shares')
      .upsert({ trip_id: trip.id, user_id: userId, revoked_at: null }, { onConflict: 'trip_id' })
      .select('token')
      .single();

    return error ? null : (created.token as string);
  } catch {
    return null;
  }
}

/** What a check-in log entry looks like on the wire, for the contact's page. */
export type { CheckInRecord };
