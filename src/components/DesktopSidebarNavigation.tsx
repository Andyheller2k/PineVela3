import { useId, useLayoutEffect, useRef, type ReactNode } from 'react';
import { LockKeyhole, LogOut, PanelLeftClose, PanelLeftOpen } from 'lucide-react';
import { motion, useReducedMotion } from 'motion/react';
import type { MobileDestination } from './MobileNavigation';
import HelpLink from './HelpLink';
import PineLogo from './PineLogo';
import '../desktopSidebar.css';

type SidebarDestination = MobileDestination & { description?: string };

export default function DesktopSidebarNavigation({
  id, label, heading, compact, items, activeTab, onSelect, onLayoutChange, onSignOut, onHome, profile,
}: {
  id: string;
  label: string;
  heading: string;
  compact: boolean;
  items: readonly SidebarDestination[];
  activeTab: string;
  onSelect: (id: string) => void;
  onLayoutChange: (compact: boolean) => void;
  onSignOut: () => void;
  onHome?: () => void;
  profile?: ReactNode;
}) {
  const selectionId = useId();
  const reducedMotion = useReducedMotion();
  const destinations = useRef<HTMLElement>(null);
  const ToggleIcon = compact ? PanelLeftOpen : PanelLeftClose;
  const toggleLabel = compact ? 'Expand sidebar' : 'Minimize sidebar';
  const brand = <PineLogo size={30} hideText={compact} />;

  useLayoutEffect(() => {
    const list = destinations.current;
    const selected = list?.querySelector('[aria-current="page"]');
    if (!list || !selected || !list.clientHeight || list.scrollHeight <= list.clientHeight) return;
    const { top, bottom } = selected.getBoundingClientRect();
    const visible = list.getBoundingClientRect();
    if (top < visible.top) list.scrollTop += top - visible.top;
    else if (bottom > visible.bottom) list.scrollTop += bottom - visible.bottom;
  }, [activeTab, compact]);

  return (
    <aside id={id} data-portal-navigation="sidebar" data-sidebar-collapsed={compact} aria-label={label}
      className={`pv-desktop-sidebar ${compact ? 'pv-compact-sidebar' : 'pv-expanded-sidebar'} hidden lg:flex`}>
      <div className="pv-sidebar-heading">
        {onHome ? <button type="button" className="pv-sidebar-home" aria-label="Go to home" onClick={onHome}>{brand}</button> : brand}
        <button type="button" data-sidebar-toggle aria-controls={id} aria-expanded={!compact} aria-label={toggleLabel} title={toggleLabel}
          onClick={() => onLayoutChange(!compact)}>
          <ToggleIcon size={20} aria-hidden="true" />
        </button>
      </div>

      {!compact && <div className="pv-sidebar-context">
        <p>{heading}</p>
        {profile && <div className="pv-sidebar-profile">{profile}</div>}
      </div>}

      <nav ref={destinations} aria-label={`${label} destinations`} className="pv-sidebar-list">
        {items.map(item => {
          const selected = item.id === activeTab;
          const updates = Boolean(item.hasUpdates || item.isRed || item.isBeamingRed);
          const count = item.badge && item.badge > 0 ? item.badge : 0;
          const accessibleLabel = `${item.label}${item.locked ? ' (locked)' : count ? ` (${count})` : updates ? ' (updates available)' : ''}`;
          return (
            <button key={item.id} type="button" data-navigation-id={item.id}
              data-user-navigation={id === 'user-dashboard-sidebar' && !compact ? '' : undefined}
              aria-label={accessibleLabel} aria-description={item.description} title={compact ? accessibleLabel : item.label}
              aria-current={selected ? 'page' : undefined} disabled={item.locked}
              className="pv-sidebar-destination" onClick={() => onSelect(item.id)}>
              <span className="pv-sidebar-destination-content">
                <span className="pv-sidebar-icon">
                  <item.icon size={22} aria-hidden="true" />
                  {item.locked && <LockKeyhole size={11} className="pv-sidebar-lock" aria-hidden="true" />}
                </span>
                {!compact && <span className="pv-sidebar-label">{item.label}</span>}
                {selected && <motion.span key={compact ? 'compact' : 'expanded'} aria-hidden="true"
                  className="pv-sidebar-underline" layoutId={`sidebar-${selectionId}-${compact}`} initial={false}
                  transition={{ duration: reducedMotion ? 0 : .22, ease: [.22, 1, .36, 1] }} />}
              </span>
              {(!item.locked && (count > 0 || updates)) && <span aria-hidden="true"
                className={count ? 'pv-sidebar-count' : 'pv-sidebar-update'} data-urgent={updates || undefined}>
                {count > 99 ? '99+' : count || null}
              </span>}
            </button>
          );
        })}
      </nav>

      <div className="pv-sidebar-footer">
        <HelpLink compact={compact} />
        <button type="button" aria-label="Sign out" title="Sign out" onClick={onSignOut}>
          <LogOut size={19} aria-hidden="true" />{!compact && <span>Sign out</span>}
        </button>
      </div>
    </aside>
  );
}
