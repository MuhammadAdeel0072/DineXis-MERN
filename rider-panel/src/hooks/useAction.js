import { useState } from 'react';
import toast from 'react-hot-toast';
import { useTranslation } from 'react-i18next';

/** Runs one step at a time and says what went wrong. Answers whether it worked. */
export const useAction = () => {
  const { t } = useTranslation();
  const [busy, setBusy] = useState(null);
  const run = async (key, work, done) => {
    if (busy) return false;
    setBusy(key);
    try {
      await work();
      if (done) toast.success(done);
      return true;
    } catch (error) {
      toast.error(error.response ? error.response.data?.message || t('That did not work. Please try again.') : t('No connection. Press the button again when you are back online.'));
      return false;
    } finally { setBusy(null); }
  };
  return { busy, run };
};
