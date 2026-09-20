-- Talan — what a recorded track was: a hike, a walk, a run, or a ride.
--
-- Run once in the Supabase dashboard: SQL Editor → New query → paste → Run.
-- Written to be re-runnable, so a second run is harmless.
--
-- The label is chosen by the walker on the recording screen, never inferred. See
-- `lib/tracking/activity.ts` for the argument: detection would need a custom native
-- module, a fourth runtime permission and Play Services on an offline-first app, and
-- would still be unable to tell a hike from a walk — the distinction this app cares
-- most about and the one that shares a speed band.
--
-- Nullable, with no backfill and no default. Every report published before this column
-- existed has no answer, and guessing one from the numbers already stored would put a
-- fabricated claim under somebody's name in a feed. They stay blank and render exactly
-- as they do today.
--
-- Stored now rather than when something reads it: this is the one field here that can
-- never be reconstructed later. Distance and climb are in the geometry; what somebody
-- meant by a walk last month is only in their head.

alter table public.trip_reports add column if not exists activity text;

-- Constrained, unlike the device's own SQLite column — a phone writes only what its own
-- picker offers, but this table is reachable by anything holding a session token.
-- `not valid` so the existing rows (all null, which the check allows anyway) are not
-- re-scanned, and dropped first so a re-run replaces rather than collides.
alter table public.trip_reports drop constraint if exists trip_reports_activity_check;
alter table public.trip_reports
  add constraint trip_reports_activity_check
  check (activity is null or activity in ('hike', 'walk', 'run', 'ride'))
  not valid;

-- No policy changes. `activity` is one more column on a row whose ownership and
-- visibility are already decided by the policies 0004 put on this table, and adding a
-- column does not widen them.
