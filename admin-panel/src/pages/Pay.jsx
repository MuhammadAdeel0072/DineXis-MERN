import { useState } from 'react';
import { Download } from 'lucide-react';
import toast from 'react-hot-toast';
import api from '../services/api';
import Dialog from '../components/Dialog';
import PageTitle from '../components/PageTitle';
import { Notice, Rows } from '../components/ui';
import { useLoad } from '../hooks/useLoad';
import { useSave } from '../hooks/useSave';
import { Field, LoadError, Loading } from '../components/stock/parts';
import { addDays, hoursText, localToday, monthName } from '../utils/dayText';
import { accountName, download, money, toPaisa } from '../utils/moneyText';

const PER = { monthly: 'month', daily: 'day', hourly: 'hour' };
const PAID_FROM = ['Bank', 'EasyPaisa', 'JazzCash', 'other_cash', 'drawer'];
const termText = (term) => (term ? `${money(term.rate)} per ${PER[term.type]}` : 'Pay not entered');
const rupees = { type: 'number', min: 0, step: 0.01, inputMode: 'decimal' };

const TermForm = ({ slip, busy, onSave }) => {
  const [form, setForm] = useState({ type: slip.term?.type || 'monthly', rate: slip.term?.rate ?? '', from: slip.month });
  return (
    <form onSubmit={(event) => { event.preventDefault(); onSave({ ...form, rate: Number(form.rate) }); }} className="space-y-4">
      <div className="grid grid-cols-2 gap-4">
        <Field id="term-rate" label="Pay (Rs)"><input id="term-rate" {...rupees} required data-autofocus value={form.rate} onChange={(e) => setForm({ ...form, rate: e.target.value })} className="dx-input" /></Field>
        <Field id="term-type" label="For each"><select id="term-type" value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value })} className="dx-input">{Object.entries(PER).map(([id, label]) => <option key={id} value={id}>{label}</option>)}</select></Field>
      </div>
      <Field id="term-from" label="Starting with the month" hint="Earlier months keep the pay they had."><input id="term-from" type="month" required pattern="\d{4}-\d{2}" value={form.from} onChange={(e) => setForm({ ...form, from: e.target.value })} className="dx-input" /></Field>
      <button type="submit" disabled={busy} className="dx-btn-primary w-full">{busy ? 'Saving…' : 'Save pay'}</button>
    </form>
  );
};

const SlipForm = ({ slip, busy, onSave }) => {
  const [lines, setLines] = useState(slip.lines.map((l) => ({ ...l, amount: String(l.amount) })));
  const [advance, setAdvance] = useState(slip.advanceTaken ? String(slip.advanceTaken) : '');
  const set = (index, change) => setLines(lines.map((line, i) => (i === index ? { ...line, ...change } : line)));
  const net = toPaisa(slip.base + lines.reduce((sum, l) => sum + (l.kind === 'add' ? 1 : -1) * Number(l.amount || 0), 0) - Number(advance || 0));
  return (
    <form onSubmit={(event) => { event.preventDefault(); onSave({ lines: lines.map((l) => ({ ...l, amount: Number(l.amount) })), advanceTaken: Number(advance || 0) }); }} className="space-y-4">
      <p className="text-ink">Pay for {monthName(slip.month)}: <strong>{money(slip.base)}</strong></p>
      <p className="text-sm text-soft">Nothing is added or taken off by itself for overtime, absences or part of a month. Enter it here.</p>
      {lines.map((line, i) => (
        <fieldset key={i} className="grid grid-cols-2 sm:grid-cols-[7rem_1fr_7rem_auto] gap-2"><legend className="sr-only">Line {i + 1}</legend>
          <select aria-label={`Line ${i + 1}: add or take off`} value={line.kind} onChange={(e) => set(i, { kind: e.target.value })} className="dx-input"><option value="add">Add</option><option value="deduct">Take off</option></select>
          <input aria-label={`Line ${i + 1}: what for`} required maxLength={80} value={line.label} onChange={(e) => set(i, { label: e.target.value })} placeholder="What for" className="dx-input" />
          <input aria-label={`Line ${i + 1}: amount`} {...rupees} min={0.01} required value={line.amount} onChange={(e) => set(i, { amount: e.target.value })} placeholder="Rs" className="dx-input" />
          <button type="button" onClick={() => setLines(lines.filter((_, n) => n !== i))} aria-label={`Remove line ${i + 1}`} className="dx-btn-ghost dx-small">Remove</button>
        </fieldset>
      ))}
      <button type="button" onClick={() => setLines([...lines, { kind: 'add', label: '', amount: '' }])} className="dx-btn-ghost">Add a line</button>
      {(slip.advanceOwed > 0 || slip.advanceTaken > 0) && <Field id="slip-advance" label="Hold back for advances (Rs)" hint={`Advances still open: ${money(slip.advanceOwed)}`}><input id="slip-advance" {...rupees} max={slip.advanceOwed} value={advance} onChange={(e) => setAdvance(e.target.value)} className="dx-input" /></Field>}
      <p className="dx-h2">To receive: <strong>{money(net)}</strong></p>
      <button type="submit" disabled={busy} className="dx-btn-primary w-full">{busy ? 'Saving…' : 'Save'}</button>
    </form>
  );
};

