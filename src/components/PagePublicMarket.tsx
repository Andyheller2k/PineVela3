import { useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import PublicHeader from './PublicHeader';
import PublicMarketCatalog from './PublicMarketCatalog';
import LogoutConfirmationModal from './LogoutConfirmationModal';

export default function PagePublicMarket() {
  const navigate = useNavigate();
  const { logout } = useAuth();
  const [params] = useSearchParams();
  const [searchQuery, setSearchQuery] = useState(params.get('search') || '');
  const [showLogoutConfirm, setShowLogoutConfirm] = useState(false);
  return <div className="public-catalog-page page-canvas h-dvh flex flex-col overflow-hidden font-sans">
    <PublicHeader searchQuery={searchQuery} setSearchQuery={setSearchQuery} onHome={() => navigate('/')}
      onSearch={() => navigate(`/?search=${encodeURIComponent(searchQuery)}`)}
      onCompanySection={section => navigate(`/?section=${section}`)} setShowLogoutConfirm={setShowLogoutConfirm} />
    <main className="public-market-content hide-scrollbar w-full max-w-7xl mx-auto flex-1 min-h-0 overflow-y-auto px-6 md:px-12 pt-8 pb-16" style={{ marginTop: 'var(--pv-public-header-height, 100px)' }}>
      <PublicMarketCatalog searchQuery={params.get('search') || ''} />
    </main>
    <LogoutConfirmationModal isOpen={showLogoutConfirm} onClose={() => setShowLogoutConfirm(false)} onConfirm={async () => { if (await logout()) setShowLogoutConfirm(false); }} />
  </div>;
}
