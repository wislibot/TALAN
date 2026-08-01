/**
 * ChromeContext — a single shared value (0 = chrome visible, 1 = hidden) that the Home
 * feed writes while scrolling and the floating tab bar / Plan FAB read. Lives in a
 * context because the tab bar is rendered by the Tabs layout, not by the screen.
 *
 * Matches the prototype: chrome hides on scroll-down and only returns on scroll-up.
 */
import { createContext, useContext, type ReactNode } from 'react';
import { useSharedValue, type SharedValue } from 'react-native-reanimated';

interface ChromeValue {
  hidden: SharedValue<number>;
}

const ChromeContext = createContext<ChromeValue | null>(null);

export function ChromeProvider({ children }: { children: ReactNode }) {
  const hidden = useSharedValue(0);
  return <ChromeContext.Provider value={{ hidden }}>{children}</ChromeContext.Provider>;
}

export function useChrome(): ChromeValue {
  const ctx = useContext(ChromeContext);
  if (!ctx) throw new Error('useChrome must be used within ChromeProvider');
  return ctx;
}
