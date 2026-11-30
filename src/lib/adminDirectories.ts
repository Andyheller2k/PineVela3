import { anySignal, timeoutSignal } from './abortSignals';
import { administratorOverviewCounts, type AdministratorOverview, type AdministratorWorkspace } from '../../administratorWorkspace';
const directoryArrays = ['residences', 'managerRestrictions', 'boardRequests', 'activities',
  'digitalMarketApps', 'digitalMarketStores', 'paymentRecords'] as const;
const accountCounts = ['total', 'residents', 'managers', 'staff', 'officers', 'merchants', 'admins', 'others'] as const;

export type AdministratorDirectories = Record<typeof directoryArrays[number], any[]> & {
  allUsersData: {
    totalUsers: number;
    breakdown: Record<typeof accountCounts[number], number>;
    users: any[];
  };
};
type ScopedWorkspace = Exclude<AdministratorWorkspace, 'founder' | 'platform'>;
const workspaceArrays = {
  housing: ['residences', 'managerRestrictions', 'boardRequests'],
  marketplace: ['digitalMarketApps', 'digitalMarketStores'],
  finance: ['paymentRecords'],
} as const satisfies Record<ScopedWorkspace, readonly (typeof directoryArrays[number])[]>;

class DirectoryReadError extends Error {}
const retryMessage = 'Administrator directories could not load. Please retry.';

function statusMessage(status: number): string {
  if (status === 401) return 'Your administrator session ended. Sign in again to load the directories.';
  if (status === 403) return 'This account cannot access administrator directories.';
  if (status === 409) return 'Your account context changed. Refresh the page to reload administrator directories.';
  if (status === 429) return 'Administrator directories are receiving too many requests. Please retry shortly.';
  if (status >= 500) return 'Administrator directory service is temporarily unavailable. Please retry.';
  return retryMessage;
}

/** Keep headers, body parsing and account/query cancellation inside one deadline. */
async function readDirectories<T>(
  signal: AbortSignal,
  request: (signal: AbortSignal) => Promise<Response>,
  decode: (data: any) => T,
  timeoutMs: number,
): Promise<T> {
  const deadline = timeoutSignal(timeoutMs);
  const requestSignal = anySignal([signal, deadline]);
  try {
    requestSignal.throwIfAborted();
    const response = await request(requestSignal);
    requestSignal.throwIfAborted();
    if (!response.ok) {
      void response.body?.cancel().catch(() => {});
      throw new DirectoryReadError(statusMessage(response.status));
    }
    const data = await response.json();
    requestSignal.throwIfAborted();
    return decode(data);
  } catch (error) {
    // Account changes and unmounts must remain query cancellations, rather than
    // turning an old account's cancelled request into an error for the new one.
    signal.throwIfAborted();
    if (deadline.aborted || (error instanceof DOMException && error.name === 'TimeoutError')) {
      throw new DirectoryReadError('Administrator directories took too long to load. Please retry.');
    }
    if (error instanceof DirectoryReadError || (error instanceof DOMException && error.name === 'AbortError')) throw error;
    if (error instanceof SyntaxError) throw new DirectoryReadError('Administrator directory information could not be read. Please retry.');
    throw new DirectoryReadError(retryMessage);
  }
}

export function readAdministratorDirectories(
  signal: AbortSignal,
  request: (signal: AbortSignal) => Promise<Response>,
  timeoutMs = 30000,
): Promise<AdministratorDirectories> {
  return readDirectories(signal, request, data => {
    const accounts = data?.allUsersData;
    if (!data || typeof data !== 'object' || Array.isArray(data)
      || !directoryArrays.every(key => Array.isArray(data[key]))
      || !accounts || !Array.isArray(accounts.users)
      || !Number.isInteger(accounts.totalUsers) || accounts.totalUsers < 0
      || !accountCounts.every(key => Number.isInteger(accounts.breakdown?.[key]) && accounts.breakdown[key] >= 0))
      throw new DirectoryReadError('Administrator directory information was incomplete. Please retry.');
    return data;
  }, timeoutMs);
}

export function readAdministratorWorkspace(
  workspace: ScopedWorkspace,
  signal: AbortSignal,
  request: (signal: AbortSignal) => Promise<Response>,
): Promise<Partial<AdministratorDirectories>> {
  return readDirectories(signal, request, data => {
    const arrays: readonly string[] = workspaceArrays[workspace];
    if (data?.workspace !== workspace || !arrays.every(key => Array.isArray(data[key]))
      || Object.keys(data).some(key => key !== 'workspace' && !arrays.includes(key)))
      throw new DirectoryReadError('Administrator workspace information was incomplete. Please retry.');
    return data;
  }, 30000);
}

export function readAdministratorOverview(
  signal: AbortSignal,
  request: (signal: AbortSignal) => Promise<Response>,
): Promise<AdministratorOverview> {
  return readDirectories(signal, request, data => {
    if (!data || typeof data !== 'object' || Array.isArray(data)
      || !administratorOverviewCounts.every(key => Number.isInteger(data[key]) && data[key] >= 0)
      || !Number.isFinite(data.residenceFees) || !Number.isFinite(data.marketplaceFees)
      || !Array.isArray(data.activities) || data.activities.length > 5
      || !data.activities.every((activity: AdministratorOverview['activities'][number]) => activity
        && typeof activity.text === 'string' && typeof activity.time === 'string' && Number.isFinite(Date.parse(activity.time))))
      throw new DirectoryReadError('Dashboard information was incomplete. Please retry.');
    return data;
  }, 30000);
}
