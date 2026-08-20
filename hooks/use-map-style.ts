/**
 * The basemap style URL.
 *
 * Lives here rather than in `components/map/` on purpose: that module is vendored and
 * kept free of Talan's ThemeContext so it can be re-synced from its own repo. This is
 * the seam where the app's theme meets it.
 *
 * It used to key off `scheme`, because OpenFreeMap ships matched light and dark styles.
 * It now keys off `basemap`, because Mapbox does not: there is no dark Outdoors, and
 * Mapbox's dark style carries no terrain at all. A dark map with no hillshade and no
 * contours would give back exactly what the migration was for, so the dark theme keeps
 * Outdoors and lets the app's own chrome carry the night look.
 */
import { MAPBOX_STYLE_OUTDOORS, MAPBOX_STYLE_SATELLITE } from '@/components/map';
import { useTheme } from '@/state/ThemeContext';

export function useMapStyle(): string {
  const { basemap } = useTheme();
  return basemap === 'satellite' ? MAPBOX_STYLE_SATELLITE : MAPBOX_STYLE_OUTDOORS;
}
