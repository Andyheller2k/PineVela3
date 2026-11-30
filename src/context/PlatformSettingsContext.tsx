import { anySignal, timeoutSignal } from '../lib/abortSignals';
import React, { createContext, useContext, useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useLocation, Link } from 'react-router-dom';
import { useAuth } from './AuthContext';
import { sessionFetch } from '../lib/session';

import type { PlatformSettings as Settings } from '../../platformSettings';
import { MAINTENANCE_MESSAGE } from '../../platformSettings';
import { DEFAULT_SUBSCRIPTION_PRICES } from '../../marketPlans';
const PlatformSettingsContext = createContext<{ settings?: Settings }>({});
export const usePlatformSettings = () => useContext(PlatformSettingsContext);
export function PlatformSettingsProvider({ children }: { children: React.ReactNode }) {
  const [blocked, setBlocked] = useState(false);
  const { data, refetch } = useQuery<Settings>({ queryKey: ['settings'], staleTime: 15000, refetchInterval: 30000, refetchOnWindowFocus: true, queryFn: async ({signal}) => {
    const response = await sessionFetch('/api/settings', {signal:anySignal([signal,timeoutSignal(30000)])});
    if (!response.ok) throw new Error('Platform settings could not load.');
    return response.json();
  } });
  useEffect(() => { if (data) setBlocked(data.maintenanceMode); }, [data]);
  useEffect(() => {
    const onMaintenance = () => { setBlocked(true); void refetch(); };
    window.addEventListener('pinevela-maintenance', onMaintenance);
    return () => window.removeEventListener('pinevela-maintenance', onMaintenance);
  }, [refetch]);
  return <PlatformSettingsContext.Provider value={{ settings: data ? { ...data, maintenanceMode: blocked || data.maintenanceMode } : blocked ? { registrationFee: 0, semesterFee: 0, subscriptionPrices: DEFAULT_SUBSCRIPTION_PRICES, commission: 0, announcement: '', maintenanceMode: true } : undefined }}>{children}</PlatformSettingsContext.Provider>;
}
export function PlatformAccessBoundary({ children }: { children: React.ReactNode }) {
  const { user } = useAuth(), { settings } = usePlatformSettings(), location = useLocation();
  const signIn = location.pathname === '/login';
  const adminEntry = signIn || location.pathname === '/admin-invitation';
  const maintenanceMessage = settings?.announcement?.trim() || MAINTENANCE_MESSAGE;
  if (settings?.maintenanceMode && user?.role !== 'admin' && !adminEntry && location.pathname !== '/') return <main className="page-canvas flex min-h-screen flex-col items-center justify-center gap-5 p-6 text-center text-blue-950">
    <h1 className="text-2xl font-bold">PineVela is undergoing maintenance</h1>
    <p className="w-full max-w-2xl whitespace-pre-wrap [overflow-wrap:anywhere]">{maintenanceMessage}</p>
    <Link to="/login" className="rounded-xl bg-blue-600 px-5 py-3 font-semibold text-white">Sign in</Link>
  </main>;
  return <>
    {settings?.maintenanceMode && (location.pathname === '/' || signIn) && <aside role="status" className={`max-h-[35vh] w-[min(42rem,calc(100%_-_2rem))] overflow-y-auto whitespace-pre-wrap rounded-2xl bg-blue-950 px-5 py-3 text-sm text-white [overflow-wrap:anywhere] ${signIn ? 'mx-auto mt-3' : 'fixed bottom-5 left-1/2 z-[60] -translate-x-1/2'}`}>{maintenanceMessage}</aside>}
    {children}
  </>;
}
