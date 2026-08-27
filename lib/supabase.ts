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

/**
 * Development breadcrumb for the account flow.
 *
 * The functions below swallow every failure on purpose, and three of them can fail
 * for a reason that is pure dashboard configuration — manual linking off, a template
 * missing its token — which looks identical on device to a bad password. In dev
 * builds say which. Stripped from release builds along with everything else behind
 * `__DEV__`. Deliberately not imported from `state/tripSync.ts`: that module imports
 * this one, and a cycle here would be paid for on every cold start.
 */
function trace(message: string, detail?: unknown): void {
  if (__DEV__) console.log(`[auth] ${message}`, detail ?? '');
}

/**
 * The answer when there is nothing to report.
 *
 * Anonymous rather than "unknown" on purpose. An unconfigured project, a cleared
 * store and a thrown call all mean the same thing to a screen: there is no account
 * here yet, offer to make one. A third state would only add a branch nothing needs.
 */
const SIGNED_OUT = {
  userId: null,
  email: null,
  isAnonymous: true,
  signedIn: false,
} as const;

/**
 * GoTrue error codes that mean "that address is already somebody's".
 *
 * Three rather than one because the same collision surfaces differently depending on
 * where the server catches it — the address itself, the user record, or the identity
 * row being linked. All three are the same fact to the caller, and all three should
 * lead to "sign in to that account instead", never to "try again".
 */
const TAKEN_CODES = new Set([
  'email_exists',
  'user_already_exists',
  'identity_already_exists',
]);

/**
 * Older GoTrue builds answer with a message and no code.
 *
 * Kept as a fallback rather than the primary test, because a message is prose the
 * server is free to reword and a code is a contract.
 */
const TAKEN_MESSAGE = /already (been )?registered|already exists/i;

function isAddressTaken(error: { code?: string; message: string }): boolean {
  return TAKEN_CODES.has(error.code ?? '') || TAKEN_MESSAGE.test(error.message);
}

/**
 * The server accepted the request and then could not send the mail.
 *
 * Measured, not guessed: with SMTP misconfigured, `updateUser({ email })` answers
 * `500 unexpected_failure` / "Error sending email change email". GoTrue rolls the
 * staged address change back when its mailer fails, so the user row is untouched and
 * nothing in the database records that anything was attempted.
 *
 * Worth its own reason because it is the one failure the person holding the phone can
 * do nothing about, and because telling them to check an address that was perfectly
 * correct sends them round a loop that cannot end. Every cause is server-side: SMTP
 * credentials, an unverified sender, or a provider that has not activated the account.
 */
function isMailerFailure(error: { status?: number; code?: string; message: string }): boolean {
  return (
    error.code === 'unexpected_failure' ||
    error.status === 500 ||
    /error sending/i.test(error.message)
  );
}

/** Too many requests. Supabase caps auth mail per hour, and the cap is low by default. */
function isRateLimited(error: { status?: number; code?: string; message: string }): boolean {
  return (
    error.status === 429 ||
    error.code === 'over_email_send_rate_limit' ||
    /rate limit/i.test(error.message)
  );
}

/**
 * Who the stored session belongs to.
 *
 * Reads local storage, not the network — `getSession()` resolves out of the same
 * kv-store the trips use — so a screen may call this on a ridge and get an answer at
 * once. Nothing here is on a critical path even by accident.
 *
 * `isAnonymous` comes from `is_anonymous` on the user, which GoTrue sets; it is not
 * inferred from a blank email, because the two diverge during an upgrade. A pending
 * address change is staged server-side, so `email` stays null until the code in
 * `verifyEmailOtp` confirms it — a non-null email here means verified.
 *
 * When the server omits `is_anonymous` entirely, fall back to "has no email". That
 * errs toward anonymous, which is the direction that keeps `signOutPermanent` from
 * destroying an account — and Talan has no phone auth, so email is the only other
 * way to be permanent.
 */
