import { useState } from 'react';
import api from '../../services/api';
import { useLoad } from '../../hooks/useLoad';
import { useSave } from '../../hooks/useSave';
import { dayName, money } from '../../utils/moneyText';
import Dialog from '../Dialog';
import Pager from '../Pager';
import ReasonForm from '../ReasonForm';
import JobActions from './JobActions';
import { EnvironmentBadge, Filter, Listed, StateBadge } from './parts';
import { when } from '../../utils/integrationText';

const usePage = (url) => {
  const [filter, setFilter] = useState('');
  const [page, setPage] = useState(1);
  const list = useLoad(`${url(filter)}${url(filter).includes('?') ? '&' : '?'}page=${page}`);
  return { ...list, filter, rows: list.data?.rows || [], narrow: (value) => { setFilter(value); setPage(1); }, pager: list.data && list.data.pages > 1 && <Pager page={list.data.page} pages={list.data.pages} total={list.data.total} onPage={setPage} /> };
};
const Rows = ({ children }) => <ul className="divide-y divide-white/10">{children}</ul>;
const Row = ({ title, badges, children, actions }) => (
  <li className="p-4 sm:px-6 flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
    <div className="min-w-0 flex-1 basis-64 space-y-1.5"><div className="flex flex-wrap items-center gap-2"><p className="font-semibold text-soft-white break-words">{title}</p>{badges}</div>{children}</div>
    {actions}
  </li>
);
const Line = ({ children, tone = 'text-muted' }) => <p className={`text-sm break-words ${tone}`}>{children}</p>;
const History = ({ entries = [] }) => entries.length > 1 && (
  <details className="text-sm text-muted"><summary className="cursor-pointer min-h-[32px] flex items-center text-gold">All {entries.length} tries</summary>
    <ol className="space-y-1 pt-1">{[...entries].reverse().map((h, i) => <li key={i} className="break-words">{when(h.at)}: {h.message || h.outcome}{h.by ? `, ${h.by}` : ''}</li>)}</ol></details>
);

export const Work = ({ mayManage, onChanged }) => {
  const { data, error, load, rows, filter, narrow, pager } = usePage((f) => `/integrations/jobs?status=${f}`);
  const refresh = () => { load(); onChanged(); };
  return (
    <div className="space-y-4">
      <Filter label="Show" value={filter} onChange={narrow} options={[['', 'All'], ['attention', 'Need attention'], ['waiting', 'Waiting'], ['done', 'Done'], ['dropped', 'Set aside']]} />
      <section aria-label="What was sent" className="ins-panel">
        <Listed data={data} error={error} load={load} rows={rows} empty={filter === 'attention' ? 'Nothing needs attention.' : 'Nothing here yet. Bills, payments and closings that go to other services are listed here.'}>
          <Rows>{rows.map((job) => (
            <Row key={job._id} title={job.title} badges={<><StateBadge state={job.status} /><EnvironmentBadge environment={job.environment} /></>} actions={mayManage && <JobActions job={job} onChanged={refresh} />}>
              {job.error ? <Line tone="text-warning">{job.error}</Line> : job.result && <Line>{job.result}</Line>}
              <Line>{when(job.createdAt)}{job.status === 'waiting' && job.nextAt && new Date(job.nextAt) > new Date() ? `. Next try ${when(job.nextAt)}` : ''}</Line>
              <History entries={job.history} />
            </Row>
          ))}</Rows>
        </Listed>{pager}
      </section>
    </div>
  );
};

export const Bills = ({ mayManage, onChanged }) => {
  const { data, error, load, rows, filter, narrow, pager } = usePage((f) => `/integrations/fiscal?state=${f}`);
  const refresh = () => { load(); onChanged(); };
  return (
    <div className="space-y-4">
      <Filter label="Show" value={filter} onChange={narrow} options={[['', 'All'], ['attention', 'Need attention'], ['waiting', 'Waiting'], ['sent', 'Sent']]} />
      <section aria-label="Bills for the tax office" className="ins-panel">
        <Listed data={data} error={error} load={load} rows={rows} empty={filter ? 'Nothing here.' : 'No bills were reported yet. Bills paid while PRA is switched on are listed here.'}>
          <Rows>{rows.map((bill) => (
            <Row key={bill._id} title={`${bill.kind === 'sale' ? 'Bill' : 'Return'} ${bill.ourNumber}`} badges={<><StateBadge state={bill.state} /><EnvironmentBadge environment={bill.environment} /></>} actions={mayManage && bill.job && <JobActions job={bill.job} onChanged={refresh} />}>
              {bill.number && <Line tone="text-soft-white">PRA number {bill.number}{bill.enteredBy ? ', entered by hand' : ''}</Line>}
              {bill.problem && <Line tone="text-warning">{bill.problem}</Line>}
              <Line>{bill.order ? `Order ${bill.order.orderNumber}, ` : ''}{bill.total !== null ? `${money(bill.total)}, tax ${money(bill.tax)}, ` : ''}{when(bill.sentAt || bill.createdAt)}</Line>
            </Row>
          ))}</Rows>
        </Listed>{pager}
      </section>
    </div>
  );
};

