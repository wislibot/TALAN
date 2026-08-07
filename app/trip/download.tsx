/**
 * Trip setup — Step 3 "Download". Offline prep: the route with points of interest, a
 * toggleable list of packs, and a tappable total bar that simulates the download.
 * Downloads are optional — Continue is allowed with nothing selected, but is gated while
 * items are selected-but-not-downloaded.
 */
import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View, type DimensionValue } from 'react-native';

import { makeStyles, useColors } from '@/state/ThemeContext';
import { Icon, type IconName } from '@/components/Icon';
import { GroupCard, GroupRow } from '@/components/trip/GroupCard';
import { RoutePreview } from '@/components/trip/RoutePreview';
import { StepLayout } from '@/components/trip/StepLayout';
import { Switch } from '@/components/ui/Switch';
import { useToast } from '@/components/ui/Toast';
import { DOWNLOAD_ITEMS } from '@/data/mock';
import { useStrings } from '@/i18n';
import { useTrip } from '@/state/TripContext';
import { radius, tint, type ThemeColors } from '@/theme/tokens';
import { fonts } from '@/theme/typography';

type DlState = 'idle' | 'downloading' | 'done';
type ConnState = 'online' | 'cellular' | 'offline';

// Colour-bearing constants take the palette rather than closing over one, so they
// follow the active theme like everything else.
const connColor = (c: ThemeColors): Record<ConnState, string> => ({
  online: c.diffEasy,
  cellular: c.diffModerate,
  offline: c.diffHard,
});

const ITEM_ICON: Record<string, IconName> = { map: 'layers', nature: 'leaf', weather: 'cloud' };

/** POI pins overlaid on the route preview (position + tint from the prototype). */
const markers = (
  c: ThemeColors
): { icon: IconName; color: string; left: DimensionValue; top: DimensionValue }[] => [
  { icon: 'shelter', color: c.acc, left: '30%', top: '41%' },
  { icon: 'alertTriangle', color: c.diffModerate, left: '49%', top: '47%' },
  { icon: 'checkpoint', color: '#2FA0C4', left: '70%', top: '31%' },
];

export default function DownloadStepScreen() {
  const colors = useColors();
  const styles = useStyles();
  const s = useStrings();
  const toast = useToast();
  const { trail, downloads, setDownload, setAllDownloads } = useTrip();

  const [state, setState] = useState<DlState>('idle');
  const [pct, setPct] = useState(0);
  const [conn] = useState<ConnState>('online');
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => () => { if (timer.current) clearInterval(timer.current); }, []);

  const totalMB = DOWNLOAD_ITEMS.reduce((sum, it) => sum + (downloads[it.id] ? it.sizeMB : 0), 0);
  const allOn = DOWNLOAD_ITEMS.every((it) => downloads[it.id]);
  const isEmpty = totalMB === 0;
  // Optional downloads: blocked only while something is selected but not yet downloaded.
  const continueDisabled = totalMB > 0 && state !== 'done';

  const startDownload = () => {
    if (state !== 'idle' || totalMB === 0) return;
    setState('downloading');
    let p = 0;
    timer.current = setInterval(() => {
      p += Math.random() * 7 + 3;
      if (p >= 100) {
        p = 100;
        if (timer.current) clearInterval(timer.current);
        setPct(100);
        setState('done');
        toast(s.download.readyToast);
        return;
      }
      setPct(p);
    }, 95);
  };

  const toggleAll = () => {
    setAllDownloads(!allOn);
    toast(allOn ? s.download.allCleared : s.download.allSelected);
  };

  const barLabel =
    state === 'downloading' ? s.download.downloading : state === 'done' ? s.download.downloaded : s.download.total;

  return (
    <StepLayout
      active={2}
      ctaLabel={s.common.continue}
      onContinue={() => router.push('/trip/confirm')}
      ctaDisabled={continueDisabled}>
      <RoutePreview trailId={trail?.trailId}>
        {markers(colors).map((m) => (
          <View key={m.icon} style={[styles.marker, { backgroundColor: m.color, left: m.left, top: m.top }]}>
            <Icon name={m.icon} size={14} color={colors.bg} strokeWidth={2.4} />
          </View>
        ))}
      </RoutePreview>

      <View style={styles.secHead}>
        <Icon name="download" size={15} color={colors.acc} />
        <Text style={styles.secHeadText}>{s.download.sectionHead}</Text>
      </View>

      <View style={styles.allRow}>
        <Pressable
          onPress={toggleAll}
          accessibilityRole="button"
          style={[styles.allBtn, allOn && styles.allBtnClear]}>
          <Icon name={allOn ? 'x' : 'download'} size={15} color={allOn ? colors.tsec : colors.acc} />
          <Text style={[styles.allText, allOn && styles.allTextClear]}>
            {allOn ? s.download.cancelAll : s.download.downloadAll}
          </Text>
        </Pressable>
      </View>

      <GroupCard>
        {DOWNLOAD_ITEMS.map((it, i) => {
          const copy = s.download.items[it.id as keyof typeof s.download.items];
          return (
            <GroupRow
              key={it.id}
              first={i === 0}
              icon={ITEM_ICON[it.id]}
              title={copy.label}
              sub={`${copy.sub} · ${it.sizeMB} MB`}
              trailing={
                <Switch
                  value={!!downloads[it.id]}
                  onValueChange={(v) => setDownload(it.id, v)}
                  accessibilityLabel={copy.label}
                />
              }
            />
          );
        })}
      </GroupCard>

      <Pressable
        onPress={startDownload}
        disabled={isEmpty || state !== 'idle'}
        accessibilityRole="button"
        accessibilityLabel={`${barLabel} ${totalMB} MB`}
        style={[styles.totalBar, isEmpty && styles.totalEmpty, state !== 'idle' && styles.totalNeutral]}>
        {/* The progress fill is clipped by its own wrapper. Keeping `overflow:'hidden'`
            off the elevated bar itself — on Android that combination stops the bar's
            text children from being drawn at all. */}
        {state === 'downloading' && (
          <View style={styles.fillClip} pointerEvents="none">
            <View style={[styles.fill, { width: `${pct}%` }]} />
          </View>
        )}
        <Text style={[styles.totalLabel, isEmpty && styles.totalLabelEmpty]}>{barLabel}</Text>
        {state === 'done' ? (
          <Icon name="check" size={20} color={colors.tprim} />
        ) : (
          <Text style={[styles.totalSize, isEmpty && styles.totalLabelEmpty]}>
            {state === 'downloading'
              ? `${Math.round((totalMB * pct) / 100)} / ${totalMB} MB`
              : `${totalMB} MB`}
          </Text>
        )}
      </Pressable>

      <View style={styles.connRow}>
        <View style={[styles.connDot, { backgroundColor: connColor(colors)[conn] }]} />
        <Text style={styles.connText}>
          <Text style={styles.connLabel}>{s.download.conn[conn].label}</Text> · {s.download.conn[conn].msg}
        </Text>
      </View>
    </StepLayout>
  );
}

