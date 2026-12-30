import { useSyncExternalStore } from 'react';
import { isDark, onThemeChange } from '../utils/theme';

/** Whether the dark theme is on, wherever it was switched. */
export const useDark = () => useSyncExternalStore(onThemeChange, isDark);