export async function getAuthState(): Promise<{
  userId: string | null;
  email: string | null;
  isAnonymous: boolean;
  signedIn: boolean;
}> {
  if (!supabase) return SIGNED_OUT;
  try {
    const { data } = await supabase.auth.getSession();
    const user = data.session?.user;
    if (!user) return SIGNED_OUT;
    return {
      userId: user.id,
      // `|| null`, not `?? null`: GoTrue sends `email: ''` for an anonymous user rather
      // than omitting the field, and `??` passes an empty string through untouched. Every
      // caller doing `auth.email ?? 'Guest'` would then render nothing at all.
      email: user.email || null,
      isAnonymous: user.is_anonymous ?? !user.email,
      signedIn: true,
    };
  } catch {
    return SIGNED_OUT;
  }
}

/**
 * Attach an email address to the account someone already has.
 *
 * This is the upgrade path `ensureSession()` promised: the user id does not change,
 * so every trip, check-in and contact row keyed to it stays exactly where it is. It
 * is an offer, never a gate — a caller that never reaches this must keep working,
 * and a failure here changes nothing about the trip on the device.
 *
 * REQUIRES "Allow manual linking" to be enabled in the Supabase dashboard
 * (Authentication → Sign In / Providers). Converting an anonymous user into a
 * permanent one is identity linking, and with that setting off the server refuses in
 * a way no client-side log explains — hence the dev trace below. If linking seems to
 * fail for every user on a fresh project, check that before reading any code.
 *
 * The address does not take effect yet: Supabase sends a confirmation and stages the
 * change until `verifyEmailOtp` succeeds.
 *
 * Four reasons rather than two, because they are four different problems and only one
 * of them is about the address:
 *
 *   `exists`  the address belongs to somebody — offer to sign in to that account.
 *   `mailer`  the server could not send. Nothing the user can do; nothing is wrong
 *             with what they typed. This one was previously reported as `failed`,
 *             which put "Check the address and try again" under a correct address and
 *             sent a real tester round a loop with no exit.
 *   `rate`    too many recent attempts. Waiting is the fix, so say that.
 *   `failed`  everything else, including manual linking being switched off.
 */
export async function linkEmail(
  email: string,
): Promise<{ ok: true } | { ok: false; reason: 'exists' | 'mailer' | 'rate' | 'failed' }> {
  if (!supabase) return { ok: false, reason: 'failed' };
  try {
    // A session is required — `updateUser` edits the *current* user, and there is no
    // current user without one. Normally the sync layer has already established one by
    // the time anybody reaches this screen, but "normally" is not a guarantee: on a
    // first launch it is a second and a half behind, and someone who goes straight to
    // Account beats it. Cheap when a session already exists, since it resolves out of
    // local storage.
    await ensureSession();

    const { error } = await supabase.auth.updateUser({ email });
    if (!error) return { ok: true };

    if (isAddressTaken(error)) return { ok: false, reason: 'exists' };
    if (isRateLimited(error)) {
      trace('linkEmail rate limited', error.message);
      return { ok: false, reason: 'rate' };
    }
    if (isMailerFailure(error)) {
      trace('linkEmail: server could not send — check custom SMTP', error.message);
      return { ok: false, reason: 'mailer' };
    }
    trace('linkEmail refused — is manual linking enabled?', error.message);
    return { ok: false, reason: 'failed' };
  } catch {
    return { ok: false, reason: 'failed' };
  }
}

