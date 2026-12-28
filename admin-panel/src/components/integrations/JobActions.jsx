import { useState } from 'react';
import api from '../../services/api';
import { useSave } from '../../hooks/useSave';
import Dialog from '../Dialog';
import ReasonForm from '../ReasonForm';

/** What a person can do about one piece of work: try again, say what happened, set aside. */
const JobActions = ({ job, onChanged }) => {
  const { busy, save } = useSave();
  const [open, setOpen] = useState(null);
  const [number, setNumber] = useState('');
  const act = (action, body, done) => save(() => api.post(`/integrations/jobs/${job._id}/${action}`, body), done, () => { setOpen(null); onChanged(); });
  const { may } = job;
  if (!may.retry && !may.decide && !may.drop) return null;
  return (
    <>
      <div className="flex flex-wrap gap-2">
        {may.retry && <button type="button" disabled={busy} onClick={() => act('retry', {}, 'It will be tried again now')} aria-label={`Try again: ${job.title}`} className="dx-btn-ghost">Try again</button>}
        {may.decide && <button type="button" onClick={() => setOpen('decide')} aria-label={`Say what happened: ${job.title}`} className="dx-btn-primary">Say what happened</button>}
        {may.drop && <button type="button" onClick={() => setOpen('drop')} aria-label={`Set aside: ${job.title}`} className="dx-btn-ghost">Set aside</button>}
      </div>
      {open === 'drop' && <Dialog title="Set this aside?" onClose={() => setOpen(null)}><ReasonForm action="Set aside" busy={busy} onSubmit={({ reason }) => act('drop', { reason }, 'Set aside')}><p className="text-soft-white">{job.title}. It will not be sent. The entry stays in the list.</p></ReasonForm></Dialog>}
      {open === 'decide' && (
        <Dialog title="Did it arrive?" onClose={() => setOpen(null)}>
          <div className="space-y-5">
            <p className="text-soft-white">{job.title} was sent, but no answer came. Look at the provider first. Sending it twice could count twice.</p>
            <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); act('decide', { arrived: true, number }, 'Saved'); }}>
              {may.needsNumber && <div><label htmlFor="arrived-number" className="dx-label">Invoice number shown there</label><input id="arrived-number" required minLength={5} maxLength={60} value={number} onChange={(e) => setNumber(e.target.value)} className="dx-input" /></div>}
              <button type="submit" disabled={busy} className="dx-btn-primary w-full">Yes, it arrived</button>
            </form>
            <button type="button" disabled={busy} onClick={() => act('decide', { arrived: false }, 'Saved')} className="dx-btn-ghost w-full">No, it is not there</button>
          </div>
        </Dialog>
      )}
    </>
  );
};

export default JobActions;
