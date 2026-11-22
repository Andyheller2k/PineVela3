import { sessionFetch as fetch } from './session';
import { invalidateAllQueries } from './queryClient';

export class ApiRequestError extends Error {
  constructor(public status: number, message: string, public code?: string) { super(message); this.name = 'ApiRequestError'; }
}

export async function safeJson(res: Response): Promise<any> {
  try {
    const text = await res.text();
    if (!text || text.trim() === '') return {};
    return JSON.parse(text);
  } catch (e) {
    return {};
  }
}

export async function apiFetch(url: string, options: RequestInit = {}): Promise<any> {


  const headers = new Headers(options.headers);
  if (!headers.has('Content-Type')) headers.set('Content-Type', 'application/json');

  try {
    const res = await fetch(url, {
      ...options,
      headers
    });

    if (!res.ok) {
      const errData = await safeJson(res);
      throw new ApiRequestError(res.status, errData.error || errData.message || `HTTP error ${res.status}`, errData.code);
    }

    let data: any;
    try {
      const text = await res.text();
      data = text.trim() ? JSON.parse(text) : {};
    } catch {
      throw new ApiRequestError(502, 'The server response could not be read. Please try again.', 'invalid_api_response');
    }

    // Invalidate query caches when data is changed through the Express API
    const method = (options.method || 'GET').toUpperCase();
    // Uploading a photo reserves immutable bytes; its later publish/profile/
    // report request makes them visible. Do not refetch every account dashboard
    // between each of a multi-photo form's uploads.
    const uploadingPhoto = new URL(url, location.origin).pathname.startsWith('/api/storage/upload-');
    if (['POST', 'PUT', 'DELETE', 'PATCH'].includes(method) && !uploadingPhoto) {
      invalidateAllQueries();
    }

    return data;
  } catch (err) {
    if (!(err instanceof DOMException && ['AbortError', 'TimeoutError'].includes(err.name)))
      console.warn("API fetch warning:", err);
    throw err;
  }
}
