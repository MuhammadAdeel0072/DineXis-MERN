import { useEffect, useState } from 'react';
import apiClient from '../services/apiClient';
import { Stars } from './ReviewCard';

/** Feedback that guests and the restaurant agreed to show. Nothing until then. */
const GuestReviews = () => {
  const [reviews, setReviews] = useState([]);
  useEffect(() => {
    let current = true;
    apiClient.get('/reviews')
      .then(({ data }) => { if (current) setReviews(data.filter((r) => r.comment).slice(0, 6)); })
      .catch((error) => console.error('Reviews could not be loaded', error));
    return () => { current = false; };
  }, []);
  if (!reviews.length) return null;
  return (
    <section aria-labelledby="guest-reviews" className="container mx-auto px-4 sm:px-6 py-12 sm:py-20 max-w-6xl">
      <h2 id="guest-reviews" className="text-3xl sm:text-4xl font-serif font-black text-white mb-8">What guests say</h2>
      <ul className="grid gap-x-12 gap-y-8 md:grid-cols-2">
        {reviews.map((review) => (
          <li key={review._id} className="border-t border-white/10 pt-5 space-y-2">
            <Stars rating={review.rating} />
            <p className="text-white dx-break">{review.comment}</p>
            <p className="text-sm text-muted">{review.name}, {new Date(review.createdAt).toLocaleDateString([], { month: 'long', year: 'numeric' })}</p>
            {review.reply && <p className="text-sm text-muted border-l-2 border-gold pl-4 dx-break">{review.reply}</p>}
          </li>
        ))}
      </ul>
    </section>
  );
};

export default GuestReviews;