export const OnlinePayments = ({ mayManage, onChanged }) => {
  const { data, error, load, rows, filter, narrow, pager } = usePage((f) => `/integrations/payments?show=${f}`);
  const { busy, save } = useSave();
  const [returning, setReturning] = useState(null);
  const done = () => { setReturning(null); load(); onChanged(); };
  return (
    <div className="space-y-4">
      <Filter label="Show" value={filter} onChange={narrow} options={[['', 'All'], ['problems', 'Need attention']]} />
      <section aria-label="Online payments" className="ins-panel">
        <Listed data={data} error={error} load={load} rows={rows} empty={filter ? 'Every payment matches its order.' : 'No online payments yet.'}>
          <Rows>{rows.map((p) => (
            <Row key={p._id} title={`${money(p.amount)}, ${p.order ? `order ${p.order.orderNumber}` : p.isTest ? 'test payment' : p.reference}`} badges={<><StateBadge state={p.state} /><EnvironmentBadge environment={p.environment} /></>}
              actions={mayManage && p.tracker && p.state !== 'returned' && (
                <div className="flex flex-wrap gap-2">
                  <button type="button" disabled={busy} onClick={() => save(() => api.post(`/integrations/payments/${p._id}/check`), 'Checked with the provider', done)} aria-label={`Check ${p.reference} again`} className="dx-btn-ghost">Check again</button>
                  {(p.state === 'extra' || (p.isTest && p.state === 'paid')) && <button type="button" onClick={() => setReturning(p)} aria-label={`Give ${p.reference} back`} className="dx-btn-ghost">Give back</button>}
                </div>
              )}>
              {p.problem && <Line tone="text-warning">{p.problem}</Line>}
              <Line>{[p.card, p.fee !== undefined && `fee ${money(p.fee)}`, when(p.paidAt || p.createdAt)].filter(Boolean).join(', ')}</Line>
            </Row>
          ))}</Rows>
        </Listed>{pager}
      </section>
      {returning && <Dialog title="Give this payment back?" onClose={() => setReturning(null)}><ReasonForm action={`Give back ${money(returning.amount)}`} busy={busy} onSubmit={({ reason }) => save(() => api.post(`/integrations/payments/${returning._id}/return`, { reason }), 'The refund is on its way', done)}><p className="text-soft-white">The whole amount goes back to the card or account that paid. Safepay does this after 1 PM on the day after the payment was made, or the same day if it was made earlier.</p></ReasonForm></Dialog>}
    </div>
  );
};

const MATCH = { same: ['Matches the books', 'text-success'], different: ['The books show other amounts', 'text-error'], gone: ['The entry was deleted in the books', 'text-error'] };
export const Books = ({ connections, onChanged }) => {
  const { data, error, load } = useLoad('/integrations/accounting');
  const { busy, save } = useSave();
  const rows = data?.rows || [];
  const isOn = connections.some((c) => c.kind === 'accounting' && c.enabled);
  const after = () => { load(); onChanged(); };
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted max-w-prose">Each closed day becomes one entry for all branches together. Failed days can be tried again under Sent and waiting.</p>
        {isOn && <button type="button" disabled={busy} onClick={() => save(async () => (await api.post('/integrations/accounting/send-missing')).data, 'Earlier closed days are in the list', after)} className="dx-btn-ghost">Send missing days</button>}
      </div>
      <section aria-label="Days in the books" className="ins-panel">
        <Listed data={data} error={error} load={load} rows={rows} empty="No day was sent yet. Days are sent when you close them.">
          <Rows>{rows.map((entry) => (
            <Row key={entry._id} title={dayName(entry.day)} badges={<><StateBadge state={entry.state} /><EnvironmentBadge environment={entry.environment} />{entry.externalStatus && <span className="dx-badge">{entry.externalStatus.toLowerCase()}</span>}</>}
              actions={entry.externalId && <button type="button" disabled={busy} onClick={() => save(() => api.post(`/integrations/accounting/${entry._id}/compare`), 'Compared', after)} aria-label={`Compare ${dayName(entry.day)}`} className="dx-btn-ghost">Compare</button>}>
              {entry.problem && <Line tone="text-warning">{entry.problem}</Line>}
              {entry.match && <Line tone={MATCH[entry.match.state][1]}>{MATCH[entry.match.state][0]}, checked {when(entry.match.at)}</Line>}
              {entry.match?.differences.map((d) => <Line key={d.account}>Account {d.account}: {money(d.here)} here, {money(d.there)} there</Line>)}
              {entry.lines.length > 0 && (
                <details className="text-sm"><summary className="cursor-pointer min-h-[32px] flex items-center text-gold">What was sent</summary>
                  <div className="overflow-x-auto"><table className="ins-table"><thead><tr><th scope="col">Account</th><th scope="col">Debit</th><th scope="col">Credit</th></tr></thead>
                    <tbody>{entry.lines.map((l, i) => <tr key={i}><th scope="row">{l.account} <span className="font-normal text-muted">{l.text}</span></th><td>{l.amount > 0 ? money(l.amount) : ''}</td><td>{l.amount < 0 ? money(-l.amount) : ''}</td></tr>)}</tbody></table></div></details>
              )}
            </Row>
          ))}</Rows>
        </Listed>
      </section>
    </div>
  );
};

export const Messages = () => {
  const { data, error, load, rows, pager } = usePage(() => '/integrations/webhooks');
  return (
    <div className="space-y-4">
      <p className="text-sm text-muted max-w-prose">Messages that providers send by themselves. Only ones with a correct signature are listed. A message never decides about money: we ask the provider each time.</p>
      <section aria-label="Messages" className="ins-panel">
        <Listed data={data} error={error} load={load} rows={rows} empty="No message arrived yet.">
          <Rows>{rows.map((m) => <Row key={m._id} title={m.type} badges={<><StateBadge state={m.status} /><EnvironmentBadge environment={m.environment} /></>}>{m.note && <Line>{m.note}</Line>}<Line>{when(m.createdAt)}{m.deliveries > 1 ? `, sent ${m.deliveries} times and counted once` : ''}</Line></Row>)}</Rows>
        </Listed>{pager}
      </section>
    </div>
  );
};
