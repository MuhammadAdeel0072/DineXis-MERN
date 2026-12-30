import { useState, useEffect, useCallback, useRef } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import toast from 'react-hot-toast';
import { Check, Info, Lock, TriangleAlert } from 'lucide-react';
import api from '../services/api';
import { useAuth } from '../hooks/useAuth';
import Dialog from '../components/Dialog';
import PageTitle from '../components/PageTitle';
import { Card, Item, LoadError, Notice, Pairs, Rows } from '../components/ui';
import Pager from '../components/Pager';
import DayFigures, { Line, Panel } from '../components/DayFigures';
import { errorText } from '../utils/orderText';
import { accountName, dayName, differenceText, download, money, personName } from '../utils/moneyText';

const WHERE = {
  open_shifts: '/shifts', shift_differences: '/shifts', rider_differences: '/riders', rider_cash: '/riders',
  transfers_unchecked: '/payments', refunds_due: '/payments', unfinished_orders: '/orders',
};
const TRANSFERS = ['EasyPaisa', 'JazzCash', 'Bank'];

/** Compare each wallet and bank account with its statement. */
const Accounts = ({ data, onMatch, onApprove }) => {
  const { can, user } = useAuth();
  const rows = data.figures.accounts.filter((a) => TRANSFERS.includes(a.account));
  return (
    <section aria-label="Wallets and bank" className="space-y-3.5">
      {rows.length === 0 && <div className="dx-card p-4"><Item icon={Check} tone="success" title="Wallets and bank" className="!py-0">No transfers on this day.</Item></div>}
      {rows.map((row) => {
        const match = data.matches.find((m) => m.account === row.account);
        const good = match?.status === 'done' && !match.outOfDate;
        return (
          <div key={row.account} className="dx-card p-4">
            <Item icon={good ? Check : Info} tone={good ? 'success' : 'info'} className="!py-0" title={good ? `${accountName(row.account)} was compared` : `${accountName(row.account)}: enter the statement’s totals`} end={!data.closing && (
              <div className="flex flex-wrap items-center gap-2">
                {good && <span className="dx-badge dx-badge-success">Compared</span>}
                {match?.status === 'review' && match.by?._id !== user?._id && <button type="button" onClick={() => onApprove(match)} className="dx-btn-primary dx-small">Approve</button>}
                {match?.status === 'review' && match.by?._id === user?._id && <span className="text-sm text-soft">Waiting for someone else to approve</span>}
                {row.ownerOnly && !can('owner') ? <span className="text-sm text-soft">The owner compares this one</span>
                  : <button type="button" onClick={() => onMatch(row)} className="dx-btn-ghost dx-small">{match ? 'Compare again' : 'Compare'}</button>}
              </div>
            )}>
              <p>Recorded here: {money(row.received)} in, {money(row.refunds + row.expenses)} out</p>
              {match && <p>Statement: {money(match.moneyIn)} in, {money(match.moneyOut)} out · {personName(match.by)}</p>}
              {match?.reason && <p className="text-danger">{match.difference === 0 ? 'Differs' : differenceText(match.difference)}: {match.reason}{match.approvedBy ? `. Approved by ${personName(match.approvedBy)}` : ''}</p>}
              {match?.outOfDate && <p className="text-rust">More money moved since. Compare again.</p>}
            </Item>
          </div>
        );
      })}
    </section>
  );
};

