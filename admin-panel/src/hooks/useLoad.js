import { useState, useEffect, useCallback } from 'react';
import api from '../services/api';
import { errorText } from '../utils/orderText';

/** Load `url` now and whenever it changes. `load()` fetches it again. */
export const useLoad = (url, failed = 'This could not be loaded.') => {
  const [state, setState] = useState({ url: null, data: null, error: '' });
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (!url) return undefined;
    let current = true;
    api.get(url)
      .then((res) => { if (current) setState({ url, data: res.data, error: '' }); })
      .catch((err) => { if (current) setState((old) => ({ ...old, url, error: errorText(err, failed) })); });
    return () => { current = false; };
  }, [url, failed, attempt]);
  const load = useCallback(() => setAttempt((n) => n + 1), []);
  return { data: state.data, error: state.error, load };
};
