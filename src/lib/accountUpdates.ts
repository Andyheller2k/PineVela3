import type { AccountFeature } from '../../accountFeatures';
import type { NotificationItem } from '../context/NotificationContext';
import { ApiRequestError, safeJson } from './api';
import { sessionFetch } from './session';

export type AdminMessage = Pick<NotificationItem, 'id' | 'title' | 'message' | 'type'>;
export type AccountAccess = { restrictions: { features: AccountFeature[]; reason: string; inherited?: boolean }[] };
export type MaintenanceUpdate = {
  serverTime: string;
  receivedAt: number;
  notice: { id: string; message: string; expiresAt: string } | null;
};

export type AccountNotices = {
  adminMessages?: AdminMessage[];
  accountAccess?: AccountAccess | null;
  maintenance?: MaintenanceUpdate | null;
};
type AccountUpdates = AccountNotices & { notifications?: NotificationItem[]; retryAfterMs?: number };

export class AccountUpdateError extends ApiRequestError {
  constructor(status: number, public retryAfterMs: number) {
    super(status, 'Could not load account updates.');
  }
}

function retryDelay(value: string | null): number {
  if (!value) return 0;
  const seconds = Number(value);
  const delay = Number.isFinite(seconds) ? seconds * 1000 : Date.parse(value) - Date.now();
  return Number.isFinite(delay) ? Math.max(0, delay) : 0;
}

function readMaintenance(value: Omit<MaintenanceUpdate, 'receivedAt'> | null): MaintenanceUpdate | null {
  if (value === null) return null;
  if (typeof value?.serverTime !== 'string' || !(value.notice === null ||
    (typeof value.notice?.id === 'string' && typeof value.notice.message === 'string' && typeof value.notice.expiresAt === 'string')))
    throw new Error('Invalid maintenance update.');
  return { ...value, receivedAt: Date.now() };
}

export async function loadAccountUpdates(contextId: string, isAdmin: boolean, inboxEnabled: boolean, signal: AbortSignal): Promise<AccountUpdates> {
  const read = async (path: string, accountHeader = 'X-PineVela-Profile-Context') => {
    const response = await sessionFetch(path, { signal, headers: { [accountHeader]: contextId } });
    if (!response.ok) throw new AccountUpdateError(response.status, retryDelay(response.headers.get('Retry-After')));
    return safeJson(response);
  };
  const maintenancePath = '/api/auth/maintenance-notice';
  // A signed-in user reviewing Terms may still receive the service-restored notice.
  if (!inboxEnabled) return isAdmin ? {} : { maintenance: readMaintenance(await read(maintenancePath)) };

  const data = await read('/api/notifications?view=account-updates');
  if (!Array.isArray(data)) {
    if (data?.contextId !== contextId || !Array.isArray(data.notifications) || !Array.isArray(data.adminMessages) ||
        !(data.accountAccess === null || Array.isArray(data.accountAccess?.restrictions)))
      throw new Error('Invalid account updates.');
    return { notifications: data.notifications, adminMessages: data.adminMessages,
      accountAccess: data.accountAccess, maintenance: readMaintenance(data.maintenance) };
  }

  // Older servers return the original array. Keep any successfully read slice
  // and respect rate limits while the server and installed clients are upgraded.
  let retryAfterMs = 0;
  const optional = async <T>(request: Promise<T>) => {
    try { return await request; }
    catch (error) {
      if (error instanceof AccountUpdateError) retryAfterMs = Math.max(retryAfterMs, error.retryAfterMs);
      return undefined;
    }
  };
  const [adminMessages, accountAccess, maintenance] = await Promise.all([
    optional(read('/api/admin-messages/pending', 'X-PineVela-Account-Context')),
    isAdmin ? null : optional(read('/api/auth/account-access')),
    isAdmin ? null : optional(read(maintenancePath).then(readMaintenance)),
  ]);
  return { notifications: data, adminMessages: Array.isArray(adminMessages) ? adminMessages : undefined,
    accountAccess: accountAccess === null || Array.isArray(accountAccess?.restrictions) ? accountAccess : undefined,
    maintenance, retryAfterMs };
}
