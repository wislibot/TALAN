/**
 * The two controls that sit on a map: find me, and change the ground.
 *
 * **Follow is a three-state cycle, not a toggle**, and that shape is worth stating
 * because it is the one every mapping app converged on independently:
 *
 *   off → follow → heading → follow → heading …
 *
 * and *any* pan or drag drops it straight back to off. The reason the third state
 * exists is the one moment a hiker actually needs it — standing at an unsigned junction
 * asking "which of these am I facing". Turning the map to match the compass answers that
 * instantly, and nothing else does.
 *
 * The reason it is not the *second* state is the same argument in reverse: heading-up
 * spins the whole map when you turn your body, which is disorienting while you are
 * trying to read terrain, and worse, it is spinning under a compass that indoor
 * magnetics and a phone in a wet pocket can throw by 40°. So the app never rotates the
 * map on its own. It rotates only when asked, twice.
 *
 * **Nothing here owns the camera.** The button reports what the user pressed; the screen
 * owns `trackUserLocation` and the camera ref. That matters because MapLibre's native
 * location component drops tracking by itself the moment a gesture moves the map, and
 * the only correct source of truth is the `onTrackUserLocationChange` event coming back
 * out of it — a button holding its own idea of "following" would be wrong within one
 * pan, and would light up while the map sat still.
 */
import { Pressable, View } from 'react-native';

import { Icon } from '@/components/Icon';
import { useStrings } from '@/i18n';
import { makeStyles, useColors } from '@/state/ThemeContext';
import type { BasemapSetting } from '@/state/ThemeContext';
import { MIN_TAP, radius, tint } from '@/theme/tokens';

/** Off, centred, or centred and turned to the compass. */
export type FollowMode = 'off' | 'follow' | 'heading';

interface MapControlsProps {
  follow: FollowMode;
  onFollowPress: () => void;
  basemap: BasemapSetting;
  onBasemapPress: () => void;
  /** Hide the locate button when there is no permission to locate with. */
  canLocate?: boolean;
}

export function MapControls({
  follow,
  onFollowPress,
  basemap,
  onBasemapPress,
  canLocate = true,
}: MapControlsProps) {
  const c = useColors();
  const s = useStrings();
  const styles = useStyles();

  const active = follow !== 'off';

  return (
    <View style={styles.stack}>
      <Pressable
        onPress={onBasemapPress}
        accessibilityRole="button"
        accessibilityLabel={
          basemap === 'satellite' ? s.map.showTerrain : s.map.showSatellite
        }
        style={styles.button}>
        <Icon name={basemap === 'satellite' ? 'leaf' : 'layers'} size={20} color={c.tprim} />
      </Pressable>

      {canLocate ? (
        <Pressable
          onPress={onFollowPress}
          accessibilityRole="button"
          // Says what pressing it will do, not what state it is in — the state is
          // already carried by the icon's colour, and a screen reader user pressing a
          // button wants to know the outcome.
          accessibilityLabel={
            follow === 'off'
              ? s.map.locate
              : follow === 'follow'
                ? s.map.faceHeading
                : s.map.stopHeading
          }
          accessibilityState={{ selected: active }}
          style={[styles.button, active && { borderColor: tint(c.acc, 0.55) }]}>
          <Icon
            name={follow === 'heading' ? 'compass' : 'locate'}
            size={20}
            color={active ? c.acc : c.tprim}
          />
        </Pressable>
      ) : null}
    </View>
  );
}

const useStyles = makeStyles((c) => ({
  stack: { alignItems: 'flex-end', gap: 10 },
  button: {
    width: MIN_TAP,
    height: MIN_TAP,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: c.raised,
    borderWidth: 1,
    borderColor: c.line,
    // Map controls sit over photography as often as over a pale basemap, so they carry
    // their own shadow rather than relying on contrast with what is behind them.
    shadowColor: '#000',
    shadowOpacity: 0.35,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
    elevation: 8,
  },
}));

/** The next mode in the cycle. Exported so a screen can drive it from a key or a test. */
export function nextFollowMode(current: FollowMode): FollowMode {
  // Note there is no path back to 'off' here. Only the map itself returns you there, by
  // reporting that a gesture broke tracking — which keeps the button and the camera from
  // ever disagreeing about whether the map is locked on.
  return current === 'heading' ? 'follow' : current === 'follow' ? 'heading' : 'follow';
}
