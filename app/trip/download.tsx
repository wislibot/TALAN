/**
 * Trip setup — Step 3 "Download". Caches the basemap around the chosen trail so
 * the map still works with no signal.
 *
 * This screen used to be a simulation: a `setInterval` filled a progress bar over
 * hardcoded megabytes from `data/mock.ts`, said "Downloaded", and cached nothing.
 * Someone could complete this step and walk into the mountains believing they had
 * offline maps. The real MapLibre offline-pack implementation existed the whole
 * time in `components/map/` — it was simply never wired to anything a user could
 * reach.
 *
 * Two of the three things it claimed to download did not exist in any form. The
 * "Nature knowledge pack (Taiwan flora — identify offline)" and the "Weather
 * snapshot (CWA mountain warnings)" had no data, no code and no backend behind
 * them, so they are gone rather than reduced to disabled switches.
 *
 * What is left is the one that is real, and the division of labour is stated
 * plainly on screen: the route geometry is already on the phone, the basemap
 * underneath it is not.
 */
import { router } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, Text, View } from 'react-native';

import { Icon } from '@/components/Icon';
import {
  estimateRegion,
  formatBytes,
  getTrailTrack,
  hasAnyPack,
  trailRegion,
  useOfflineRegion,
  TILE_COUNT_LIMIT,
} from '@/components/map';
import { RoutePreview } from '@/components/trip/RoutePreview';
import { StepLayout } from '@/components/trip/StepLayout';
import { useToast } from '@/components/ui/Toast';
import { useLocalizeTrail } from '@/hooks/use-localize-trail';
import { useStrings } from '@/i18n';
import { makeStyles, useColors } from '@/state/ThemeContext';
import { useTrip } from '@/state/TripContext';
import { radius, tint } from '@/theme/tokens';
import { type } from '@/theme/typography';

export default function DownloadStepScreen() {
  const c = useColors();
  const styles = useStyles();
  const s = useStrings();
  const { trail } = useTrip();

  const trailId = trail?.trailId;

  // Memoised because `useOfflineRegion`'s effect keys on object identity — a new
  // OfflineRegionDef every render would re-query the native pack list every render.
  const track = useMemo(() => (trailId ? getTrailTrack(trailId) : null), [trailId]);
  const region = useMemo(() => (track ? trailRegion(track) : null), [track]);

  if (!region) {
    return (
      <StepLayout active={2} ctaLabel={s.common.continue} onContinue={() => router.push('/trip/confirm')}>
        <RoutePreview trailId={trailId} />
        <View style={styles.empty}>
          <Icon name="info" size={18} color={c.tmut} />
          <Text style={styles.emptyText}>{s.download.noRoute}</Text>
        </View>
      </StepLayout>
    );
  }

  return <DownloadableArea region={region} trailId={trailId} />;
}

/**
 * Split out so `useOfflineRegion` is only ever called with a real region — hooks
 * cannot sit behind the early return above.
 */
