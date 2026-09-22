/**
 * TrailRow — a trail in the picker sheet and the search overlay.
 *
 * Carries the photo (what does this place look like?) *and* the planning signals a
 * safety app owns: trip type, whether a permit is required, whether an offline pack
 * exists, and the shape of the climb. The photo answers "do I want to go"; the rest
 * answers "can I go, and what am I in for".
 *
 * One component, three densities — `dense` is the list view, `compact` is the search
 * overlay. They share a data model, so a change lands in all of them at once.
 */
import { LinearGradient } from 'expo-linear-gradient';
import { Fragment } from 'react';
import { Pressable, Text, View } from 'react-native';

import { ElevationSpark } from '@/components/ElevationSpark';
import { Icon } from '@/components/Icon';
import type { Trail } from '@/data/mock';
import { useLocalizeTrail } from '@/hooks/use-localize-trail';
import { useStrings } from '@/i18n';
import { makeStyles, useColors } from '@/state/ThemeContext';
import { useTrip } from '@/state/TripContext';
import { difficultyColorFor, tint } from '@/theme/tokens';
import { type } from '@/theme/typography';

interface TrailRowProps {
  trail: Trail;
  onPress: (trail: Trail) => void;
  /** search-overlay variant uses tighter horizontal padding */
  compact?: boolean;
  /** list-density variant: one line per trail, small thumbnail retained */
  dense?: boolean;
}

export function TrailRow({ trail: source, onPress, compact, dense }: TrailRowProps) {
  // Shown in the app's language; `source` is what a tap hands back, so the trip keeps
  // the catalogue's own record rather than one language's rendering of it.
  const trail = useLocalizeTrail()(source);
  const { savedTrailIds, toggleSaved } = useTrip();
  const c = useColors();
  const s = useStrings();
  const styles = useStyles();
  const diff = difficultyColorFor(c)[trail.diff];

  // The bookmark is keyed on the Forestry Agency TrailID, and `trailId` is optional:
  // the mock rows carry none. Rather than save such a row under its name — which
  // would collide the day two trails share one — the control is not offered at all.
  // It used to be a `useState(false)` that forgot on unmount, so a bookmark that is
  // simply absent is now the honest state rather than the broken one.
  const savable = trail.trailId;
  const saved = savable ? savedTrailIds.includes(savable) : false;

  const permitLabel =
    trail.permit === 'park' ? s.choosing.permitPark
    : trail.permit === 'mountain' ? s.choosing.permitMountain
    : null;

  // The feed writes an unpublished length or walking time as an em dash. Dropping
  // those keeps the stat line from trailing off into "· —" on real trails.
  const stats = [trail.len, trail.time].filter((v) => v && v !== '—');

  // "~" marks a difficulty we computed from length and altitude rather than read off
  // a survey. It is one character on a crowded chip; the screen reader gets the word.
  const diffWord = s.choosing.diff[trail.diff];
  const diffLabel = trail.diffEstimated ? `~${diffWord}` : diffWord;
  const diffSpoken = trail.diffEstimated ? `${diffWord} (${s.choosing.diffEstimated})` : diffWord;

  // Spoken as one phrase, so a screen-reader user gets the permit warning without
  // having to explore the row.
  const a11yLabel = [
    trail.name,
    trail.nameZh,
    trail.loc,
    diffSpoken,
    trail.len,
    permitLabel ? `${permitLabel} required` : null,
  ]
    .filter(Boolean)
    .join(', ');

  if (dense) {
    return (
      <Pressable
        onPress={() => onPress(source)}
        accessibilityRole="button"
        accessibilityLabel={a11yLabel}
        style={styles.denseRow}>
        <LinearGradient colors={trail.grad} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.denseThumb} />
        <View style={styles.denseInfo}>
          <Text style={styles.name} numberOfLines={1}>{trail.name}</Text>
          <Text style={styles.denseStats} numberOfLines={1}>
            {[trail.nameZh, trail.gainM ? `↑${trail.gainM.toLocaleString()}` : null, ...stats].filter(Boolean).join(' · ')}
          </Text>
        </View>
        <View style={styles.denseRight}>
          <View style={[styles.chip, { backgroundColor: tint(diff) }]}>
            <Text style={[styles.chipText, { color: diff }]}>{diffLabel}</Text>
          </View>
          {permitLabel ? <Icon name="fileText" size={14} color={c.warning} /> : null}
        </View>
      </Pressable>
    );
  }

  return (
    <Pressable
      onPress={() => onPress(source)}
      accessibilityRole="button"
      accessibilityLabel={a11yLabel}
      style={[styles.row, compact && styles.rowCompact]}>
      <View style={styles.media}>
        <LinearGradient colors={trail.grad} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.photo}>
          {trail.peakM ? <Text style={styles.peak}>{trail.peakM.toLocaleString()}m</Text> : null}
        </LinearGradient>
        {/* A sibling of the photo rather than a child of it, and that is the whole
            point: `photo` sets overflow: 'hidden', and on Android that clips a child's
            hitSlop along with its pixels — the nominal 46pt target measured about 42.
            `media` clips nothing, so the slop extends properly past the artwork. */}
        {savable ? (
          <Pressable
            onPress={() => toggleSaved(savable)}
            accessibilityRole="button"
            accessibilityLabel={(saved ? s.choosing.unsaveTrail : s.choosing.saveTrail).replace(
              '{name}',
              trail.name,
            )}
            accessibilityState={{ selected: saved }}
            hitSlop={12}
            style={styles.saveOutside}>
            <Icon name="bookmark" size={15} color={saved ? c.acc : '#fff'} />
          </Pressable>
        ) : null}
        {trail.profile ? (
          <View style={styles.spark}>
            <ElevationSpark profile={trail.profile} width={104} height={20} color={c.acc} fill={tint(c.acc, 0.16)} />
          </View>
        ) : null}
      </View>

      <View style={styles.info}>
        <View style={styles.titleRow}>
          <Text style={styles.name} numberOfLines={1}>{trail.name}</Text>
          {trail.kind ? (
            <View style={[styles.chip, { backgroundColor: tint(c.acc) }]}>
              <Text style={[styles.chipText, { color: c.acc }]}>{s.choosing.kind[trail.kind]}</Text>
            </View>
          ) : null}
        </View>
        {/* In English, the Chinese name too: it is what the trail signs say. */}
        {trail.nameZh ? <Text style={styles.nameZh} numberOfLines={1}>{trail.nameZh}</Text> : null}
        {trail.loc ? <Text style={styles.loc} numberOfLines={1}>{trail.loc}</Text> : null}

        {/* Ratings come from a social layer the real Forestry Agency feed has no
            equivalent of. An empty row rendered "★ ()" on all 202 real trails. */}
        {trail.rating ? (
          <View style={styles.rate}>
            <Icon name="star" size={14} color={c.acc} />
            <Text style={styles.rateNum}>{trail.rating}</Text>
            {trail.revs ? <Text style={styles.rateRevs}>({trail.revs})</Text> : null}
          </View>
        ) : null}

        {/* Only positive claims here. "No pack" was previously the fallback, which
            turned an unknown into an assertion on every real trail — and an offline
            pack is something you download in the wizard, not a property of the trail. */}
        {permitLabel || trail.packMB ? (
          <View style={styles.badges}>
            {permitLabel ? (
              <View style={[styles.chip, styles.chipIcon, { backgroundColor: tint(c.warning) }]}>
                <Icon name="fileText" size={12} color={c.warning} />
                <Text style={[styles.chipText, { color: c.warning }]}>{permitLabel}</Text>
              </View>
            ) : null}
            {trail.packMB ? (
              <View style={[styles.chip, styles.chipIcon, { backgroundColor: tint(c.success) }]}>
                <Icon name="check" size={12} color={c.success} />
                <Text style={[styles.chipText, { color: c.success }]}>{s.choosing.packReady} {trail.packMB}MB</Text>
              </View>
            ) : null}
          </View>
        ) : null}

        <View style={styles.stats}>
          <View style={[styles.chip, { backgroundColor: tint(diff) }]}>
            <Text style={[styles.chipText, { color: diff }]}>{diffLabel}</Text>
          </View>
          {trail.gainM ? (
            <>
              <Text style={styles.dot}>·</Text>
              <Text style={styles.statMono}>↑{trail.gainM.toLocaleString()}m</Text>
            </>
          ) : null}
          {stats.map((v) => (
            <Fragment key={v}>
              <Text style={styles.dot}>·</Text>
              <Text style={styles.statText}>{v}</Text>
            </Fragment>
          ))}
        </View>
      </View>
    </Pressable>
  );
}

