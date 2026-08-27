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
import Storage from 'expo-sqlite/kv-store';

import { parseDate } from '@/components/trip/DatePickerSheet';
import { SAVED_TRAILS_KEY, SAVED_TRAILS_OWNER_KEY } from '@/state/preferences';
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
 * Take on the bookmarks an account already has, before this device starts pruning them.
 *
 * The bug this exists to prevent is specific and destructive. Bookmarks are the only
 * thing here that is a *set* rather than an append-only log, so `pushSavedTrails` has
 * to delete server rows the device no longer holds. Sign in to an existing account from
 * a second phone and that phone's empty set is, by the same logic, an instruction to
 * delete every bookmark the account has. Twenty saved trails, gone, at the exact moment
 * somebody was expecting them to arrive.
 *
 * So the first push under a new user id is not a push at all: it reads the account's set
 * and unions it into the device's. A union is the one merge that cannot lose anything —
 * it never removes, so the module's founding rule that a stale server row must never
 * overwrite local state still holds. After that the device is on record as this
 * account's owner and prunes normally, which is what makes unsaving work at all.
 *
 * Returns the merged set when it changed, or null when there is nothing to adopt —
 * which is every call after the first for a given account, so this costs one extra
 * request per sign-in and none thereafter.
 */
export async function adoptRemoteSavedTrails(localIds: string[]): Promise<string[] | null> {
  if (!supabase) return null;

  const userId = await ensureSession();
  if (!userId) return null;

  try {
    if ((await Storage.getItem(SAVED_TRAILS_OWNER_KEY)) === userId) return null;

    const { data, error } = await supabase
      .from('saved_trails')
      .select('trail_id')
      .eq('user_id', userId);

    if (error) {
      // Claim nothing on a failed read. Recording ownership here would licence the
      // very prune this function exists to prevent.
      trace('saved trails adopt failed', error.message);
      return null;
    }

    const remote = (data ?? []).map((r) => r.trail_id);
    const merged = [...new Set([...localIds, ...remote])];

    // Order is the whole point. The set is written to the same key `TripContext` reads
    // at launch, and only then is ownership claimed. Reversed, a process death between
    // the two lines would leave the owner key asserting authority over a set this
    // device never received — and the next push would prune the difference, which is
    // the exact loss this function exists to prevent. The in-memory update that follows
    // via the caller is a mirror of what is already durable, not the thing itself.
    await Storage.setItem(SAVED_TRAILS_KEY, JSON.stringify(merged));
    await Storage.setItem(SAVED_TRAILS_OWNER_KEY, userId);

    // Same length means same set: `merged` starts as `localIds` and only ever grows.
    if (merged.length === localIds.length) return null;
    trace(`adopted ${merged.length - localIds.length} saved trail(s) from the account`);
    return merged;
  } catch (e) {
    trace('saved trails adopt threw', e instanceof Error ? e.message : e);
    return null;
  }
}

/**
 * The bookmarked-trail set.
 *
 * A set, not a log, and that changes the shape of the sync. Trips and check-ins are
 * append-only histories, so one upsert says everything. A set can also *shrink*, and
 * no upsert can express a removal — so this is two statements: add what is new, then
 * drop whatever the server still holds that the device no longer does.
 *
 * The insert ignores duplicates rather than overwriting. `created_at` is the only
 * ordering the set has, and rewriting it on every push would quietly reshuffle
 * someone's list into sync order.
 *
 * Keyed on the Forestry Agency TrailID, never the name — see 0003_saved_trails.sql.
 *
 * The prune is gated on this device being the recorded owner of the account's set, and
 * that gate lives HERE rather than in the caller on purpose. `adoptRemoteSavedTrails`
 * reports "nothing to adopt" and "the read failed" with the same `null`, so a caller
 * cannot tell them apart — and the second case means the device has NOT seen the
 * account's bookmarks and must not be deleting them. Guarding at the one place that
 * issues the DELETE covers every route into it, including any future caller that never
 * calls adopt at all.
 */
export async function pushSavedTrails(trailIds: string[]): Promise<boolean> {
  if (!supabase) return false;

  const userId = await ensureSession();
  if (!userId) {
    trace('no session for saved trails');
    return false;
  }

  // Feed ids look like `Trail_345040000G_008100`. The prune below interpolates them
  // into a PostgREST `in` list, which takes no bound parameters, so anything outside
  // this alphabet is dropped rather than escaped. Nothing in the bundled feed is.
  const ids = trailIds.filter((id) => /^[A-Za-z0-9_-]+$/.test(id));

  // Written only after a successful read of the account's set — see
  // `adoptRemoteSavedTrails`. Anything else, and this device is holding a set that was
  // never reconciled with the account's, which makes every id it lacks look like a
  // deliberate unsave rather than one it has simply never seen.
  const ownsRemoteSet = await Storage.getItem(SAVED_TRAILS_OWNER_KEY).catch(() => null);

  try {
    if (ids.length > 0) {
      const { error } = await supabase.from('saved_trails').upsert(
        ids.map((trail_id) => ({ user_id: userId, trail_id })),
        { onConflict: 'user_id,trail_id', ignoreDuplicates: true },
      );
      if (error) {
        trace('saved trails upsert failed', error.message);
        return false;
      }
    }

    // Additions have landed. Removals are a separate question, and the answer is no
    // unless this device has actually seen what the account holds.
    if (ownsRemoteSet !== userId) {
      trace('saved trails: additions only, this device has not adopted the account set');
      return false;
    }

    // An id the regex rejected is still a bookmark the user holds — it just cannot be
    // named in the filter below. Pruning "everything not in `ids`" would delete it from
    // the account, and if every id were rejected `ids` would be empty and the bare
    // delete-all branch would wipe the set outright. Nothing in the bundled feed trips
    // this, which is exactly why it would go unnoticed if it ever did.
    if (ids.length !== trailIds.length) {
      trace(`saved trails: ${trailIds.length - ids.length} unexpressible id(s), skipping prune`);
      return false;
    }

    // With an empty local set this deletes everything, which is the point: unsaving
    // the last trail has to reach the server too, or it comes back on next launch.
    // Reachable only past the guard above, so an empty set here means the user really
    // did unsave everything — not that a read failed before anyone looked.
    const prune = supabase.from('saved_trails').delete().eq('user_id', userId);
    const { error } = ids.length
      ? await prune.not('trail_id', 'in', `(${ids.join(',')})`)
      : await prune;

    if (error) {
      trace('saved trails prune failed', error.message);
      return false;
    }

    trace(`pushed ${ids.length} saved trail(s)`);
    return true;
  } catch (e) {
    trace('saved trails push threw', e instanceof Error ? e.message : e);
    return false;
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
