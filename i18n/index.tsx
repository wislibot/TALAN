/**
 * Language provider + hooks. Low-frequency context (locale) per the state guidelines.
 * `useStrings()` returns the active dictionary; screens read typed keys off it.
 */
import { createContext, useContext, useMemo, useState, type ReactNode } from 'react';
import { dictionaries, type Language, type Strings } from './strings';

interface LanguageValue {
  lang: Language;
  setLang: (lang: Language) => void;
  strings: Strings;
}

const LanguageContext = createContext<LanguageValue | null>(null);

export function LanguageProvider({ children }: { children: ReactNode }) {
  const [lang, setLang] = useState<Language>('en');
  const value = useMemo<LanguageValue>(
    () => ({ lang, setLang, strings: dictionaries[lang] }),
    [lang]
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
