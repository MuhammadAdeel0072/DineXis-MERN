import { useState } from 'react';
import toast from 'react-hot-toast';
import { errorText } from '../utils/orderText';

/** Run one change at a time and say how it went. `after` runs when it worked. */
export const useSave = () => {
  const [busy, setBusy] = useState(false);
  const save = async (work, done, after) => {
    if (busy) return;
    setBusy(true);
    try {
      const result = await work();
      if (done) toast.success(done);
      after?.(result);
    } catch (err) {
      toast.error(errorText(err, 'Could not save. Please try again.'));
    } finally {
      setBusy(false);
    }
  };
  return { busy, save };
};
