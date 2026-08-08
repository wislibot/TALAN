/**
 * Language provider + hooks. Low-frequency context (locale) per the state guidelines.
 * `useStrings()` returns the active dictionary; screens read typed keys off it.
 */
import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react';

import { LANG_KEY, readPreference, writePreference } from '@/state/preferences';
import { dictionaries, type Language, type Strings } from './strings';

const LANGUAGES: readonly Language[] = ['en', 'zh'];

interface LanguageValue {
  lang: Language;
  setLang: (lang: Language) => void;
  strings: Strings;
}

const LanguageContext = createContext<LanguageValue | null>(null);

export function LanguageProvider({ children }: { children: ReactNode }) {
  // Synchronous, for the same reason the theme is: someone who picked 繁體中文
  // should not watch the app open in English and then switch.
  const [lang, setLangState] = useState<Language>(() => readPreference(LANG_KEY, LANGUAGES, 'en'));

  const setLang = useCallback((next: Language) => {
    setLangState(next);
    writePreference(LANG_KEY, next);
  }, []);

  const value = useMemo<LanguageValue>(
    () => ({ lang, setLang, strings: dictionaries[lang] }),
    [lang, setLang]
  );
  return <LanguageContext.Provider value={value}>{children}</LanguageContext.Provider>;
}

export function useLanguage(): LanguageValue {
  const ctx = useContext(LanguageContext);
  if (!ctx) throw new Error('useLanguage must be used within LanguageProvider');
  return ctx;
}

export function useStrings(): Strings {
  return useLanguage().strings;
}
