import { useState } from 'react';
import { Star } from 'lucide-react';
import { sendReview } from '../services/orderService';

const WORDS = ['', 'Very bad', 'Bad', 'Okay', 'Good', 'Very good'];

export const Stars = ({ rating }) => (
  <span role="img" aria-label={`${rating} of 5 stars`} className="flex gap-1">{[1, 2, 3, 4, 5].map((n) => <Star key={n} className={`w-5 h-5 ${n <= rating ? 'text-rust fill-rust' : 'text-edge'}`} aria-hidden="true" />)}</span>
);

/** Rate a delivered order once, or read what was said and answered. */
const ReviewCard = ({ order, onSent }) => {
  const [rating, setRating] = useState(0);
  const [comment, setComment] = useState('');
  const [mayPublish, setMayPublish] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  if (order.review) {
    return (
      <section aria-labelledby="review-heading" className="dx-card p-5 md:p-6 space-y-3">
        <h2 id="review-heading" className="dx-h3">Your feedback</h2>
        <Stars rating={order.review.rating} />
        {order.review.comment && <p className="dx-break">{order.review.comment}</p>}
        {order.review.reply
          ? <div className="border-l-2 border-rust pl-4"><p className="text-sm text-soft">The restaurant answered</p><p className="dx-break">{order.review.reply}</p></div>
          : <p className="dx-help">Thank you. The restaurant can read this.</p>}
      </section>
    );
  }
  if (!order.canReview) return null;

  const submit = async (event) => {
    event.preventDefault();
    if (busy) return;
    if (!rating) { setError('Choose 1 to 5 stars.'); return; }
    setBusy(true); setError('');
    try {
      await sendReview({ orderId: order.orderId, rating, comment: comment.trim(), mayPublish });
      await onSent();
    } catch (err) {
      setError(err.response?.data?.message || 'Your feedback could not be sent. Please try again.');
    } finally { setBusy(false); }
  };

  return (
    <form onSubmit={submit} aria-labelledby="review-heading" className="dx-card p-5 md:p-6 space-y-4">
      <h2 id="review-heading" className="dx-title">How was it?</h2>
      <fieldset>
        <legend className="sr-only">Stars</legend>
        <div className="flex items-center flex-wrap -ml-1">
          {[1, 2, 3, 4, 5].map((n) => (
            <label key={n} className="dx-touch inline-flex items-center justify-center cursor-pointer rounded-xl has-[:focus-visible]:outline-3 has-[:focus-visible]:outline-info">
              <input type="radio" name="rating" value={n} checked={rating === n} onChange={() => { setRating(n); setError(''); }} className="sr-only" />
              <span className="sr-only">{n} {n === 1 ? 'star' : 'stars'}</span>
              <Star strokeWidth={1.5} className={`w-9 h-9 transition duration-200 ${n <= rating ? 'text-rust fill-brand' : 'text-edge'}`} aria-hidden="true" />
            </label>
          ))}
          <span className="font-semibold ml-2" aria-live="polite">{WORDS[rating]}</span>
        </div>
      </fieldset>
      <div>
        <label htmlFor="review-comment" className="dx-label">Tell the restaurant more (optional)</label>
        <textarea id="review-comment" rows={2} maxLength={2000} value={comment} onChange={(e) => setComment(e.target.value)} className="dx-input" />
      </div>
      <label className="flex items-center gap-3 min-h-[44px] cursor-pointer"><input type="checkbox" checked={mayPublish} onChange={(e) => setMayPublish(e.target.checked)} className="dx-check" />Show this to other guests with my first name</label>
      {error && <p role="alert" className="dx-field-error">{error}</p>}
      <button type="submit" disabled={busy} className="dx-btn-primary w-full">{busy ? 'Sending…' : 'Send feedback'}</button>
    </form>
  );
};

export default ReviewCard;
