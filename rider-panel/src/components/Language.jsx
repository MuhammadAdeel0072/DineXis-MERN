import i18n, { isUrdu } from '../i18n';
import { useTranslation } from 'react-i18next';

const Language = ({ className = '' }) => {
  useTranslation(); // draw again when it changes
  return (
    <div role="group" aria-label="Language / زبان" className={`flex gap-2 ${className}`}>
      {[['en', 'English'], ['ur', 'اردو']].map(([code, name]) => <button key={code} type="button" lang={code} aria-pressed={isUrdu() === (code === 'ur')} onClick={() => i18n.changeLanguage(code)} className="dx-chip !px-5">{name}</button>)}
    </div>
  );
};

export default Language;
