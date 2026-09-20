/**
 * The community feed: trail-condition reports people wrote after a trip.
 *
 * This module is the one place in Talan that genuinely needs the network. Everything
 * else — trips, tracks, bookmarks, totals — reads local storage and treats Supabase as a
 * mirror behind it, so every other screen is identical on a ridge with no signal. A feed
 * of what *other people* saw cannot be, and the honest consequence is that Home is the
 * first screen able to fail in a way the user has to be told about. `getFeed` returns
 * `null` for "could not reach it" and `[]` for "nothing has been written yet", because
 * those are different sentences on screen and collapsing them is how an app ends up
 * telling somebody their community is empty when their wifi is off.
 *
 * The writes keep the same discipline as `state/tripSync.ts`: nothing throws, nothing is
 * awaited by a render, and every failure is a value the caller may ignore.
 *
 * WHAT A REPORT MAY CLAIM is deliberately narrow. Distance and ascent live in the
 * device's own SQLite and never sync, and nothing links a recorded track to a trip —
 * `track_sessions.reference_track_id` exists and no caller has ever populated it. So a
 * report carries check-ins, whether the party closed out safely, and how long they were
 * out, all of which the server can vouch for. Showing a trail's *published* length as
 * though somebody had measured it would be the one kind of lie this app cannot afford.
 */
import type { Trail } from '@/data/mock';
import type { Json } from '@/lib/database.types';
import { ensureSession, supabase } from '@/lib/supabase';
import type { Activity } from '@/lib/tracking/activity';
import type { Coord, PreparedRoute } from '@/lib/tracking/simplify';

/** How many reports a page holds. Small: each card is tall and photo-free. */
export const FEED_PAGE = 20;

/** Which slice of the feed to read. */
export type FeedScope = 'recent' | 'mine';

/**
 * One report, already joined to its author and its useful-count.
 *
 * Flattened rather than nested, because `PostCard` should not have to know that the
 * author's name arrives through a foreign table.
 */
export interface FeedReport {
  id: string;
  userId: string;
  /** The author's chosen name, or null if they have not set one. */
  authorName: string | null;
  /**
   * The trail, when the report came out of a planned trip.
   *
   * Null for a freeroam recording, which by definition was not on a catalogued trail —
   * `place` names where it happened instead.
   */
  trail: Trail | null;
  /** Where it was, for a report with no trail. Reverse-geocoded, then author-edited. */
  place: string | null;
  title: string;
  body: string | null;
  headsUp: string | null;
  checkIns: number;
  safe: boolean;
  /** Wall clock from setting off to closing out, or null when the trip is unknown. */
  outMs: number | null;
  /**
   * Measured, unlike anything a trip report can offer.
   *
   * These come from the recorder's own accumulation over accepted fixes, so they are
   * what somebody walked rather than what a trail catalogue advertises. Null on a trip
   * report, which has no recording behind it.
   */
  distanceM: number | null;
  ascentM: number | null;
  movingMs: number | null;
  /** Whether a line is attached. The geometry itself is fetched only when opened. */
  hasRoute: boolean;
  createdAt: string;
  usefulCount: number;
  /** Whether the person reading has already marked this useful. */
  markedUseful: boolean;
}

/** What the compose screen collects. */
export interface DraftReport {
  /**
   * The device's own trip id (`trip-abc123`), not the server's uuid.
   *
   * The client has never held the server id — `state/tripSync.ts` pushes trips keyed on
   * `(user_id, local_id)` and keeps the mapping server-side. So the caller passes what it
   * knows and `publishReport` resolves it, the same way `ensureShareToken` does.
   */
  localTripId?: string | null;
  /**
   * The device's own `track_sessions.id`, when the report came from a recording.
   *
   * Carries a unique index with `user_id`, so tapping publish twice on one walk cannot
   * produce two posts about it — the database refuses the second rather than the UI
   * having to remember.
   */
  localSessionId?: string | null;
  trail?: Trail | null;
  place?: string | null;
  title: string;
  body?: string | null;
  headsUp?: string | null;
  checkIns?: number;
  safe?: boolean;
  outMs?: number | null;
  distanceM?: number | null;
  ascentM?: number | null;
  movingMs?: number | null;
  /**
   * What the author said the track was. Written on publish and read back by nothing —
   * deliberately, and not dead weight: it is the one field on this row that cannot be
   * reconstructed later. Distance and climb are in the geometry; what somebody meant by
   * a walk last month is only in their head. The feed can start showing it whenever it
   * wants to, against real data instead of a blank column.
   */
  activity?: Activity | null;
  /**
   * The line, already trimmed and simplified by `lib/tracking/simplify.ts`.
   *
   * Prepared by the caller rather than here, and deliberately: trimming is a privacy
   * operation that must happen on the device, and passing raw points into this module
   * would put the untrimmed track one forgotten argument away from being uploaded.
   */
  route?: PreparedRoute | null;
}

