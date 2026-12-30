import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Plus } from 'lucide-react';
import PageTitle from '../components/PageTitle';
import { Card, Kpi, LoadError, Notice, Toggle } from '../components/ui';
import api from '../services/api';
import { useLoad } from '../hooks/useLoad';
import { useSave } from '../hooks/useSave';
import { localToday, addDays } from '../utils/dayText';
import { money } from '../utils/moneyText';

const TIERS = ['Silver', 'Gold', 'Platinum'];
const Num = ({ id, label, value, onChange, min = 0, max = 10000000, step = 1, help }) => (
  <div className="min-w-0"><label htmlFor={id} className="dx-label">{label}</label>
    <input id={id} type="number" required min={min} max={max} step={step} value={value} onChange={(e) => onChange(e.target.value)} aria-describedby={help ? `${id}-help` : undefined} className="dx-input" />
    {help && <p id={`${id}-help`} className="dx-hint">{help}</p>}</div>
);
const Section = ({ title, note, children }) => <Card title={title}>{note && <p className="text-sm text-soft -mt-2 mb-4 max-w-prose">{note}</p>}<div className="space-y-4">{children}</div></Card>;
/** Rows the owner adds, changes and removes. */
const Rows = ({ items, name, add, onChange, children }) => (
  <div className="space-y-3">
    {items.map((item, i) => (
      <fieldset key={item._id || item.key} className="min-w-0 rounded-[20px] border border-line p-4">
        <legend className="px-2 text-sm font-semibold text-ink">{item.name || `New ${name}`}</legend>
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3 items-end">{children(item, (change) => onChange(items.map((x, n) => (n === i ? { ...x, ...change } : x))), i)}</div>
        <div className="flex flex-wrap items-center justify-between gap-x-5 gap-y-1 mt-3">
          <Toggle label="In use" checked={item.active} onChange={(active) => onChange(items.map((x, n) => (n === i ? { ...x, active } : x)))} />
          <button type="button" onClick={() => onChange(items.filter((x, n) => n !== i))} aria-label={`Remove ${item.name || `new ${name}`}`} className="dx-link">Remove</button>
        </div>
      </fieldset>
    ))}
    <button type="button" onClick={() => onChange([...items, { ...add(), key: `${Date.now()}`, active: true }])} className="dx-link"><Plus className="w-4 h-4" aria-hidden="true" />Add a {name}</button>
  </div>
);

const numbers = (item, keys) => ({ ...item, ...Object.fromEntries(keys.map((key) => [key, Number(item[key])])) });
const toSend = (p) => ({
  earning: p.earning, rupeesPerPoint: Number(p.rupeesPerPoint), expiryMonths: Number(p.expiryMonths),
  tiers: Object.fromEntries(TIERS.map((name) => [name, numbers(p.tiers[name], ['from', 'extra'])])),
  rewards: p.rewards.map((r) => numbers(r, ['points', 'value', 'minOrder'])), campaigns: p.campaigns.map((c) => numbers(c, ['times', 'bonus', 'minOrder'])),
  referral: numbers(p.referral, ['forFriend', 'forReferrer', 'minOrder']),
});