const useStyles = makeStyles((c) => ({
  row: { flexDirection: 'row', gap: 12, padding: 14, borderBottomWidth: 1, borderBottomColor: c.line },
  rowCompact: { paddingHorizontal: 2 },

  media: { width: 104 },
  photo: { width: 104, height: 82, borderRadius: 14, overflow: 'hidden' },
  // 26pt of visible chip plus 12pt of slop on every side — 50pt of target, and it now
  // actually resolves to that, because nothing above it hides overflow.
  saveOutside: {
    position: 'absolute', top: 6, right: 6, width: 26, height: 26, borderRadius: 13,
    backgroundColor: 'rgba(11,13,12,0.5)', alignItems: 'center', justifyContent: 'center',
  },
  peak: {
    position: 'absolute', left: 7, bottom: 6, color: '#fff', ...type.caption,
    textShadowColor: 'rgba(0,0,0,0.75)', textShadowRadius: 3, textShadowOffset: { width: 0, height: 1 },
  },
  spark: { marginTop: 4, height: 20, overflow: 'hidden' },

  info: { flex: 1, gap: 3 },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  name: { ...type.bodySemibold, color: c.tprim, flexShrink: 1 },
  nameZh: { ...type.caption, color: c.tsec },
  loc: { ...type.caption, color: c.tmut },
  rate: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  rateNum: { ...type.captionMedium, color: c.tprim },
  rateRevs: { ...type.caption, color: c.tsec },

  badges: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 3, flexWrap: 'wrap' },
  stats: { flexDirection: 'row', alignItems: 'center', gap: 7, marginTop: 3 },
  chip: { height: 22, paddingHorizontal: 8, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
  chipIcon: { flexDirection: 'row', gap: 4 },
  chipText: { ...type.captionMedium },
  statText: { ...type.caption, color: c.tsec },
  statMono: { ...type.mono, fontSize: 12, color: c.tsec },
  dot: { color: c.tmut, ...type.caption },

  denseRow: {
    flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 11, paddingHorizontal: 14,
    borderBottomWidth: 1, borderBottomColor: c.line,
  },
  denseThumb: { width: 38, height: 30, borderRadius: 7 },
  denseInfo: { flex: 1, gap: 2 },
  denseStats: { ...type.mono, fontSize: 12, color: c.tsec },
  denseRight: { flexDirection: 'row', alignItems: 'center', gap: 7 },
}));