/** Dev-only breadcrumb, matching `state/tripSync.ts`. Stripped from release builds. */
function trace(message: string, detail?: unknown): void {
  if (__DEV__) console.log(`[feed] ${message}`, detail ?? '');
}

/**
 * Widen an interface to `Json` for a jsonb column.
 *
 * Same one-line gap `state/tripSync.ts` documents: `Trail` is entirely strings, numbers
 * and arrays of them, so it *is* valid JSON, but the generated `Json` type is an index
 * signature and a plain interface never satisfies one.
 */
function toJson<T>(value: T): Json {
  return value as unknown as Json;
}

/**
 * The select used by every scope.
 *
 * `report_useful(count)` is aggregated by PostgREST rather than by a counter column this
 * app would have to keep correct — it has a real foreign key to `trip_reports`, so the
 * embed resolves.
 *
 * The author's NAME is deliberately not embedded here, and that is not an oversight.
 * `trip_reports.user_id` references `auth.users`, and `profiles.id` references
 * `auth.users` — two arrows pointing at the same place is not a relationship PostgREST
 * can traverse, and asking it to try answers:
 *
 *   PGRST200 · "Searched for a foreign key relationship between 'trip_reports' and
 *   'profiles' in the schema 'public', but no matches were found."
 *
 * Adding that foreign key would fix the embed and break publishing: `profiles` is
 * populated lazily, only when somebody first chooses a name, so a real key would refuse
 * every report by an author who has not set one. Names are fetched in a second request
 * instead, exactly as the useful-marks are.
 *
 * `ponytail: one embed plus two small lookups per page. Denormalise only if the feed
 * ever measures slow — not before, and not without a measurement.`
 */
const SELECT =
  'id, user_id, trail, place, title, body, heads_up, check_ins, safe, out_ms, ' +
  'distance_m, ascent_m, moving_ms, has_route, created_at, ' +
  'useful:report_useful(count)';

/** Shape of one PostgREST row before it is flattened. */
interface RawRow {
  id: string;
  user_id: string;
  trail: unknown;
  place: string | null;
  title: string;
  body: string | null;
  heads_up: string | null;
  check_ins: number;
  safe: boolean;
  out_ms: number | null;
  distance_m: number | null;
  ascent_m: number | null;
  moving_ms: number | null;
  has_route: boolean;
  created_at: string;
  useful: { count: number }[] | null;
}

function flatten(row: RawRow, mine: Set<string>, names: Map<string, string | null>): FeedReport {
  return {
    id: row.id,
    userId: row.user_id,
    authorName: names.get(row.user_id) ?? null,
    trail: (row.trail as Trail | null) ?? null,
    place: row.place,
    title: row.title,
    body: row.body,
    headsUp: row.heads_up,
    checkIns: row.check_ins,
    safe: row.safe,
    outMs: row.out_ms,
    distanceM: row.distance_m,
    ascentM: row.ascent_m,
    movingMs: row.moving_ms,
    hasRoute: row.has_route,
    createdAt: row.created_at,
    usefulCount: row.useful?.[0]?.count ?? 0,
    markedUseful: mine.has(row.id),
  };
}

/**
 * A page of the feed.
 *
 * `null` means the request failed and the screen should say so. `[]` means there is
 * genuinely nothing to read — a different sentence, and the distinction is the reason
 * this does not simply return an array.
 *
 * `before` is a `created_at` cursor rather than an offset. Offsets skip and duplicate
 * rows when something is published mid-scroll, and a feed is exactly the kind of list
 * that grows while you are looking at it.
 */
