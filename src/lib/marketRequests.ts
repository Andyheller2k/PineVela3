import { ApiRequestError, safeJson } from './api';
import { sessionFetch } from './session';

export async function marketRequest<T>(account: string, path: string, options: RequestInit = {}): Promise<T> {
  const headers = new Headers(options.headers);
  headers.set('X-PineVela-Profile-Context', account);
  if (options.body !== undefined) headers.set('Content-Type', 'application/json');
  const response = await sessionFetch(path, { ...options, headers, cache: 'no-store' });
  const data = await safeJson(response);
  if (!response.ok) throw new ApiRequestError(response.status, data.error || 'PineMarket could not complete this request.', data.code);
  return data as T;
}
