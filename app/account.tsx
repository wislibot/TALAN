/**
 * Account — turning the phone-only account into one that can move to another phone.
 *
 * `lib/supabase.ts` signs everybody in anonymously on first launch, and its header says
 * why: "a registration wall between someone and the screen that tells their family where
 * they are is the wrong trade." Nothing about that changes here. This screen is an
 * *offer*, reachable only from a card the user chooses to tap, and every other screen in
 * the app works forever without it.
 *
 * What it buys is portability. The anonymous user is a real user with a real id, so
 * attaching an email keeps that id — every trip, check-in and bookmark already keyed to
 * it stays exactly where it is. That is the whole upgrade: nothing moves, nothing is
 * re-uploaded, an address is simply added.
 *
 * Two ways in, and both attach to the SAME anonymous user rather than creating a new
 * one:
 *
 *   Google  one tap, no code, no password
 *   Email   email → code → (password), the third step optional
 *
 * Google goes through the web OAuth flow rather than a native sign-in module, and that
 * is a cost decision rather than a taste one: the redirect comes back through the
 * `talan://` scheme the app already registers, so it needs no new native dependency, no
 * Android OAuth client and no signing fingerprint in the Google console. A native module
 * would buy the system account picker instead of a browser sheet; it can be swapped in
 * later without touching the server side, because the Web client ID this uses is the
 * same one a native flow needs as its ID-token audience.
 *
 * A typed code rather than a magic link, deliberately. A link has to come back into the
 * app through a deep link — a scheme, a router entry, and a cold-start case to get wrong
 * — for a flow that is optional in the first place. A code is typed into a field the
 * user is already looking at.
 *
 * How MANY digits is not this app's decision. `mailer_otp_length` is a per-project
 * setting, an integer from 6 to 10 in Supabase's own API schema, and it can be changed
 * in the dashboard at any time by somebody who is not reading this file. The first
 * version of this screen assumed six, which meant a project configured for eight had a
 * Confirm button that could never enable — the code was in the user's hand and the app
 * refused to accept it. So the client validates a range and lets the server be the
 * authority on the exact value, which is the only arrangement that survives the setting
 * being changed.
 *
 * One branch is not an error even though it arrives as one: an address that already has
 * an account. Talan cannot merge two accounts, and pretending otherwise would be worse
 * than saying so — the screen offers to sign in to that one instead, and because local
 * storage is the source of truth for everything, the tracks and trips on this phone are
 * pushed up under the new id rather than being lost. `useTripSync` listens for SIGNED_IN
 * and does that immediately.
 *
 * TWO THINGS THIS SCREEN CANNOT FIX, both server-side settings, and both of which fail
 * in ways no client-side log explains:
 *   • "Allow manual linking" must be on, or `linkEmail` is refused for every user.
 *   • The **Change Email Address** template must include {{ .Token }}. Not the Magic
 *     Link template — this flow never sends that one. `updateUser({ email })` stages an
 *     address change, so the mail it triggers is the email-change template, and the
 *     stock version of it carries a link and no code for the user to type.
 */
import * as Linking from 'expo-linking';
import { router, useLocalSearchParams } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Icon } from '@/components/Icon';
import { useToast } from '@/components/ui/Toast';
import { useStrings } from '@/i18n';
import {
  completeOAuth,
  isSupabaseConfigured,
  linkEmail,
  setPassword,
  signInExisting,
  startGoogleLink,
  verifyEmailOtp,
} from '@/lib/supabase';
import { makeStyles, useColors } from '@/state/ThemeContext';
import { radius, tint } from '@/theme/tokens';
import { type } from '@/theme/typography';

/**
 * What the screen is asking for right now.
 *
 * `exists` is a step rather than an error banner because it changes what the form
 * collects — a password instead of a code — and a banner over the wrong field is how
 * someone ends up typing a six-digit code into a password box.
 */
type Step = 'email' | 'code' | 'exists' | 'password';

/**
 * The bounds Supabase itself allows for `mailer_otp_length` — 6 to 10 inclusive.
 *
 * A range, not a length. Enough to reject an obvious mis-paste without pretending to
 * know a number that lives in the dashboard. Anything inside it is worth one round
 * trip; the server does the real check.
 */
const CODE_MIN = 6;
const CODE_MAX = 10;

/** Supabase's own floor. Checked here so the error names the rule before the round trip. */
const MIN_PASSWORD = 6;

