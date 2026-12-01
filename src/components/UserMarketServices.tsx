import { useEffect, useId, useRef } from 'react';
import { ArrowLeft, ChevronRight, Heart, Search } from 'lucide-react';
import { Link } from 'react-router-dom';
import { CATALOG_PREVIEW_SIZE, CATALOG_SEARCH_LENGTH } from '../../catalogFilters';
import { formatMarketOfferPrice } from '../../marketOffers';
import { usePublicMarket } from '../hooks/usePublicCatalog';
import { optimizeImageDisplayUrl } from '../lib/imageOptimizer';
import { isMarketService } from '../lib/marketCatalog';
import CatalogLoadMore from './CatalogLoadMore';
import ListingPlanBadge from './ListingPlanBadge';
import MarketItemCard, { type MarketProductItem } from './MarketItemCard';
import { MarketRailDots, useMarketRailPagination } from './MarketRailPagination';
import { useCardActivation } from './useCardActivation';

const directoryPath = '/user/dashboard/services';

export function serviceDirectoryUrl(search: string) {
  const term = search.trim().slice(0, CATALOG_SEARCH_LENGTH);
  return term ? `${directoryPath}?${new URLSearchParams({ q: term })}` : directoryPath;
}

type Actions = {
  search: string;
  wishlist: readonly string[];
  onToggleFavorite: (id: string) => void;
  onInspect: (item: MarketProductItem) => void;
};
type Props = Actions & ({ mode: 'shelf'; enabled: boolean; sort: string; min: number; max: number } |
  { mode: 'directory'; onSearch: (value: string) => void; onBack: () => void });

function ServiceShelfCard({ product, isFavorite, onToggleFavorite, onInspect }: Pick<Actions, 'onToggleFavorite' | 'onInspect'> & {
  product: MarketProductItem;
  isFavorite: boolean;
}) {
  const activation = useCardActivation(() => onInspect(product));
  const titleId = useId();
  const details = [product.storeName, product.location || product.meetingLocation].filter(Boolean).join(' · ');
  const favoriteAction = isFavorite ? 'Remove from wishlist' : 'Add to wishlist';

  return <article className="user-service-card market-plan-card" aria-labelledby={titleId} data-listing-id={product.id}
    data-market-kind="service" data-market-plan={product.subscriptionPlan || 'default'}>
    <img src={optimizeImageDisplayUrl(product.imageUrl)} alt="" loading="lazy" decoding="async" fetchPriority="low" referrerPolicy="no-referrer" />
    <div className="user-service-card-badges">
      <span className="user-service-card-price">{formatMarketOfferPrice(product.price, product.currency || 'GHS')}</span>
      <ListingPlanBadge plan={product.subscriptionPlan} />
    </div>
    <div className="user-service-card-copy">
      <h3 id={titleId}>{product.title}</h3>
      {details && <p>{details}</p>}
    </div>
    <button type="button" className="user-service-card-open" aria-label={`View details for ${product.title}`} {...activation} />
    <button type="button" className="user-service-card-favorite market-card-favorite" title={favoriteAction}
      aria-label={isFavorite ? `Remove ${product.title} from wishlist` : `Add ${product.title} to wishlist`}
      aria-pressed={isFavorite} onClick={() => onToggleFavorite(product.id)}>
      <Heart size={18} fill={isFavorite ? 'currentColor' : 'none'} aria-hidden="true" />
    </button>
  </article>;
}

export default function UserMarketServices(props: Props) {
  const { search, wishlist, onToggleFavorite, onInspect } = props;
  const isShelf = props.mode === 'shelf';
  const enabled = props.mode === 'directory' || props.enabled;
  const feed = usePublicMarket({
    search, category: 'Services', available: true, size: CATALOG_PREVIEW_SIZE,
    ...(props.mode === 'shelf' ? { sort: props.sort, min: props.min, max: props.max } : {}),
  }, enabled);
  const services = feed.items.filter(isMarketService);
  const visible = isShelf ? services.slice(0, CATALOG_PREVIEW_SIZE) : services;
  const rail = useMarketRailPagination<HTMLDivElement>(visible.length, enabled && isShelf);
  const titleId = useId();
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (!isShelf) heading.current?.focus({ preventScroll: true });
  }, [isShelf]);
  useEffect(() => {
    if (isShelf) rail.track.current?.scrollTo({ left: 0, behavior: 'instant' });
  }, [isShelf, feed.searchText, rail.track]);

  const cards = visible.map(item => {
    const card = { product: item, isFavorite: wishlist.includes(item.id), onToggleFavorite, onInspect };
    return isShelf
      ? <div key={item.id} className="user-service-slide"><ServiceShelfCard {...card} /></div>
      : <MarketItemCard key={item.id} {...card} unratedLabel="No reviews" />;
  });
  const status = feed.query.isPending ? <p role="status">Loading services…</p>
    : feed.query.isError && !feed.query.data ? <p role="alert">Services could not load.{' '}
      <button type="button" className="market-text-button" onClick={() => void feed.query.refetch()}>Try again</button>
    </p> : !cards.length ? <p role="status">No services match your search.</p> : null;

  if (props.mode === 'directory') return <section className="user-service-directory" aria-labelledby={titleId}>
    <button type="button" className="market-back-button" onClick={props.onBack}><ArrowLeft size={18} aria-hidden="true" /> Back</button>
    <h1 id={titleId} ref={heading} tabIndex={-1} className="user-section-title">Services &amp; products</h1>
    <div className="user-service-search">
      <Search size={18} aria-hidden="true" />
      <input type="search" value={search} maxLength={CATALOG_SEARCH_LENGTH} aria-label="Search services"
        placeholder="Search services or providers…" onChange={event => props.onSearch(event.target.value)} />
    </div>
    {status && <div className="user-service-status">{status}</div>}
    {cards.length > 0 && <div className="market-catalog-grid user-market-item-grid">{cards}</div>}
    <CatalogLoadMore label="Load more services" query={feed.query} />
  </section>;

  return <section id="user-market-services" tabIndex={-1} className="user-service-shelf" aria-labelledby={titleId}>
    <h2 id={titleId} className="user-market-feed-heading">
      <Link to={serviceDirectoryUrl(search)}>
        <span>Services &amp; products</span>
        <span className="user-service-see-all" aria-hidden="true">See all <ChevronRight size={16} /></span>
      </Link>
    </h2>
    {status && <div className="user-service-status">{status}</div>}
    {cards.length > 0 && <div className="user-service-track" ref={rail.track} onScroll={rail.onScroll}>{cards}</div>}
    <MarketRailDots label="Service" count={rail.count} current={rail.current} goToPage={rail.goToPage} />
  </section>;
}
