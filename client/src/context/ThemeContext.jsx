import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';

const THEME_STORAGE_KEY = 'pulselink_theme';
const ThemeContext = createContext({
  darkMode: false,
  setDarkMode: () => {},
  toggleTheme: () => {}
});

/**
 * Global Daylight / Midnight theme state shared across Landing Page,
 * public onboarding routes, and all 3 authenticated PulseLink portals.
 */
export function ThemeProvider({ children }) {
  const [darkMode, setDarkMode] = useState(() => {
    try {
      return localStorage.getItem(THEME_STORAGE_KEY) === 'dark';
    } catch {
      return false;
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem(THEME_STORAGE_KEY, darkMode ? 'dark' : 'light');
    } catch {
      // Ignore storage access failures in restricted environments
    }
    const root = document.documentElement;
    root.dataset.theme = darkMode ? 'dark' : 'light';
  }, [darkMode]);

  const value = useMemo(
    () => ({
      darkMode,
      setDarkMode,
      toggleTheme: () => setDarkMode((prev) => !prev)
    }),
    [darkMode]
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme() {
  return useContext(ThemeContext);
}
