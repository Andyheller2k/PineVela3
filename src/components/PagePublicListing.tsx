import { useEffect, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { X } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { listingPage, storePage } from '../lib/marketPages';
import { publicLoginPath } from '../lib/publicContinuation';
import { useListingPrice } from '../hooks/useListingPrice';
import { usePublicListing } from '../hooks/usePublicCatalog';
import PublicHeader from './PublicHeader';
import MarketListingDetails from './MarketListingDetails';
import DashboardOverlay from './DashboardOverlay';
import LogoutConfirmationModal from './LogoutConfirmationModal';

export default function PagePublicListing() {
  const { listingId } = useParams(), navigate = useNavigate();
  const { user, logout } = useAuth();
  const scroll = useRef<HTMLElement>(null);
  const [search, setSearch] = useState(''), [logoutConfirm, setLogoutConfirm] = useState(false);
  const [authPrompt, setAuthPrompt] = useState(false);
  const { data: product, isPending, isError, refetch } = usePublicListing(listingId);
  const price = useListingPrice(product?.priceCategories);
  useEffect(() => { scroll.current?.scrollTo(0, 0); }, [listingId, product?.id]);
  const next = `/user/dashboard?${new URLSearchParams({ marketItem: listingId || '', marketPrice: String(Math.max(0, price.index)) })}`;
  const request = () => {
    if (user?.role === 'user' && product) {
      const path = listingPage(product.id, true);
      navigate(price.explicit ? `${path}?${new URLSearchParams({ price: price.option?.id || String(price.index) })}` : path);
      return;
    }
    setAuthPrompt(true);
  };
  return <div className="public-catalog-page public-market-listing page-canvas h-dvh flex flex-col overflow-hidden font-sans">
    <PublicHeader searchQuery={search} setSearchQuery={setSearch} onHome={() => navigate('/')} onSearch={() => navigate(`/pinemarket?search=${encodeURIComponent(search)}`)} onCompanySection={section => navigate(`/?section=${section}`)} setShowLogoutConfirm={setLogoutConfirm} />
    <main ref={scroll} className="public-market-content hide-scrollbar w-full max-w-7xl mx-auto flex-1 min-h-0 overflow-y-auto px-3 md:px-10 pt-4" style={{ marginTop: 'var(--pv-public-header-height, 100px)' }}>
      {isPending ? <p role="status" className="p-8">Loading listing…</p> : isError ? <section className="market-page-section" role="alert"><p>This listing could not load.</p><button type="button" className="market-text-button" onClick={() => void refetch()}>Try again</button></section>
        : !product ? <section className="market-page-section"><h1>Listing unavailable</h1><p>This listing may have been removed or is no longer published.</p><button type="button" className="market-text-button" onClick={() => navigate('/pinemarket')}>Browse PineMarket</button></section>
        : <MarketListingDetails key={product.id} product={product}
          selectedPriceIndex={price.index} showOptionPhoto={price.explicit} onPriceChange={price.select}
          onBack={() => Number(window.history.state?.idx) > 0 ? navigate(-1) : navigate('/pinemarket')}
          onInspect={item => navigate(listingPage(item.id, user?.role === 'user'))} onStore={id => navigate(storePage(id, user?.role === 'user'))}
          onChat={request} onBook={request} wishlist={[]} onToggleFavorite={request} />}
    </main>
    {authPrompt && <DashboardOverlay aria-label="Sign in to PineMarket" onClose={() => setAuthPrompt(false)} className="fixed inset-0 bg-slate-950/70 backdrop-blur-xl flex items-center justify-center p-4">
      <section className="market-page-section relative w-full max-w-sm space-y-5"><button type="button" aria-label="Close sign-in prompt" onClick={() => setAuthPrompt(false)} className="absolute right-3 top-3 p-2"><X size={18} /></button><h2>Continue with PineVela</h2><p className="text-sm">Sign in to buy, book or message this store.</p>
        <div className="grid grid-cols-2 gap-3"><button type="button" className="pv-primary-action rounded-xl py-3" onClick={() => navigate(publicLoginPath(next, 'login'))}>Sign in</button><button type="button" className="market-back-button" onClick={() => navigate(publicLoginPath(next, 'register'))}>Sign up</button></div>
      </section>
    </DashboardOverlay>}
    <LogoutConfirmationModal isOpen={logoutConfirm} onClose={() => setLogoutConfirm(false)} onConfirm={async () => { if (await logout()) setLogoutConfirm(false); }} />
  </div>;
}
