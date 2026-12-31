import { useState } from 'react';
import toast from 'react-hot-toast';
import apiClient from '../services/apiClient';
import { money } from '../utils/money';

/** What is in the wallet, and adding to it. `balance` is undefined until it is known. */
const Wallet = ({ balance, onDone }) => {
  const [open, setOpen] = useState(false);
  const [amount, setAmount] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const topUp = async (event) => {
    event.preventDefault();
    if (busy) return;
    if (!(Number(amount) > 0)) { setError('Enter an amount greater than 0.'); return; }
    setBusy(true); setError('');
    try {
      await apiClient.post('/subscriptions/wallet/topup', { amount: Number(amount) });
      toast.success(`${money(amount)} added to your wallet`);
      setAmount(''); setOpen(false);
      await onDone();
    } catch (err) { setError(err.response?.data?.message || 'Your wallet could not be topped up. Please try again.'); } finally { setBusy(false); }
  };
  return (
    <section aria-label="Wallet" className="bg-night text-cream rounded-[28px] p-5 md:p-7">
      <p className="text-sm">Wallet balance</p>
      <p className="font-head font-extrabold text-[2.5rem] leading-tight mt-1 mb-3 dx-break">{balance === undefined ? <span role="status" aria-label="Loading your balance" className="dx-skeleton inline-block align-middle w-36 h-9 opacity-30" /> : money(balance)}</p>
      {open ? (
        <form onSubmit={topUp} noValidate className="dx-rise">
          <label htmlFor="topup" className="block mb-2">Amount in rupees</label>
          <div className="flex gap-2.5"><input id="topup" type="number" min="1" inputMode="numeric" value={amount} onChange={(e) => setAmount(e.target.value)} aria-invalid={Boolean(error)} aria-describedby={error ? 'topup-error' : undefined} className="dx-input flex-1" /><button type="submit" disabled={busy} className="dx-btn-primary">{busy ? 'Adding…' : 'Top up'}</button></div>
          {error && <p id="topup-error" role="alert" className="mt-2 text-sm text-[#ffb8b0]">{error}</p>}
        </form>
      ) : <button type="button" onClick={() => setOpen(true)} className="dx-btn-primary dx-small">Top up</button>}
    </section>
  );
};

export default Wallet;
