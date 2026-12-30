import { useState } from 'react';
import PageTitle from '../components/PageTitle';
import Pager from '../components/Pager';
import { Rows } from '../components/ui';
import { LoadError, Loading } from '../components/stock/parts';
import { useLoad } from '../hooks/useLoad';
import { localToday } from '../utils/dayText';

const AREAS = [['', 'Everything'], ['payment', 'Payments'], ['shift', 'Cash shifts'], ['rider', 'Riders'], ['expense', 'Expenses'], ['account', 'Wallets and bank'], ['day', 'Closed days'], ['table', 'Tables'], ['stock', 'Stock'], ['purchase', 'Buying'], ['order', 'Orders'], ['zone', 'Delivery areas'], ['feedback', 'Feedback'], ['branch', 'Branches'], ['roster', 'Roster'], ['attendance', 'Hours'], ['leave', 'Leave'], ['checklist', 'Checklists'], ['reservation', 'Reservations'], ['staff', 'Staff'], ['access', 'Access'], ['menu', 'Prices'], ['settings', 'Settings']];
const QUICK = ['', 'payment', 'access', 'menu'];
const when = (at) => {
  const date = new Date(at);
  const today = date.toLocaleDateString('en-CA') === localToday();
  return `${today ? 'Today' : date.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}, ${date.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}`;
};

/** What staff did to money, access and settings. Nobody can edit it. */
const Activity = () => {
  const [area, setArea] = useState('');
  const [page, setPage] = useState(1);
  const { data, error, load } = useLoad(`/audit?page=${page}&limit=30${area ? `&area=${area}` : ''}`, 'The activity log could not be loaded.');
  const show = (id) => { setArea(id); setPage(1); };
  return (
    <div className="space-y-[22px]">
      <PageTitle title="Activity">Who changed payments, cash, access, prices and settings. Entries cannot be edited.</PageTitle>
      <div className="flex flex-wrap items-center gap-2">
        {QUICK.map((id) => <button key={id} type="button" aria-pressed={area === id} onClick={() => show(id)} className="dx-chip">{AREAS.find(([key]) => key === id)[1]}</button>)}
        <select aria-label="Show" value={area} onChange={(e) => show(e.target.value)} className="dx-input !w-auto !min-h-11 !py-1 !rounded-full !text-sm">
          {AREAS.map(([id, label]) => <option key={label} value={id}>{label}</option>)}
        </select>
      </div>
      <LoadError error={error} load={load} />
      {!data ? !error && <Loading /> : (
        <Rows fit="s" label="Activity" cols="13rem 12rem 1fr" head={['When', 'Who', 'What happened']} empty="Nothing recorded yet."
          items={data.entries.map((e) => ({ key: e._id, cells: [<span key="w" className="text-soft">{when(e.createdAt)}</span>, <>{e.actorName}<span className="text-sm text-soft"> ({e.actorRole})</span></>, <span key="s" className="font-semibold">{e.summary}</span>] }))}>
          <Pager page={data.page} pages={data.pages} total={data.total} onPage={setPage} />
        </Rows>
      )}
    </div>
  );
};

export default Activity;
