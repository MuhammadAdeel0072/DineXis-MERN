import { useState } from 'react';
import api from '../services/api';
import Dialog from './Dialog';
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
      <p className="text-soft-white">{days(request)}{request.reason && `: ${request.reason}`}</p>
      {waiting && (
        <fieldset><legend className="dx-label">If you approve, are these days paid?</legend>
          <div className="flex gap-6">{[['yes', 'Paid'], ['no', 'Not paid']].map(([value, label]) => <label key={value} className="flex items-center gap-2 min-h-[44px] text-soft-white"><input type="radio" name="paid" checked={paid === value} onChange={() => setPaid(value)} className="w-5 h-5 accent-[#d4af37]" />{label}</label>)}</div>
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
    <div className="space-y-4">
      <LoadError error={error} load={load} />
      {!data ? !error && <Loading /> : data.leave.length === 0 ? <p className="dx-empty">Nobody has asked for leave. Staff ask under My Work in their own app.</p> : (
        <ul className="glass rounded-3xl border border-white/5 divide-y divide-white/5">
          {data.leave.map((request) => (
            <li key={request._id} aria-label={request.staff.name} className="p-4 sm:px-6 flex flex-wrap items-center justify-between gap-4">
              <div className="min-w-0 flex-1 basis-60">
                <p className="font-bold text-soft-white break-words">{request.staff.name} <span className={`dx-badge ml-2 ${STATE[request.status][1]}`}>{STATE[request.status][0]}</span></p>
                <p className="text-sm text-soft-white">{days(request)}{request.status === 'approved' && (request.paid ? ', paid' : ', not paid')}</p>
                {request.reason && <p className="text-sm text-muted break-words">{request.reason}</p>}
                {request.decidedByName && <p className="text-sm text-muted break-words">By {request.decidedByName}{request.answer && `: ${request.answer}`}</p>}
              </div>
              {request.mayDecide && request.status !== 'refused' && <button type="button" onClick={() => setOpen(request)} className={request.status === 'pending' ? 'dx-btn-primary' : 'dx-btn-ghost text-xs'}>{request.status === 'pending' ? 'Decide' : 'Change'}</button>}
            </li>
          ))}
        </ul>
      )}
      {open && <Dialog title={`Leave for ${open.staff.name}`} onClose={() => setOpen(null)}><Decide request={open} busy={busy} onSave={(body) => save(() => api.post(`/work/leave/${open._id}/decide`, body), body.approve ? 'Leave approved' : 'Leave refused', () => { setOpen(null); load(); })} /></Dialog>}
    </div>
  );
};

export default LeaveList;
