/**
 * The Supabase client, and the one place that decides whether there is a backend
 * at all.
 *
 * Talan has to work with no signal, so nothing here may be on a critical path.
 * `state/TripContext.tsx` remains the source of truth for trips — it reads and
 * writes local storage synchronously — and Supabase is a reconciliation layer
 * behind it. If the project is unconfigured, the network is down, or the user is
 * on a ridge for three days, every screen must behave exactly as it does today.
 *
 * That is why `supabase` is nullable rather than a client pointed at a dummy URL:
 * an unconfigured build should skip sync entirely, not spend the trip retrying
 * requests that cannot succeed.
 */
import 'react-native-url-polyfill/auto';

import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import Storage from 'expo-sqlite/kv-store';
import { AppState } from 'react-native';

import type { Database } from '@/lib/database.types';

const url = process.env.EXPO_PUBLIC_SUPABASE_URL;
const anonKey = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;

/** True when .env carries both values — see .env.example. */
export const isSupabaseConfigured = !!url && !!anonKey;

/**
 * Session storage.
 *
 * The same store the trips use, on purpose. Auth that lives somewhere else can
 * expire independently of the data it guards, and the failure mode — a trip saved
 * on device that can no longer be pushed because the session vanished — is
 * invisible until someone is overdue and their contact was never told.
 */
const sessionStore = {
  getItem: (key: string) => Storage.getItem(key),
  setItem: (key: string, value: string) => Storage.setItem(key, value),
  removeItem: (key: string) => Storage.removeItem(key),
};

export const supabase: SupabaseClient<Database> | null = isSupabaseConfigured
  ? createClient<Database>(url!, anonKey!, {
      auth: {
        storage: sessionStore,
        autoRefreshToken: true,
        persistSession: true,
        // No URL to read a session out of on native, and leaving this on makes
        // the client wait on something that never arrives.
        detectSessionInUrl: false,
      },
    })
  : null;

/**
 * Refresh tokens only while the app is actually in front of someone.
 *
 * Supabase's own guidance for React Native. The timer is otherwise happy to wake
 * a backgrounded phone every hour, which on a multi-day trip is battery spent on
 * nothing — and battery is a safety resource here, not a comfort one.
 */
if (supabase) {
  AppState.addEventListener('change', (next) => {
    if (next === 'active') void supabase.auth.startAutoRefresh();
    else void supabase.auth.stopAutoRefresh();
  });
}

/**
 * Resolve a user id, signing in anonymously the first time.
 *
 * Anonymous rather than a signup form: this is a safety tool, and a registration
 * wall between someone and the screen that tells their family where they are is
 * the wrong trade. The anonymous user can be upgraded to a real account later
 * without losing its rows, because the id does not change.
 *
 * Returns null when there is no client or the call fails — every caller treats
 * that as "stay local", never as an error worth showing.
 */
export async function ensureSession(): Promise<string | null> {
  if (!supabase) return null;
  try {
    const { data } = await supabase.auth.getSession();
    if (data.session?.user.id) return data.session.user.id;

    const { data: created, error } = await supabase.auth.signInAnonymously();
    if (error) return null;
    return created.session?.user.id ?? null;
  } catch {
    // Offline. Not a failure — just not now.
    return null;
  }
}
