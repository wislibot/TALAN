/**
 * A trail as the current language shows it.
 *
 * The catalogue carries both languages — OSM's Chinese names, and English generated at
 * build time — and a `Trail` object carries both. Screens run it through this before
 * rendering, so a language switch reaches every card without a reload.
 */
import { useCallback } from 'react';

import type { Trail } from '@/data/mock';
import { localizeTrail, type LocalizedTrail } from '@/data/trails';
import { useLanguage } from '@/i18n';

export function useLocalizeTrail(): (trail: Trail) => LocalizedTrail {
  const { lang } = useLanguage();
  return useCallback((trail: Trail) => localizeTrail(trail, lang), [lang]);
}