export async function getFeed(
  scope: FeedScope = 'recent',
  before?: string,
): Promise<FeedReport[] | null> {
  if (!supabase) return null;

  const userId = await ensureSession();
  if (!userId) return null;

  try {
    let query = supabase
      .from('trip_reports')
      .select(SELECT)
      .order('created_at', { ascending: false })
      .limit(FEED_PAGE);

    if (scope === 'mine') query = query.eq('user_id', userId);
    if (before) query = query.lt('created_at', before);

    const { data, error } = await query;
    if (error || !data) {
      trace('feed read failed', error?.message);
      return null;
    }

    const rows = data as unknown as RawRow[];
    if (rows.length === 0) return [];

    // Two lookups over the ids already in hand, run together. Neither can be an embed:
    // the marks would need PostgREST to filter an embedded table by the reader's id,
    // and the names have no foreign key to travel along — see SELECT above.
    const ids = rows.map((r) => r.id);
    const authors = [...new Set(rows.map((r) => r.user_id))];
    const [marksResult, namesResult] = await Promise.all([
      supabase.from('report_useful').select('report_id').eq('user_id', userId).in('report_id', ids),
      supabase.from('profiles').select('id, display_name').in('id', authors),
    ]);

    const mine = new Set((marksResult.data ?? []).map((m) => m.report_id));
    // A missing profile row is normal, not an error: names are set the first time
    // somebody publishes, and every author predates that moment by at least one trip.
    const names = new Map((namesResult.data ?? []).map((p) => [p.id, p.display_name]));
    return rows.map((row) => flatten(row, mine, names));
  } catch (e) {
    trace('feed read threw', e instanceof Error ? e.message : e);
    return null;
  }
}

/**
 * One report, for its own screen.
 *
 * Shares `SELECT`, `flatten` and the two lookups with `getFeed` rather than reproducing
 * them — a detail view that disagreed with the card it was opened from about the useful
 * count would be a bug nobody thinks to look for.
 */
export async function getReport(id: string): Promise<FeedReport | null> {
  if (!supabase) return null;

  const userId = await ensureSession();
  if (!userId) return null;

  try {
    const { data, error } = await supabase
      .from('trip_reports')
      .select(SELECT)
      .eq('id', id)
      .maybeSingle();
    if (error || !data) return null;

    const row = data as unknown as RawRow;
    const [markResult, nameResult] = await Promise.all([
      supabase
        .from('report_useful')
        .select('report_id')
        .eq('user_id', userId)
        .eq('report_id', row.id),
      supabase.from('profiles').select('id, display_name').eq('id', row.user_id),
    ]);

    const mine = new Set((markResult.data ?? []).map((m) => m.report_id));
    const names = new Map((nameResult.data ?? []).map((pr) => [pr.id, pr.display_name]));
    return flatten(row, mine, names);
  } catch (e) {
    trace('getReport threw', e instanceof Error ? e.message : e);
    return null;
  }
}

/**
 * Publish a report.
 *
 * Refused by the database for an anonymous account — a restrictive policy on
 * `is_anonymous`, see `supabase/migrations/0004_trip_reports.sql`. The caller should
 * check `getAuthState().isAnonymous` first and offer the account screen instead, but
 * that check is a courtesy: the gate is server-side, where it cannot be skipped.
 *
 * Returns the new report's id, or null.
 */
export async function publishReport(draft: DraftReport): Promise<string | null> {
  if (!supabase) return null;

  const userId = await ensureSession();
  if (!userId) return null;

  try {
    // Best effort. A trip that never synced — recorded offline, or before an account
    // existed — has no server row to point at, and a report is worth publishing anyway.
    // The column is nullable precisely so this can fail without taking the report with it.
    let tripId: string | null = null;
    if (draft.localTripId) {
      const { data: trip } = await supabase
        .from('trips')
        .select('id')
        .eq('user_id', userId)
        .eq('local_id', draft.localTripId)
        .maybeSingle();
      tripId = trip?.id ?? null;
      if (!tripId) trace('trip not synced yet — publishing without a trip link');
    }

    const { data, error } = await supabase
      .from('trip_reports')
      .insert({
        user_id: userId,
        trip_id: tripId,
        local_session_id: draft.localSessionId ?? null,
        trail_id: draft.trail?.trailId ?? null,
        trail: draft.trail ? toJson(draft.trail) : null,
        place: draft.place?.trim() || null,
        title: draft.title,
        body: draft.body?.trim() || null,
        heads_up: draft.headsUp?.trim() || null,
        check_ins: draft.checkIns ?? 0,
        safe: draft.safe ?? false,
        out_ms: draft.outMs ?? null,
        distance_m: draft.distanceM ?? null,
        ascent_m: draft.ascentM ?? null,
        moving_ms: draft.movingMs ?? null,
        activity: draft.activity ?? null,
        // Set only once the line has actually landed, below. Claiming a route the
        // upload then failed to deliver would badge a post that opens to nothing.
        has_route: false,
      })
      .select('id')
      .single();

    if (error || !data) {
      trace('publish failed — anonymous account, or already published?', error?.message);
      return null;
    }

    if (draft.route && draft.route.coords.length > 1) {
      await attachRoute(data.id, draft.route, draft.ascentM ?? null);
    }
    return data.id;
  } catch (e) {
    trace('publish threw', e instanceof Error ? e.message : e);
    return null;
  }
}

