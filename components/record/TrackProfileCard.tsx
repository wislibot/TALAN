/**
 * The elevation profile — what actually belongs in the space below the stats.
 *
 * The track screen was mostly empty under its numbers, and the obvious fixes (a share
 * button, a fullscreen button) are chrome: they do not tell you anything about the walk.
 * Every outdoor app puts a chart there instead. AllTrails gives it roughly a quarter of
 * its sheet, sized like content rather than a sparkline, with the range labelled.
 *
 * It earns the space because it answers a question the map cannot. The line on the map
 * shows *where* you went; only this shows what the ground did underneath you — where the
 * climb was, whether it was one long pull or three short ones.
 *
 * Renders nothing when there is no altitude to draw, rather than a flat line. Plenty of
 * devices report no altitude at all, and a flat line is a claim about the ground where
 * absence is the honest rendering of "not measured".
 */
import { useEffect, useState } from 'react';
import { LayoutChangeEvent, Text, View } from 'react-native';

import { ElevationSpark } from '@/components/ElevationSpark';
import { useStrings } from '@/i18n';
import { getSessionProfile, type TrackProfile } from '@/lib/tracking/db';
import { makeStyles, useColors } from '@/state/ThemeContext';
import { radius, tint } from '@/theme/tokens';
import { type } from '@/theme/typography';

/** Tall enough to read a shape from, short enough to leave the map the hero. */
const CHART_HEIGHT = 96;

export function TrackProfileCard({
  sessionId,
  /**
   * Bump to re-read the profile while a recording is still growing.
   *
   * The summary screen mounts this once against a finished track and never passes it.
   * The record sheet does, because otherwise the chart freezes at whatever the walk
   * looked like when the sheet was first opened.
   */
  refreshKey,
}: {
  sessionId: string;
  refreshKey?: number;
}) {
  const c = useColors();
  const s = useStrings();
  const styles = useStyles();
  const [profile, setProfile] = useState<TrackProfile | null>(null);
  const [width, setWidth] = useState(0);

  useEffect(() => {
    let alive = true;
    void getSessionProfile(sessionId)
      .then((p) => {
        if (alive) setProfile(p);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [sessionId, refreshKey]);

  if (!profile) return null;

  const onLayout = (e: LayoutChangeEvent) => setWidth(e.nativeEvent.layout.width);

  return (
    <View style={styles.card}>
      <Text style={styles.label}>{s.track.elevation}</Text>

      <View style={styles.chartRow}>
        <View style={styles.chart} onLayout={onLayout}>
          {/* Only drawn once the width is measured — ElevationSpark takes pixel
              dimensions, and guessing them would misdraw the first frame. */}
          {width > 0 ? (
            <ElevationSpark
              profile={profile.samples}
              width={width}
              height={CHART_HEIGHT}
              color={c.acc}
              fill={tint(c.acc, 0.18)}
              strokeWidth={2}
            />
          ) : null}
        </View>
        {/* The range, against the chart it describes. Without these the shape is
            unitless — the same curve could be a kerb or a col. */}
        <View style={styles.axis}>
          <Text style={styles.axisText}>{Math.round(profile.maxM)} m</Text>
          <Text style={styles.axisText}>{Math.round(profile.minM)} m</Text>
        </View>
      </View>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  card: {
    borderWidth: 1,
    borderColor: c.line,
    borderRadius: radius.lg,
    padding: 14,
    gap: 10,
  },
  label: { ...type.caption, color: c.tsec, textTransform: 'uppercase', letterSpacing: 0.6 },
  chartRow: { flexDirection: 'row', alignItems: 'stretch', gap: 10 },
  chart: { flex: 1, height: CHART_HEIGHT },
  axis: { justifyContent: 'space-between', paddingVertical: 2 },
  axisText: { ...type.caption, color: c.tmut },
}));