const PayForm = ({ slip, advance, busy, onSave }) => {
  const [form, setForm] = useState({ amount: advance ? '' : String(slip.due), paidFrom: 'Bank', reference: '' });
  const [requestId] = useState(() => `${Date.now()}-${Math.random()}`);
  const set = (key) => (e) => setForm({ ...form, [key]: e.target.value });
  return (
    <form onSubmit={(event) => { event.preventDefault(); onSave({ ...form, amount: Number(form.amount), requestId, ...(!advance && { month: slip.month }) }); }} className="space-y-4">
      {advance && <p className="text-sm text-soft">Money given before the pay is due. You decide later which month it is held back from.</p>}
      <Field id="pay-amount" label="Amount (Rs)"><input id="pay-amount" {...rupees} min={0.01} max={advance ? undefined : slip.due} required data-autofocus value={form.amount} onChange={set('amount')} className="dx-input" /></Field>
      <Field id="pay-from" label="Paid from"><select id="pay-from" value={form.paidFrom} onChange={set('paidFrom')} className="dx-input">{PAID_FROM.map((id) => <option key={id} value={id}>{accountName(id)}</option>)}</select></Field>
      <Field id="pay-reference" label="Reference (optional)"><input id="pay-reference" maxLength={100} value={form.reference} onChange={set('reference')} className="dx-input" /></Field>
      <button type="submit" disabled={busy} className="dx-btn-primary w-full">{busy ? 'Saving…' : 'Record payment'}</button>
      <p className="dx-hint">It is also recorded as a salary expense, which managers cannot see.</p>
    </form>
  );
};

const signed = (amount) => (amount > 0 ? `+ ${money(amount)}` : money(amount));

/** One person's pay as a row: the next step stands at the end, the rest below. */
const slipRow = (slip, { isOver, busy, onOpen, onApprove, onReopen, onPdf }) => {
  const approved = slip.status === 'approved';
  const [badge, tone] = !approved ? (slip.term ? ['Draft', 'dx-badge-warning'] : ['No pay set', '']) : slip.due > 0 ? ['Approved', 'dx-badge-success'] : ['Paid', 'dx-badge-success'];
  const changes = slip.lines.reduce((sum, l) => sum + (l.kind === 'add' ? 1 : -1) * l.amount, 0);
  const facts = [slip.absences && `absent ${slip.absences}`, slip.paidLeave && `paid leave ${slip.paidLeave}`, slip.unpaidLeave && `unpaid leave ${slip.unpaidLeave}`].filter(Boolean).join(', ');
  const link = 'dx-link !text-sm';
  return {
    key: slip.staffId, label: slip.name,
    cells: [
      <><p className="font-semibold">{slip.name}</p><p className="text-sm text-soft">{slip.role}</p></>,
      slip.term ? termText(slip.term) : <span className="dx-badge dx-badge-warning">{termText()}</span>,
      <>{slip.days} {slip.days === 1 ? 'day' : 'days'}<span className="block text-sm text-soft">{hoursText(slip.minutes)}</span></>,
      changes ? signed(toPaisa(changes)) : money(0),
      <>{slip.advanceTaken > 0 ? money(-slip.advanceTaken) : money(0)}{slip.advanceOwed > 0 && !approved && <span className="block text-sm text-rust">{money(slip.advanceOwed)} open</span>}</>,
      <strong className="whitespace-nowrap">{money(slip.net)}</strong>,
      <span className={`dx-badge ${tone}`}>{badge}</span>,
      !approved && !slip.term ? <button type="button" onClick={() => onOpen('term')} aria-label={`Set the pay of ${slip.name}`} className="dx-btn-ghost dx-small">Set pay</button>
        : !approved && isOver ? <button type="button" disabled={busy || slip.stillClockedIn} onClick={onApprove} aria-label={`Approve the pay of ${slip.name}`} className="dx-btn-primary dx-small">Approve</button>
          : approved && slip.due > 0 ? <button type="button" onClick={() => onOpen('pay')} aria-label={`Pay ${slip.name}`} className="dx-btn-primary dx-small">Pay</button> : null,
    ],
    foot: <>
      {facts && <p>In this month: {facts}</p>}
      {slip.stillClockedIn && !approved && <p className="text-danger">Still clocked in on one day. Correct it under Hours.</p>}
      {approved && slip.paid > 0 && <p>{money(slip.paid)} paid{slip.due > 0 && `, ${money(slip.due)} left`}</p>}
      {slip.lines.length > 0 && <p>{slip.lines.map((l) => `${l.label} ${l.kind === 'add' ? '+' : '−'} ${money(l.amount)}`).join(', ')}</p>}
      <div className="flex flex-wrap gap-x-5">
        {!approved && slip.term && <button type="button" onClick={() => onOpen('term')} aria-label={`Set the pay of ${slip.name}`} className={link}>Set pay</button>}
        {!approved && <button type="button" onClick={() => onOpen('slip')} aria-label={`Add to or take off the pay of ${slip.name}`} className={link}>Add or take off</button>}
        <button type="button" onClick={() => onOpen('advance')} aria-label={`Pay ${slip.name} an advance`} className={link}>Advance</button>
        {approved && slip.paid === 0 && <button type="button" disabled={busy} onClick={onReopen} aria-label={`Reopen the pay of ${slip.name}`} className={link}>Reopen</button>}
        <button type="button" onClick={onPdf} aria-label={`Pay slip of ${slip.name} as PDF`} className={link}>Pay slip</button>
      </div>
    </>,
  };
};

