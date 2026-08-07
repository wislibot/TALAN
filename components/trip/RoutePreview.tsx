/**
 * RoutePreview — the 172px route card from the prototype: terrain wash, the emerald
 * route polyline with Start (emerald) / End (rust) nodes, corner badges, and an expand
 * button. `markers` optionally overlays the Download step's POI pins.
 */
import { LinearGradient } from 'expo-linear-gradient';
import type { ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';

import { RouteMiniMap } from '@/components/trip/RouteMiniMap';
import { makeStyles, useColors } from '@/state/ThemeContext';
import { Icon } from '@/components/Icon';
import { OSM_ATTRIBUTION } from '@/components/map';
import { useStrings } from '@/i18n';
import { radius, tint } from '@/theme/tokens';
import { fonts } from '@/theme/typography';

export const ROUTE_PATH = 'M26 144 C 78 112, 96 66, 150 78 S 250 44, 298 30';

export function RoutePreview({
  onExpand,
  children,
  trailId,
}: {
  onExpand?: () => void;
  children?: ReactNode;
  /** Forestry Agency id. Present -> a real map; absent -> the drawn fallback. */
  trailId?: string;
}) {
  const colors = useColors();
  const styles = useStyles();
  const s = useStrings();

  // Trips built from the real feed get their actual geometry. Mock rows have no id,
  // so they keep the drawn route rather than showing an empty map.
  if (trailId) {
    return (
      <View style={styles.wrap}>
        <View style={styles.map}>
          <RouteMiniMap trailId={trailId} />
          <View style={styles.credit} pointerEvents="none">
            <Text style={styles.creditText}>{OSM_ATTRIBUTION}</Text>
          </View>
          {/* `children` (the Download step's POI pins) are deliberately dropped here.
              They sit at fixed percentage offsets, which reads fine over a drawn map
              but over real tiles would place a shelter or hazard marker somewhere it
              demonstrably is not. Real facility coordinates exist in the feed via
              getTrailFacilities() and should be drawn as map layers instead. */}
          {onExpand && (
            <Pressable onPress={onExpand} accessibilityRole="button" accessibilityLabel="Expand map" style={styles.expand}>
              <Icon name="expand" size={18} color={colors.tprim} />
            </Pressable>
          )}
        </View>
      </View>
    );
  }

  return (
    <View style={styles.wrap}>
      <View style={styles.map}>
        <LinearGradient
          colors={['#0E1512', '#131A16', '#0C120F']}
          locations={[0, 0.45, 1]}
          start={{ x: 0.2, y: 0 }}
          end={{ x: 0.8, y: 1 }}
          style={StyleSheet.absoluteFill}
        />
        <View style={styles.glowA} />
        <View style={styles.glowB} />

        <Svg style={StyleSheet.absoluteFill} viewBox="0 0 320 172" preserveAspectRatio="xMidYMid slice">
          <Path d={ROUTE_PATH} fill="none" stroke={colors.acc} strokeWidth={3.5} strokeLinecap="round" strokeLinejoin="round" />
          <Circle cx={26} cy={144} r={7} fill={colors.acc} stroke={colors.bg} strokeWidth={3} />
          <Circle cx={298} cy={30} r={7} fill={colors.diffHard} stroke={colors.bg} strokeWidth={3} />
        </Svg>

        <View style={[styles.badge, styles.badgeStart]}>
          <Text style={styles.badgeText}>{s.trip.start}</Text>
        </View>
        <View style={[styles.badge, styles.badgeEnd]}>
          <Text style={styles.badgeText}>{s.trip.end}</Text>
        </View>

        {children}

        {onExpand && (
          <Pressable onPress={onExpand} accessibilityRole="button" accessibilityLabel="Expand map" style={styles.expand}>
            <Icon name="expand" size={18} color={colors.tprim} />
          </Pressable>
        )}
      </View>
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  wrap: { marginBottom: 20 },
  map: { height: 172, borderRadius: radius.lg, overflow: 'hidden', borderWidth: 1, borderColor: c.line },
  // Sits over map tiles that are light or dark depending on the basemap style, which
  // now follows the app theme — so the credit has to follow it too.
  credit: {
    position: 'absolute', left: 8, bottom: 8, paddingHorizontal: 6, paddingVertical: 2,
    borderRadius: 4, backgroundColor: tint(c.card, 0.8),
  },
  creditText: { fontFamily: fonts.regular, fontSize: 9, color: c.tsec },
  glowA: { position: 'absolute', left: '2%', top: '2%', width: '58%', height: '52%', borderRadius: 999, backgroundColor: 'rgba(63,163,90,0.12)' },
  glowB: { position: 'absolute', right: '2%', bottom: '4%', width: '52%', height: '50%', borderRadius: 999, backgroundColor: 'rgba(47,160,196,0.09)' },

  badge: {
    position: 'absolute', zIndex: 2, paddingHorizontal: 8, paddingVertical: 3, borderRadius: 10,
    backgroundColor: tint(c.bg, 0.72), borderWidth: 1, borderColor: c.line,
  },
  badgeStart: { left: 12, bottom: 12 },
  badgeEnd: { right: 12, top: 12 },
  badgeText: { fontFamily: fonts.bold, fontSize: 11, color: c.tprim },

  expand: {
    position: 'absolute', right: 12, bottom: 12, zIndex: 2, width: 38, height: 38, borderRadius: 12,
    backgroundColor: tint(c.raised, 0.92), borderWidth: 1, borderColor: c.line,
    alignItems: 'center', justifyContent: 'center',
  },
}));
