import { useState } from 'react';
import { Star } from 'lucide-react';
import api from '../services/api';
import Dialog from '../components/Dialog';
import Pager from '../components/Pager';
import { useLoad } from '../hooks/useLoad';
import { useSave } from '../hooks/useSave';
import { Field, LoadError, Loading } from '../components/stock/parts';

const Stars = ({ rating }) => <span role="img" aria-label={`${rating} of 5 stars`} className="inline-flex gap-0.5">{[1, 2, 3, 4, 5].map((n) => <Star key={n} aria-hidden="true" className={`w-4 h-4 ${n <= rating ? 'text-gold fill-gold' : 'text-muted'}`} />)}</span>;
const STATUS = { new: ['New', 'dx-badge-info'], published: ['On the website', 'dx-badge-success'], flagged: ['To follow up', 'dx-badge-warning'], archived: ['Done', ''] };

const AnswerForm = ({ review, busy, onSave }) => {
  const [reply, setReply] = useState(review.reply || '');
  return (
    <form onSubmit={(e) => { e.preventDefault(); onSave(reply); }} className="space-y-4">
      <p className="text-soft-white break-words">{review.comment || 'No comment, only stars.'}</p>
      <Field id="answer" label="Your answer" hint={`${review.name} gets a notification and an email.${review.status === 'published' ? ' It is also shown on the website.' : ''}`}><textarea id="answer" data-autofocus required rows={4} maxLength={1000} value={reply} onChange={(e) => setReply(e.target.value)} className="dx-input" /></Field>
      <button type="submit" disabled={busy} className="dx-btn-primary w-full">{busy ? 'Sending…' : 'Send answer'}</button>
    </form>
  );
};

/** What guests said about their orders. */
const Feedback = () => {
  const [filter, setFilter] = useState({ rating: '', status: '', page: 1 });
  const { data, error, load } = useLoad(`/reviews/all?${new URLSearchParams(filter)}`, 'Feedback could not be loaded.');
  const { busy, save } = useSave();
  const [open, setOpen] = useState(null);
  const change = (key) => (e) => setFilter({ ...filter, [key]: e.target.value, page: 1 });
  const mark = (review, status, done) => save(() => api.put(`/reviews/${review._id}`, { status }), done, load);
  const all = data ? Object.values(data.counts).reduce((a, b) => a + b, 0) : 0;
  return (
    <div className="space-y-6">
      <h1 className="text-2xl sm:text-3xl md:text-4xl font-serif font-black text-soft-white tracking-tighter">Feedback</h1>
      {data && all > 0 && <p className="text-soft-white"><strong className="text-gold text-2xl">{data.average}</strong> of 5 from {all} {all === 1 ? 'order' : 'orders'}. {data.counts[1] + data.counts[2] > 0 && `${data.counts[1] + data.counts[2]} with 1 or 2 stars.`}</p>}
      <div className="grid grid-cols-2 gap-3 max-w-md">
        <Field id="feedback-stars" label="Stars"><select id="feedback-stars" value={filter.rating} onChange={change('rating')} className="dx-input"><option value="">All</option>{[5, 4, 3, 2, 1].map((n) => <option key={n} value={n}>{n}{data ? ` (${data.counts[n]})` : ''}</option>)}</select></Field>
        <Field id="feedback-status" label="Status"><select id="feedback-status" value={filter.status} onChange={change('status')} className="dx-input"><option value="">All</option>{Object.entries(STATUS).map(([key, [label]]) => <option key={key} value={key}>{label}</option>)}</select></Field>
      </div>
      <LoadError error={error} load={load} />
      {!data ? !error && <Loading /> : (
        <div className="glass rounded-3xl border border-white/5">
          <ul className="divide-y divide-white/5">
            {data.reviews.length === 0 && <li className="dx-empty">{all ? 'No feedback matches.' : 'Guests can rate an order once it is delivered. It will appear here.'}</li>}
            {data.reviews.map((review) => (
              <li key={review._id} aria-label={`Feedback of ${review.name}`} className="p-4 sm:px-6 space-y-3">
                <div className="flex flex-wrap items-center gap-3"><Stars rating={review.rating} /><span className="font-bold text-soft-white break-words">{review.name}</span><span className={`dx-badge ${STATUS[review.status][1]}`}>{STATUS[review.status][0]}</span></div>
                {review.comment && <p className="text-soft-white break-words">{review.comment}</p>}
                {review.reply && <p className="text-sm text-muted border-l-2 border-gold pl-3 break-words">Your answer: {review.reply}</p>}
                <p className="text-xs text-muted">{[review.orderNumber && `Order ${review.orderNumber}`, review.phone, new Date(review.createdAt).toLocaleString()].filter(Boolean).join(', ')}</p>
                <div className="flex flex-wrap gap-2">
                  <button type="button" onClick={() => setOpen(review)} aria-label={`Answer ${review.name}`} className="dx-btn-ghost text-xs">{review.reply ? 'Change answer' : 'Answer'}</button>
                  {review.status !== 'flagged' && <button type="button" disabled={busy} onClick={() => mark(review, 'flagged', 'Marked to follow up')} className="dx-btn-ghost text-xs">Follow up</button>}
                  {review.status !== 'archived' && <button type="button" disabled={busy} onClick={() => mark(review, 'archived', 'Marked as done')} className="dx-btn-ghost text-xs">{review.status === 'published' ? 'Take off the website' : 'Done'}</button>}
                  {review.mayPublish && review.status !== 'published' && <button type="button" disabled={busy} onClick={() => mark(review, 'published', 'Shown on the website')} className="dx-btn-ghost text-xs">Show on the website</button>}
                </div>
                {!review.mayPublish && <p className="text-xs text-muted">Private: the guest did not agree to show it.</p>}
              </li>
            ))}
          </ul>
          {data.pages > 1 && <Pager page={data.page} pages={data.pages} total={data.total} onPage={(page) => setFilter({ ...filter, page })} />}
        </div>
      )}
      {open && <Dialog title={`Answer ${open.name}`} onClose={() => setOpen(null)}><AnswerForm review={open} busy={busy} onSave={(reply) => save(() => api.put(`/reviews/${open._id}`, { reply }), 'Answer sent', () => { setOpen(null); load(); })} /></Dialog>}
    </div>
  );
};

export default Feedback;
