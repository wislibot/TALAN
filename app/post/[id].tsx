/**
 * One report, opened from the feed — and the only place a shared route can be taken.
 *
 * The card in the feed carries a badge saying a line is attached; the line itself lives
 * here. That split is a size decision made in `lib/feed.ts`: geometry is roughly twelve
 * kilobytes a route, so fetching it for every card of every page would move a quarter of
 * a megabyte nobody had asked to look at.
 *
 * The route is drawn dashed and muted by `SavedRouteLayer`, never in the record colour.
 * On this screen it is the only line on the map, but the same component draws it under a
 * live recording later, and a route that reads as "you, now" on that screen would be
 * actively dangerous. It looks the same in both places so it means the same thing.
 *
 * Saving copies the coordinates rather than pointing at them. Somebody standing at a
 * trailhead about to follow this must not find it gone because its author deleted the
 * post — and that is exactly the moment they can do least about it.
 */
import { Camera, MapView } from '@rnmapbox/maps';
import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Icon } from '@/components/Icon';
import { boundsOf, ReliefLayer, SavedRouteLayer } from '@/components/map';
import { formatDistance } from '@/components/record/RecordStats';
import { useToast } from '@/components/ui/Toast';
import { useMapLabelLocale } from '@/hooks/use-map-label-locale';
import { useMapStyle } from '@/hooks/use-map-style';
import { useLocalizeTrail } from '@/hooks/use-localize-trail';
import { useStrings } from '@/i18n';
import { getReport, getRoute, saveRoute, type FeedReport, type ReportRoute } from '@/lib/feed';
import { makeStyles, useColors, useTheme } from '@/state/ThemeContext';
import { radius, tint } from '@/theme/tokens';
import { type } from '@/theme/typography';

/** Padding around the fitted route, so the line is not welded to the map's edge. */
const FIT_PADDING = 48;