/** Check, count, compare, then lock the day. */
const Closing = () => {
  const [params, setParams] = useSearchParams();
  const day = params.get('day') || 'today';
  const [data, setData] = useState(null);
  const [history, setHistory] = useState(null);
  const [page, setPage] = useState(1);
  const [error, setError] = useState('');
  const [reasons, setReasons] = useState({});
  const [note, setNote] = useState('');
  const [open, setOpen] = useState(null); // { kind: 'match' | 'approve' | 'confirm', row }
  const [form, setForm] = useState({});
  const [busy, setBusy] = useState(false);
  const latest = useRef(0);

  const load = useCallback(async () => {
    const request = ++latest.current;
    try {
      const [view, list] = await Promise.all([api.get(`/finance/days/${day}`), api.get('/finance/closings', { params: { page, limit: 10 } }).catch((err) => { if (err.response?.status === 403) return { data: null }; throw err; })]);
      if (request !== latest.current) return;
      setData(view.data);
      setHistory(list.data);
      setError('');
    } catch (err) {
      if (request === latest.current) setError(errorText(err, 'The closing could not be loaded.'));
    }
  }, [day, page]);
  useEffect(() => { load(); }, [load]);

  const choose = (value) => { setReasons({}); setNote(''); setParams({ day: value }); };
  const run = async (work, done) => {
    if (busy) return;
    setBusy(true);
    try {
      const result = await work();
      toast.success(typeof done === 'function' ? done(result) : done);
      setOpen(null);
    } catch (err) {
      toast.error(errorText(err, 'Could not save. Please try again.'));
    } finally {
      setBusy(false);
      load();
    }
  };
  const submit = (event) => {
    event.preventDefault();
    if (open.kind === 'match') {
      run(() => api.post('/finance/reconciliations', { day: data.day, account: open.row.account, moneyIn: Number(form.moneyIn), moneyOut: Number(form.moneyOut), reason: form.reason }), 'Saved');
    } else if (open.kind === 'approve') run(() => api.post(`/finance/reconciliations/${open.row._id}/approve`, { note: form.reason }), 'Difference approved');
    else run(() => api.post('/finance/closings', { day: data.day, reasons, note }), ({ data: saved }) => (saved.emailed ? 'Day closed. The owner was emailed.' : 'Day closed. The email to the owner could not be sent.'));
  };
  const save = (closing, format) => download(api, `/finance/closings/${closing}/export/${format}`, `closing-${closing}.${format === 'pdf' ? 'pdf' : 'xlsx'}`)
    .catch(() => toast.error('The report could not be downloaded.'));

  const mustFix = data?.checks.filter((c) => c.mustFix) || [];
  const mayLeave = data?.checks.filter((c) => !c.mustFix) || [];
  const ready = data && !data.closing && mustFix.length === 0 && mayLeave.every((c) => (reasons[c.key] || '').trim().length >= 3);
  const expected = open?.kind === 'match' ? { in: open.row.received, out: Math.round((open.row.refunds + open.row.expenses) * 100) / 100 } : null;
  const differs = expected && form.moneyIn !== '' && form.moneyOut !== '' && (Number(form.moneyIn) !== expected.in || Number(form.moneyOut) !== expected.out);

  return (
    <div className="space-y-[22px]">
      <PageTitle title="Nightly closing" actions={data && <input aria-label="Business day" type="date" max={data.today} value={data.day} onChange={(e) => e.target.value && choose(e.target.value)} className="dx-input !w-auto !min-h-11 !py-1.5 !rounded-full" />}>
        {data ? `Business day of ${dayName(data.day, { day: 'numeric', month: 'long' })}. ` : ''}A closed day is locked. Anything that happens later counts for the next day.
      </PageTitle>
      {error && <LoadError message={error} onRetry={load} />}
      {data?.notClosed.length > 0 && (
        <div role="status" className="px-4 py-3.5 rounded-2xl bg-warn-bg text-[15px]">
          <p>{data.notClosed.length === 1 ? 'One earlier day was' : `${data.notClosed.length} earlier days were`} never closed:</p>
          <div className="flex flex-wrap gap-2 mt-2">{data.notClosed.slice(-7).map((d) => <button key={d} type="button" onClick={() => choose(d)} className="dx-btn-ghost dx-small">{dayName(d)}</button>)}</div>
        </div>
      )}

      {!data ? (!error && <div role="status" className="dx-skeleton h-72"><span className="sr-only">Loading…</span></div>) : (
        <>
          {data.onePart ? (
            <Panel title={dayName(data.day)}><p className="text-sm text-ink">These are the figures of one branch. The day is closed for all branches together, by the owner with “All branches” chosen at the top.</p></Panel>
          ) : data.closing ? (
            <Panel title={`${dayName(data.day)} is closed`}>
              {!data.stillMatches && <p role="alert" className="dx-alert-error mb-4">The records of this day no longer add up to the figures that were locked. Someone may have changed the database directly. The locked figures are shown.</p>}
              <Line label="Closed by">{data.closing.closedByName}, {new Date(data.closing.closedAt).toLocaleString()}</Line>
              {data.closing.note && <Line label="Note">{data.closing.note}</Line>}
              {data.closing.leftOpen.map((c) => <Line key={c.key} label={`${c.label} (${c.count}${c.amount !== undefined ? `, ${money(c.amount)}` : ''})`}>{c.reason}</Line>)}
              {data.closing.leftOpen.length === 0 && <p className="text-sm text-soft py-1.5">Nothing was left open.</p>}
              <div className="flex flex-wrap gap-3 mt-4">
                <button type="button" onClick={() => save(data.day, 'pdf')} className="dx-btn-primary">Download PDF</button>
                <button type="button" onClick={() => save(data.day, 'excel')} className="dx-btn-ghost">Download Excel</button>
              </div>
            </Panel>
          ) : (
            <div className="grid lg:grid-cols-[minmax(0,1fr)_380px] gap-[22px] items-start">
              <div className="space-y-3.5 min-w-0">
                {data.checks.length === 0 && <div className="dx-card p-4"><Item icon={Check} tone="success" title="Everything is finished" className="!py-0">Orders, drawers, riders and transfers.</Item></div>}
                {[...mustFix, ...mayLeave].map((c) => (
                  <div key={c.key} className="dx-card p-4 space-y-3">
                    <Item icon={TriangleAlert} tone={c.mustFix ? 'error' : 'warning'} className="!py-0" title={`${c.label} (${c.count}${c.amount !== undefined ? `, ${money(c.amount)}` : ''})`} end={WHERE[c.key] && <Link to={WHERE[c.key]} className="dx-btn-ghost dx-small">Open</Link>}>{c.mustFix ? 'This must be finished first.' : 'Finish it, or say why it stays open.'}</Item>
                    {!c.mustFix && <div><label htmlFor={`reason-${c.key}`} className="dx-label">To leave it open, say why</label><input id={`reason-${c.key}`} minLength={3} maxLength={300} value={reasons[c.key] || ''} onChange={(e) => setReasons({ ...reasons, [c.key]: e.target.value })} className="dx-input" /></div>}
                  </div>
                ))}
                <Accounts data={data} onMatch={(row) => { setForm({ moneyIn: '', moneyOut: '', reason: '' }); setOpen({ kind: 'match', row }); }} onApprove={(row) => { setForm({ reason: '' }); setOpen({ kind: 'approve', row }); }} />
              </div>
              <Card title="Close this day" className="shadow-[0_10px_28px_rgba(107,66,26,0.09)] lg:sticky lg:top-4">
                <div className="space-y-4">
                  <Pairs rows={[['Sales', money(data.figures.sales.net)], ['Expenses', money(data.figures.expenses.total)], ['Left over', money(data.figures.sales.net - data.figures.expenses.total), true]]} />
                  {data.checks.length > 0 && <Notice kind="warning" title={`${data.checks.length} ${data.checks.length === 1 ? 'thing is' : 'things are'} not finished`}>Finish them, or say why each stays open.</Notice>}
                  <div><label htmlFor="closing-note" className="dx-label">Note for the owner (optional)</label><input id="closing-note" maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} className="dx-input" /></div>
                  <button type="button" disabled={!ready || data.day > data.today} onClick={() => setOpen({ kind: 'confirm' })} className="dx-btn-primary dx-big"><Lock className="w-4 h-4" aria-hidden="true" /> Close the day</button>
                </div>
              </Card>
            </div>
          )}
          <DayFigures figures={data.figures} />
          {data.closing && <Accounts data={data} />}
        </>
      )}

      {history && (
        <Rows fit="s" label="Closed days" empty="No day has been closed yet." cols="minmax(0,1.2fr) minmax(0,1fr) 150px 170px 110px" head={['Day', 'Closed by', 'Sales>', 'Cash>', '']}
          title={<h2 className="dx-h3 px-5 py-4 border-b border-line">Closed days</h2>}
          items={history.closings.map((c) => ({ key: c._id, cells: [
            <><strong>{dayName(c.day)}</strong>{c.leftOpen > 0 && <span className="block text-sm text-soft">{c.leftOpen} left open</span>}</>, c.closedByName, <strong key="s">{money(c.net)}</strong>,
            <span key="d" className={c.difference === 0 ? 'text-ok' : 'text-danger'}>{c.difference === 0 ? 'Matches' : differenceText(c.difference)}</span>,
            <button key="r" type="button" onClick={() => { choose(c.day); window.scrollTo({ top: 0 }); }} aria-label={`Report of ${dayName(c.day)}`} className="dx-btn-ghost dx-small">Report</button>,
          ] }))}>
          {history.pages > 1 && <Pager page={history.page} pages={history.pages} total={history.total} onPage={setPage} />}
        </Rows>
      )}

      {open && (
        <Dialog title={{ match: `Compare ${accountName(open.row?.account)}`, approve: 'Approve the difference', confirm: `Close ${dayName(data.day)}?` }[open.kind]} onClose={() => setOpen(null)}>
          <form onSubmit={submit} className="space-y-4">
            {open.kind === 'confirm' && <p className="text-ink">Sales {money(data.figures.sales.net)}, expenses {money(data.figures.expenses.total)}. You cannot open this day again.</p>}
            {open.kind === 'approve' && <p className="text-ink">Statement {money(open.row.moneyIn)} in and {money(open.row.moneyOut)} out; recorded {money(open.row.expectedIn)} in and {money(open.row.expectedOut)} out. Reason given: {open.row.reason}</p>}
            {open.kind === 'match' && (
              <>
                <p className="text-sm text-soft">Open the account’s app or statement for this day and enter its totals.</p>
                <div><label htmlFor="match-in" className="dx-label">Money received (Rs.)</label><input id="match-in" data-autofocus type="number" min="0" step="0.01" required value={form.moneyIn} onChange={(e) => setForm({ ...form, moneyIn: e.target.value })} className="dx-input" /></div>
                <div><label htmlFor="match-out" className="dx-label">Money sent (Rs.)</label><input id="match-out" type="number" min="0" step="0.01" required value={form.moneyOut} onChange={(e) => setForm({ ...form, moneyOut: e.target.value })} className="dx-input" /></div>
                {differs && <p role="status" className="text-sm text-danger">Recorded here: {money(expected.in)} in and {money(expected.out)} out. Someone else must approve the difference.</p>}
              </>
            )}
            {(open.kind === 'approve' || differs) && (
              <div><label htmlFor="match-reason" className="dx-label">{open.kind === 'approve' ? 'Note (optional)' : 'Reason for the difference'}</label>
                <input id="match-reason" required={open.kind !== 'approve'} minLength={3} maxLength={300} value={form.reason} onChange={(e) => setForm({ ...form, reason: e.target.value })} className="dx-input" /></div>
            )}
            <button type="submit" disabled={busy} className="dx-btn-primary w-full">{busy ? 'Saving…' : { match: 'Save', approve: 'Approve', confirm: 'Close and lock the day' }[open.kind]}</button>
          </form>
        </Dialog>
      )}
    </div>
  );
};

export default Closing;
