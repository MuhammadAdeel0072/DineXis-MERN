import { useState } from 'react';
import { Star } from 'lucide-react';
import api from '../services/api';
import Dialog from '../components/Dialog';
import PageTitle from '../components/PageTitle';
import { Card, Chips, Progress } from '../components/ui';
import Pager from '../components/Pager';
import { useLoad } from '../hooks/useLoad';
import { useSave } from '../hooks/useSave';
import { Field, LoadError, Loading } from '../components/stock/parts';

const Stars = ({ rating }) => <span role="img" aria-label={`${rating} of 5 stars`} className="inline-flex gap-0.5">{[1, 2, 3, 4, 5].map((n) => <Star key={n} aria-hidden="true" className={`w-[18px] h-[18px] ${n <= rating ? 'text-rust fill-brand' : 'text-edge'}`} />)}</span>;
const STATUS = { new: ['New', 'dx-badge-info'], published: ['On the website', 'dx-badge-success'], flagged: ['To follow up', 'dx-badge-warning'], archived: ['Done', ''] };

const AnswerForm = ({ review, busy, onSave }) => {
  const [reply, setReply] = useState(review.reply || '');
  return (
    <form onSubmit={(e) => { e.preventDefault(); onSave(reply); }} className="space-y-4">
      <p className="text-ink break-words">{review.comment || 'No comment, only stars.'}</p>
      <Field id="answer" label="Your answer" hint={`${review.name} gets a notification and an email.${review.status === 'published' ? ' It is also shown on the website.' : ''}`}><textarea id="answer" data-autofocus required rows={4} maxLength={1000} value={reply} onChange={(e) => setReply(e.target.value)} className="dx-input" /></Field>
      <button type="submit" disabled={busy} className="dx-btn-primary w-full">{busy ? 'Sending…' : 'Send answer'}</button>
    </form>
  );
};

/** How many gave each number of stars. Choosing one shows only those. */
const StarCounts = ({ counts, chosen, onChoose }) => {
  const most = Math.max(1, ...Object.values(counts));
  return (
    <Card title="Stars" action={chosen && <button type="button" onClick={() => onChoose('')} className="dx-link !text-sm">Show all</button>}>
      <ul className="-mx-2">{[5, 4, 3, 2, 1].map((n) => (
        <li key={n}><button type="button" aria-pressed={chosen === String(n)} aria-label={`${n} ${n === 1 ? 'star' : 'stars'}, ${counts[n]}`} onClick={() => onChoose(chosen === String(n) ? '' : String(n))} className="w-full min-h-11 px-2 rounded-xl flex items-center gap-3 text-[15px] hover:bg-tint aria-pressed:bg-peach">
          <strong className="w-3">{n}</strong><Progress share={counts[n] / most} tone={n < 3 ? 'bg-danger' : 'bg-brand'} className="flex-1 !h-2.5" /><span className="min-w-6 text-right text-sm text-soft">{counts[n]}</span>
        </button></li>
      ))}</ul>
    </Card>
  );
};

/** What guests said about their orders. */
const Feedback = () => {
  const [filter, setFilter] = useState({ rating: '', status: '', page: 1 });
  const { data, error, load } = useLoad(`/reviews/all?${new URLSearchParams(filter)}`, 'Feedback could not be loaded.');
  const { busy, save } = useSave();
  const [open, setOpen] = useState(null);
  const change = (key, value) => setFilter({ ...filter, [key]: value, page: 1 });
  const mark = (review, status, done) => save(() => api.put(`/reviews/${review._id}`, { status }), done, load);
  const all = data ? Object.values(data.counts).reduce((a, b) => a + b, 0) : 0;
  return (
    <div className="space-y-[22px]">
      <PageTitle title="Feedback" actions={<Chips label="Status" value={filter.status} onChange={(status) => change('status', status)} options={[['', 'All'], ['new', 'New'], ['published', 'Published'], ['flagged', 'Follow up'], ['archived', 'Archive']]} />}>
        {all > 0 ? `${data.average} of 5 from ${all} ${all === 1 ? 'order' : 'orders'}` : 'What guests say about their orders.'}
      </PageTitle>
      <LoadError error={error} load={load} />
      {!data ? !error && <Loading /> : (
        <div className="grid lg:grid-cols-[1fr_340px] gap-5 items-start">
          <div className="min-w-0 max-lg:order-2 space-y-3.5">
            {data.reviews.length === 0 ? <p className="dx-card dx-empty">{all ? 'No feedback matches.' : 'Guests can rate an order once it is delivered. It will appear here.'}</p> : (
              <ul className="space-y-3.5">{data.reviews.map((review) => (
                <li key={review._id} aria-label={`Feedback of ${review.name}`} className="dx-card p-[18px] space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-3"><Stars rating={review.rating} />
                    <span className="flex flex-wrap gap-2"><span className={`dx-badge ${STATUS[review.status][1]}`}>{STATUS[review.status][0]}</span><span className={`dx-badge ${review.mayPublish ? 'dx-badge-info' : ''}`}>{review.mayPublish ? 'May be shown' : 'Private'}</span></span></div>
                  <p className="dx-h3 !text-[17px] dx-break">{review.comment ? `“${review.comment}”` : 'No comment, only stars.'}</p>
                  <p className="text-sm text-soft">{[review.name, review.orderNumber && `order ${review.orderNumber}`, review.phone, new Date(review.createdAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'long' })].filter(Boolean).join(' · ')}</p>
                  {review.reply && <p className="text-[15px] rounded-2xl bg-tint px-4 py-3 dx-break">Your answer: {review.reply}</p>}
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                    <button type="button" onClick={() => setOpen(review)} aria-label={`${review.reply ? 'Change answer' : 'Answer'} to ${review.name}`} className="dx-btn-ghost dx-small">{review.reply ? 'Change answer' : 'Answer'}</button>
                    {review.status !== 'flagged' && <button type="button" disabled={busy} onClick={() => mark(review, 'flagged', 'Marked to follow up')} className={review.rating < 3 ? 'dx-btn-danger dx-small' : 'dx-link'}>Follow up</button>}
                    {review.mayPublish && review.status !== 'published' && <button type="button" disabled={busy} onClick={() => mark(review, 'published', 'Shown on the website')} className="dx-link">Show on the website</button>}
                    {review.status !== 'archived' && <button type="button" disabled={busy} onClick={() => mark(review, 'archived', 'Marked as done')} className="dx-link">{review.status === 'published' ? 'Take off the website' : 'Done'}</button>}
                  </div>
                </li>
              ))}</ul>
            )}
            {data.pages > 1 && <div className="dx-card [&>div]:border-0"><Pager page={data.page} pages={data.pages} total={data.total} onPage={(page) => setFilter({ ...filter, page })} /></div>}
          </div>
          <StarCounts counts={data.counts} chosen={filter.rating} onChoose={(rating) => change('rating', rating)} />
        </div>
      )}
      {open && <Dialog title={`Answer ${open.name}`} onClose={() => setOpen(null)}><AnswerForm review={open} busy={busy} onSave={(reply) => save(() => api.put(`/reviews/${open._id}`, { reply }), 'Answer sent', () => { setOpen(null); load(); })} /></Dialog>}
    </div>
  );
};

export default Feedback;
