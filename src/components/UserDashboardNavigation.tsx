import type { MobileDestination } from './MobileNavigation';
import { Bell, Home, Key, LogOut, Package, Settings, Store } from 'lucide-react';
import { activateOnKeyboard } from '../lib/keyboardActivation';
import HelpLink from './HelpLink';
import MobileNavigation from './MobileNavigation';
import DesktopSidebarNavigation from './DesktopSidebarNavigation';
import PineLogo, { PineWordmark } from './PineLogo';
import TopNavBadge from './TopNavBadge';
import { renderAvatarGraphic } from './UserAvatarSelector';

export type UserDashboardDestination = MobileDestination & { sub: string };
export function userDashboardDestinations(hasRoom: boolean, roomDescription: string, unreadCount: number): UserDashboardDestination[] {
  return [
    { id: 'home', label: 'Home Tab', sub: 'Marketplace & residences', icon: Home },
    { id: 'digital-market', label: 'Purchases & Tracking', sub: 'Orders, Pickup & Delivery', icon: Package },
    { id: 'login-room', label: hasRoom ? 'Resident Room' : 'Log Into Your Room', sub: hasRoom ? roomDescription : 'Activate Digital Room Key', icon: Key },
    { id: 'notifications', label: 'Notifications Tab', sub: unreadCount ? `${unreadCount} New Alert${unreadCount > 1 ? 's' : ''}` : 'Bulletins & Alerts', icon: Bell },
    { id: 'options', label: 'Options Tab', sub: 'Profile & Settings', icon: Settings },
    { id: 'merchant', label: 'Merchant', sub: 'Your store & registration', icon: Store },
  ];
}

/** Presentation only: the page continues to own account data and navigation. */
export default function UserDashboardNavigation({
  items: navItems, activeTab, onSelect: handleNavClick, isSidebarCompact, onLayoutChange: setIsSidebarCompact,
  profile: currentUser, hostelName, unreadCount: unreadNotificationsCount, badgeFor: tabUnreadCount,
  onSignOut,
}: {
  items: UserDashboardDestination[];
  activeTab: string;
  onSelect: (id: string) => void;
  isSidebarCompact: boolean;
  onLayoutChange: (compact: boolean) => void;
  profile?: { avatar?: string; name?: string };
  hostelName?: string;
  unreadCount: number;
  badgeFor: (id: string) => number;
  onSignOut: () => void;
}) {
  return <>
      {/* MOBILE HEADER (lg:hidden) */}
      <header data-portal-navigation="header" className="user-dashboard-header lg:hidden flex items-center justify-between px-5 py-3 bg-white/90 backdrop-blur-xl border-b border-sky-200/50 sticky top-0 z-40 shadow-xs">
        <div role="button" tabIndex={0} aria-label="Go to home" onKeyDown={activateOnKeyboard} className="user-dashboard-brand flex items-center gap-2 cursor-pointer" onClick={() => handleNavClick('home')}>
          <PineLogo size={28} hideText />
          <div>
            <h1 className="text-xs font-black tracking-tight text-blue-950 leading-tight"><PineWordmark /></h1>
            <p className="text-[10px] text-slate-500 truncate max-w-[160px]">{hostelName || 'PineVela Resident'}</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button type="button" data-navigation-id="notifications" aria-label={`Notifications${unreadNotificationsCount ? ` (${unreadNotificationsCount} unread)` : ''}`}
            aria-current={activeTab === 'notifications' ? 'page' : undefined} title="Notifications"
            onClick={() => handleNavClick('notifications')} className="user-header-alerts relative flex items-center justify-center rounded-xl">
            <Bell className="h-5 w-5" aria-hidden="true" /><TopNavBadge color="blue" count={unreadNotificationsCount} />
          </button>
          <button
            onClick={() => handleNavClick('options')}
            className="flex items-center gap-1.5 p-1 rounded-full hover:bg-slate-100 transition-colors cursor-pointer"
            title="Account Options & Profile"
          >
            {renderAvatarGraphic(currentUser?.avatar, "w-7 h-7 text-[10px]")}
          </button>
          <HelpLink compact className="!px-2" />
          <button
            onClick={() => onSignOut()} 
            className="flex items-center gap-1.5 px-2 py-1.5 text-rose-600 hover:bg-rose-50 rounded-lg text-[10px] font-bold cursor-pointer"
            title="Sign Out"
          >
            <LogOut className="w-4 h-4" />
            <span className="user-header-signout-label">Sign Out</span>
          </button>
        </div>
      </header>

      {/* MOBILE BOTTOM NAV (lg:hidden) */}
      <MobileNavigation className="user-bottom-navigation" animatedSelection label="User navigation" activeTab={activeTab} onSelect={handleNavClick} items={navItems.filter(tab => tab.id !== 'notifications').map(tab => ({ ...tab, badge: tabUnreadCount(tab.id), label: tab.id === 'home' ? 'Home' : tab.id === 'digital-market' ? 'Purchases' : tab.id === 'login-room' ? 'Room' : tab.id === 'merchant' ? 'Merchant' : 'Options' }))} />

      <DesktopSidebarNavigation id="user-dashboard-sidebar" label="User navigation sidebar" heading="User Account"
        compact={isSidebarCompact} activeTab={activeTab} onSelect={handleNavClick}
        onLayoutChange={setIsSidebarCompact} onSignOut={onSignOut} onHome={() => handleNavClick('home')}
        profile={<>
          {renderAvatarGraphic(currentUser?.avatar, 'h-9 w-9 shrink-0 text-xs')}
          <div className="pv-sidebar-account"><span>{currentUser?.name || 'PineVela User'}</span><span>Verified Account</span></div>
          <button type="button" title="Account Options" aria-label="Account Options" onClick={() => handleNavClick('options')}>
            <Settings size={17} aria-hidden="true" />
          </button>
        </>}
        items={navItems.map(tab => ({
          ...tab, description: tab.sub, badge: tabUnreadCount(tab.id), hasUpdates: tabUnreadCount(tab.id) > 0,
        }))}
      />

  </>;
}
