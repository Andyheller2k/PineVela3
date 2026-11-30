import { anySignal, timeoutSignal } from '../lib/abortSignals';
import { createContext,ReactNode,useCallback,useContext,useEffect,useMemo,useRef,useState } from 'react';
import { AccountRefreshGate } from '../lib/accountRefresh';
import { AccountUpdateError, loadAccountUpdates, type AccountNotices } from '../lib/accountUpdates';
import { safeJson } from '../lib/api';
import { queryClient } from '../lib/queryClient';
import { currentSessionGeneration, sessionFetch as fetch } from '../lib/session';
import NotificationViewportTracker from '../components/NotificationViewportTracker';
import { useAuth } from './AuthContext';
import { usePlatformSettings } from './PlatformSettingsContext';
import { NotificationDeduplicatorService } from '../lib/notificationDeduplication';

import { AlertTriangle,Bell,CheckCircle2,X } from 'lucide-react';
import { AnimatePresence,motion } from 'motion/react';

export interface NotificationItem {
  id: string;
  marketChat?: boolean;
  adminMessage?: boolean;
  ownAction?: boolean;
  messageId?: string;
  buyerId?: string;
  sellerStoreId?: string;
  orderId?: string;
  productId?: string;
  scope?: string;
  category?: string;
  link?: string;
  module?: string;
  marketRatingId?: string;
  title: string;
  message: string;
  type?: 'success' | 'warning' | 'info' | 'error' | string;
  date?: string;
  read?: boolean;
  studentId?: string;
  userId?: string;
  userEmail?: string;
  recipientEmail?: string;
}

export interface ToastItem {
  id: string;
  title: string;
  message?: string;
  type: 'success' | 'warning' | 'info' | 'error';
  timestamp: number;
}

export interface RegisteredAccountsState {
  managerAccount: any | null;
  residentAccount: any | null;
  merchantAccount?: any | null;
}

interface NotificationContextType {
  notifications: NotificationItem[];
  accountNotices: AccountNotices;
  unreadCount: number;
  registeredAccounts: RegisteredAccountsState;
  toasts: ToastItem[];
  pushToast: (title: string, message?: string, type?: 'success' | 'warning' | 'info' | 'error') => void;
  dismissToast: (id: string) => void;
  markAsRead: (id: string) => Promise<void>;
  markAllAsRead: () => Promise<void>;
  refreshNotifications: () => Promise<void>;
}

export const notificationServiceSingleton = NotificationDeduplicatorService.getInstance();

const NotificationContext = createContext<NotificationContextType | undefined>(undefined);

