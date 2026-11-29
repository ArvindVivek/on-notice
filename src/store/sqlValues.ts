/**
 * Small converters shared by the store files. Forge SQL is MySQL-compatible: DATETIME and
 * DATE columns do not take ISO text with a "Z", and the driver may hand them back as Date
 * objects or as text. These helpers pin one form in and one form out.
 */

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