export default function PostScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const s = useStrings();
  const c = useColors();
  const styles = useStyles();
  const insets = useSafeAreaInsets();
  const toast = useToast();
  const mapStyle = useMapStyle();
  const labelLocale = useMapLabelLocale();
  const localize = useLocalizeTrail();
  const { scheme, terrain, basemap } = useTheme();

  const [report, setReport] = useState<FeedReport | null>(null);
  const [route, setRoute] = useState<ReportRoute | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    if (!id) return;
    let alive = true;
    void (async () => {
      const r = await getReport(id);
      if (!alive) return;
      setReport(r);
      setLoading(false);
      // Only fetched when the report says there is one — see the header.
      if (r?.hasRoute) {
        const line = await getRoute(id);
        if (alive) setRoute(line);
      }
    })();
    return () => {
      alive = false;
    };
  }, [id]);

  const onSave = useCallback(async () => {
    if (!route || !report) return;
    setSaving(true);
    const savedId = await saveRoute(
      report.trail?.name ?? report.place ?? report.title,
      { coords: route.coords, distanceM: route.distanceM, ascentM: route.ascentM },
      report.id,
    );
    setSaving(false);
    if (savedId) {
      setSaved(true);
      toast(s.postDetail.saved);
    } else {
      toast(s.postDetail.saveFailed);
    }
  }, [route, report, toast, s.postDetail.saved, s.postDetail.saveFailed]);

  const bounds = route ? boundsOf(route.coords) : null;

  if (loading) {
    return (
      <View style={[styles.screen, styles.centre]}>
        <ActivityIndicator color={c.acc} />
      </View>
    );
  }

  if (!report) {
    return (
      <View style={[styles.screen, styles.centre, { paddingTop: insets.top }]}>
        <Text style={styles.emptyTitle}>{s.postDetail.missing}</Text>
        <Pressable onPress={() => router.back()} accessibilityRole="button" style={styles.cta}>
          <Text style={styles.ctaText}>{s.common.back}</Text>
        </Pressable>
      </View>
    );
  }

  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={[
        styles.content,
        { paddingTop: insets.top + 8, paddingBottom: insets.bottom + 40 },
      ]}
      showsVerticalScrollIndicator={false}>
      <View style={styles.topBar}>
        <Pressable
          onPress={() => router.back()}
          accessibilityRole="button"
          accessibilityLabel={s.common.back}
          hitSlop={12}>
          <Icon name="back" size={22} color={c.tprim} />
        </Pressable>
        <Text style={styles.title} numberOfLines={2}>
          {report.title}
        </Text>
      </View>

      <Text style={styles.meta}>
        {[report.authorName ?? s.post.someone, report.trail ? localize(report.trail).name : report.place]
          .filter(Boolean)
          .join(' · ')}
      </Text>

      {route && bounds ? (
        <View style={styles.map}>
          <MapView
            style={styles.mapFill}
            styleURL={mapStyle}
            localizeLabels={labelLocale}
            logoEnabled={false}
            attributionEnabled={false}
            scaleBarEnabled={false}>
            <Camera
              defaultSettings={{ bounds: { ...bounds, paddingLeft: FIT_PADDING, paddingRight: FIT_PADDING, paddingTop: FIT_PADDING, paddingBottom: FIT_PADDING } }}
            />
            {terrain === 'on' ? (
              <ReliefLayer dark={scheme === 'dark'} satellite={basemap === 'satellite'} />
            ) : null}
            <SavedRouteLayer coords={route.coords} id={`post-route-${report.id}`} />
          </MapView>
        </View>
      ) : null}

      {/* Said plainly rather than implied by a line that starts nowhere in particular.
          Somebody deciding whether to follow this needs to know the beginning is missing
          before they are standing at what they think is the start. */}
      {route && route.trimmedM > 0 ? (
        <View style={styles.notice}>
          <Icon name="lock" size={15} color={c.tmut} />
          <Text style={styles.noticeText}>
            {s.postDetail.trimmed.replace('{n}', String(route.trimmedM))}
          </Text>
        </View>
      ) : null}

      {report.headsUp ? (
        <View style={styles.headsUp}>
          <Icon name="alertTriangle" size={16} color={c.warning} />
          <Text style={styles.headsUpText}>
            <Text style={styles.headsUpLabel}>{s.post.headsUp} </Text>
            {report.headsUp}
          </Text>
        </View>
      ) : null}

      {report.body ? <Text style={styles.body}>{report.body}</Text> : null}

      {route ? (
        <Pressable
          onPress={() => void onSave()}
          disabled={saving || saved}
          accessibilityRole="button"
          accessibilityState={{ disabled: saving || saved, busy: saving }}
          style={[styles.cta, (saving || saved) && styles.ctaOff]}>
          {saving ? (
            <ActivityIndicator color={c.accInk} />
          ) : (
            <>
              <Icon name="download" size={17} color={c.accInk} />
              <Text style={styles.ctaText}>
                {saved ? s.postDetail.savedLabel : s.postDetail.save}
              </Text>
            </>
          )}
        </Pressable>
      ) : null}

      {route ? (
        <Text style={styles.hint}>
          {s.postDetail.saveHint
            .replace('{n}', String(route.pointCount))
            .replace('{d}', formatDistance(route.distanceM ?? 0))}
        </Text>
      ) : null}
    </ScrollView>
  );
}

const useStyles = makeStyles((c) => ({
  screen: { flex: 1, backgroundColor: c.bg },
  centre: { alignItems: 'center', justifyContent: 'center', gap: 14, paddingHorizontal: 24 },
  content: { paddingHorizontal: 20, gap: 16 },

  topBar: { flexDirection: 'row', alignItems: 'flex-start', gap: 14 },
  title: { ...type.title, color: c.tprim, flexShrink: 1 },
  meta: { ...type.caption, color: c.tmut },

  map: { height: 260, borderRadius: radius.lg, overflow: 'hidden', backgroundColor: c.card },
  mapFill: { flex: 1 },

  notice: {
    flexDirection: 'row', alignItems: 'center', gap: 8, padding: 10,
    borderRadius: radius.md, backgroundColor: c.card, borderWidth: 1, borderColor: c.line,
  },
  noticeText: { ...type.caption, color: c.tmut, flex: 1 },

  headsUp: {
    flexDirection: 'row', gap: 8, borderRadius: radius.md, padding: 12,
    backgroundColor: tint(c.warning, 0.14),
  },
  headsUpText: { ...type.label, color: c.warning, flex: 1 },
  headsUpLabel: { ...type.labelSemibold, color: c.warning },

  body: { ...type.body, color: c.tsec },
  emptyTitle: { ...type.heading, color: c.tprim, textAlign: 'center' },

  cta: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8,
    minHeight: 48, paddingHorizontal: 22, borderRadius: radius.md, backgroundColor: c.acc,
  },
  ctaOff: { opacity: 0.5 },
  ctaText: { ...type.bodySemibold, color: c.accInk },
  hint: { ...type.caption, color: c.tmut, textAlign: 'center' },
}));