/**
 * Confirm the address with the code from the email.
 *
 * The code path, not the magic link, and deliberately: a link has to come back into
 * the app through a deep link, which means a scheme, a router entry and a cold-start
 * case to get wrong — for a flow that is optional in the first place. A code is typed
 * into a field the user is already looking at and needs none of that.
 *
 * The code's LENGTH is `mailer_otp_length`, a per-project setting between 6 and 10.
 * Nothing here validates it — the token goes to the server as typed and the server
 * decides. See `CODE_MIN` in app/account.tsx for why the client refuses to hold an
 * opinion about a number it does not own.
 *
 * `email_change`, NOT `email`. `updateUser({ email })` on an existing user — which is
 * what `linkEmail` does, and an anonymous user is an existing user — stages an address
 * change and issues an **email-change** token. An `email` token is a different kind of
 * credential and verifying against it simply never matches, so the whole upgrade fails
 * at the last step with an unhelpful "invalid token". `EmailOtpType` is declared as
 * `... | (string & {})`, so the wrong value here type-checks perfectly: nothing but
 * this comment stands between the next reader and the same bug.
 *
 * REQUIRES the **Change Email Address** template to include `{{ .Token }}`
 * (Authentication → Email Templates). Not the Magic Link template — that one is never
 * sent by this flow. The stock template carries only a link, so without that edit the
 * mail arrives with no code in it and there is nothing for the user to type.
 *
 * If **Secure Email Change** is on, Supabase issues one OTP per address it has to
 * confirm. An anonymous user has no current address, so exactly one is sent and this
 * single call is enough. It would not be for a user changing an address they already
 * had — that path needs both codes, and does not exist in this app.
 *
 * On success the session is replaced with one for the now-permanent user — same id,
 * so nothing needs re-keying.
 */
export async function verifyEmailOtp(email: string, token: string): Promise<boolean> {
  if (!supabase) return false;
  try {
    const { error } = await supabase.auth.verifyOtp({ email, token, type: 'email_change' });
    if (error) {
      trace(
        'verifyEmailOtp failed — does the Change Email Address template include {{ .Token }}?',
        error.message,
      );
    }
    return !error;
  } catch {
    return false;
  }
}

/**
 * Set a password so the account can be signed back into.
 *
 * Only valid AFTER `verifyEmailOtp` has succeeded. A password on an account whose
 * address is still unconfirmed is a password with nothing to sign in as — the pair is
 * what makes the upgrade recoverable, and calling this first fails.
 */
export async function setPassword(password: string): Promise<boolean> {
  if (!supabase) return false;
  try {
    const { error } = await supabase.auth.updateUser({ password });
    if (error) trace('setPassword failed — is the email verified yet?', error.message);
    return !error;
  } catch {
    return false;
  }
}

/**
 * Sign in to an account that already exists, returning its user id.
 *
 * The way out of `linkEmail`'s `'exists'` branch. Note what it costs: this REPLACES
 * the anonymous session, so the old anonymous id is left behind and its server rows
 * are orphaned. That is survivable only because local storage is the source of truth
 * — the trips are still on the device and re-push under the new id on the next sync
 * — and a caller should say as much before offering it.
 *
 * Returns null on any failure, a wrong password included. The anonymous session is
 * left untouched in that case.
 */
export async function signInExisting(email: string, password: string): Promise<string | null> {
  if (!supabase) return null;
  try {
    const { data, error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) return null;
    return data.session?.user.id ?? null;
  } catch {
    return null;
  }
}

/**
 * Sign out — and refuse to, when the account is anonymous.
 *
 * THIS IS A DATA-LOSS TRAP, which is why the guard lives here rather than in a
 * caller. An anonymous user has no credentials by definition: nothing exists to sign
 * back in with, so signing out destroys the account irrecoverably and every row keyed
 * to that id — trips, check-ins, the contact who would be told where someone is —
 * becomes unreachable. There is no recovery flow because there is nothing to recover
 * with.
 *
 * So: `false` and no action unless the user is permanent. A caller wanting to offer
 * "sign out" to an anonymous user has to send them through `linkEmail` first; the
 * false return is the signal to do that, not an error to report.
 */
export async function signOutPermanent(): Promise<boolean> {
  if (!supabase) return false;
  const state = await getAuthState();
  if (!state.signedIn || state.isAnonymous) {
    trace('signOutPermanent refused — an anonymous account cannot be signed back into');
    return false;
  }
  try {
    const { error } = await supabase.auth.signOut();
    return !error;
  } catch {
    return false;
  }
}
