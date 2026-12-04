/**
 * In-memory Forge SQL fake. It interprets exactly the dialect subset documented in
 * src/platform/sql.ts and throws on anything else, so store code that drifts outside
 * the subset fails in tests instead of on a site. Every statement is logged in `log`
 * (the dz_audit INSERT-only test reads it).
 */
import type { SqlExecutor, SqlResult } from '../../src/platform/sql';

type Row = Record<string, unknown>;
type Cond = { col: string; values: number[] } | { col: string; param: number };

export interface FakeSql {
  execute: SqlExecutor;
  tables: Map<string, { columns: string[]; rows: Row[] }>;
  log: { statement: string; params: unknown[] }[];
  /** All rows of a table (copies). */
  rows(table: string): Row[];
}

const IDENT = '[A-Za-z_][A-Za-z0-9_]*';

function norm(s: string): string {
  return s.replace(/\s+/g, ' ').trim().replace(/;$/, '');
}

function splitTop(s: string): string[] {
  const out: string[] = [];
  let depth = 0;
  let cur = '';
  for (const ch of s) {
    if (ch === '(') depth++;
    if (ch === ')') depth--;
    if (ch === ',' && depth === 0) {
      out.push(cur.trim());
      cur = '';
    } else cur += ch;
  }
  if (cur.trim()) out.push(cur.trim());
  return out;
}

export function createFakeSql(): FakeSql {
  const tables = new Map<string, { columns: string[]; rows: Row[] }>();
  const log: { statement: string; params: unknown[] }[] = [];

  function table(name: string) {
    const t = tables.get(name);
    if (!t) throw new Error(`fake sql: no table ${name}`);
    return t;
  }

  /** Parses `a = ? AND b = ? AND c IN (?, ?)`, consuming placeholders from `next`. */
  function parseWhere(where: string, next: () => number): Cond[] {
    return where.split(/ AND /i).map((part) => {
      const eq = new RegExp(`^(${IDENT}) = \\?$`).exec(part.trim());
      if (eq) return { col: eq[1]!, param: next() };
      const inn = new RegExp(`^(${IDENT}) IN \\(([?, ]+)\\)$`, 'i').exec(part.trim());
      if (inn) {
        const n = (inn[2]!.match(/\?/g) ?? []).length;
        return { col: inn[1]!, values: Array.from({ length: n }, () => next()) };
      }
      throw new Error(`fake sql: unsupported WHERE part "${part}"`);
    });
  }

  function matches(row: Row, conds: Cond[], params: unknown[]): boolean {
    return conds.every((c) =>
      'param' in c ? row[c.col] === params[c.param] : c.values.some((i) => row[c.col] === params[i]),
    );
  }

  const execute: SqlExecutor = async (statement, params = []) => {
    log.push({ statement, params: [...params] });
    const s = norm(statement);
    let p = 0;
    const next = () => p++;

    let m = new RegExp(`^CREATE TABLE IF NOT EXISTS (${IDENT}) \\((.*)\\)$`, 'i').exec(s);
    if (m) {
      const name = m[1]!;
      if (!tables.has(name)) {
        const columns = splitTop(m[2]!)
          .filter((d) => !/^(PRIMARY|UNIQUE|KEY|INDEX|CONSTRAINT)\b/i.test(d))
          .map((d) => d.split(' ')[0]!.replace(/`/g, ''));
        tables.set(name, { columns, rows: [] });
      }
      return { rows: [] };
    }
    if (/^CREATE (UNIQUE )?INDEX /i.test(s)) return { rows: [] };

    m = new RegExp(`^INSERT INTO (${IDENT}) \\(([^)]*)\\) VALUES \\(([^)]*)\\)$`, 'i').exec(s);
    if (m) {
      const t = table(m[1]!);
      const cols = m[2]!.split(',').map((c) => c.trim());
      const vals = m[3]!.split(',').map((v) => v.trim());
      if (cols.length !== vals.length || vals.some((v) => v !== '?')) throw new Error('fake sql: INSERT needs one ? per column');
      for (const c of cols) if (!t.columns.includes(c)) throw new Error(`fake sql: no column ${c} in ${m[1]}`);
      const row: Row = Object.fromEntries(t.columns.map((c) => [c, null]));
      cols.forEach((c) => (row[c] = params[next()] ?? null));
      t.rows.push(row);
      return { rows: [], affectedRows: 1 };
    }

    // Forge SQL refuses a bound LIMIT: `LIMIT ?` fails with ER_WRONG_ARGUMENTS 1210 (seen live on
    // the hourly recheck, 2026-12-03), so the fake accepts only a literal number.
    if (/ LIMIT \?$/i.test(s)) throw new Error('fake sql: Incorrect arguments to LIMIT (Forge SQL needs a literal number)');
    m = new RegExp(
      `^SELECT (.+?) FROM (${IDENT})(?: WHERE (.+?))?(?: ORDER BY (${IDENT})(?: (ASC|DESC))?)?(?: LIMIT (\\d+))?$`,
      'i',
    ).exec(s);
    if (m) {
      const t = table(m[2]!);
      const conds = m[3] ? parseWhere(m[3], next) : [];
      let rows = t.rows.filter((r) => matches(r, conds, params));
      if (m[4]) {
        const col = m[4];
        const dir = (m[5] ?? 'ASC').toUpperCase() === 'DESC' ? -1 : 1;
        rows = [...rows].sort((a, b) => {
          const x = a[col] as string | number | null;
          const y = b[col] as string | number | null;
          if (x === y) return 0;
          if (x === null) return 1;
          if (y === null) return -1;
          return (x < y ? -1 : 1) * dir;
        });
      }
      if (m[6]) {
        rows = rows.slice(0, Number(m[6]));
      }
      const what = m[1]!.trim();
      const count = /^COUNT\(\*\)(?: AS (\w+))?$/i.exec(what);
      if (count) return { rows: [{ [count[1] ?? 'COUNT(*)']: rows.length }] };
      if (what === '*') return { rows: rows.map((r) => ({ ...r })) };
      const cols = what.split(',').map((c) => c.trim());
      return { rows: rows.map((r) => Object.fromEntries(cols.map((c) => [c, r[c]]))) };
    }

    m = new RegExp(`^UPDATE (${IDENT}) SET (.+?) WHERE (.+)$`, 'i').exec(s);
    if (m) {
      const t = table(m[1]!);
      const sets = m[2]!.split(',').map((a) => {
        const e = new RegExp(`^(${IDENT}) = \\?$`).exec(a.trim());
        if (!e) throw new Error(`fake sql: unsupported SET "${a}"`);
        return { col: e[1]!, param: next() };
      });
      const conds = parseWhere(m[3]!, next);
      let n = 0;
      for (const r of t.rows) {
        if (!matches(r, conds, params)) continue;
        for (const st of sets) r[st.col] = params[st.param] ?? null;
        n++;
      }
      return { rows: [], affectedRows: n };
    }

    m = new RegExp(`^DELETE FROM (${IDENT}) WHERE (.+)$`, 'i').exec(s);
    if (m) {
      const t = table(m[1]!);
      const conds = parseWhere(m[2]!, next);
      const before = t.rows.length;
      t.rows = t.rows.filter((r) => !matches(r, conds, params));
      return { rows: [], affectedRows: before - t.rows.length };
    }

    throw new Error(`fake sql: unsupported statement "${s.slice(0, 80)}"`);
  };

  return {
    execute,
    tables,
    log,
    rows: (name) => table(name).rows.map((r) => ({ ...r })),
  };
}

export type { SqlResult };
