/**
 * Trip complete — the payoff for coming back.
 *
 * This is where the app's engagement loop lives, and it is deliberately placed *after*
 * the trip rather than before one. The original build put a "Camping 101" course in
 * front of starting a trip; rewarding the return instead means the loop pulls toward
 * the thing the product actually wants, which is people getting home and saying so.
 *
 * The streak counts safe returns, never trips taken, and nothing here says "don't break
 * it". A streak that pressures someone to summit in bad weather would be the most
 * dangerous thing this app could ship.
 */
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import Animated, { FadeIn, FadeInDown, useAnimatedStyle, useSharedValue, withDelay, withSpring, withTiming } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Icon } from '@/components/Icon';
import { daysBetween } from '@/components/trip/DatePickerSheet';
import { useLocalizeTrail } from '@/hooks/use-localize-trail';
import { useStrings } from '@/i18n';
import { badgeProgress } from '@/lib/badges';
import { makeStyles, useColors } from '@/state/ThemeContext';
import { useTrip } from '@/state/TripContext';
import { radius, tint } from '@/theme/tokens';
import { type } from '@/theme/typography';

export default function TripCompleteScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const insets = useSafeAreaInsets();
  const s = useStrings();
  const c = useColors();
  const styles = useStyles();
  const { trips } = useTrip();
  const localize = useLocalizeTrail();

  const trip = trips.find((t) => t.id === id);
  const completed = trips.filter((t) => t.status === 'completed');

  // The ladder maths lives in lib/badges, not here — the profile tab shows the same
  // record, and two copies that can disagree about someone's safety record is the bug
  // worth spending a module on. `prevAt` is deliberately left undestructured — the bar
  // animates straight to `progress`, so this screen never needs the origin itself.
  const { safeReturns, next, earned, toNext, progress } = badgeProgress(completed.length);

  // The seal lands with a spring, then the bar fills — the order reads as
  // "you're back" first, "and here's what it counted toward" second.
  const seal = useSharedValue(0);
  const bar = useSharedValue(0);
  useEffect(() => {
    seal.value = withSpring(1, { damping: 9, stiffness: 140 });
    bar.value = withDelay(420, withTiming(progress, { duration: 700 }));
  }, [seal, bar, progress]);

  const sealStyle = useAnimatedStyle(() => ({ transform: [{ scale: seal.value }] }));
  const barStyle = useAnimatedStyle(() => ({ width: `${bar.value * 100}%` }));

  const days = trip ? daysBetween(trip.startDate, trip.returnDate) : null;

  return (
    <View style={styles.screen}>
      <ScrollView
        contentContainerStyle={[styles.content, { paddingTop: insets.top + 40, paddingBottom: insets.bottom + 28 }]}
        showsVerticalScrollIndicator={false}>
        <Animated.View style={[styles.seal, sealStyle]}>
          <Icon name="shield" size={46} color={c.acc} />
        </Animated.View>

        <Animated.Text entering={FadeInDown.delay(120)} style={styles.title}>{s.complete.title}</Animated.Text>
        <Animated.Text entering={FadeInDown.delay(200)} style={styles.sub}>
          {trip ? `${trip.tripName || localize(trip.trail).name} · ` : ''}{s.complete.sub}
        </Animated.Text>

        <Animated.View entering={FadeIn.delay(320)} style={styles.headline}>
          <Text style={styles.headlineNum}>{safeReturns}</Text>
          <Text style={styles.headlineLabel}>{s.complete.safeReturns}</Text>
        </Animated.View>

        {trip ? (
          <Animated.View entering={FadeInDown.delay(400)} style={styles.stats}>
            <Stat value={days ? `${days}d` : '—'} label={s.complete.onTrail} />
            {trip.trail.gainM ? <Stat value={`↑${trip.trail.gainM.toLocaleString()}`} label={s.complete.climbed} /> : null}
            <Stat value={String(trip.checkInCount)} label={s.complete.checkIns} />
          </Animated.View>
        ) : null}

        {earned ? (
          <Animated.View entering={FadeInDown.delay(500)} style={styles.badge}>
            <View style={styles.badgeIcon}>
              <Icon name="star" size={20} color={c.warning} />
            </View>
            <Text style={styles.badgeText}>{s.complete.badgeEarned.replace('{name}', s.badges[earned.id])}</Text>
          </Animated.View>
        ) : null}

        {next ? (
          <Animated.View entering={FadeInDown.delay(560)} style={styles.progressWrap}>
            <Text style={styles.progressLabel}>{s.complete.nextBadge.replace('{n}', String(toNext))}</Text>
            <View style={styles.track}>
              <Animated.View style={[styles.fill, barStyle]} />
            </View>
          </Animated.View>
        ) : null}

        {/* The community ask sits last and is easy to decline — a trip report is a
            favour to the next party, not a task the app is owed. */}
        <Animated.View entering={FadeInDown.delay(640)} style={styles.share}>
          <Text style={styles.shareHead}>{s.complete.shareHead}</Text>
          <Text style={styles.shareBody}>{s.complete.shareBody}</Text>
          <Pressable
            onPress={() => router.push({ pathname: '/trip/report', params: { id } })}
            accessibilityRole="button"
            style={styles.shareCta}>
            <Icon name="clipboard" size={17} color={c.accInk} />
            <Text style={styles.shareCtaText}>{s.complete.shareCta}</Text>
          </Pressable>
        </Animated.View>

        <Pressable onPress={() => router.replace('/trips')} accessibilityRole="button" style={styles.done}>
          <Text style={styles.doneText}>{s.complete.done}</Text>
        </Pressable>
      </ScrollView>
    </View>
  );
}