export function NotificationProvider({ children, inboxEnabled }: { children: ReactNode; inboxEnabled: boolean }) {
  const { user } = useAuth();
  const { settings } = usePlatformSettings();
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [accountNotices, setAccountNotices] = useState<AccountNotices>({});
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [registeredAccounts, setRegisteredAccounts] = useState<RegisteredAccountsState>({
    managerAccount: null,
    residentAccount: null,
  });

  const isFirstLoadRef = useRef<boolean>(true);

  // Check if current user session is strictly the Primary Account (not manager, staff, student/resident, or sub-account)
  const userRole = (user?.role || '').toLowerCase().trim();
  const accountId = user?.id;
  const session = currentSessionGeneration();
  const enabled = userRole === 'admin' || !settings?.maintenanceMode;
  const notificationAccountKey = JSON.stringify([userRole, accountId || '']);
  const viewKey = JSON.stringify([notificationAccountKey, session, enabled, inboxEnabled]);
  const activeAccountRef = useRef(viewKey);
  activeAccountRef.current = viewKey;
  const generationRef = useRef(0);
  const refreshGate = useRef(new AccountRefreshGate());
  const retry = useRef({ failures: 0, after: 0 });
  const confirmedReads = useRef(new Set<string>());
  const pendingReads = useRef(new Map<string, Promise<void>>());
  const [stateAccountKey, setStateAccountKey] = useState(viewKey);
  const isPrimaryAccount = Boolean(
    user && (userRole === 'user' || userRole === '')
  );

  const dismissToast = useCallback((id: string) => {
    setToasts(prev => prev.filter(t => t.id !== id));
  }, []);

  const pushToast = useCallback((title: string, message?: string, type: 'success' | 'warning' | 'info' | 'error' = 'info') => {
    const toastId = `toast-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`;
    const newToast: ToastItem = { id: toastId, title, message, type, timestamp: Date.now() };

    setToasts(prev => {
      // Prevent duplicate toasts with same title within 3 seconds
      const existsRecent = prev.some(t => t.title === title && Date.now() - t.timestamp < 3000);
      if (existsRecent) return prev;
      return [newToast, ...prev].slice(0, 5); // Keep max 5 toasts
    });

    // Auto-dismiss after 4.5s
    setTimeout(() => {
      dismissToast(toastId);
    }, 4500);
  }, [dismissToast]);

  const refreshNotifications = useCallback(async () => {
    if (!accountId || !enabled || (!inboxEnabled && userRole === 'admin') || document.hidden || !navigator.onLine) return;
    const generation = generationRef.current;
    if (activeAccountRef.current !== viewKey || currentSessionGeneration() !== session || Date.now() < retry.current.after) return;
    return refreshGate.current.run(viewKey, generation, async signal => {
      const isCurrentAccount = () => !signal.aborted && activeAccountRef.current === viewKey &&
        generationRef.current === generation && currentSessionGeneration() === session;

      // Registered portals belong to the primary view. They must not delay the inbox.
      const registered = (async () => {
        if (!isPrimaryAccount || !inboxEnabled || !isCurrentAccount()) return;
        try {
          const regData = (await queryClient.fetchQuery({
              queryKey: ['userData', 'registration', accountId],
              staleTime: 30000,
              queryFn: async ({ signal: querySignal }) => {
                const response = await fetch('/api/users/my-registered-accounts', {
                  signal: anySignal([querySignal, timeoutSignal(30000)]),
                  headers: { 'X-PineVela-Profile-Context': accountId },
                });
                const data = await safeJson(response);
                if (!response.ok || !data || Array.isArray(data) || !('managerAccount' in data))
                  throw new Error('Could not check registered accounts.');
                return data;
              },
            }));
          if (regData) {
            if (!isCurrentAccount()) return;
            const mgrAccount = regData.managerAccount || null;
            const mktAccount = regData.merchantAccount || null;

            setRegisteredAccounts(prev => {
              if (
                JSON.stringify(prev.managerAccount) === JSON.stringify(mgrAccount) &&
                JSON.stringify(prev.residentAccount) === JSON.stringify(regData.residentAccount || null) &&
                JSON.stringify(prev.merchantAccount) === JSON.stringify(mktAccount)
              ) {
                return prev;
              }
              return {
                managerAccount: mgrAccount,
                residentAccount: regData.residentAccount || null,
                merchantAccount: mktAccount,
              };
            });
          }
        } catch (e) {
          if (!signal.aborted) console.warn("NotificationService: Error fetching registered accounts:", e);
        }
      })();

      let loaded = false;
      try {
        if (!isCurrentAccount()) return;
        const { notifications: notifs, adminMessages, accountAccess, maintenance, retryAfterMs } = await loadAccountUpdates(
          accountId, userRole === 'admin', inboxEnabled, anySignal([signal, timeoutSignal(30000)]),
        );
        if (!isCurrentAccount()) return;
        retry.current = { failures: 0, after: retryAfterMs ? Date.now() + retryAfterMs : 0 };
        setAccountNotices(prev => ({
          adminMessages: adminMessages ?? prev.adminMessages,
          accountAccess: accountAccess === undefined ? prev.accountAccess : accountAccess,
          maintenance: maintenance === undefined ? prev.maintenance : maintenance,
        }));
        if (Array.isArray(notifs)) {
          // Deduplicate notifications list
          const uniqueNotifs: NotificationItem[] = [];
          const readIds: string[] = [];
          const seenMap = new Set<string>();

          for (const rawNotif of notifs) {
            // Server read state is authoritative and specific to the current account.
            const isRead = Boolean(rawNotif.read || confirmedReads.current.has(rawNotif.id));
            const notif: NotificationItem = { ...rawNotif, read: isRead };
            if (isRead && rawNotif.id) {
              readIds.push(rawNotif.id);
            }

            const key = `id_${notif.id}_key_${(notif.title || '').toLowerCase()}_${(notif.message || '').toLowerCase()}`;
            if (!seenMap.has(key)) {
              seenMap.add(key);
              uniqueNotifs.push(notif);

              const allowToast = isPrimaryAccount || (userRole === 'admin' && !notif.ownAction);
              if (!notif.adminMessage && notif.category !== 'system_announcement'
                && notificationServiceSingleton.shouldFireNotification(notif, allowToast, notificationAccountKey)
                && !isFirstLoadRef.current) {
                pushToast(notif.title, notif.message, notif.type === 'success' ? 'success' : notif.type === 'warning' ? 'warning' : 'info');
              }
            }
          }

          notificationServiceSingleton.markNotificationsRead(readIds, notificationAccountKey);
          setNotifications(prev => {
            const next = uniqueNotifs.map(n => confirmedReads.current.has(n.id) ? { ...n, read: true } : n);
            if (JSON.stringify(prev) === JSON.stringify(next)) {
              return prev;
            }
            return next;
          });
          loaded = true;
        }
      } catch (e) {
        if (isCurrentAccount()) {
          const failures = Math.min(retry.current.failures + 1, 4);
          const delay = Math.min(60000, 5000 * 2 ** failures);
          const retryAfter = e instanceof AccountUpdateError ? e.retryAfterMs : 0;
          retry.current = { failures, after: Date.now() + Math.max(delay, retryAfter) + 2500 * Math.random() };
        }
      } finally {
        if (loaded && isCurrentAccount() && isFirstLoadRef.current) {
          isFirstLoadRef.current = false;
        }
      }
      await registered;
    });
  }, [accountId, enabled, inboxEnabled, isPrimaryAccount, notificationAccountKey, pushToast, session, userRole, viewKey]);

  const markAsRead = useCallback((id: string): Promise<void> => {
    if (!accountId || !id || !inboxEnabled || !enabled || activeAccountRef.current !== viewKey ||
        currentSessionGeneration() !== session || confirmedReads.current.has(id)) return Promise.resolve();
    const generation = generationRef.current;
    const key = JSON.stringify([viewKey, generation, id]);
    const existing = pendingReads.current.get(key);
    if (existing) return existing;
    const request = (async () => {
      try {
        // Read acknowledgements update only this inbox; they must not refetch every dashboard query.
        const response = await fetch(`/api/notifications/${encodeURIComponent(id)}/read`, {
          method: 'PUT', headers: { 'X-PineVela-Profile-Context': accountId }, signal: timeoutSignal(15000),
        });
        if (!response.ok || (await safeJson(response))?.success !== true) throw new Error('Read acknowledgement failed.');
        if (activeAccountRef.current !== viewKey || generationRef.current !== generation || currentSessionGeneration() !== session) return;
        confirmedReads.current.add(id);
        notificationServiceSingleton.markNotificationRead(id, notificationAccountKey);
        setNotifications(prev => prev.map(n => n.id === id ? { ...n, read: true } : n));
      } catch (e) { console.warn('Failed to mark notification as read:', e); }
      finally { pendingReads.current.delete(key); }
    })();
    pendingReads.current.set(key, request);
    return request;
  }, [accountId, enabled, inboxEnabled, notificationAccountKey, session, viewKey]);

  const markAllAsRead = useCallback(async () => {
    const generation = generationRef.current;
    const ids = new Set(notifications.map(n => n.id));
    if (!accountId || !inboxEnabled || !enabled || activeAccountRef.current !== viewKey || currentSessionGeneration() !== session) return;
    try {
      const response = await fetch('/api/notifications/read-all', { method: 'PUT',
        headers: { 'X-PineVela-Profile-Context': accountId }, signal: timeoutSignal(15000) });
      if (!response.ok || (await safeJson(response))?.success !== true) throw new Error('Read acknowledgements failed.');
      if (activeAccountRef.current !== viewKey || generationRef.current !== generation || currentSessionGeneration() !== session) return;
      ids.forEach(id => {
        confirmedReads.current.add(id);
      });
      notificationServiceSingleton.markNotificationsRead(ids, notificationAccountKey);
      setNotifications(prev => prev.map(n => ids.has(n.id) ? { ...n, read: true } : n));
    } catch (e) {
      console.warn("Failed to mark all notifications as read:", e);
    }
  }, [accountId, enabled, inboxEnabled, notificationAccountKey, notifications, session, viewKey]);

  // Live events share the same request as the foreground fallback.
  useEffect(() => {
    generationRef.current += 1;
    confirmedReads.current.clear();
    pendingReads.current.clear();
    retry.current = { failures: 0, after: 0 };
    setStateAccountKey(viewKey);
    setNotifications([]);
    setAccountNotices({});
    setToasts([]);
    setRegisteredAccounts({ managerAccount: null, residentAccount: null, merchantAccount: null });
    isFirstLoadRef.current = true;
    if (!accountId || !enabled || (!inboxEnabled && userRole === 'admin')) return;

    let interval: ReturnType<typeof setInterval> | undefined;
    let liveTimer: ReturnType<typeof setTimeout> | undefined;
    const fallbackDelay = 25000 + 10000 * Math.random();
    const foreground = () => !document.hidden && navigator.onLine;
    const stopPolling = () => {
      clearInterval(interval); interval = undefined;
      clearTimeout(liveTimer); liveTimer = undefined;
      refreshGate.current.cancel();
    };
    const startPolling = () => {
      if (interval === undefined) interval = setInterval(() => { void refreshNotifications(); }, fallbackDelay);
    };

    const handleForeground = () => {
      if (!foreground()) stopPolling();
      else { startPolling(); void refreshNotifications(); }
    };
    const handleDataChange = () => {
      if (!foreground() || liveTimer !== undefined) return;
      liveTimer = setTimeout(() => {
        liveTimer = undefined;
        // A request started before an administrator decision may have read an older inbox.
        if (userRole === 'admin') refreshGate.current.cancel();
        void refreshNotifications();
      }, 250 + Math.random() * 250);
    };

    handleForeground();
    window.addEventListener('focus', handleForeground);
    window.addEventListener('online', handleForeground);
    window.addEventListener('offline', handleForeground);
    window.addEventListener('pinevela-data-change', handleDataChange);
    window.addEventListener('pinevela-notifications-change', handleDataChange);
    document.addEventListener('visibilitychange', handleForeground);

    return () => {
      generationRef.current += 1;
      stopPolling();
      window.removeEventListener('focus', handleForeground);
      window.removeEventListener('online', handleForeground);
      window.removeEventListener('offline', handleForeground);
      window.removeEventListener('pinevela-data-change', handleDataChange);
      window.removeEventListener('pinevela-notifications-change', handleDataChange);
      document.removeEventListener('visibilitychange', handleForeground);
    };
  }, [accountId, enabled, inboxEnabled, refreshNotifications, userRole, viewKey]);

  const isCurrentView = stateAccountKey === viewKey;
  const currentNotifications = inboxEnabled && isCurrentView ? notifications : [];
  const currentNotices = isCurrentView ? accountNotices : {};
  const currentToasts = isCurrentView ? toasts : [];
  const currentRegisteredAccounts = isCurrentView ? registeredAccounts : { managerAccount: null, residentAccount: null, merchantAccount: null };
  const unreadCount = currentNotifications.filter(n => !n.read).length;

  const providerValue = useMemo(() => ({
    notifications: currentNotifications,
    accountNotices: currentNotices,
    unreadCount,
    registeredAccounts: currentRegisteredAccounts,
    toasts: currentToasts,
    pushToast,
    dismissToast,
    markAsRead,
    markAllAsRead,
    refreshNotifications,
  }), [currentNotifications, currentNotices, unreadCount, currentRegisteredAccounts, currentToasts, pushToast, dismissToast, markAsRead, markAllAsRead, refreshNotifications]);

  return (
    <NotificationContext.Provider value={providerValue}>
      {children}
      <NotificationViewportTracker scopeKey={viewKey} notifications={currentNotifications} onViewed={markAsRead} />
      <NotificationToastContainer toasts={currentToasts} dismissToast={dismissToast} />
    </NotificationContext.Provider>
  );
}

