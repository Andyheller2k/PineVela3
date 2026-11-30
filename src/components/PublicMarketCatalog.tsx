import { publicLoginPath } from '../lib/publicContinuation';
import { lazy, Suspense, useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowRight, ShoppingBag, Store, X, LockKeyhole, MapPin } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { CATALOG_PREVIEW_SIZE } from '../../catalogFilters';
import { usePublicMarket } from '../hooks/usePublicCatalog';
import MarketItemCard, { type MarketProductItem } from './MarketItemCard';
import MarketplaceFilters, { type MarketSort } from './MarketplaceFilters';
import DashboardOverlay from './DashboardOverlay';
import PublicCatalogRail from './PublicCatalogRail';
import CatalogLoadMore from './CatalogLoadMore';
import '../nearbyShortcut.css';
import { listingPage, storePage } from '../lib/marketPages';
import { optimizeImageDisplayUrl } from '../lib/imageOptimizer';

const NearbyServicesMap = lazy(() => import('./NearbyServicesMap'));

export default function PublicMarketCatalog({ preview = false, searchQuery, storeId, hideHeading = false, onInspect }: { preview?: boolean; searchQuery?: string; storeId?: string; hideHeading?: boolean; onInspect?: (product: MarketProductItem) => void }) {
  const Heading = preview ? 'h2' : 'h1';
  const navigate = useNavigate();
  const [params]=useSearchParams();
  const { user } = useAuth();
  const [catalogSearch, setCatalogSearch] = useState(searchQuery || '');
  useEffect(() => { if (searchQuery !== undefined) setCatalogSearch(searchQuery); }, [searchQuery]);
  const [catalogCategory, setCatalogCategory] = useState('All');
  const [minPriceFilter, setMinPriceFilter] = useState(0);
  const [maxPriceFilter, setMaxPriceFilter] = useState(5000);
  const [priceSortOption, setPriceSortOption] = useState<MarketSort>('featured');
  const [showPriceFilterPanel, setShowPriceFilterPanel] = useState(false);
  const [showNearby, setShowNearby] = useState(false);
  const [authPrompt, setAuthPrompt] = useState<'favourite' | null>(null);
  const { query, items } = usePublicMarket({ search: catalogSearch, category: catalogCategory, min: minPriceFilter, max: maxPriceFilter,
    sort: priceSortOption, size: preview ? CATALOG_PREVIEW_SIZE : undefined, storeId });
  const [wishlist, setWishlist] = useState<string[]>([]);
  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(`pv_wishlist_${user?.id || 'guest'}`) || '[]');
      setWishlist(user?.role === 'user' && Array.isArray(saved) ? saved.filter(id => typeof id === 'string') : []);
    } catch { setWishlist([]); }
  }, [user?.id, user?.role]);
  const shown = preview ? items.slice(0, CATALOG_PREVIEW_SIZE) : items;
  const filtered = Boolean(catalogSearch.trim()) || catalogCategory !== 'All' || minPriceFilter > 0 || maxPriceFilter < 5000;
  const inspect = (product: MarketProductItem) => { setShowNearby(false); if (onInspect) onInspect(product); else navigate(listingPage(product.id, user?.role === 'user')); };
  const requested=params.get('listing');
  useEffect(()=>{
    if (!preview && requested) navigate(listingPage(requested, user?.role === 'user'), { replace: true });
  }, [requested, preview, navigate, user?.role]);
  const requestFavourite = (id: string) => {
    if (user?.role === 'user') {
      const next = wishlist.includes(id) ? wishlist.filter(item => item !== id) : [...wishlist, id];
      setWishlist(next);
      try { localStorage.setItem(`pv_wishlist_${user.id}`, JSON.stringify(next)); } catch { /* Keep this visit usable when browser storage is unavailable. */ }
      return;
    }
    setAuthPrompt('favourite');
  };
  const cards = shown.map(product => preview ? (
    <Link key={product.id} data-listing-id={product.id} className="public-market-preview-card"
      to={listingPage(product.id, user?.role === 'user')}>
      <img src={optimizeImageDisplayUrl(product.imageUrl)} alt="" loading="lazy" decoding="async" fetchPriority="low" referrerPolicy="no-referrer" />
      <div className="public-market-preview-copy">
        <h3>{product.title}</h3>
        <p>{product.storeName}</p>
      </div>
    </Link>
  ) : <MarketItemCard key={product.id} product={product} isFavorite={wishlist.includes(product.id)}
    onToggleFavorite={requestFavourite} onInspect={inspect} />);

  return <div className="space-y-6" data-public-market={preview ? 'preview' : 'catalog'}>
    {!hideHeading && <div className="public-catalog-heading flex flex-wrap items-center justify-between gap-4 border-b border-slate-100 pb-3">
      <div>
        <Heading tabIndex={preview ? -1 : undefined} className={`${preview ? 'text-3xl' : 'text-lg'} font-black text-slate-900 flex items-center gap-2`}><ShoppingBag className="w-5 h-5 text-blue-700" />PineMarket</Heading>
        <p className="text-xs text-slate-500 font-semibold mt-1">Discover items and services from campus sellers.</p>
      </div>
      <div className="flex flex-wrap gap-2"><button type="button" onClick={() => { setShowNearby(true); }} className="market-nearby-shortcut" aria-label="Find shops and services nearby" title="Nearby shops and services"><MapPin size={19} aria-hidden="true" /></button>{preview && <button type="button" data-public-explore onClick={() => navigate('/pinemarket')} className="px-5 py-2.5 bg-blue-600 hover:bg-blue-700 text-white text-xs font-black rounded-xl flex items-center gap-2">Explore Market <ArrowRight size={16} /></button>}</div>
    </div>}
    {showNearby && <Suspense fallback={<DashboardOverlay aria-label="Services near you" onClose={() => setShowNearby(false)} className="fixed inset-0 flex items-center justify-center bg-slate-950/60 p-4">
      <div className="space-y-4 rounded-2xl bg-white p-6 text-slate-900"><p role="status">Loading services map…</p><button type="button" onClick={() => setShowNearby(false)} className="rounded-xl bg-blue-600 px-4 py-2 text-sm font-semibold text-white">Close services map</button></div>
    </DashboardOverlay>}><NearbyServicesMap onViewStore={id => navigate(storePage(id, user?.role === 'user'))} onClose={() => { setShowNearby(false); }} onInspect={inspect} /></Suspense>}
    {!preview && <MarketplaceFilters catalogSearch={catalogSearch} setCatalogSearch={setCatalogSearch}
      catalogCategory={catalogCategory} setCatalogCategory={setCatalogCategory}
      minPriceFilter={minPriceFilter} setMinPriceFilter={setMinPriceFilter}
      maxPriceFilter={maxPriceFilter} setMaxPriceFilter={setMaxPriceFilter}
      priceSortOption={priceSortOption} setPriceSortOption={setPriceSortOption}
      showPriceFilterPanel={showPriceFilterPanel} setShowPriceFilterPanel={setShowPriceFilterPanel}
      itemCount={items.length} hasMore={query.hasNextPage} />}
    {query.isPending ? <p role="status" className="p-8 text-center text-sm font-semibold text-slate-500">Loading PineMarket…</p>
      : query.isError && !query.data ? <div role="alert" className="rounded-2xl border border-rose-200 bg-rose-50 p-6 text-center text-sm text-rose-800"><p>PineMarket could not load. Please try again.</p><button type="button" onClick={() => void query.refetch()} className="mt-3 rounded-xl bg-blue-600 px-4 py-2 text-white font-bold">Try again</button></div>
      : !shown.length ? <div className={`p-8 text-center space-y-2 ${preview ? "bg-transparent" : "bg-slate-50/60 rounded-2xl border border-dashed border-slate-200"}`}><Store className="w-8 h-8 text-slate-300 mx-auto" /><p className="text-sm font-bold text-slate-700">{filtered ? 'No items match your criteria' : 'No listings available yet'}</p><p className="text-xs text-slate-500">{filtered ? 'Try another category or refine your search.' : 'Check back for items and services from campus sellers.'}</p></div>
      : preview ? <PublicCatalogRail label="PineMarket" orbit compact>{cards}</PublicCatalogRail>
      : <div className="market-catalog-grid pb-2">{cards}</div>}
    {!preview && <CatalogLoadMore label="Load more items" query={query} />}
    {authPrompt && <DashboardOverlay layer={200} aria-label="Sign in to PineMarket" onClose={() => setAuthPrompt(null)} className="fixed inset-0 bg-slate-950/70 backdrop-blur-xl flex items-center justify-center p-4">
      <section className="relative w-full max-w-sm rounded-3xl bg-white border border-blue-200 p-7 shadow-2xl text-center space-y-5">
        <button type="button" aria-label="Close sign-in prompt" onClick={() => setAuthPrompt(null)} className="absolute right-3 top-3 p-2 text-slate-500"><X size={18} /></button>
        <div className="mx-auto w-14 h-14 rounded-2xl bg-blue-100 text-blue-600 flex items-center justify-center"><LockKeyhole size={26} /></div>
        <h3 className="text-xl font-black text-slate-900">Log in or sign up to save favourites</h3>
        <p className="text-sm text-slate-500">Continue with your PineVela account.</p>
        <div className="grid grid-cols-2 gap-3"><button type="button" onClick={() => navigate(publicLoginPath(undefined, 'login'))} className="rounded-xl bg-blue-600 px-4 py-3 text-sm font-bold text-white">Log In</button><button type="button" onClick={() => navigate(publicLoginPath(undefined, 'register'))} className="rounded-xl border border-blue-300 bg-blue-50 px-4 py-3 text-sm font-bold text-blue-800">Sign Up</button></div>
      </section>
    </DashboardOverlay>}
  </div>;
}
