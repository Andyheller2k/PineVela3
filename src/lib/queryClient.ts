import { QueryClient } from '@tanstack/react-query';
import { RealtimeLifecycle } from './realtimeLifecycle';
import { NATIVE_APP } from '../native/environment';
import { startForegroundRefresh } from '../native/foregroundRefresh';

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 1000 * 5, // 5 seconds
      gcTime: 1000 * 60 * 10, // 10 minutes
      refetchOnWindowFocus: false, // Prevent thrashing on window focus
      refetchOnReconnect: true,
      retry: 1,
    },
  },
});

// Cross-tab broadcast synchronization channel
const syncChannel = typeof window !== 'undefined' && 'BroadcastChannel' in window
  ? new BroadcastChannel('pinevela_query_sync')
  : null;

if (syncChannel) {
  syncChannel.onmessage = (event) => {
    if (event.data?.type === 'invalidate') {
      const keys = event.data.keys;
      if (Array.isArray(keys) && keys.length > 0) {
        keys.forEach((k: any) => {
          queryClient.invalidateQueries({ queryKey: Array.isArray(k) ? k : [k] });
        });
      } else {
        queryClient.invalidateQueries();
      }
    }
  };
}

export function invalidateAllQueries(keys?: (string | string[])[]) {
  if (keys && keys.length > 0) {
    keys.forEach((k) => {
      queryClient.invalidateQueries({ queryKey: Array.isArray(k) ? k : [k] });
    });
  } else {
    queryClient.invalidateQueries();
  }

  // Notify other browser tabs
  if (syncChannel) {
    try {
      syncChannel.postMessage({ type: 'invalidate', keys: keys || [] });
    } catch (e) {
      // Ignore serialization issues
    }
  }
}

// Global Server-Sent Events (SSE) listener for immediate push notification from Express API
let realtimeCleanup: (() => void) | undefined;

export function setupRealtimeQuerySync() {
  if (typeof window === 'undefined') return;
  if (realtimeCleanup) return;

  if (NATIVE_APP) {
    const stop = startForegroundRefresh(() => {
      window.dispatchEvent(new Event('pinevela-data-change'));
      void queryClient.invalidateQueries({ type: 'active', predicate: query => query.queryKey[0] !== 'public-catalog' });
    });
    const cleanup = () => { stop(); if (realtimeCleanup === cleanup) realtimeCleanup = undefined; };
    realtimeCleanup = cleanup;
    return cleanup;
  }

  let failures = 0, reconnectAt = 0;
  const lifecycle = new RealtimeLifecycle(retryAfter => {
      const eventSource = new EventSource('/api/sync/events');
      eventSource.onopen = () => { failures = 0; reconnectAt = 0; };

      eventSource.onmessage = (event) => {
        try {
          if (!event.data || event.data === 'connected') return;
          const data = JSON.parse(event.data);
          const entity = data.entity;
          window.dispatchEvent(new Event('pinevela-data-change'));

          if (entity) {
            queryClient.invalidateQueries({ queryKey: [entity] });

            // Invalidate mapped and aggregate queries
            if (['hostels', 'residences', 'manager', 'my-hostel'].includes(entity)) {
              queryClient.invalidateQueries({ queryKey: ['hostels'] });
              queryClient.invalidateQueries({ queryKey: ['public-catalog'] });
              queryClient.invalidateQueries({ queryKey: ['public-catalog-detail', 'residence'] });
              queryClient.invalidateQueries({ queryKey: ['managerData'] });
              queryClient.invalidateQueries({ queryKey: ['adminData'] });
              queryClient.invalidateQueries({ queryKey: ['userData'] });
            } else if (['issue-reports'].includes(entity)) {
              queryClient.invalidateQueries({ queryKey: ['issueReports'] });
              queryClient.invalidateQueries({ queryKey: ['residentData'] });
              queryClient.invalidateQueries({ queryKey: ['managerData'] });
              queryClient.invalidateQueries({ queryKey: ['staffData'] });
              queryClient.invalidateQueries({ queryKey: ['userData'] });
            } else if (['staff', 'staff-bargains', 'staff-reviews'].includes(entity)) {
              queryClient.invalidateQueries({ queryKey: ['staffData'] });
              queryClient.invalidateQueries({ queryKey: ['managerData'] });
              queryClient.invalidateQueries({ queryKey: ['adminData'] });
              queryClient.invalidateQueries({ queryKey: ['residentData'] });
              queryClient.invalidateQueries({ queryKey: ['userData'] });
            } else if (['digital-market', 'orders', 'products', 'stores', 'ratings'].includes(entity)) {
              queryClient.invalidateQueries({ queryKey: ['digitalMarketData'] });
              queryClient.invalidateQueries({ queryKey: ['public-catalog'] });
              queryClient.invalidateQueries({ queryKey: ['public-catalog-detail', 'listing'] });
              queryClient.invalidateQueries({ queryKey: ['userData'] });
              queryClient.invalidateQueries({ queryKey: ['adminData'] });
            } else if (['notifications', 'users', 'auth'].includes(entity)) {
              queryClient.invalidateQueries({ queryKey: ['notificationsData'] });
              queryClient.invalidateQueries({ queryKey: ['userData'] });
              queryClient.invalidateQueries({ queryKey: ['managerData'] });
            } else if (['room-keys'].includes(entity)) {
              queryClient.invalidateQueries({ queryKey: ['managerData'] });
              queryClient.invalidateQueries({ queryKey: ['residentData'] });
              queryClient.invalidateQueries({ queryKey: ['userData'] });
            } else {
              queryClient.invalidateQueries();
            }
          } else {
            queryClient.invalidateQueries();
          }
        } catch (e) {
          // Ignore invalid non-JSON payloads or pings; DO NOT invalidate queries
        }
      };

      eventSource.onerror = () => {
        const delay = Math.min(60000, 3000 * 2 ** failures) + Math.random() * 1500;
        failures = Math.min(failures + 1, 5);
        reconnectAt = Date.now() + delay;
        retryAfter(delay);
      };
      return () => {
        eventSource.onopen = null; eventSource.onmessage = null; eventSource.onerror = null; eventSource.close();
      };
  });

  const foreground = () => {
    if (document.hidden || !navigator.onLine) lifecycle.pause();
    else if (reconnectAt > Date.now()) lifecycle.retryAfter(reconnectAt - Date.now());
    else lifecycle.start();
  };
  const cleanup = () => {
    lifecycle.stop();
    document.removeEventListener('visibilitychange', foreground);
    window.removeEventListener('online', foreground);
    window.removeEventListener('offline', foreground);
    if (realtimeCleanup === cleanup) realtimeCleanup = undefined;
  };
  realtimeCleanup = cleanup;
  document.addEventListener('visibilitychange', foreground);
  window.addEventListener('online', foreground);
  window.addEventListener('offline', foreground);
  foreground();
  return cleanup;
}
