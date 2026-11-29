/**
 * Small converters shared by the store files. Forge SQL is MySQL-compatible: DATETIME and
 * DATE columns do not take ISO text with a "Z", and the driver may hand them back as Date
 * objects or as text. These helpers pin one form in and one form out.
 */
import { createHash } from 'node:crypto';

/** Every `dz_` table keys rows on `id VARCHAR(36)` (src/store/migrations.ts). */
export const ROW_ID_MAX = 36;

/**
 * A stable, UUID-shaped row id (36 characters) built from its parts, such as a job id and an
 * action. A retry derives the same id, so a repeated insert hits the primary key instead of
 * writing a second row. Joining the parts as text (`${jobId}:flagged`) would overflow the
 * column whenever the kit's job ids are UUIDs.
 */
export function rowId(...parts: string[]): string {
  const h = createHash('sha256').update(parts.join('\u0000')).digest('hex');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20, 32)}`;
}

/** Refuses an id the column would reject, so the fakes catch it before Forge SQL does. */
export function checkRowId(id: string): string {
  if (id.length === 0 || id.length > ROW_ID_MAX) throw new Error(`Row id must be 1 to ${ROW_ID_MAX} characters, got ${id.length}.`);
  return id;
}

/** ISO instant to the DATETIME(3) text form, in UTC ('2026-12-17 15:00:00.000'). */
export function toSqlDateTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) throw new Error(`not a date-time: ${iso}`);
  return d.toISOString().replace('T', ' ').replace('Z', '');
}

/** DATETIME read back (text or Date) to an ISO instant. */
export function fromSqlDateTime(v: unknown): string {
  if (v instanceof Date) return v.toISOString();
  const s = String(v);
  if (s.includes('T')) return s;
  return `${s.replace(' ', 'T')}${s.includes('.') ? '' : '.000'}Z`;
}

/** DATE read back (text or Date) to 'YYYY-MM-DD'. */
export function fromSqlDate(v: unknown): string {
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  return String(v).slice(0, 10);
}

/** JSON columns are TEXT. Tolerates a driver that already parsed the value. */
export function parseJson<T>(v: unknown): T {
  return (typeof v === 'string' ? JSON.parse(v) : v) as T;
}

export function nullable<T, R>(v: T | null | undefined, f: (x: T) => R): R | null {
  return v === null || v === undefined ? null : f(v);
}
