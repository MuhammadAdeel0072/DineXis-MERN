import { Moon, Sun } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useDark } from '../hooks/useDark';
import { setDark } from '../utils/theme';

/** The sun or the moon: changes the theme with one press. */
const ThemeButton = ({ className = '' }) => {
  const { t } = useTranslation();
  const dark = useDark();
  const label = t(dark ? 'Light theme' : 'Dark theme');
  const Icon = dark ? Sun : Moon;
  return <button type="button" onClick={() => setDark(!dark)} aria-label={label} title={label} className={`dx-round ${className}`}><Icon className="w-5 h-5" aria-hidden="true" /></button>;
};

export default ThemeButton;
