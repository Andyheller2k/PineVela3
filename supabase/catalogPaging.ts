import { ApiError, uuid } from './db.js';
import { CATALOG_MAX_PAGE_SIZE, CATALOG_PAGE_SIZE, CATALOG_SEARCH_LENGTH } from '../catalogFilters.js';

export type CatalogCursor = { time: string; id: string; rank: string };
export type CatalogPage = { size: number; search: string; after?: CatalogCursor };

export function queryText(value: unknown, max: number) {
  if (value === undefined) return '';
  if (typeof value !== 'string' || value.length > max || /[\u0000-\u001f\u007f]/.test(value))
    throw new ApiError(400, 'Invalid catalog filter.');
  return value;
}

function readCursor(value: unknown): CatalogCursor | undefined {
  const encoded = queryText(value, 140);
  if (!encoded) return;
  try {
    if (!/^[a-zA-Z0-9_-]+$/.test(encoded)) throw new Error();
    const [rank, time, id, ...extra] = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8'));
    if (extra.length || typeof rank !== 'string' || !/^-?\d{1,12}(\.\d{1,2})?$/.test(rank) ||
        typeof time !== 'string' || !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{6}Z$/.test(time) ||
        new Date(time).toISOString() !== time.replace(/(\.\d{3})\d{3}Z$/, '$1Z') || time.startsWith('0000-')) throw new Error();
    return { rank, time, id: uuid(id) };
  } catch { throw new ApiError(400, 'Invalid catalog cursor.'); }
}

export function catalogPage(query: Record<string, unknown>): CatalogPage {
  const requestedSize = queryText(query.limit, 2);
  const size = requestedSize ? Number(requestedSize) : CATALOG_PAGE_SIZE;
  if ((requestedSize && !/^\d{1,2}$/.test(requestedSize)) || size < 1 || size > CATALOG_MAX_PAGE_SIZE)
    throw new ApiError(400, `Catalog page size must be between 1 and ${CATALOG_MAX_PAGE_SIZE}.`);
  return { size, search: queryText(query.q, CATALOG_SEARCH_LENGTH).trim().toLowerCase(), after: readCursor(query.after) };
}

export function catalogPrice(value: unknown): number | null {
  const price = queryText(value, 15);
  if (!price) return null;
  if (!/^\d{1,12}(\.\d{1,2})?$/.test(price)) throw new ApiError(400, 'Invalid catalog price.');
  return Number(price);
}

export function catalogCursor(row: { cursor_time: string; cursor_rank?: string; id: string }) {
  return Buffer.from(JSON.stringify([row.cursor_rank ?? '0', row.cursor_time, row.id]), 'utf8').toString('base64url');
}

export function catalogTime(column: 'l.created_at' | 'h.registered_at') {
  return `to_char(${column} at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') as cursor_time`;
}
