import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { STORAGE_KEYS } from '../config';
import { getThemeColors } from '../theme/colors';
const ThemeContext = createContext(undefined);
export function ThemeProvider({ children }) {
  // Default to modern WhatsApp Dark Mode
  const [mode, setMode] = useState('dark');
  useEffect(() => {
    let active = true;
    AsyncStorage.getItem(STORAGE_KEYS.THEME)
      .then(saved => {
        if (active && (saved === 'light' || saved === 'dark')) {
          setMode(saved);
        }
      })
      .catch(() => {
        // Keep default dark theme on storage read failure.
      });
    return () => {
      active = false;
    };
  }, []);
  const setTheme = useCallback(next => {
    setMode(next);
    AsyncStorage.setItem(STORAGE_KEYS.THEME, next).catch(() => {
      // Ignore storage write errors.
    });
  }, []);
  const toggleTheme = useCallback(() => {
    setMode(prev => {
      const next = prev === 'dark' ? 'light' : 'dark';
      AsyncStorage.setItem(STORAGE_KEYS.THEME, next).catch(() => {
        // Ignore storage write errors.
      });
      return next;
    });
  }, []);
  const value = useMemo(
    () => ({
      mode,
      colors: getThemeColors(mode),
      isDark: mode === 'dark',
      setTheme,
      toggleTheme,
    }),
    [mode, setTheme, toggleTheme],
  );
  return (
    <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>
  );
}
export function useTheme() {
  const ctx = useContext(ThemeContext);
  if (!ctx) {
    throw new Error('useTheme must be used within ThemeProvider');
  }
  return ctx;
}