/**
 * Attach a prepared line to a report that already exists.
 *
 * Three round trips rather than one, and the order is what makes a failure survivable.
 * The report goes up with `has_route: false`; the line follows; only then is the flag
 * set. Fail at the second step and there is a report with no line, which reads
 * correctly. Fail at the third and there is a line nothing points at, which is invisible
 * rather than broken. The one arrangement that cannot happen is a post advertising a
 * route that does not exist.
 */
async function attachRoute(
  reportId: string,
  route: PreparedRoute,
  ascentM: number | null,
): Promise<boolean> {
  if (!supabase) return false;
  try {
    const { error } = await supabase.from('report_routes').insert({
      report_id: reportId,
      coords: toJson(route.coords),
      point_count: route.pointCount,
      distance_m: route.distanceM,
      ascent_m: ascentM,
      trimmed_m: route.trimmedM,
    });
    if (error) {
      trace('route upload failed', error.message);
      return false;
    }
    const { error: flagError } = await supabase
      .from('trip_reports')
      .update({ has_route: true })
      .eq('id', reportId);
    if (flagError) trace('route landed but the flag did not', flagError.message);
    return true;
  } catch (e) {
    trace('route upload threw', e instanceof Error ? e.message : e);
    return false;
  }
}

/** One published line, with how much of each end its author kept back. */
export interface ReportRoute {
  coords: Coord[];
  pointCount: number;
  distanceM: number | null;
  ascentM: number | null;
  /** Metres removed from each end before publishing. 0 when trimming was turned off. */
  trimmedM: number;
}

/**
 * Fetch a report's line.
 *
 * Deliberately not part of the feed query — see `SELECT`. Twelve kilobytes per route
 * across a twenty-row page is a quarter of a megabyte of geometry nobody has asked to
 * see yet.
 */
export async function getRoute(reportId: string): Promise<ReportRoute | null> {
  if (!supabase) return null;
  try {
    const { data, error } = await supabase
      .from('report_routes')
      .select('coords, point_count, distance_m, ascent_m, trimmed_m')
      .eq('report_id', reportId)
      .maybeSingle();
    if (error || !data) return null;
    return {
      coords: data.coords as unknown as Coord[],
      pointCount: data.point_count,
      distanceM: data.distance_m,
      ascentM: data.ascent_m,
      trimmedM: data.trimmed_m,
    };
  } catch {
    return null;
  }
}

/** A route this person kept, ready to walk. */
export interface SavedRoute {
  id: string;
  name: string;
  coords: Coord[];
  pointCount: number;
  distanceM: number | null;
  ascentM: number | null;
  createdAt: string;
}

/**
 * Keep somebody else's line.
 *
 * Stores a COPY of the coordinates rather than a pointer at the original. Somebody
 * standing at a trailhead intending to follow this must not find it gone because its
 * author deleted the post last week — and the moment they need it is the moment they
 * are least able to do anything about it.
 *
 * Unlike publishing, this needs no account: saving creates nothing anybody else can see,
 * so gating it would be a wall with nothing behind it.
 */
