import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';

import { getSetting, setSetting } from '@/db/settingsRepository';

const ACCENT_COLOR_KEY = 'accentColor';

export const DEFAULT_ACCENT = '#2E9E4F';

interface AccentContextValue {
  /** Az aktuális kiemelő szín */
  accent: string;
  /** Elmenti és azonnal érvényesíti az új kiemelő színt */
  setAccent: (_color: string) => Promise<void>;
}

const AccentContext = createContext<AccentContextValue | null>(null);

/**
 * A kiemelő szín globális állapota.
 *
 * Azért globális, hogy a beállításokban választott szín az összes képernyőn
 * egyszerre érvényesüljön, külön újratöltés nélkül.
 */
export function AccentProvider({ children }: { children: React.ReactNode }) {
  const [accent, setAccentState] = useState(DEFAULT_ACCENT);

  useEffect(() => {
    let cancelled = false;

    (async () => {
      try {
        const stored = await getSetting(ACCENT_COLOR_KEY);
        if (!cancelled && stored) setAccentState(stored);
      } catch {
        // A beépített alapérték marad érvényben
      }
    })();

    return () => {
      cancelled = true;
    };
  }, []);

  const setAccent = useCallback(async (color: string) => {
    await setSetting(ACCENT_COLOR_KEY, color);
    setAccentState(color);
  }, []);

  const value = useMemo(() => ({ accent, setAccent }), [accent, setAccent]);

  return <AccentContext.Provider value={value}>{children}</AccentContext.Provider>;
}

export function useAccent(): AccentContextValue {
  const ctx = useContext(AccentContext);
  if (!ctx) {
    throw new Error('useAccent must be used within an AccentProvider');
  }
  return ctx;
}
