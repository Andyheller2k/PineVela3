import { ArrowLeft, ChevronRight, Heart, MapPin, MessageSquare, Phone, ShieldCheck, Star, Store } from 'lucide-react';
import { isMarketService, marketListingAvailable } from '../../marketListingAvailability';
import { servicePoint } from '../../serviceLocation';
import { usePublicMarket } from '../hooks/usePublicCatalog';
import MarketItemCard, { getServiceActionLabel, type MarketProductItem } from './MarketItemCard';
import MarketImageGallery from './MarketImageGallery';
import MarketPriceOptions from './MarketPriceOptions';
import MarketReviews from './MarketReviews';
import ReportButton from './ReportButton';
import CatalogLoadMore from './CatalogLoadMore';
import '../marketPages.css';

export default function MarketListingDetails({ product, selectedPriceIndex, showOptionPhoto, onPriceChange, onBack, onInspect, onStore, onChat, onBook, wishlist, onToggleFavorite }: {
  product: MarketProductItem & { sellerName?: string; sellerPhone?: string };
  selectedPriceIndex: number;
  showOptionPhoto: boolean;
  onPriceChange: (index: number) => void;
  onBack: () => void; onInspect: (item: MarketProductItem) => void;
  onStore: (id: string) => void; onChat: () => void; onBook: () => void;
  wishlist: readonly string[]; onToggleFavorite: (id: string) => void;
}) {
  const priceOptions = product.priceCategories || [];
  const selectedPrice = priceOptions[selectedPriceIndex];
  const service = isMarketService(product), available = marketListingAvailable(product);
  const { items: related, query } = usePublicMarket({ related: product, size: 12 });
  const phone = product.callLine || product.sellerPhone;
  const location = product.location || product.meetingLocation;
  const schedule = product.isOpen247 ? 'Available 24/7' : [product.workingDays,
    [product.openingTime, product.closingTime].filter(Boolean).join(' – ')].filter(Boolean).join(' · ');
  const pin = servicePoint(product.lat, product.lng);
  const directions = pin ? `https://www.google.com/maps/dir/?api=1&destination=${pin.lat},${pin.lng}` : undefined;
  const favorite = wishlist.includes(product.id);
  return <article data-market-listing-page={product.id} className="market-listing-page">
    <header className="market-page-heading">
      <button type="button" onClick={onBack} className="market-back-button"><ArrowLeft size={20} aria-hidden="true" /><span>Back</span></button>
      <span>{service ? 'PineMarket services' : 'PineMarket'}</span>
      <button type="button" className="market-round-button" aria-label={favorite ? 'Remove from wishlist' : 'Add to wishlist'} aria-pressed={favorite} onClick={() => onToggleFavorite(product.id)}><Heart size={20} fill={favorite ? 'currentColor' : 'none'} /></button>
    </header>
    <div className="market-listing-overview">
      <section className="market-page-section market-listing-media" aria-label="Listing photos">
        <MarketImageGallery title={product.title} imageUrl={product.imageUrl}
          optionImageUrl={showOptionPhoto ? selectedPrice?.imageUrl : undefined}
          optionKey={showOptionPhoto ? selectedPrice?.id || selectedPriceIndex : undefined}
          additionalImages={[...(product.additionalImages || []), ...priceOptions.map(option => option.imageUrl || '')]} />
      </section>
      <div className="market-listing-summary">
        <section className="market-page-section">
          <p className="market-eyebrow">{service ? product.serviceCategory || 'Service' : product.category}</p>
          <h1>{product.title}</h1>
          <div className="market-listing-meta">
            <span className="market-listing-price">GHS {Number(selectedPrice?.price ?? product.price).toLocaleString(undefined, { maximumFractionDigits: 2 })}</span>
            {service && !selectedPrice && <span>Starting rate</span>}
          </div>
          <div className="market-listing-meta">
            <span className="market-rating"><Star size={16} fill="currentColor" aria-hidden="true" />{product.ratingCount ? `${Number(product.storeRating).toFixed(1)} · ${product.ratingCount} store reviews` : 'New store'}</span>
            {product.sellerUniversity && <span>{product.sellerUniversity}</span>}
          </div>
          {!available && <p role="status">{service ? 'This service is currently unavailable.' : 'This item is currently sold out.'}</p>}
          <MarketPriceOptions options={priceOptions} selectedIndex={selectedPriceIndex}
            onSelect={(_option, index) => onPriceChange(index)} />
        </section>
        <section className="market-page-section">
          <h2>{service ? 'Service details' : 'About this item'}</h2>
          <p className="market-description">{product.description || 'No description provided.'}</p>
          {(location || schedule || phone) && <dl className="market-listing-facts">
            {location && <div><dt><MapPin size={16} aria-hidden="true" />Location</dt><dd>{location}{directions && <a href={directions} target="_blank" rel="noopener noreferrer">Get directions</a>}</dd></div>}
            {schedule && <div><dt>Hours</dt><dd>{schedule}</dd></div>}
            {phone && <div><dt><Phone size={16} aria-hidden="true" />Contact</dt><dd><a href={`tel:${phone}`}>{phone}</a></dd></div>}
          </dl>}
          <ReportButton targetType="listing" targetId={product.id} targetName={product.title} />
        </section>
        {product.storeId && <button type="button" className="market-store-link market-page-section" onClick={() => onStore(product.storeId!)}>
          {product.storeLogoUrl ? <img src={product.storeLogoUrl} alt="" loading="lazy" decoding="async" /> : <Store size={28} aria-hidden="true" />}
          <span><strong>{product.storeName}</strong><span>View store · Items, services &amp; reviews</span></span><ChevronRight size={20} aria-hidden="true" />
        </button>}
        <aside className="market-safety-note"><ShieldCheck size={20} aria-hidden="true" /><p>{service ? 'Confirm the service details before booking. Keep your conversation and request on PineVela.' : 'Inspect your item before paying. Share your delivery PIN only after a successful handover.'}</p></aside>
      </div>
    </div>
    <MarketReviews key={product.id} listingId={product.id} />
    <section className="market-related" aria-label={service ? 'Similar services' : 'Similar items'}>
      <div className="market-section-heading"><h2>{service ? 'More services to explore' : 'More to discover'}</h2><span>{related.length} {service ? 'services' : 'items'}</span></div>
      {query.isPending ? <p role="status">Loading similar listings…</p>
        : query.isError && !query.data ? <p role="alert">Similar listings could not load. <button type="button" className="market-text-button" onClick={() => void query.refetch()}>Try again</button></p>
        : related.length ? <><div className="market-catalog-grid">{related.map(item => <MarketItemCard key={item.id} product={item} isFavorite={wishlist.includes(item.id)} onToggleFavorite={onToggleFavorite} onInspect={onInspect} />)}</div>
          <CatalogLoadMore label="Discover more" query={query} /></>
        : <p>More {service ? 'services' : 'items'} will appear here as sellers publish them.</p>}
    </section>
    <footer data-market-detail-actions className="market-listing-actions">
      {product.storeId && <button type="button" className="market-action-icon" onClick={() => onStore(product.storeId!)}><Store size={21} aria-hidden="true" /><span>Store</span></button>}
      <button type="button" className="market-action-icon" onClick={onChat}><MessageSquare size={21} aria-hidden="true" /><span>Chat</span></button>
      <button type="button" className="market-buy-button" disabled={!available} onClick={onBook}>{!available ? service ? 'Unavailable' : 'Sold out' : service ? getServiceActionLabel(product) : 'Buy now'}<ChevronRight size={19} aria-hidden="true" /></button>
    </footer>
  </article>;
}
