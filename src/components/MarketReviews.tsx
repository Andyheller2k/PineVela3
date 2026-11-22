import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Star } from 'lucide-react';

type Review = { id: string; rating: number; review?: string; buyerName?: string; studentName?: string; createdAt?: string };
type Reviews = { averageRating: number; ratingCount: number; ratings: Review[] };

/** Public, purchase-verified reviews. Submission remains in the completed-order flow. */
export default function MarketReviews({ listingId, storeId }: { listingId?: string; storeId?: string }) {
  const [visible, setVisible] = useState(10);
  const { data, isPending, isError, refetch } = useQuery<Reviews>({
    queryKey: ['market-reviews', listingId || null, storeId || null],
    queryFn: async ({ signal }) => {
      const params = new URLSearchParams(listingId ? { productId: listingId } : { storeId: storeId! });
      const response = await fetch(`/api/digital-market/ratings?${params}`, { signal });
      if (!response.ok) throw new Error('Reviews could not load.');
      const result = await response.json();
      if (!Array.isArray(result.ratings)) throw new Error('Reviews could not load.');
      return result;
    },
    enabled: Boolean(listingId || storeId), staleTime: 30_000,
  });
  return <section className="market-page-section market-reviews" aria-label={listingId ? 'Customer reviews' : 'Store reviews'}>
    <div className="market-section-heading"><h2>{listingId ? 'Customer reviews' : 'Store reviews'}</h2>
      {!!data?.ratingCount && <span className="market-rating"><Star size={16} fill="currentColor" aria-hidden="true" />{Number(data.averageRating).toFixed(1)} <span>({data.ratingCount})</span></span>}
    </div>
    {isPending ? <p role="status">Loading reviews…</p> : isError ? <div role="alert"><p>Reviews could not load.</p><button type="button" className="market-text-button" onClick={() => void refetch()}>Try again</button></div>
      : !data?.ratings.length ? <p>No reviews yet. Buyers can leave a review after a completed purchase.</p>
      : <><div className="market-review-list">{data.ratings.slice(0, visible).map(review => <article key={review.id}>
        <div className="market-section-heading"><strong>{review.buyerName || review.studentName || 'Verified buyer'}</strong><span className="market-rating" aria-label={`${review.rating} out of 5 stars`}><Star size={14} fill="currentColor" aria-hidden="true" />{review.rating}/5</span></div>
        {review.review && <p className="market-review-copy">{review.review}</p>}
        {review.createdAt && Number.isFinite(Date.parse(review.createdAt)) && <time dateTime={review.createdAt}>{new Date(review.createdAt).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' })}</time>}
      </article>)}</div>{visible < data.ratings.length && <button type="button" className="market-text-button" onClick={() => setVisible(count => count + 10)}>Show more reviews ({data.ratings.length - visible})</button>}</>}
  </section>;
}
