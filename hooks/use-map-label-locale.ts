/**
 * The language the basemap's own labels are drawn in — towns, peaks, roads — matched
 * to the app's.
 *
 * Mapbox's styles label in English by default, which left the map English under a
 * Chinese interface. `localizeLabels` swaps each label's `name_en` for the chosen
 * language's field, falling back to the local name where a feature has no translation.
 * Taiwan reads Traditional characters, hence `zh-Hant` rather than plain `zh`.
 *
 * Every `MapView` takes this, so a map never disagrees with the screen around it.
 */
import { useMemo } from 'react';

import { useLanguage } from '@/i18n';

export function useMapLabelLocale(): { locale: string } {
  const { lang } = useLanguage();
  return useMemo(() => ({ locale: lang === 'zh' ? 'zh-Hant' : 'en' }), [lang]);
}
