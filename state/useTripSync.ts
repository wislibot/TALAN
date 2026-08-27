/**
 * Drives {@link pushTrips} from the trip list, without ever getting in its way.
 *
 * The hard requirement is that this is invisible. It renders nothing, returns
 * nothing, blocks nothing, and reports no errors — a failed push is the expected
 * state for most of a trip, not an incident. What it owes the user is only that
 * when signal does come back, the push has already happened by the time they think
 * to wonder about it.
 *
 * Retries are attached to the two moments a phone plausibly has signal again:
 * something changed (so they are using the app), and the app came to the
 * foreground (so they took it out of a pocket). There is no polling timer —
 * waking a radio on a schedule for days would cost battery that the countdown on
 * the active-trip screen has a better claim to.
 */
import { useEffect, useRef } from 'react';
import { AppState } from 'react-native';

import { isSupabaseConfigured, supabase } from '@/lib/supabase';
import type { SavedTrip } from '@/state/TripContext';
import { adoptRemoteSavedTrails, pushSavedTrails, pushTrips } from '@/state/tripSync';

/** Long enough to coalesce a burst of edits, short enough to land before a lock. */
const DEBOUNCE_MS = 1500;

/**
 * @param onAdoptSaved Called with the merged bookmark set when signing in to an account
 *   that already had some. It must write them into local state — see
 *   {@link adoptRemoteSavedTrails} for why skipping this loses data.
 */
export function useTripSync(
  trips: SavedTrip[],
  savedTrailIds: string[],
  onAdoptSaved: (ids: string[]) => void,
): void {
  // Read through a ref so the foreground listener is mounted once and still sees
  // the current list — re-subscribing on every trip change would drop the retry.
  const latest = useRef(trips);
  latest.current = trips;

  const latestSaved = useRef(savedTrailIds);
  latestSaved.current = savedTrailIds;

  const adopt = useRef(onAdoptSaved);
  adopt.current = onAdoptSaved;

  /** Set when a push failed, so the next opportunity retries instead of skipping. */
  const pending = useRef(true);
  const inFlight = useRef(false);

  /**
   * Bumped whenever the data changes. Compared across a run to answer one question:
   * did anything change while this push was in the air?
   *
   * Without it a change made mid-run is lost. `run` returns early when one is already
   * in flight, so the debounce that fired for the new data does nothing — and then the
   * older run finishes and writes `pending = false`, clearing the retry that the new
   * data had armed. Bookmarks made this reachable in ordinary use: they change far more
   * often than a trip list does, so two edits inside one round trip is a Tuesday.
   */
  const revision = useRef(0);

  const run = useRef(async () => {
    if (inFlight.current) return;
    inFlight.current = true;
    const startedAt = revision.current;
    try {
      // Before anything is pushed, and only ever on the first run under a new account:
      // take on whatever bookmarks that account already had. Pushing first would prune
      // them — see adoptRemoteSavedTrails. The merged set is used for this run rather
      // than waiting for the state write to come back round through the ref.
      const merged = await adoptRemoteSavedTrails(latestSaved.current);
      if (merged) adopt.current(merged);
      const saved = merged ?? latestSaved.current;

      // Independent, and deliberately so: a trip list that will not land must not
      // hold a bookmark back, and a bookmark that fails must not make the app
      // re-push a whole trip history. `pushTrips` reports false for an empty list,
      // so an empty one is skipped rather than counted as a failure that would
      // retry on every foreground for the life of the install.
      const results = await Promise.all([
        latest.current.length ? pushTrips(latest.current) : true,
        pushSavedTrails(saved),
      ]);
      // Still pending if anything failed, or if the data moved underneath this run —
      // in which case what just landed is already stale.
      pending.current = results.some((ok) => !ok) || revision.current !== startedAt;
    } finally {
      inFlight.current = false;
    }
  }).current;

  useEffect(() => {
    if (!isSupabaseConfigured) return;
    revision.current += 1;
    pending.current = true;
    const id = setTimeout(() => void run(), DEBOUNCE_MS);
    return () => clearTimeout(id);
  }, [trips, savedTrailIds, run]);

  useEffect(() => {
    if (!isSupabaseConfigured) return;
    const sub = AppState.addEventListener('change', (next) => {
      if (next === 'active' && pending.current) void run();
    });
    return () => sub.remove();
  }, [run]);

  /**
   * The third moment a push is worth attempting: the account changed.
   *
   * Signing in to an existing account swaps the user id without touching the trip list
   * or the bookmark set, so neither of the effects above notices — the rows on this
   * phone would sit unpushed under the new id, and the account's own bookmarks would go
   * unadopted, until something else happened to background the app. On a phone somebody
   * has just signed in on and is still looking at, that can be a long time.
   */
  useEffect(() => {
    if (!isSupabaseConfigured || !supabase) return;
    const { data } = supabase.auth.onAuthStateChange((event) => {
      if (event === 'SIGNED_IN' || event === 'USER_UPDATED') {
        revision.current += 1;
        pending.current = true;
        void run();
      }
    });
    return () => data.subscription.unsubscribe();
  }, [run]);
}
