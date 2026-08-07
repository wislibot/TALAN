/**
 * The basemap style URL for the active theme.
 *
 * Lives here rather than in `components/map/` on purpose: that module is vendored and
 * kept free of Talan's ThemeContext so it can be re-synced from its own repo. This is
 * the seam where the app's theme meets it.
 */
import { MAP_STYLE_URL, MAP_STYLE_URL_DARK } from '@/components/map';
import { useTheme } from '@/state/ThemeContext';

export function useMapStyle(): string {
  const { scheme } = useTheme();
  return scheme === 'dark' ? MAP_STYLE_URL_DARK : MAP_STYLE_URL;
}
