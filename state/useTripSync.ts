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

import { isSupabaseConfigured } from '@/lib/supabase';
import type { SavedTrip } from '@/state/TripContext';
import { pushTrips } from '@/state/tripSync';

/** Long enough to coalesce a burst of edits, short enough to land before a lock. */
const DEBOUNCE_MS = 1500;

export function useTripSync(trips: SavedTrip[]): void {
  // Read through a ref so the foreground listener is mounted once and still sees
  // the current list — re-subscribing on every trip change would drop the retry.
  const latest = useRef(trips);
  latest.current = trips;

  /** Set when a push failed, so the next opportunity retries instead of skipping. */
  const pending = useRef(true);
  const inFlight = useRef(false);

  const run = useRef(async () => {
    if (inFlight.current) return;
    inFlight.current = true;
    try {
      const ok = await pushTrips(latest.current);
      pending.current = !ok;
    } finally {
      inFlight.current = false;
    }
  }).current;

  useEffect(() => {
    if (!isSupabaseConfigured) return;
    pending.current = true;
    const id = setTimeout(() => void run(), DEBOUNCE_MS);
    return () => clearTimeout(id);
  }, [trips, run]);

  useEffect(() => {
    if (!isSupabaseConfigured) return;
    const sub = AppState.addEventListener('change', (next) => {
      if (next === 'active' && pending.current) void run();
    });
    return () => sub.remove();
  }, [run]);
}
