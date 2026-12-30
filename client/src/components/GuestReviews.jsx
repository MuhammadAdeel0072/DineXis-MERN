import { useEffect, useState } from 'react';
import { ChevronRight } from 'lucide-react';
import apiClient from '../services/apiClient';
import { Stars } from './ReviewCard';

/** Feedback that guests and the restaurant agreed to show. Nothing until then. */
const GuestReviews = () => {
  const [reviews, setReviews] = useState([]);
  const [at, setAt] = useState(0);
  useEffect(() => {
    let current = true;
    apiClient.get('/reviews')
      .then(({ data }) => { if (current) setReviews(data.filter((r) => r.comment).slice(0, 6)); })
      .catch((error) => console.error('Reviews could not be loaded', error));
    return () => { current = false; };
  }, []);
  if (!reviews.length) return null;
  const review = reviews[at];
  return (
    <section aria-labelledby="guest-reviews" className="flex-1 min-w-0 bg-peach rounded-[28px] p-5 lg:px-[22px] lg:py-6">
      <div className="flex items-center justify-between gap-3 min-h-[28px]">
        <h2 id="guest-reviews" className="dx-h3">What guests say</h2>
        {reviews.length > 1 && <button type="button" onClick={() => setAt((at + 1) % reviews.length)} aria-label={`Next review, ${at + 1} of ${reviews.length} is shown`} className="dx-touch -my-2 -mr-2 inline-flex items-center justify-center rounded-full hover:bg-card/50"><ChevronRight className="w-5 h-5" aria-hidden="true" /></button>}
      </div>
      <figure key={review._id} aria-live="polite" className="dx-rise mt-3 space-y-3">
        <Stars rating={review.rating} />
        <blockquote className="font-head font-bold text-xl leading-snug dx-break">“{review.comment}”</blockquote>
        <figcaption className="text-sm text-soft">{review.name}, {new Date(review.createdAt).toLocaleDateString('en-GB', { month: 'long', year: 'numeric' })}</figcaption>
        {review.reply && <p className="text-sm text-soft border-l-2 border-rust pl-3 dx-break">{review.reply}</p>}
      </figure>
    </section>
  );
};

export default GuestReviews;