export default function AccountScreen() {
  const s = useStrings();
  const c = useColors();
  const styles = useStyles();
  const insets = useSafeAreaInsets();
  const toast = useToast();

  const [step, setStep] = useState<Step>('email');
  const [email, setEmail] = useState('');
  /**
   * The address a code was actually sent to.
   *
   * Frozen at send time rather than read live off the field. The field stays editable
   * behind the code step — a user who mistyped will fix it there — and verifying
   * against whatever it currently holds means checking the code against an address it
   * was never issued for, which fails as "invalid code" and sends them hunting for a
   * typo in the digits.
   */
  const [sentTo, setSentTo] = useState('');
  const [code, setCode] = useState('');
  const [password, setPasswordValue] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  /**
   * An error handed back by `app/auth-callback.tsx`.
   *
   * The OAuth redirect can arrive while this screen is unmounted — the deep link routes
   * to the callback screen, which sends the user back here — so state set before the
   * browser opened is gone by the time there is something to say. The reason travels as
   * a route param instead. Without it the failure is silent, which is exactly what a
   * tester hit: a 404 page, and no explanation anywhere.
   */
  const { oauthError } = useLocalSearchParams<{ oauthError?: string }>();
  const bounced =
    oauthError === 'exists' ? s.account.googleExists : oauthError ? s.account.googleFailed : null;

  // Trimmed everywhere it is used: a keyboard that capitalises and appends a space is
  // the normal case on a phone, and `" You@Example.com "` is not an address.
  const address = email.trim().toLowerCase();

  const onSendCode = async () => {
    if (!address.includes('@')) {
      setError(s.account.emailFailed);
      return;
    }
    setBusy(true);
    setError(null);
    const result = await linkEmail(address);
    setBusy(false);

    if (result.ok) {
      setSentTo(address);
      setStep('code');
      return;
    }
    // Not a dead end: this address belongs to somebody, and the somebody is probably
    // the person holding the phone.
    if (result.reason === 'exists') {
      setStep('exists');
      return;
    }
    // Each of these is a different problem, and only the last is about the address.
    // Collapsing them was a real defect: a correct address plus a broken SMTP config
    // rendered "Check the address and try again", which is advice that cannot work.
    setError(
      result.reason === 'mailer'
        ? s.account.mailerFailed
        : result.reason === 'rate'
          ? s.account.rateLimited
          : s.account.emailFailed,
    );
  };

  /**
   * The Google branch: open the consent screen, then trade what comes back for a session.
   *
   * `openAuthSessionAsync` rather than `openBrowserAsync` — it knows the redirect scheme
   * it is waiting for, closes itself when that arrives, and hands the URL straight back.
   * Opening a plain browser would leave the app waiting on a deep link it might never be
   * told about if the user swiped the tab away.
   *
   * A cancel is not an error. Backing out of a consent screen is a decision, and showing
   * somebody a red message for changing their mind is the wrong response to it.
   */
  const onGoogle = async () => {
    setBusy(true);
    setError(null);

    // `talan://auth-callback` in a real build; Expo Go gets its own proxy scheme. Either
    // way it matches what `openAuthSessionAsync` is told to wait for, which is what makes
    // the two agree without a constant to keep in sync.
    const redirectTo = Linking.createURL('auth-callback');
    const url = await startGoogleLink(redirectTo);
    if (!url) {
      setBusy(false);
      setError(s.account.googleFailed);
      return;
    }

    const outcome = await WebBrowser.openAuthSessionAsync(url, redirectTo);
    if (outcome.type !== 'success') {
      setBusy(false);
      return;
    }

    const result = await completeOAuth(outcome.url);
    setBusy(false);

    if (!result.ok) {
      setError(result.reason === 'exists' ? s.account.googleExists : s.account.googleFailed);
      return;
    }
    // Permanent now, and with no password to set — Google is the credential. Nothing is
    // left to ask for, so the screen is done.
    toast(s.account.verified);
    router.back();
  };

  const onVerify = async () => {
    setBusy(true);
    setError(null);
    const ok = await verifyEmailOtp(sentTo, code.trim());
    setBusy(false);

    if (!ok) {
      setError(s.account.codeFailed);
      return;
    }
    toast(s.account.verified);
    // The account is already permanent at this point. A password is a convenience on
    // top of it, which is why this step can be skipped and the screen still finished.
    setStep('password');
  };

  const onSignInExisting = async () => {
    setBusy(true);
    setError(null);
    const userId = await signInExisting(address, password);
    setBusy(false);

    if (!userId) {
      setError(s.account.signInFailed);
      return;
    }
    // Local storage is the source of truth, so nothing needs migrating here. `useTripSync`
    // listens for SIGNED_IN and pushes this phone's trips and bookmarks under the new id
    // straight away — it used to wait for the app to be backgrounded, which on a phone
    // somebody has just signed in on and is still holding could be a very long time.
    toast(s.account.signedInAs.replace('{email}', address));
    router.back();
  };

  const onSetPassword = async () => {
    if (password.length < MIN_PASSWORD) {
      setError(s.account.passwordFailed);
      return;
    }
    setBusy(true);
    setError(null);
    const ok = await setPassword(password);
    setBusy(false);

    if (!ok) {
      setError(s.account.passwordFailed);
      return;
    }
    toast(s.account.passwordSaved);
    router.back();
  };

  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={[
        styles.content,
        { paddingTop: insets.top + 8, paddingBottom: insets.bottom + 40 },
      ]}
      keyboardShouldPersistTaps="handled"
      showsVerticalScrollIndicator={false}>
      <View style={styles.topBar}>
        <Pressable
          onPress={() => router.back()}
          accessibilityRole="button"
          accessibilityLabel={s.common.back}
          hitSlop={12}>
          <Icon name="back" size={22} color={c.tprim} />
        </Pressable>
        <Text style={styles.title}>{s.account.title}</Text>
      </View>

      {/* An unconfigured build has no backend at all, and every helper below would
          return the same silent failure. Say so once rather than four times. */}
      {!isSupabaseConfigured ? (
        <View style={styles.card}>
          <Text style={styles.body}>{s.account.unavailable}</Text>
        </View>
      ) : (
        <>
          {step === 'email' ? (
            <View style={styles.card}>
              <Text style={styles.heading}>{s.account.anonTitle}</Text>
              <Text style={styles.body}>{s.account.anonBody}</Text>

              {/* First, because it is one tap against three steps. The email form stays
                  directly below rather than behind a toggle — somebody who does not want
                  to involve Google should not have to hunt for the alternative. */}
              <Pressable
                onPress={onGoogle}
                disabled={busy}
                accessibilityRole="button"
                accessibilityState={{ disabled: busy, busy }}
                style={[styles.google, busy && styles.ctaOff]}>
                <Icon name="mail" size={17} color={c.tprim} />
                <Text style={styles.googleText}>{s.account.google}</Text>
              </Pressable>

              <View style={styles.dividerRow}>
                <View style={styles.divider} />
                <Text style={styles.dividerText}>{s.common.or}</Text>
                <View style={styles.divider} />
              </View>

              <Field
                label={s.account.emailLabel}
                value={email}
                onChangeText={setEmail}
                placeholder={s.account.emailPlaceholder}
                keyboardType="email-address"
                autoCapitalize="none"
                autoComplete="email"
                autoCorrect={false}
              />
              <Action label={s.account.sendCode} onPress={onSendCode} busy={busy} />
            </View>
          ) : null}

          {step === 'code' ? (
            <View style={styles.card}>
              <Text style={styles.heading}>{s.account.codeSent.replace('{email}', sentTo)}</Text>
              <Text style={styles.body}>{s.account.codeHint}</Text>
              {/* Digits only, so a code pasted with a stray space or a zero-width
                  character from an email client still lands clean. */}
              <Field
                label={s.account.codeLabel}
                value={code}
                onChangeText={(v) => setCode(v.replace(/[^0-9]/g, '').slice(0, CODE_MAX))}
                keyboardType="number-pad"
                autoComplete="one-time-code"
                maxLength={CODE_MAX}
              />
              <Action
                label={s.account.verify}
                onPress={onVerify}
                busy={busy}
                disabled={code.length < CODE_MIN}
              />
              {/* Resending is `linkEmail` again — the staged address change is
                  idempotent, so asking twice costs a second email and nothing else. */}
              <Pressable
                onPress={onSendCode}
                accessibilityRole="button"
                disabled={busy}
                style={styles.ghost}>
                <Text style={styles.ghostText}>{s.account.resend}</Text>
              </Pressable>
            </View>
          ) : null}

          {step === 'exists' ? (
            <View style={styles.card}>
              <Text style={styles.heading}>{s.account.existsTitle}</Text>
              <Text style={styles.body}>{s.account.existsBody}</Text>
              <Field
                label={s.account.passwordLabel}
                value={password}
                onChangeText={setPasswordValue}
                secureTextEntry
                autoCapitalize="none"
                autoComplete="current-password"
              />
              <Action
                label={s.account.signIn}
                onPress={onSignInExisting}
                busy={busy}
                disabled={password.length === 0}
              />
            </View>
          ) : null}

          {step === 'password' ? (
            <View style={styles.card}>
              <Text style={styles.heading}>{s.account.setPasswordTitle}</Text>
              <Text style={styles.body}>{s.account.setPasswordBody}</Text>
              <Field
                label={s.account.passwordLabel}
                value={password}
                onChangeText={setPasswordValue}
                secureTextEntry
                autoCapitalize="none"
                autoComplete="new-password"
              />
              <Action label={s.account.savePassword} onPress={onSetPassword} busy={busy} />
              {/* The account is already permanent. Leaving here loses nothing, which is
                  why this is a plain way out rather than a confirmation. */}
              <Pressable
                onPress={() => router.back()}
                accessibilityRole="button"
                style={styles.ghost}>
                <Text style={styles.ghostText}>{s.account.skip}</Text>
              </Pressable>
            </View>
          ) : null}

          {error ?? bounced ? (
            <View style={styles.error} accessibilityLiveRegion="polite">
              <Icon name="alertTriangle" size={15} color={c.danger} />
              <Text style={styles.errorText}>{error ?? bounced}</Text>
            </View>
          ) : null}
        </>
      )}
    </ScrollView>
  );
}