export async function saveRoute(
  name: string,
  route: { coords: Coord[]; distanceM: number | null; ascentM: number | null },
  sourceReportId?: string | null,
): Promise<string | null> {
  if (!supabase) return null;
  const userId = await ensureSession();
  if (!userId) return null;
  try {
    const { data, error } = await supabase
      .from('saved_routes')
      .insert({
        user_id: userId,
        source_report_id: sourceReportId ?? null,
        name: name.trim() || 'Route',
        coords: toJson(route.coords),
        point_count: route.coords.length,
        distance_m: route.distanceM,
        ascent_m: route.ascentM,
      })
      .select('id')
      .single();
    if (error || !data) {
      trace('saveRoute failed', error?.message);
      return null;
    }
    return data.id;
  } catch {
    return null;
  }
}

/** Everything this person has kept, newest first. */
export async function getSavedRoutes(): Promise<SavedRoute[]> {
  if (!supabase) return [];
  const userId = await ensureSession();
  if (!userId) return [];
  try {
    const { data } = await supabase
      .from('saved_routes')
      .select('id, name, coords, point_count, distance_m, ascent_m, created_at')
      .eq('user_id', userId)
      .order('created_at', { ascending: false });
    return (data ?? []).map((r) => ({
      id: r.id,
      name: r.name,
      coords: r.coords as unknown as Coord[],
      pointCount: r.point_count,
      distanceM: r.distance_m,
      ascentM: r.ascent_m,
      createdAt: r.created_at,
    }));
  } catch {
    return [];
  }
}

/** One kept route, for the follow screen. */
export async function getSavedRoute(id: string): Promise<SavedRoute | null> {
  const all = await getSavedRoutes();
  return all.find((r) => r.id === id) ?? null;
}

/** Drop one. Owner-only, and the database is what enforces that. */
export async function deleteSavedRoute(id: string): Promise<boolean> {
  if (!supabase) return false;
  try {
    const { error } = await supabase.from('saved_routes').delete().eq('id', id);
    return !error;
  } catch {
    return false;
  }
}

/** Retract a report. Only its author can, and the database is what enforces that. */
export async function deleteReport(id: string): Promise<boolean> {
  if (!supabase) return false;
  try {
    const { error } = await supabase.from('trip_reports').delete().eq('id', id);
    return !error;
  } catch {
    return false;
  }
}

/**
 * Mark a report useful, or take the mark back.
 *
 * `next` is passed in rather than read from the server first. The caller already knows
 * what the icon is showing, and a read-then-write would make one tap two round trips on
 * a connection that may not have them to spare.
 *
 * Returns whether the write landed, so the caller can put an optimistic toggle back.
 */
export async function setUseful(reportId: string, next: boolean): Promise<boolean> {
  if (!supabase) return false;

  const userId = await ensureSession();
  if (!userId) return false;

  try {
    if (next) {
      // `ignoreDuplicates`, because marking twice is not an error — the primary key
      // already guarantees one mark per person, so a repeat is simply a no-op.
      const { error } = await supabase
        .from('report_useful')
        .upsert({ report_id: reportId, user_id: userId }, { ignoreDuplicates: true });
      if (error) trace('mark useful failed — anonymous account?', error.message);
      return !error;
    }
    const { error } = await supabase
      .from('report_useful')
      .delete()
      .eq('report_id', reportId)
      .eq('user_id', userId);
    return !error;
  } catch (e) {
    trace('setUseful threw', e instanceof Error ? e.message : e);
    return false;
  }
}

/**
 * The name a report is published under.
 *
 * `profiles` had no rows at all before the feed existed — it was created in 0001 and
 * never written to, because nothing had needed a name until somebody's words were going
 * to appear next to one.
 */
export async function getDisplayName(): Promise<string | null> {
  if (!supabase) return null;
  const userId = await ensureSession();
  if (!userId) return null;
  try {
    const { data } = await supabase
      .from('profiles')
      .select('display_name')
      .eq('id', userId)
      .maybeSingle();
    return data?.display_name ?? null;
  } catch {
    return null;
  }
}

/** Set it. Upsert, because the row may never have existed. */
export async function setDisplayName(name: string): Promise<boolean> {
  if (!supabase) return false;
  const userId = await ensureSession();
  if (!userId) return false;
  try {
    const { error } = await supabase
      .from('profiles')
      .upsert({ id: userId, display_name: name.trim() || null });
    if (error) trace('setDisplayName failed', error.message);
    return !error;
  } catch {
    return false;
  }
}
