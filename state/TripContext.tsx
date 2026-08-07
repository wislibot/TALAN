/**
 * Trip state — both the wizard's working draft and the trips that have been saved.
 *
 * The draft fields (trail, dates, contact, downloads…) are what Route → Contact →
 * Download → Confirm write to. `startTrip()` commits that draft into `trips` as a
 * running trip; from then on the active-trip screen reads the *saved* copy, so editing
 * a new plan later cannot disturb a trip that is already underway.
 *
 * Mock/local only — no backend, and nothing survives a reload.
 */
import { createContext, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import Storage from 'expo-sqlite/kv-store';

import { formatDate } from '@/components/trip/DatePickerSheet';
import { DOWNLOAD_ITEMS, SAVED, TRAILS, type Trail } from '@/data/mock';
import { trailByFeedId } from '@/data/trails';

export interface AlertPrefs {
  line: boolean;
  email: boolean;
  weatherAck: boolean;
}

export type TripStatus = 'planned' | 'active' | 'completed';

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
  /** download item id -> enabled */
  downloads: Record<string, boolean>;
  /** every committed trip, newest first */
  trips: SavedTrip[];
}

export interface TripActions {
  setTrail: (t: Trail) => void;
  patch: (p: Partial<TripState>) => void;
  setAlert: (key: keyof AlertPrefs, value: boolean) => void;
  togglePartner: (id: string) => void;
  setDownload: (id: string, enabled: boolean) => void;
  setAllDownloads: (enabled: boolean) => void;
  /** Commit the draft and arm the dead-man's switch. */
  startTrip: () => void;
  /** Arm the switch on a trip that was planned earlier. */
  startPlannedTrip: (id: string) => void;
  deleteTrip: (id: string) => void;
  /** "I'm safe": the check-in that keeps the switch from firing. */
  checkIn: () => void;
  extendDeadline: (hours: number) => void;
  /** Close out the running trip — it moves to Past. */
  finishTrip: () => void;
  reset: () => void;
}

interface TripValue extends TripState, TripActions {
  /** The one running trip, or null. At most one trip is ever active. */
  activeTrip: SavedTrip | null;
}

const defaultDownloads = (): Record<string, boolean> =>
  Object.fromEntries(DOWNLOAD_ITEMS.map((it) => [it.id, it.enabled]));

let seq = 0;
const nextId = (): string => `trip-${Date.now().toString(36)}-${seq++}`;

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

const initialState = (): TripState => ({
  trail: null,
  tripName: '',
  startDate: '',
  returnDate: '',
  trustedContact: 'Mom 媽媽',
  alerts: { line: false, email: false, weatherAck: true },
  partnerIds: [],
  graceHours: 3,
  downloads: defaultDownloads(),
  trips: loadTrips(),
});

const TripContext = createContext<TripValue | null>(null);

export function TripProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<TripState>(initialState);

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
      setDownload: (id, enabled) => setState((s) => ({ ...s, downloads: { ...s.downloads, [id]: enabled } })),
      setAllDownloads: (enabled) =>
        setState((s) => ({ ...s, downloads: Object.fromEntries(Object.keys(s.downloads).map((k) => [k, enabled])) })),

      startTrip: () =>
        setState((s) => {
          if (!s.trail) return s;
          const trip: SavedTrip = {
            id: nextId(),
            trail: s.trail,
            tripName: s.tripName,
            startDate: s.startDate,
            returnDate: s.returnDate,
            trustedContact: s.trustedContact,
            graceHours: s.graceHours,
            status: 'active',
            lastCheckIn: Date.now(),
            extraHours: 0,
            checkInCount: 1,
          };
          // Any trip already running is closed out: only one switch may be armed.
          const rest = s.trips.map((t) =>
            t.status === 'active' ? { ...t, status: 'completed' as const, completedAt: Date.now() } : t
          );
          return { ...s, trips: [trip, ...rest] };
        }),

      startPlannedTrip: (id) =>
        setState((s) => ({
          ...s,
          trips: s.trips.map((t) =>
            t.id === id
              ? { ...t, status: 'active' as const, lastCheckIn: Date.now(), extraHours: 0, checkInCount: 1 }
              : // Same rule as startTrip: only one switch may be armed.
                t.status === 'active' ? { ...t, status: 'completed' as const, completedAt: Date.now() } : t
          ),
        })),

      deleteTrip: (id) => setState((s) => ({ ...s, trips: s.trips.filter((t) => t.id !== id) })),

      checkIn: () =>
        setState((s) => ({
          ...s,
          trips: s.trips.map((t) =>
            t.status === 'active' ? { ...t, lastCheckIn: Date.now(), checkInCount: t.checkInCount + 1 } : t
          ),
        })),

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
