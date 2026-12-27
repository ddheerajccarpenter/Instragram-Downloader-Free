import { useCallback, useEffect, useState } from 'react';

const THEME_KEY = 'slip:theme';
export type Theme = 'light' | 'dark';

function readInitialTheme(): Theme {
  try {
    const saved = localStorage.getItem(THEME_KEY);
    if (saved === 'light' || saved === 'dark') return saved;
  } catch {
    // ignore storage errors
  }
  return document.documentElement.classList.contains('dark') ? 'dark' : 'light';
}

export function useTheme() {
  const [theme, setTheme] = useState<Theme>(readInitialTheme);

  const applyTheme = useCallback((next: Theme) => {
    const root = document.documentElement;
    // Suppress CSS transitions for one frame so the swap never smears.
    root.classList.add('theme-switching');
    root.classList.toggle('dark', next === 'dark');
    void root.offsetHeight;
    requestAnimationFrame(() => {
      root.classList.remove('theme-switching');
    });
    try {
      localStorage.setItem(THEME_KEY, next);
    } catch {
      // ignore storage errors
    }
    setTheme(next);
  }, []);

  useEffect(() => {
    const root = document.documentElement;
    root.classList.toggle('dark', theme === 'dark');
  }, [theme]);

  const toggle = useCallback(() => {
    applyTheme(theme === 'dark' ? 'light' : 'dark');
  }, [applyTheme, theme]);

  return { theme, setTheme: applyTheme, toggle };
}