function DownloadableArea({
  region,
  trailId,
}: {
  region: NonNullable<ReturnType<typeof trailRegion>>;
  trailId?: string;
}) {
  const c = useColors();
  const styles = useStyles();
  const s = useStrings();
  const toast = useToast();
  const { status, busy, error, download, remove } = useOfflineRegion(region);
  // The pack is named after the catalogue's (Chinese) name; the card shows the trail in
  // the app's language.
  const { trail } = useTrip();
  const localize = useLocalizeTrail();
  const areaName = trail ? localize(trail).name : region.name;

  // Whether fonts and sprites are already stored decides most of the estimate —
  // the difference between quoting ~17 MB and quoting a few hundred KB.
  const [sharedStored, setSharedStored] = useState(false);
  useEffect(() => {
    let cancelled = false;
    void hasAnyPack().then((has) => {
      if (!cancelled) setSharedStored(has);
    });
    return () => {
      cancelled = true;
    };
  }, [status.state]);

  const estimate = useMemo(
    () => estimateRegion(region.bounds, region.minZoom, region.maxZoom, {
      sharedAlreadyStored: sharedStored,
    }),
    [region, sharedStored]
  );
  const tooBig = estimate.tiles > TILE_COUNT_LIMIT;

  const done = status.state === 'complete';
  const running = status.state === 'downloading';
  const failed = status.state === 'error';

  const onDownload = async () => {
    await download();
    toast(s.download.readyToast);
  };

  const onRemove = async () => {
    await remove();
    toast(s.download.removed);
  };
  // This used to also call `clearAmbientCache()`, on the reasoning that deleting
  // the pack alone leaves the map working — MapLibre's ambient cache holds every
  // tile ever rendered and does not go with the pack, so the button appeared not
  // to do what it said.
  //
  // That was the wrong fix, and field testing showed why: the ambient cache is
  // **global**. A button scoped to one trip was wiping the style, the fonts, the
  // sprites and every cached tile for every other trail in the app. The reported
  // symptom was exactly that — one deletion, and nothing rendered anywhere.
  //
  // The button's job is to free the space this trip reserved, and `remove()` does
  // that. Ambient contents are a bounded, self-evicting convenience that the app
  // makes no promises about; they are not this screen's to delete. The global
  // action lives in Profile now, under a label that says it is global.

  return (
    <StepLayout
      active={2}
      ctaLabel={s.common.continue}
      // Downloading is genuinely optional — plenty of trails have signal, and
      // blocking the wizard on it would push people to fake their way past it.
      // The line under the button is the honest version of a gate.
      onContinue={() => router.push('/trip/confirm')}
      ctaDisabled={busy}>
      <RoutePreview trailId={trailId} />

      <View style={styles.secHead}>
        <Icon name="download" size={15} color={c.acc} />
        <Text style={styles.secHeadText}>{s.download.sectionHead}</Text>
      </View>

      <Text style={styles.explainer}>{s.download.explainer}</Text>

      <View style={[styles.card, done && styles.cardReady, failed && styles.cardFailed]}>
        <View style={styles.cardHead}>
          <View style={styles.cardTitleWrap}>
            <Text style={styles.cardLabel}>{s.download.areaLabel}</Text>
            <Text style={styles.cardTitle} numberOfLines={1}>{areaName}</Text>
          </View>
          <View
            style={[
              styles.badge,
              done && { backgroundColor: tint(c.success) },
              failed && { backgroundColor: tint(c.danger) },
            ]}>
            <Text
              style={[
                styles.badgeText,
                done && { color: c.success },
                failed && { color: c.danger },
              ]}>
              {done ? s.download.ready : failed ? s.download.failed : running ? s.download.downloading : `~${formatBytes(estimate.totalBytes)}`}
            </Text>
          </View>
        </View>

        <View style={styles.stats}>
          {/* Tiles is exact; bytes is not, and only one of them gets a "~". */}
          <Stat
            label={s.download.tiles}
            value={done ? String(status.tileCount) : String(estimate.tiles)}
          />
          <Stat
            label={s.download.onDevice}
            value={done || running ? formatBytes(status.bytes) : `~${formatBytes(estimate.totalBytes)}`}
          />
          <Stat label={s.download.zoomRange} value={`z${region.minZoom}–z${region.maxZoom}`} />
        </View>

        {/* Why a 12-tile area costs 17 MB. Without this the number looks broken. */}
        {!done && !running ? (
          <Text style={styles.note}>
            {estimate.sharedBytes > 0
              ? s.download.firstDownloadNote.replace('{n}', formatBytes(estimate.sharedBytes))
              : s.download.tilesOnlyNote}
          </Text>
        ) : null}

        {running ? (
          <View style={styles.progressTrack}>
            <View style={[styles.progressFill, { width: `${Math.min(100, status.percentage)}%` }]} />
          </View>
        ) : null}

        {error ? <Text style={styles.error}>{error}</Text> : null}
        {tooBig ? <Text style={styles.error}>{s.download.tooBig}</Text> : null}

        {done ? (
          <Pressable onPress={onRemove} disabled={busy} accessibilityRole="button" style={styles.removeBtn}>
            {busy ? <ActivityIndicator size="small" color={c.danger} /> : <Icon name="x" size={15} color={c.danger} />}
            <Text style={styles.removeText}>{s.download.remove}</Text>
          </Pressable>
        ) : (
          <Pressable
            onPress={onDownload}
            disabled={busy || tooBig}
            accessibilityRole="button"
            accessibilityState={{ disabled: busy || tooBig }}
            style={[styles.downloadBtn, (busy || tooBig) && styles.downloadBtnOff]}>
            {busy ? (
              <ActivityIndicator size="small" color={c.accInk} />
            ) : (
              <Icon name="download" size={17} color={tooBig ? c.tmut : c.accInk} />
            )}
            <Text style={[styles.downloadText, tooBig && styles.downloadTextOff]}>
              {failed ? s.download.retry : s.download.downloadCta}
            </Text>
          </Pressable>
        )}
      </View>

      {!done ? <Text style={styles.skip}>{s.download.skip}</Text> : null}
    </StepLayout>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  const styles = useStyles();
  return (
    <View style={styles.stat}>
      <Text style={styles.statValue}>{value}</Text>
      <Text style={styles.statLabel}>{label}</Text>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  secHead: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 24, marginBottom: 10, marginHorizontal: 2 },
  secHeadText: { flex: 1, ...type.overline, color: c.tsec },
  explainer: { ...type.caption, lineHeight: 18, color: c.tmut, marginHorizontal: 2, marginBottom: 14 },

  card: {
    backgroundColor: c.card, borderWidth: 1, borderColor: c.line,
    borderRadius: radius.lg, padding: 16, gap: 14,
  },
  cardReady: { borderColor: tint(c.success, 0.5) },
  cardFailed: { borderColor: tint(c.danger, 0.5) },

  cardHead: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  cardTitleWrap: { flex: 1, gap: 2 },
  cardLabel: { ...type.overline, color: c.tmut },
  cardTitle: { ...type.bodySemibold, color: c.tprim },
  badge: {
    height: 26, paddingHorizontal: 11, borderRadius: radius.round,
    alignItems: 'center', justifyContent: 'center', backgroundColor: tint(c.acc),
  },
  badgeText: { ...type.captionMedium, color: c.acc },

  stats: { flexDirection: 'row', gap: 10 },
  stat: {
    flex: 1, gap: 2, paddingVertical: 10, borderRadius: radius.md,
    backgroundColor: c.raised, alignItems: 'center',
  },
  statValue: { ...type.mono, fontSize: 13, color: c.tprim },
  statLabel: { ...type.caption, color: c.tmut },

  progressTrack: { height: 6, borderRadius: 3, backgroundColor: c.raised, overflow: 'hidden' },
  progressFill: { height: '100%', borderRadius: 3, backgroundColor: c.acc },

  note: { ...type.caption, lineHeight: 17, color: c.tmut },
  error: { ...type.caption, lineHeight: 17, color: c.danger },

  downloadBtn: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 9,
    minHeight: 50, borderRadius: radius.md, backgroundColor: c.acc,
  },
  downloadBtnOff: { backgroundColor: c.raised, borderWidth: 1, borderColor: c.line },
  downloadText: { ...type.heading, color: c.accInk },
  downloadTextOff: { color: c.tmut },

  removeBtn: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8,
    minHeight: 46, borderRadius: radius.md, backgroundColor: tint(c.danger, 0.12),
  },
  removeText: { ...type.label, color: c.danger },

  skip: { ...type.caption, lineHeight: 17, color: c.tmut, marginTop: 14, marginHorizontal: 2 },

  empty: { flexDirection: 'row', gap: 10, alignItems: 'center', marginTop: 24, padding: 14, borderRadius: radius.md, backgroundColor: tint(c.tmut, 0.1) },
  emptyText: { flex: 1, ...type.caption, lineHeight: 18, color: c.tsec },
}));