/** A labelled input. Grouped so the label and its field can never drift apart. */
function Field({
  label,
  ...input
}: { label: string } & React.ComponentProps<typeof TextInput>) {
  const c = useColors();
  const styles = useStyles();
  return (
    <View style={styles.field}>
      <Text style={styles.fieldLabel}>{label}</Text>
      <TextInput
        {...input}
        accessibilityLabel={label}
        placeholderTextColor={c.tmut}
        style={styles.input}
      />
    </View>
  );
}

/**
 * The one primary button per step.
 *
 * Disabled while a request is in flight rather than hidden: a button that vanishes
 * under a thumb is how a form gets submitted twice.
 */
function Action({
  label,
  onPress,
  busy,
  disabled,
}: {
  label: string;
  onPress: () => void;
  busy: boolean;
  disabled?: boolean;
}) {
  const c = useColors();
  const styles = useStyles();
  const off = busy || disabled;
  return (
    <Pressable
      onPress={onPress}
      disabled={off}
      accessibilityRole="button"
      accessibilityState={{ disabled: off, busy }}
      style={[styles.cta, off && styles.ctaOff]}>
      {busy ? (
        <ActivityIndicator color={c.accInk} />
      ) : (
        <Text style={styles.ctaText}>{label}</Text>
      )}
    </Pressable>
  );
}

