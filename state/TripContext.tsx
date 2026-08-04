/**
 * Trip-setup state shared across the Route -> Contact -> Download -> Confirm flow,
 * mirroring the prototype's cross-step data (currentTrail, dates, contacts, partners,
 * downloads, grace period). Mock/local only — no backend this pass.
 */
import { createContext, useContext, useMemo, useState, type ReactNode } from 'react';
import { DOWNLOAD_ITEMS, type Trail } from '@/data/mock';

export interface AlertPrefs {
  line: boolean;
  email: boolean;
  weatherAck: boolean;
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
  /** the trip has been started and the safety loop is running */
  started: boolean;
  /** epoch ms of the last "I'm safe" check-in, or null if none yet */
  lastCheckIn: number | null;
  /** hours added to the planned return deadline via "extend" */
  extraHours: number;
}

export interface TripActions {
  setTrail: (t: Trail) => void;
  patch: (p: Partial<TripState>) => void;
  setAlert: (key: keyof AlertPrefs, value: boolean) => void;
  togglePartner: (id: string) => void;
  setDownload: (id: string, enabled: boolean) => void;
  setAllDownloads: (enabled: boolean) => void;
  /** begin the safety loop — called when the wizard's Confirm step finishes */
  startTrip: () => void;
  /** "I'm safe": records the check-in that keeps the dead-man's switch from firing */
  checkIn: () => void;
  extendDeadline: (hours: number) => void;
  reset: () => void;
}

const defaultDownloads = (): Record<string, boolean> =>
  Object.fromEntries(DOWNLOAD_ITEMS.map((it) => [it.id, it.enabled]));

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
  started: false,
  lastCheckIn: null,
  extraHours: 0,
});

const TripContext = createContext<(TripState & TripActions) | null>(null);

export function TripProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<TripState>(initialState);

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
      startTrip: () => setState((s) => ({ ...s, started: true, lastCheckIn: Date.now() })),
      checkIn: () => setState((s) => ({ ...s, lastCheckIn: Date.now() })),
      extendDeadline: (hours) => setState((s) => ({ ...s, extraHours: s.extraHours + hours })),
      reset: () => setState(initialState()),
    }),
    []
  );

  const value = useMemo(() => ({ ...state, ...actions }), [state, actions]);
  return <TripContext.Provider value={value}>{children}</TripContext.Provider>;
}

export function useTrip(): TripState & TripActions {
  const ctx = useContext(TripContext);
  if (!ctx) throw new Error('useTrip must be used within TripProvider');
  return ctx;
}