const Program = ({ saved, onSaved }) => {
  const [p, setP] = useState(saved);
  const { busy, save } = useSave();
  const set = (change) => setP({ ...p, ...change });
  const isChanged = JSON.stringify(p) !== JSON.stringify(saved);
  const submit = (event) => {
    event.preventDefault();
    save(() => api.put('/loyalty/program', toSend(p)), 'Loyalty program saved', onSaved);
  };
  const perHundred = p.rupeesPerPoint > 0 ? Math.floor(1000 / p.rupeesPerPoint) : 0;
  return (
    <form onSubmit={submit} className="space-y-5">
      <div className="grid xl:grid-cols-2 gap-5 items-start">
        <Section title="Earning points" note="Customers with an account get points when their order is handed over. A refund takes back its share.">
          <Toggle label="Customers earn points" checked={p.earning} onChange={(earning) => set({ earning })} />
          <div className="grid sm:grid-cols-2 gap-3">
            <Num id="per-point" label="Rupees for one point" min={1} max={100000} value={p.rupeesPerPoint} onChange={(rupeesPerPoint) => set({ rupeesPerPoint })} help={`An order of Rs. 1,000 gives ${perHundred} points.`} />
            <Num id="expiry" label="Months until points expire" max={120} value={p.expiryMonths} onChange={(expiryMonths) => set({ expiryMonths })} help="0 means never. Points that customers already have keep their date." />
          </div>
        </Section>
        <Section title="Tiers" note="Reached by all points ever earned. Spending points does not lower a tier.">
          {TIERS.map((name) => (
            <div key={name} className="grid grid-cols-2 gap-3">
              <Num id={`${name}-from`} label={`${name} from (points)`} min={1} value={p.tiers[name].from} onChange={(from) => set({ tiers: { ...p.tiers, [name]: { ...p.tiers[name], from } } })} />
              <Num id={`${name}-extra`} label="Extra points (%)" max={500} value={p.tiers[name].extra} onChange={(extra) => set({ tiers: { ...p.tiers, [name]: { ...p.tiers[name], extra } } })} />
            </div>
          ))}
        </Section>
      </div>
      <Section title="Rewards" note="What customers can spend points on, when they order online. The amount comes off the food before tax. Ask your accountant whether that is right for you.">
        <Rows items={p.rewards} name="reward" add={() => ({ name: '', points: '', value: '', minOrder: 0 })} onChange={(rewards) => set({ rewards })}>
          {(r, change, i) => <>
            <div className="col-span-2 md:col-span-1"><label htmlFor={`reward-${i}`} className="dx-label">Name</label><input id={`reward-${i}`} required minLength={2} maxLength={60} placeholder="Rs. 200 off" value={r.name} onChange={(e) => change({ name: e.target.value })} className="dx-input" /></div>
            <Num id={`reward-points-${i}`} label="Costs (points)" min={1} value={r.points} onChange={(points) => change({ points })} />
            <Num id={`reward-value-${i}`} label="Rupees off" min={1} max={1000000} value={r.value} onChange={(value) => change({ value })} />
            <Num id={`reward-min-${i}`} label="Food from (Rs.)" value={r.minOrder} onChange={(minOrder) => change({ minOrder })} />
          </>}
        </Rows>
      </Section>
      <Section title="Campaigns" note="More points on some days. When two campaigns fit an order, the better one counts.">
        <Rows items={p.campaigns} name="campaign" add={() => ({ name: '', from: localToday(), to: addDays(localToday(), 6), times: 2, bonus: 0, minOrder: 0 })} onChange={(campaigns) => set({ campaigns })}>
          {(c, change, i) => <>
            <div className="col-span-2"><label htmlFor={`campaign-${i}`} className="dx-label">Name</label><input id={`campaign-${i}`} required minLength={2} maxLength={60} placeholder="Double points week" value={c.name} onChange={(e) => change({ name: e.target.value })} className="dx-input" /></div>
            <div><label htmlFor={`campaign-from-${i}`} className="dx-label">First day</label><input id={`campaign-from-${i}`} type="date" required value={c.from} onChange={(e) => change({ from: e.target.value })} className="dx-input" /></div>
            <div><label htmlFor={`campaign-to-${i}`} className="dx-label">Last day</label><input id={`campaign-to-${i}`} type="date" required min={c.from} value={c.to} onChange={(e) => change({ to: e.target.value })} className="dx-input" /></div>
            <Num id={`campaign-times-${i}`} label="Times the points" min={1} max={10} step={0.5} value={c.times} onChange={(times) => change({ times })} />
            <Num id={`campaign-bonus-${i}`} label="Plus points" max={1000000} value={c.bonus} onChange={(bonus) => change({ bonus })} />
            <Num id={`campaign-min-${i}`} label="Order from (Rs.)" value={c.minOrder} onChange={(minOrder) => change({ minOrder })} />
          </>}
        </Rows>
      </Section>
      <Section title="Inviting friends" note="Each customer gets a code. Points are given once the friend’s first order is delivered, and taken back if it is refunded in full.">
        <Toggle label="Customers can invite friends" checked={p.referral.active} onChange={(active) => set({ referral: { ...p.referral, active } })} />
        <div className="grid sm:grid-cols-3 gap-3">
          <Num id="for-friend" label="Points for the friend" max={1000000} value={p.referral.forFriend} onChange={(forFriend) => set({ referral: { ...p.referral, forFriend } })} />
          <Num id="for-referrer" label="Points for who invited" max={1000000} value={p.referral.forReferrer} onChange={(forReferrer) => set({ referral: { ...p.referral, forReferrer } })} />
          <Num id="referral-min" label="First order from (Rs.)" value={p.referral.minOrder} onChange={(minOrder) => set({ referral: { ...p.referral, minOrder } })} />
        </div>
      </Section>
      <div className="flex flex-wrap items-center gap-4">
        <button type="submit" disabled={busy || !isChanged} className="dx-btn-primary">{busy ? 'Saving…' : 'Save program'}</button>
        <p role="status" className="text-sm text-soft">{isChanged ? 'You have changes that are not saved.' : ''}</p>
      </div>
    </form>
  );
};

const Loyalty = () => {
  const { data, error, load } = useLoad('/loyalty/program', 'The loyalty program could not be loaded.');
  const { month = {} } = data?.overview || {};
  const sum = (...types) => types.reduce((n, t) => n + (month[t]?.points || 0), 0);
  return (
    <div className="space-y-[22px]">
      <PageTitle title="Loyalty">Points for customers with an account. See or correct one customer’s points under <Link to="/users" className="text-rust underline underline-offset-4">Customers</Link>.</PageTitle>
      {error && <LoadError message={error} onRetry={load} />}
      {!data ? !error && <div role="status" className="dx-skeleton h-72"><span className="sr-only">Loading…</span></div> : (
        <>
          {data.differences > 0 && <Notice kind="error">{data.differences} balances do not match their history. Ask your developer to run the loyalty check in docs/INTEGRATIONS.md.</Notice>}
          <div className="grid grid-cols-2 xl:grid-cols-4 gap-4">
            {[['Customers with points', data.overview.customers], ['Points not spent', data.overview.points], ['Given in 30 days', sum('earned', 'referral', 'bonus')], ['Spent in 30 days', -sum('redeemed', 'returned')]].map(([name, n]) => <Kpi key={name} label={name} value={Number(n || 0).toLocaleString()} />)}
          </div>
          <Program key={data.program.updatedAt || 'new'} saved={data.program} onSaved={load} />
          {data.program.rewards.length > 0 && <p className="text-sm text-soft">If every point were spent on your best-value reward, it would cost you about {money(Math.round(data.overview.points * Math.max(...data.program.rewards.filter((r) => r.active).map((r) => r.value / r.points), 0)))}.</p>}
        </>
      )}
    </div>
  );
};

export default Loyalty;