const useStyles = makeStyles((c) => ({
  screen: { flex: 1, backgroundColor: c.bg },
  content: { paddingHorizontal: 20, gap: 20 },

  topBar: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  title: { ...type.display, color: c.tprim },

  card: {
    backgroundColor: c.card,
    borderWidth: 1,
    borderColor: c.line,
    borderRadius: radius.lg,
    padding: 18,
    gap: 14,
  },
  heading: { ...type.heading, color: c.tprim },
  body: { ...type.body, color: c.tsec },

  field: { gap: 6 },
  fieldLabel: { ...type.overline, color: c.tmut },
  // 52pt: a text field is aimed at with a thumb on a trail, not a mouse.
  input: {
    height: 52,
    paddingHorizontal: 14,
    borderRadius: radius.md,
    backgroundColor: c.raised,
    borderWidth: 1,
    borderColor: c.line,
    ...type.body,
    color: c.tprim,
  },

  cta: {
    minHeight: 48,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.md,
    backgroundColor: c.acc,
  },
  ctaOff: { opacity: 0.5 },
  ctaText: { ...type.bodySemibold, color: c.accInk },

  // Outlined rather than filled: the accent is spent on the primary action of whatever
  // step you are on, and on this step that is still the email form below.
  google: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    minHeight: 48,
    borderRadius: radius.md,
    backgroundColor: c.raised,
    borderWidth: 1,
    borderColor: c.line,
  },
  googleText: { ...type.bodySemibold, color: c.tprim },

  dividerRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  divider: { flex: 1, height: 1, backgroundColor: c.line },
  dividerText: { ...type.caption, color: c.tmut },

  ghost: { minHeight: 48, alignItems: 'center', justifyContent: 'center' },
  ghostText: { ...type.labelSemibold, color: c.tsec },

  error: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 12,
    borderRadius: radius.md,
    backgroundColor: tint(c.danger, 0.12),
  },
  errorText: { ...type.caption, color: c.danger, flex: 1 },
}));
