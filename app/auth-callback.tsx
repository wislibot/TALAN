/**
 * Where an OAuth redirect lands.
 *
 * This route exists because of a defect that reached a tester: Google redirected to
 * `talan://auth-callback?error=…`, Android delivered the intent to the app, expo-router
 * looked for a route by that name, found none, and rendered "Unmatched Route" over the
 * whole screen. The sign-in had actually finished — with a real, explainable failure —
 * and the app answered with a 404 page.
 *
 * The subtlety is that TWO things receive that redirect, and which one wins is not this
 * app's decision:
 *
 *   `WebBrowser.openAuthSessionAsync` in app/account.tsx is watching for the return URL
 *   and resolves with it, and separately expo-router's own deep-link handler navigates
 *   here. On Android both can fire for a single redirect.
 *
 * So both call `completeOAuth`, and `completeOAuth` is idempotent per URL rather than
 * either side being made to stand down — a redirect that only ever reaches one of them
 * still works, which is the property that matters when the platform decides the order.
 *
 * `useLinkingURL` rather than `useLocalSearchParams`, and that is load-bearing: the
 * implicit OAuth flow returns its tokens in the URL *fragment*, and a fragment is not a
 * query parameter. expo-router parses the query and drops the rest, so reading params
 * here would silently work for every failure — errors come back as query params — and
 * silently fail for every success.
 */
import * as Linking from 'expo-linking';
import { router } from 'expo-router';
import { useEffect } from 'react';
import { ActivityIndicator, View } from 'react-native';

import { completeOAuth } from '@/lib/supabase';
import { makeStyles, useColors } from '@/state/ThemeContext';

export default function AuthCallbackScreen() {
  const c = useColors();
  const styles = useStyles();
  const url = Linking.useLinkingURL();

  useEffect(() => {
    if (!url) return;
    let alive = true;

    void completeOAuth(url).then((result) => {
      if (!alive) return;
      // `replace`, never `push`: this screen is a waypoint, and leaving it on the stack
      // would let a back gesture land the user on a spinner for a flow already finished.
      if (result.ok) {
        router.replace('/(tabs)/profile');
      } else {
        // Back to the screen that started it, carrying why. The account screen renders
        // the message — it owns that copy, and it is where the alternative (an email)
        // still is.
        router.replace({ pathname: '/account', params: { oauthError: result.reason } });
      }
    });

    return () => {
      alive = false;
    };
  }, [url]);

  // Deliberately bare. This is on screen for a few hundred milliseconds between a
  // browser closing and a destination opening; anything more would flash.
  return (
    <View style={styles.screen}>
      <ActivityIndicator color={c.acc} />
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  screen: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: c.bg },
}));
