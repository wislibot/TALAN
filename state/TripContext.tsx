/**
 * Trip state — both the wizard's working draft and the trips that have been saved.
 *
 * The draft fields (trail, dates, contact…) are what Route → Contact → Download →
 * Confirm write to. `startTrip()` commits that draft into `trips` as a running trip;
 * from then on the active-trip screen reads the *saved* copy, so editing a new plan
 * later cannot disturb a trip that is already underway.
 *
 * Trips persist locally via expo-sqlite/kv-store and mirror to Supabase when it is
 * configured — see `state/useTripSync.ts`. Local storage stays the source of truth.
 *
 * There used to be a `downloads` map here (offline pack id -> enabled) driving three
 * toggles on the Download step. Only one of the three ever corresponded to anything
 * real, and even that one downloaded nothing; the step now talks to MapLibre's actual
 * offline packs and keeps no draft state of its own, because a pack either exists on
 * the device or it does not.
 */
import { createContext, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import Storage from 'expo-sqlite/kv-store';

import { formatDate } from '@/components/trip/DatePickerSheet';
import { SAVED, TRAILS, type Trail } from '@/data/mock';
import { trailByFeedId } from '@/data/trails';
import { SAVED_TRAILS_KEY, SAVED_TRAILS_OWNER_KEY } from '@/state/preferences';
import { useTripSync } from '@/state/useTripSync';

export interface AlertPrefs {
  line: boolean;
  email: boolean;
  weatherAck: boolean;
}

export type TripStatus = 'planned' | 'active' | 'completed';

/**
 * One "I'm OK" press, with wherever the phone thought it was at the time.
 *
 * The position is optional and stays optional. A check-in with no fix is still a
 * check-in — somebody pressed the button, which is the signal the whole dead-man's
 * switch turns on — and a trail under canopy or in a gully routinely has no fix at
 * the moment you stop to report in.
 */
export interface CheckInRecord {
  id: string;
  /** epoch ms */
  at: number;
  lat?: number;
  lng?: number;
  accuracyM?: number;
  altitudeM?: number;
}

/** Where the check-in happened, as the active-trip screen knows it. */
export interface CheckInFix {
  lat: number;
  lng: number;
  accuracyM?: number | null;
  altitudeM?: number | null;
}

/**
 * How many check-ins a trip keeps.
 *
 * A week-long trip checking in hourly is ~170 entries, and the log is rewritten to
 * local storage on every change. Capped, keeping the newest — the recent track is
 * what a search starts from.
 */
const MAX_CHECK_INS = 200;

/** A trip that has been committed, as opposed to the draft being edited. */
export interface SavedTrip {
  id: string;
  trail: Trail;
  tripName: string;
  startDate: string;
  returnDate: string;
  trustedContact: string;
  graceHours: number;
  status: TripStatus;
  /** epoch ms of the last "I'm safe" check-in, or null if none yet */
  lastCheckIn: number | null;
  /** hours added to the planned return deadline via "extend" */
  extraHours: number;
  /** how many times the user reported in, starting included */
  checkInCount: number;
  /**
   * The check-ins themselves, oldest first. Optional because trips written before
   * this existed are still on disk — read it as `trip.checkIns ?? []`.
   */
  checkIns?: CheckInRecord[];
  /** epoch ms the trip was closed out, for ordering the Past list */
  completedAt?: number;
}

export interface TripState {
  trail: Trail | null;
  tripName: string;
  startDate: string;
  returnDate: string;
  trustedContact: string;
  alerts: AlertPrefs;
  partnerIds: string[];
  graceHours: number;
  /** every committed trip, newest first */
  trips: SavedTrip[];
  /**
   * Forestry Agency TrailIDs the user has bookmarked.
   *
   * Ids rather than `Trail` objects: the catalogue ships in the bundle and is
   * resolved on device by `trailByFeedId`, so storing a copy of the trail would
   * freeze a snapshot of the feed into someone's saved list and quietly go stale
   * the next time the bundled data is updated.
   */
  savedTrailIds: string[];
}

export interface TripActions {
  setTrail: (t: Trail) => void;
  patch: (p: Partial<TripState>) => void;
  setAlert: (key: keyof AlertPrefs, value: boolean) => void;
  togglePartner: (id: string) => void;
  /** Commit the draft and arm the dead-man's switch. */
  startTrip: () => void;
  /** Arm the switch on a trip that was planned earlier. */
  startPlannedTrip: (id: string) => void;
  deleteTrip: (id: string) => void;
  /**
   * "I'm safe": the check-in that keeps the switch from firing. The fix is
   * optional — never gate the button on having one.
   */
  checkIn: (fix?: CheckInFix) => void;
  extendDeadline: (hours: number) => void;
  /** Close out the running trip — it moves to Past. */
  finishTrip: () => void;
  /**
   * Bookmark a trail, or remove the bookmark.
   *
   * Only meaningful for a trail carrying a `trailId`. `Trail.trailId` is optional —
   * the mock rows have none — and callers must not offer the control without one,
   * because a set keyed on names would collide the day two trails share one.
   */
  toggleSaved: (trailId: string) => void;
  reset: () => void;
}

interface TripValue extends TripState, TripActions {
  /** The one running trip, or null. At most one trip is ever active. */
  activeTrip: SavedTrip | null;
}

let seq = 0;
const nextId = (): string => `trip-${Date.now().toString(36)}-${seq++}`;

let checkSeq = 0;
/**
 * Ids for check-ins are generated on the device and are what makes syncing them
 * idempotent — a log re-pushed after a week offline inserts only what is missing.
 */
const nextCheckInId = (): string => `chk-${Date.now().toString(36)}-${checkSeq++}`;

/** A check-in record from an optional fix, dropping the keys we have no value for. */
function makeCheckIn(fix?: CheckInFix): CheckInRecord {
  return {
    id: nextCheckInId(),
    at: Date.now(),
    ...(fix
      ? {
          lat: fix.lat,
          lng: fix.lng,
          ...(fix.accuracyM != null ? { accuracyM: fix.accuracyM } : {}),
          ...(fix.altitudeM != null ? { altitudeM: fix.altitudeM } : {}),
        }
      : {}),
  };
}

/** Append, keeping the newest {@link MAX_CHECK_INS}. */
function appendCheckIn(log: CheckInRecord[] | undefined, entry: CheckInRecord): CheckInRecord[] {
  return [...(log ?? []), entry].slice(-MAX_CHECK_INS);
}

/** N days from today in the wizard's own date format. */
function daysFromNow(n: number): string {
  const d = new Date();
  d.setDate(d.getDate() + n);
  return formatDate(d.getFullYear(), d.getMonth(), d.getDate());
}

/**
 * Seed plans so the Trips list has something to show before there is a backend.
 *
 * Both trails are real entries in the bundled Forestry Agency feed, so the seeded
 * trips carry real geometry and their maps draw the actual route on first run. The
 * previous seed named 錐麓古道 and 加羅湖 — both genuine trails, neither in this feed
 * (it covers 林業署 national trails, not Taroko NP or unmaintained routes), which left
 * every map on the demo path falling back to the drawn placeholder.
 *
 * Dates are relative to today rather than hardcoded — a fixed future date silently
 * becomes a past one, which is exactly the state the wizard now refuses to create.
 */
const SEED_TRAILS = {
  /** 特富野古道 — 6.3 km old Tsou hunting trail on Alishan. */
  dayHike: 'Trail_345040000G_008100',
  /** 嘉明湖國家步道 — 13 km to 3,603 m, the classic two-day. */
  overnight: 'Trail_345040000G_013900',
} as const;

const seedTrips = (): SavedTrip[] => [
  {
    id: nextId(),
    trail: trailByFeedId(SEED_TRAILS.dayHike) ?? SAVED[0],
    tripName: '特富野古道 day hike',
    startDate: daysFromNow(9),
    returnDate: daysFromNow(9),
    trustedContact: 'Mom 媽媽',
    graceHours: 3,
    status: 'planned',
    lastCheckIn: null,
    extraHours: 0,
    checkInCount: 0,
  },
  {
    id: nextId(),
    trail: trailByFeedId(SEED_TRAILS.overnight) ?? TRAILS[4],
    tripName: '嘉明湖 overnight',
    startDate: daysFromNow(23),
    returnDate: daysFromNow(24),
    trustedContact: 'Wei Chen',
    graceHours: 3,
    status: 'planned',
    lastCheckIn: null,
    extraHours: 0,
    checkInCount: 0,
  },
];

const TRIPS_KEY = 'talan.trips.v1';

/**
 * Trips are read back synchronously so the list is correct on the first frame — an
 * async read would render an empty list and then pop, which on a screen whose whole
 * job is "what have I got planned" reads as data loss.
 *
 * Only the trips array is persisted. The wizard draft is deliberately not: a
 * half-finished plan surviving a relaunch would be more confusing than useful.
 */
function loadTrips(): SavedTrip[] {
  try {
    const raw = Storage.getItemSync(TRIPS_KEY);
    if (raw === null) return seedTrips(); // first run
    const parsed = JSON.parse(raw) as SavedTrip[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    // A corrupt or unreadable store must not stop the app booting; start clean.
    return [];
  }
}

/**
 * Bookmarks, read back synchronously for the same reason the trips are: the search
 * overlay and every trail row render a filled or hollow icon on the first frame, and
 * a bookmark that appears empty and then fills reads as "it forgot".
 */
function loadSavedTrails(): string[] {
  try {
    const raw = Storage.getItemSync(SAVED_TRAILS_KEY);
    if (raw === null) return [];
    const parsed = JSON.parse(raw) as unknown;
    // Filtered rather than trusted: this array is fed straight into a PostgREST
    // filter by the sync layer, and a non-string in it would land there as one.
    return Array.isArray(parsed) ? parsed.filter((v): v is string => typeof v === 'string') : [];
  } catch {
    // An unreadable store gives back the same `[]` as "nothing saved", and the sync
    // layer cannot tell those apart — it would read the empty set as an instruction to
    // delete every bookmark on the account. Dropping the ownership claim makes the next
    // push adopt the account's set before it is allowed to prune anything, which turns a
    // silent wipe into a silent recovery. See `adoptRemoteSavedTrails`.
    Storage.removeItem(SAVED_TRAILS_OWNER_KEY).catch(() => {});
    return [];
  }
}

const initialState = (): TripState => ({
  trail: null,
  tripName: '',
  startDate: '',
  returnDate: '',
  trustedContact: 'Mom 媽媽',
  alerts: { line: false, email: false, weatherAck: true },
  partnerIds: [],
  graceHours: 3,
  trips: loadTrips(),
  savedTrailIds: loadSavedTrails(),
});

const TripContext = createContext<TripValue | null>(null);

export function TripProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<TripState>(initialState);

  // Mirror the list to Supabase when there is a Supabase to mirror it to. Local
  // storage above stays the source of truth: this never reads back, so a stale
  // server row can never overwrite a trip somebody is currently on.
  // The third argument is not optional in effect: without it, signing in to an
  // account that already had bookmarks would delete them. See adoptRemoteSavedTrails.
  //
  // Unioned against current state rather than assigned over it. `ids` was snapshotted
  // before two network round trips, so a trail bookmarked while they were in flight is
  // missing from it — and a wholesale assignment would silently un-bookmark it, then
  // push that removal. Adoption only ever means "and also these", so a union is both
  // the safe merge and the honest one.
  useTripSync(state.trips, state.savedTrailIds, (ids) =>
    setState((s) => ({ ...s, savedTrailIds: [...new Set([...s.savedTrailIds, ...ids])] })),
  );

  // Write on change, skipping the initial render — that first value is what we just
  // read back, so persisting it again would only rewrite the file on every launch.
  const hydrated = useRef(false);
  useEffect(() => {
    if (!hydrated.current) {
      hydrated.current = true;
      return;
    }
    Storage.setItem(TRIPS_KEY, JSON.stringify(state.trips)).catch(() => {
      // Losing a write is survivable — the in-memory list stays correct for this
      // session, so failing loudly here would cost more than it saves.
    });
  }, [state.trips]);

  // Its own effect and its own hydration guard: bookmarks change far more often
  // than trips do, and sharing one effect would rewrite the whole trip list every
  // time somebody tapped a bookmark icon.
  const savedHydrated = useRef(false);
  useEffect(() => {
    if (!savedHydrated.current) {
      savedHydrated.current = true;
      return;
    }
    Storage.setItem(SAVED_TRAILS_KEY, JSON.stringify(state.savedTrailIds)).catch(() => {});
  }, [state.savedTrailIds]);

  const actions = useMemo<TripActions>(
    () => ({
      setTrail: (trail) => setState((s) => ({ ...s, trail })),
      patch: (p) => setState((s) => ({ ...s, ...p })),
      setAlert: (key, value) => setState((s) => ({ ...s, alerts: { ...s.alerts, [key]: value } })),
      togglePartner: (id) =>
        setState((s) => ({
          ...s,
          partnerIds: s.partnerIds.includes(id)
            ? s.partnerIds.filter((p) => p !== id)
            : [...s.partnerIds, id],
        })),

      startTrip: () =>
        setState((s) => {
          if (!s.trail) return s;
          // Setting off counts as the first check-in — it is the moment the switch
          // is armed, and the log should start from it rather than from whenever
          // the first button press happens to land.
          const first = makeCheckIn();
          const trip: SavedTrip = {
            id: nextId(),
            trail: s.trail,
            tripName: s.tripName,
            startDate: s.startDate,
            returnDate: s.returnDate,
            trustedContact: s.trustedContact,
            graceHours: s.graceHours,
            status: 'active',
            lastCheckIn: first.at,
            extraHours: 0,
            checkInCount: 1,
            checkIns: [first],
          };
          // Any trip already running is closed out: only one switch may be armed.
          const rest = s.trips.map((t) =>
            t.status === 'active' ? { ...t, status: 'completed' as const, completedAt: Date.now() } : t
          );
          return { ...s, trips: [trip, ...rest] };
        }),

      startPlannedTrip: (id) =>
        setState((s) => {
          const first = makeCheckIn();
          return {
            ...s,
            trips: s.trips.map((t) =>
              t.id === id
                ? {
                    ...t,
                    status: 'active' as const,
                    lastCheckIn: first.at,
                    extraHours: 0,
                    checkInCount: 1,
                    // Fresh log: starting a plan begins a trip, and a previous
                    // attempt's positions are not this trip's track.
                    checkIns: [first],
                  }
                : // Same rule as startTrip: only one switch may be armed.
                  t.status === 'active' ? { ...t, status: 'completed' as const, completedAt: Date.now() } : t
            ),
          };
        }),

      deleteTrip: (id) => setState((s) => ({ ...s, trips: s.trips.filter((t) => t.id !== id) })),

      checkIn: (fix) =>
        setState((s) => {
          const entry = makeCheckIn(fix);
          return {
            ...s,
            trips: s.trips.map((t) =>
              t.status === 'active'
                ? {
                    ...t,
                    lastCheckIn: entry.at,
                    checkInCount: t.checkInCount + 1,
                    checkIns: appendCheckIn(t.checkIns, entry),
                  }
                : t
            ),
          };
        }),

      extendDeadline: (hours) =>
        setState((s) => ({
          ...s,
          trips: s.trips.map((t) => (t.status === 'active' ? { ...t, extraHours: t.extraHours + hours } : t)),
        })),

      finishTrip: () =>
        setState((s) => ({
          ...s,
          trips: s.trips.map((t) =>
            t.status === 'active' ? { ...t, status: 'completed' as const, completedAt: Date.now() } : t
          ),
        })),

      toggleSaved: (trailId) =>
        setState((s) => ({
          ...s,
          savedTrailIds: s.savedTrailIds.includes(trailId)
            ? s.savedTrailIds.filter((id) => id !== trailId)
            : [trailId, ...s.savedTrailIds],
        })),

      reset: () => setState(initialState()),
    }),
    []
  );

  const value = useMemo<TripValue>(() => {
    const activeTrip = state.trips.find((t) => t.status === 'active') ?? null;
    return { ...state, ...actions, activeTrip };
  }, [state, actions]);

  return <TripContext.Provider value={value}>{children}</TripContext.Provider>;
}

export function useTrip(): TripValue {
  const ctx = useContext(TripContext);
  if (!ctx) throw new Error('useTrip must be used within TripProvider');
  return ctx;
}