/** What each person earned in a month and what was paid. For the owner. */
const Pay = () => {
  // The month that just ended is the one to pay.
  const [month, setMonth] = useState(() => addDays(`${localToday().slice(0, 7)}-01`, -1).slice(0, 7));
  const { data, error, load } = useLoad(month ? `/payroll?month=${month}` : null, 'The pay could not be loaded.');
  const { busy, save } = useSave();
  const [open, setOpen] = useState(null); // { kind, id }
  const saved = () => { setOpen(null); load(); };
  const at = (slip, action) => `/payroll/${slip.staffId}/${slip.month}${action || ''}`;
  const get = (url, name) => download(api, url, name).catch(() => toast.error('The file could not be downloaded.'));
  // Always the figures as they are now, also when they change while it is open.
  const slip = open && data?.slips.find((s) => s.staffId === open.id);
  const titles = { term: 'Pay of', slip: 'Add or take off for', advance: 'Advance for', pay: 'Pay' };
  return (
    <div className="space-y-[22px]">
      <PageTitle title="Pay" actions={data?.slips.length > 0 && <>
        <button type="button" onClick={() => get(`/payroll/export/${data.month}/pdf`, `pay-${data.month}.pdf`)} className="dx-btn-ghost"><Download className="w-4 h-4" aria-hidden="true" />PDF</button>
        <button type="button" onClick={() => get(`/payroll/export/${data.month}/excel`, `pay-${data.month}.xlsx`)} className="dx-btn-ghost"><Download className="w-4 h-4" aria-hidden="true" />Excel</button>
      </>}>{data ? `${monthName(data.month)} · ${money(data.totals.net)} for ${data.slips.length} ${data.slips.length === 1 ? 'person' : 'people'} · ${money(data.totals.paid)} paid` : 'Worked out from the agreed pay and the recorded hours.'}</PageTitle>
      <div><label htmlFor="pay-month" className="dx-label">Month</label><input id="pay-month" type="month" value={month} onChange={(e) => setMonth(e.target.value)} className="dx-input !w-auto" /></div>
      <LoadError error={error} load={load} />
      {data && !data.isOver && <Notice>The month is not over, so its pay cannot be approved yet.</Notice>}
      {!data ? !error && month && <Loading /> : (
        <Rows fit="l" label="Pay slips" cols="minmax(6.5rem,1.2fr) minmax(6.5rem,1.2fr) 5rem 6.5rem 6.5rem 6.5rem 6.75rem 6rem" head={['Person', 'Pay', 'Worked', 'Changes>', 'Advance>', 'To receive>', 'Status', '']} empty="No staff in this month."
          items={data.slips.map((each) => slipRow(each, {
            isOver: data.isOver, busy, onOpen: (kind) => setOpen({ kind, id: each.staffId }), onPdf: () => get(at(each, '/pdf'), `pay-slip-${each.month}.pdf`),
            onApprove: () => save(() => api.post(at(each, '/approve'), { expectedNet: each.net }), 'Pay approved', load), onReopen: () => save(() => api.post(at(each, '/reopen')), 'Reopened', load),
          }))} />
      )}
      <Notice title="Overtime, absences and part months are not added by themselves">Add them as lines on the pay slip. Only the owner sees this page; staff see their own approved slips.</Notice>
      {slip && (
        <Dialog wide={open.kind === 'slip'} title={`${titles[open.kind]} ${slip.name}`} onClose={() => setOpen(null)}>
          {open.kind === 'term' && <TermForm slip={slip} busy={busy} onSave={(body) => save(() => api.put(`/payroll/${slip.staffId}/term`, body), 'Pay saved', saved)} />}
          {open.kind === 'slip' && <SlipForm slip={slip} busy={busy} onSave={(body) => save(() => api.put(at(slip), body), 'Saved', saved)} />}
          {['advance', 'pay'].includes(open.kind) && <PayForm slip={slip} advance={open.kind === 'advance'} busy={busy} onSave={(body) => save(() => api.post(`/payroll/${slip.staffId}/pay`, body), 'Payment recorded', saved)} />}
        </Dialog>
      )}
    </div>
  );
};

export default Pay;
