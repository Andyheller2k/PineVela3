import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { ArrowUpRight } from 'lucide-react';
import { formatMarketOfferPrice, marketOfferLabels, type MarketOffer } from '../../marketOffers';
import { optimizeImageDisplayUrl } from '../lib/imageOptimizer';
import { listingPage } from '../lib/marketPages';
import { MarketRailDots, useMarketRailPagination } from './MarketRailPagination';
import '../marketOffers.css';

export default function MarketOfferCarousel({ enabled }: { enabled: boolean }) {
  const { data } = useQuery({
    queryKey: ['market-offers'], enabled, staleTime: 30_000, retry: false,
    queryFn: async ({ signal }) => {
      const response = await fetch('/api/digital-market/offers', { credentials: 'omit', signal });
      if (!response.ok) throw new Error('Offers are temporarily unavailable.');
      const offers: MarketOffer[] = await response.json();
      if (!Array.isArray(offers)) throw new Error('Invalid market offers.');
      return offers;
    },
  });
  const offers = data?.filter(offer => offer.expiresAt && Date.parse(offer.expiresAt) > Date.now()) ?? [];
  const pagination = useMarketRailPagination<HTMLUListElement>(offers.length, enabled);

  if (!offers.length || !enabled) return null;
  return <section className="market-offer-carousel" aria-labelledby="market-offers-heading">
    <header className="market-offer-heading">
      <h2 id="market-offers-heading">Featured offers</h2>
    </header>
    <ul className="market-offer-track" ref={pagination.track} onScroll={pagination.onScroll}>
      {offers.map((offer, index) => {
        const destination = listingPage(offer.listingId, true) + (offer.optionId ? `?price=${encodeURIComponent(offer.optionId)}` : '');
        const regularCents = Math.round((offer.regularPrice ?? 0) * 100);
        const saving = regularCents ? Math.floor(100 * (regularCents - Math.round(offer.price * 100)) / regularCents) : 0;
        return <li key={offer.id}>
          <Link to={destination} className="market-offer-card">
            <div className="market-offer-copy">
              <div className="market-offer-kicker">
                <span className="market-offer-label">{saving > 0 ? `${saving}% off` : marketOfferLabels[offer.kind]}</span>
                <span className="market-offer-store">{offer.storeName}</span>
              </div>
              <h3>{offer.title}</h3>
              <p>{offer.details}</p>
              <div className="market-offer-price">
                <strong>{formatMarketOfferPrice(offer.price, offer.currency)}</strong>
                {offer.regularPrice !== null && <del>{formatMarketOfferPrice(offer.regularPrice, offer.currency)}</del>}
              </div>
              <span className="market-offer-link">{offer.isService ? 'View service' : 'View item'} <ArrowUpRight size={13} aria-hidden="true" /></span>
            </div>
            <div className="market-offer-image"><img src={optimizeImageDisplayUrl(offer.photoUrl)} alt="" loading={index === 0 ? 'eager' : 'lazy'} decoding="async" /></div>
          </Link>
        </li>;
      })}
    </ul>
    <MarketRailDots label="Offer" count={pagination.count} current={pagination.current} goToPage={pagination.goToPage} />
  </section>;
}