const useStyles = makeStyles((c) => ({
  marker: {
    position: 'absolute', zIndex: 2, width: 26, height: 26, borderRadius: 13,
    marginLeft: -13, marginTop: -13, alignItems: 'center', justifyContent: 'center',
    borderWidth: 2, borderColor: c.bg,
    shadowColor: '#000', shadowOpacity: 0.55, shadowRadius: 8, shadowOffset: { width: 0, height: 3 }, elevation: 6,
  },

  secHead: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 24, marginBottom: 12, marginHorizontal: 2 },
  secHeadText: {
    flex: 1, fontFamily: fonts.bold, fontSize: 12, letterSpacing: 0.6,
    textTransform: 'uppercase', color: c.tsec,
  },

  allRow: { flexDirection: 'row', justifyContent: 'flex-end', marginBottom: 12, marginHorizontal: 2 },
  allBtn: {
    flexDirection: 'row', alignItems: 'center', gap: 6, height: 34, paddingHorizontal: 14,
    borderRadius: 17, borderWidth: 1, borderColor: tint(c.acc, 0.4),
  },
  allBtnClear: { borderColor: c.line },
  allText: { fontFamily: fonts.semibold, fontSize: 13, color: c.acc },
  allTextClear: { color: c.tsec },

  totalBar: {
    position: 'relative', height: 56, marginTop: 18, borderRadius: radius.md,
    backgroundColor: c.acc, flexDirection: 'row', alignItems: 'center',
    justifyContent: 'space-between', paddingHorizontal: 18,
    shadowColor: c.acc, shadowOpacity: 0.3, shadowRadius: 24, shadowOffset: { width: 0, height: 10 }, elevation: 10,
  },
  totalEmpty: { backgroundColor: c.raised, borderWidth: 1, borderColor: c.line, shadowOpacity: 0, elevation: 0 },
  totalNeutral: { backgroundColor: c.raised, borderWidth: 1, borderColor: c.line, shadowOpacity: 0, elevation: 0 },
  fillClip: { ...StyleSheet.absoluteFillObject, borderRadius: radius.md, overflow: 'hidden' },
  fill: { position: 'absolute', left: 0, top: 0, bottom: 0, backgroundColor: c.acc },
  totalLabel: { fontFamily: fonts.bold, fontSize: 15, color: '#fff' },
  totalLabelEmpty: { color: c.tmut },
  totalSize: { fontFamily: fonts.bold, fontSize: 15, color: '#fff' },

  connRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 16 },
  connDot: { width: 9, height: 9, borderRadius: 5 },
  connText: { flex: 1, fontFamily: fonts.regular, fontSize: 12, color: c.tmut },
  connLabel: { fontFamily: fonts.semibold, color: c.tprim },
}));
