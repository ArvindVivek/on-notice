import { beforeEach, describe, expect, it } from 'vitest';
import { runMigrations } from '../../src/platform/kit';
import { upsertCase, getCase } from '../../src/store/cases';
import { DZ_MIGRATIONS, registerDzMigrations } from '../../src/store/migrations';
import { setupFakes, type Fakes } from '../fakes';
import { makeCase } from './helpers';

let f: Fakes;

beforeEach(() => {
  f = setupFakes();
});

describe('dz migrations', () => {
  it('create the four dz_ tables with the summary column', async () => {
    await runMigrations(DZ_MIGRATIONS);
    expect([...f.sql.tables.keys()].filter((t) => t.startsWith('dz_')).sort()).toEqual(['dz_audit', 'dz_case', 'dz_eval_run', 'dz_recheck']);
    expect(f.sql.tables.get('dz_recheck')!.columns).toEqual(['id', 'issue_key', 'reason', 'marked_at', 'last_at']);
    expect(f.sql.tables.get('dz_case')!.columns).toContain('summary');
    expect(f.sql.tables.get('dz_case')!.columns).not.toContain('PRIMARY');
  });

  it('are harmless to run twice: tables and rows survive', async () => {
    await runMigrations(DZ_MIGRATIONS);
    await upsertCase(makeCase());
    await runMigrations(DZ_MIGRATIONS);
    expect(f.sql.rows('dz_case')).toHaveLength(1);
    expect((await getCase('CF-1'))?.summary).toBe('Rash after taking the gummies');
  });

  it('are ordered, uniquely named, and every statement is CREATE TABLE IF NOT EXISTS', () => {
    const names = DZ_MIGRATIONS.map((m) => m.name);
    expect(new Set(names).size).toBe(names.length);
    expect(names).toEqual([...names].sort());
    for (const m of DZ_MIGRATIONS) expect(m.ddl).toMatch(/^CREATE TABLE IF NOT EXISTS dz_/);
  });

  it('registerDzMigrations hands the list to the kit', () => {
    registerDzMigrations();
    expect(f.kit.migrationsRegistered).toEqual(DZ_MIGRATIONS);
  });
});