export function useNotifications() {
  const context = useContext(NotificationContext);
  if (!context) {
    throw new Error('useNotifications must be used within a NotificationProvider');
  }
  return context;
}

// Global Toast UI Container
function NotificationToastContainer({ toasts, dismissToast }: { toasts: ToastItem[]; dismissToast: (id: string) => void }) {
  return (
    <div className="fixed bottom-5 right-5 z-[9999] flex flex-col gap-2.5 max-w-sm w-full pointer-events-none px-4 sm:px-0">
      <AnimatePresence>
        {toasts.map(toast => (
          <motion.div
            key={toast.id}
            initial={{ opacity: 0, y: 20, scale: 0.95 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 10, scale: 0.95 }}
            transition={{ duration: 0.2 }}
            className={`pointer-events-auto p-4 rounded-2xl shadow-2xl border backdrop-blur-xl flex items-start gap-3 text-xs ${
              toast.type === 'success'
                ? 'bg-emerald-950/90 border-emerald-500/40 text-emerald-50 shadow-emerald-950/40'
                : toast.type === 'warning'
                ? 'bg-amber-950/90 border-amber-500/40 text-amber-50 shadow-amber-950/40'
                : toast.type === 'error'
                ? 'bg-rose-950/90 border-rose-500/40 text-rose-50 shadow-rose-950/40'
                : 'bg-slate-900/90 border-slate-700/60 text-slate-100 shadow-slate-950/40'
            }`}
          >
            <div className="shrink-0 mt-0.5">
              {toast.type === 'success' && <CheckCircle2 className="w-5 h-5 text-emerald-400" />}
              {toast.type === 'warning' && <AlertTriangle className="w-5 h-5 text-amber-400" />}
              {toast.type === 'error' && <AlertTriangle className="w-5 h-5 text-rose-400" />}
              {toast.type === 'info' && <Bell className="w-5 h-5 text-blue-400" />}
            </div>

            <div className="flex-1 space-y-0.5">
              <h5 className="font-extrabold text-xs tracking-tight">{toast.title}</h5>
              {toast.message && (
                <p className="opacity-90 leading-relaxed font-medium">{toast.message}</p>
              )}
            </div>

            <button
              onClick={() => dismissToast(toast.id)}
              className="shrink-0 p-1 hover:bg-white/10 rounded-lg transition-colors cursor-pointer text-white/70 hover:text-white"
            >
              <X className="w-4 h-4" />
            </button>
          </motion.div>
        ))}
      </AnimatePresence>
    </div>
  );
}
