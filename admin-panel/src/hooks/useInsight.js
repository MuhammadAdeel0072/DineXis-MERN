import { useCallback, useEffect, useState } from 'react';
import api from '../services/api';
import { errorText } from '../utils/orderText';

// Answers of this visit, so going back to a page shows it at once while it is
// checked again. Another person signing in starts empty.
let keeper = null;
const kept = new Map();
const store = () => {
  const token = localStorage.getItem('dinexis_token');
  if (token !== keeper) { kept.clear(); keeper = token; }
  return kept;
};

/**
 * Loads one Insights page. While another period loads, the old figures stay
 * (`busy`), so nothing jumps; after an error they do not, because they would
 * be read as the new period's.
 */
export const useInsight = (path) => {
  const url = `/analytics/${path}`;
  const [state, setState] = useState(() => ({ url: null, data: null, error: '' }));
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let current = true;
    api.get(url).then(({ data }) => {
      store().set(url, data);
      if (current) setState({ url, data, error: '' });
    }).catch((err) => {
      if (current) setState({ url, data: store().get(url) || null, error: errorText(err, 'These figures could not be loaded. Check your connection and try again.') });
    });
    return () => { current = false; };
  }, [url, attempt]);
  useEffect(() => {
    const timer = setInterval(() => { if (!document.hidden) setAttempt((n) => n + 1); }, 120000);
    return () => clearInterval(timer);
  }, []);
  const load = useCallback(() => setAttempt((n) => n + 1), []);
  if (state.url === url) return { data: state.data, error: state.error, busy: false, load };
  const known = store().get(url);
  return { data: known || state.data, error: '', busy: !known, load };
};
