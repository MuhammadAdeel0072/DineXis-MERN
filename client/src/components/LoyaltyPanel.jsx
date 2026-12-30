import { useCallback, useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import { Copy } from 'lucide-react';
import { Notice } from './ui';
import { money } from '../utils/money';
import { getLoyalty, joinWithCode } from '../services/loyaltyService';

const day = (at) => new Date(at).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
const lastDay = (value) => new Date(`${value}T00:00:00Z`).toLocaleDateString(undefined, { day: 'numeric', month: 'long', timeZone: 'UTC' });

/** Points, what they buy, inviting friends, and every line of the history. */
const LoyaltyPanel = () => {
  const [data, setData] = useState(null);
  const [failed, setFailed] = useState(false);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const load = useCallback(() => { setFailed(false); return getLoyalty().then(setData).catch(() => setFailed(true)); }, []);
  useEffect(() => { load(); }, [load]);
  const join = async (event) => {
    event.preventDefault();
    setBusy(true);
    try { setData(await joinWithCode(code)); toast.success('Code saved'); } catch (error) { toast.error(error.response?.data?.message || 'The code could not be saved. Please try again.'); } finally { setBusy(false); }
  };
  if (failed) return <Notice kind="error" title="Your points could not be loaded" action={<button type="button" onClick={load} className="dx-btn-ghost dx-small">Try again</button>} />;
  if (!data) return <div role="status" className="dx-skeleton h-72"><span className="sr-only">Loading your points…</span></div>;
  const { next, referral, rewards, campaigns, expiresNext, transactions } = data;
  const ordered = transactions.some((t) => t.type === 'earned');
  return (
    <div className="space-y-10">
      <section aria-label="Your points" className="rounded-[28px] bg-peach p-5 md:p-7">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <p className="text-ink"><span className="block font-head font-extrabold text-5xl leading-none">{data.loyaltyPoints.toLocaleString('en-US')}</span><span className="text-soft">points</span></p>
          <p className="text-right text-ink font-bold">{data.loyaltyTier} member</p>
        </div>
        {next && (
          <div className="mt-6"><div role="progressbar" aria-label={`Towards ${next.name}`} aria-valuemin={0} aria-valuemax={next.from} aria-valuenow={data.earned} className="h-2 rounded-full bg-card overflow-hidden"><div className="h-full rounded-full bg-brand" style={{ width: `${Math.min(100, (data.earned / next.from) * 100)}%` }} /></div>
            <p className="text-sm text-soft mt-2">{next.missing} more points to reach {next.name}. Spending points does not lower your tier.</p></div>
        )}
        {data.loyaltyPoints < 0 && <p className="text-sm text-soft mt-4">An order was refunded after its points were spent. Your next points fill this first.</p>}
        {expiresNext && <p className="text-sm text-warn mt-4">{expiresNext.points} points expire on {day(expiresNext.at)}.</p>}
        {data.earning && <p className="text-sm text-soft mt-4">You get 1 point for every {money(data.rupeesPerPoint)}, when your order arrives.</p>}
        {campaigns.map((c) => <p key={c.name} className="text-sm text-ink mt-2"><strong>{c.name}:</strong> {[c.times > 1 && `${c.times} times the points`, c.bonus > 0 && `${c.bonus} extra points`].filter(Boolean).join(' and ')} until {lastDay(c.to)}{c.minOrder ? `, for orders from ${money(c.minOrder)}` : ''}.</p>)}
      </section>

      {rewards.length > 0 && (
        <section aria-labelledby="rewards-title"><h2 id="rewards-title" className="dx-h3 mb-1">Rewards</h2><p className="text-sm text-soft mb-4">Choose one at checkout, on the payment step.</p>
          <ul className="grid sm:grid-cols-2 gap-3">{rewards.map((r) => (
            <li key={r._id} className="dx-card p-4"><p className="font-bold text-ink dx-break">{r.name}</p><p className="text-sm text-soft">{money(r.value)} off for {r.points} points{r.minOrder ? `, food from ${money(r.minOrder)}` : ''}</p>
              <p className={`text-sm mt-2 font-bold ${data.loyaltyPoints >= r.points ? 'text-ok' : 'text-soft'}`}>{data.loyaltyPoints >= r.points ? 'You have enough points' : `${r.points - data.loyaltyPoints} more points`}</p></li>
          ))}</ul></section>
      )}

      {referral && (
        <section aria-labelledby="invite-title"><h2 id="invite-title" className="dx-h3 mb-1">Invite a friend</h2>
          <p className="text-sm text-soft">{[referral.forReferrer > 0 && `You get ${referral.forReferrer} points`, referral.forFriend > 0 && `${referral.forReferrer > 0 ? 'your' : 'Your'} friend gets ${referral.forFriend}`].filter(Boolean).join(' and ')} after their first order{referral.minOrder ? ` of at least ${money(referral.minOrder)}` : ''}.</p>
          <p className="mt-4 inline-flex items-center gap-3 rounded-2xl border border-dashed border-edge px-5 py-2"><span className="sr-only">Your code: </span><strong className="text-xl tracking-widest text-rust">{referral.code}</strong>
            <button type="button" aria-label="Copy your code" onClick={() => navigator.clipboard.writeText(referral.code).then(() => toast.success('Copied')).catch(() => toast.error('Could not copy. Please write it down.'))} className="dx-touch inline-flex items-center justify-center text-soft hover:text-ink"><Copy className="w-4 h-4" /></button></p>
          {!referral.joined && !ordered && (
            <form onSubmit={join} className="mt-6 max-w-md"><label htmlFor="friend-code" className="dx-label">Did a friend invite you?</label>
              <div className="flex flex-wrap gap-2"><input id="friend-code" required maxLength={20} autoCapitalize="characters" autoComplete="off" placeholder="Their code" value={code} onChange={(e) => setCode(e.target.value)} className="dx-input flex-1 min-w-[10rem]" /><button type="submit" disabled={busy} className="dx-btn-primary">{busy ? 'Saving…' : 'Use code'}</button></div>
              <p className="text-sm text-soft mt-2">Enter it before your first order.</p></form>
          )}
          {referral.joined && <p className="text-sm text-soft mt-4">You joined with a friend’s code.</p>}</section>
      )}

      <section aria-labelledby="points-title"><h2 id="points-title" className="dx-h3 mb-3">History</h2>
        {transactions.length === 0 ? <p className="text-soft">Your points show here after your first order.</p> : (
          <ul className="divide-y divide-line">{transactions.map((t) => (
            <li key={t._id} className="py-3 flex items-start justify-between gap-4"><div className="min-w-0"><p className="text-ink dx-break">{t.description}</p><p className="text-sm text-soft">{day(t.transactionDate)}</p></div>
              <p className={`font-bold whitespace-nowrap ${t.points > 0 ? 'text-ok' : 'text-soft'}`}>{t.points > 0 ? '+' : '−'}{Math.abs(t.points)}<span className="sr-only"> points</span></p></li>
          ))}</ul>
        )}</section>
    </div>
  );
};

export default LoyaltyPanel;