function Stat({ value, label }: { value: string; label: string }) {
  const styles = useStyles();
  return (
    <View style={styles.stat}>
      <Text style={styles.statValue} numberOfLines={1}>{value}</Text>
      <Text style={styles.statLabel} numberOfLines={1}>{label}</Text>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  screen: { flex: 1, backgroundColor: c.bg },
  content: { paddingHorizontal: 20, alignItems: 'center', gap: 10 },

  seal: {
    width: 96, height: 96, borderRadius: 48, alignItems: 'center', justifyContent: 'center',
    backgroundColor: tint(c.acc, 0.14), marginBottom: 6,
  },
  title: { ...type.display, color: c.tprim, textAlign: 'center' },
  sub: { ...type.body, color: c.tsec, textAlign: 'center' },

  headline: { alignItems: 'center', marginTop: 12, gap: 2 },
  headlineNum: { fontFamily: type.display.fontFamily, fontSize: 56, lineHeight: 62, color: c.acc },
  headlineLabel: { ...type.label, color: c.tsec },

  stats: { flexDirection: 'row', gap: 8, alignSelf: 'stretch', marginTop: 14 },
  stat: { flex: 1, backgroundColor: c.card, borderWidth: 1, borderColor: c.line, borderRadius: radius.md, paddingVertical: 12, alignItems: 'center', gap: 2 },
  statValue: { ...type.mono, fontSize: 17, color: c.tprim },
  statLabel: { ...type.caption, color: c.tmut },

  badge: {
    flexDirection: 'row', alignItems: 'center', gap: 10, alignSelf: 'stretch', marginTop: 12,
    backgroundColor: tint(c.warning, 0.12), borderRadius: radius.md, padding: 12,
  },
  badgeIcon: { width: 36, height: 36, borderRadius: 12, backgroundColor: c.card, alignItems: 'center', justifyContent: 'center' },
  badgeText: { ...type.bodySemibold, color: c.warning, flex: 1 },

  progressWrap: { alignSelf: 'stretch', marginTop: 14, gap: 7 },
  progressLabel: { ...type.caption, color: c.tmut, textAlign: 'center' },
  track: { height: 8, borderRadius: 4, backgroundColor: c.raised, borderWidth: 1, borderColor: c.line, overflow: 'hidden' },
  fill: { height: '100%', backgroundColor: c.acc },

  share: {
    alignSelf: 'stretch', marginTop: 22, backgroundColor: c.card, borderWidth: 1, borderColor: c.line,
    borderRadius: radius.lg, padding: 16, gap: 6,
  },
  shareHead: { ...type.heading, color: c.tprim },
  shareBody: { ...type.caption, color: c.tsec },
  shareCta: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8,
    marginTop: 8, minHeight: 48, borderRadius: radius.md, backgroundColor: c.acc,
  },
  shareCtaText: { ...type.bodySemibold, color: c.accInk },

  done: { alignSelf: 'stretch', marginTop: 12, minHeight: 48, justifyContent: 'center', alignItems: 'center' },
  doneText: { ...type.label, color: c.tsec },
}));
