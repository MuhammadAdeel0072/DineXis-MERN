import { useState } from 'react';
import { CalendarDays } from 'lucide-react';
import api from '../services/api';
import Dialog from './Dialog';
import { Card, Item } from './ui';
import { useLoad } from '../hooks/useLoad';
import { useSave } from '../hooks/useSave';
import { Field, LoadError, Loading } from './stock/parts';
import { dayName } from '../utils/moneyText';

const STATE = { pending: ['Waiting', 'dx-badge-warning'], approved: ['Approved', 'dx-badge-success'], refused: ['Refused', 'dx-badge-error'] };
const days = ({ from, to }) => (from === to ? dayName(from) : `${dayName(from)} to ${dayName(to)}`);

const Decide = ({ request, busy, onSave }) => {
  const [paid, setPaid] = useState('');
  const [answer, setAnswer] = useState('');
  const waiting = request.status === 'pending';
  return (
    <div className="space-y-4">
      <p className="text-ink">{days(request)}{request.reason && `: ${request.reason}`}</p>
      {waiting && (
        <fieldset><legend className="dx-label">If you approve, are these days paid?</legend>
          <div className="flex gap-6">{[['yes', 'Paid'], ['no', 'Not paid']].map(([value, label]) => <label key={value} className="flex items-center gap-2 min-h-[44px] text-ink"><input type="radio" name="paid" checked={paid === value} onChange={() => setPaid(value)} className="w-5 h-5" />{label}</label>)}</div>
        </fieldset>
      )}
      <Field id="leave-answer" label="Answer to them (optional)"><input id="leave-answer" maxLength={300} value={answer} onChange={(e) => setAnswer(e.target.value)} className="dx-input" /></Field>
      <div className="flex flex-wrap gap-3">
        <button type="button" disabled={busy} onClick={() => onSave({ approve: false, answer })} className="dx-btn-ghost flex-1">{waiting ? 'Refuse' : 'Take the approval back'}</button>
        {waiting && <button type="button" disabled={busy || !paid} onClick={() => onSave({ approve: true, paid: paid === 'yes', answer })} className="dx-btn-primary flex-1">Approve</button>}
      </div>
    </div>
  );
};

const LeaveList = () => {
  const { data, error, load } = useLoad('/work/leave', 'Leave could not be loaded.');
  const { busy, save } = useSave();
  const [open, setOpen] = useState(null);
  return (
    <Card title="Leave">
      <LoadError error={error} load={load} />
      {!data ? !error && <Loading /> : data.leave.length === 0 ? <p className="text-soft">Nobody has asked for leave. Staff ask under My work in their own app.</p> : (
        <ul className="divide-y divide-line -my-3">
          {data.leave.map((request) => (
            <li key={request._id} aria-label={request.staff.name}>
              <Item icon={CalendarDays} tone={request.status === 'pending' ? 'warning' : 'brand'} title={`${request.staff.name}, ${days(request)}`}
                end={<><span className={`dx-badge ${STATE[request.status][1]}`}>{STATE[request.status][0]}</span>{request.mayDecide && request.status !== 'refused' && <button type="button" onClick={() => setOpen(request)} className={`${request.status === 'pending' ? 'dx-btn-primary' : 'dx-btn-ghost'} dx-small`}>{request.status === 'pending' ? 'Decide' : 'Change'}</button>}</>}>
                {[request.reason, request.status === 'approved' && (request.paid ? 'Paid' : 'Not paid'), request.decidedByName && `By ${request.decidedByName}${request.answer ? `: ${request.answer}` : ''}`].filter(Boolean).join(' · ')}
              </Item>
            </li>
          ))}
        </ul>
      )}
      {open && <Dialog title={`Leave for ${open.staff.name}`} onClose={() => setOpen(null)}><Decide request={open} busy={busy} onSave={(body) => save(() => api.post(`/work/leave/${open._id}/decide`, body), body.approve ? 'Leave approved' : 'Leave refused', () => { setOpen(null); load(); })} /></Dialog>}
    </Card>
  );
};

export default LeaveList;
