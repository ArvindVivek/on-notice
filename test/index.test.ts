// src/index.ts is what Forge loads. This test loads it for real, with the synced kit bound by
// src/runtime.ts and only the Forge services faked (the kit's own fakes in src/kit/testing/),
// then checks that every function in manifest.yml points at an export that is a function.
import { readFileSync } from 'node:fs';
import { afterAll, describe, expect, it, vi } from 'vitest';
import { appConfig } from '../src/kit/app-config';
import { readEnv } from '../src/kit/config';
import { KIT_MIGRATIONS } from '../src/kit/sql/migrations';
import { KIT_SEED_OBJECT_DDL } from './fakes';

vi.mock('@forge/kvs', async () => (await import('../src/kit/testing/kvs')).kvsModule());
vi.mock('@forge/sql', async () => (await import('../src/kit/testing/sql')).sqlModule());
vi.mock('@forge/api', async () => (await import('../src/kit/testing/api')).apiModule());
vi.mock('@forge/events', async () => (await import('../src/kit/testing/events')).eventsModule());

const manifest = readFileSync(new URL('../manifest.yml', import.meta.url), 'utf8');

/** `function:` list entries: key and `index.<export>` handler. */
function manifestFunctions(): { key: string; handler: string }[] {
  const out: { key: string; handler: string }[] = [];
  const re = /-\s*key:\s*([\w-]+)[^\S\n]*(?:#.*)?\n\s+handler:\s*index\.(\w+)/g;
  for (const m of manifest.matchAll(re)) out.push({ key: m[1]!, handler: m[2]! });
  return out;
}

const savedTokens = process.env.LLM_DAILY_TOKENS_PER_INSTALL;
afterAll(() => {
  if (savedTokens === undefined) delete process.env.LLM_DAILY_TOKENS_PER_INSTALL;
  else process.env.LLM_DAILY_TOKENS_PER_INSTALL = savedTokens;
});

describe('src/index.ts', () => {
  it('loads with the real kit, and every manifest handler is an exported function', async () => {
    delete process.env.LLM_DAILY_TOKENS_PER_INSTALL;
    const index = (await import('../src/index')) as Record<string, unknown>;
    const functions = manifestFunctions();
    // onIssueCreated, onComment, the hourly recheck, the four kit block functions, two resolvers, two Rovo actions.
    expect(functions.map((f) => f.key).sort()).toEqual([
      'dz-recheck',
      'getCaseEvidence',
      'homeResolver',
      'kit-install',
      'kit-job',
      'kit-personal-data',
      'kit-reap',
      'onComment',
      'onIssueCreated',
      'panelResolver',
      'screenRequest',
    ]);
    for (const { key, handler } of functions) {
      expect(typeof index[handler], `${key} -> index.${handler}`).toBe('function');
    }
    // Every module that names a function uses a key from the function list.
    const keys = new Set(functions.map((f) => f.key));
    for (const m of manifest.matchAll(/^\s+function:\s*([\w-]+)\s*$/gm)) expect(keys, m[1]).toContain(m[1]);
    // runtime.ts gives the kit On Notice's settings through init().
    expect(appConfig()).toEqual({ dailyTokens: 400000, evalRerunsPerDay: 1, appName: 'On Notice' });
    expect(readEnv(process.env).dailyTokensPerInstall).toBe(400000);
  });

  it('never overrides a daily cap the owner set as a Forge variable', async () => {
    await import('../src/index');
    expect(readEnv({ LLM_DAILY_TOKENS_PER_INSTALL: '250000' }).dailyTokensPerInstall).toBe(250000);
    expect(readEnv({ LLM_DAILY_TOKENS_PER_INSTALL: ' ' }).dailyTokensPerInstall).toBe(400000);
  });

  it('keeps the test fakes on the real kit_seed_object table', () => {
    const real = KIT_MIGRATIONS.find((m) => m.name === 'kit_v1_seed_object');
    expect(real?.ddl).toBe(KIT_SEED_OBJECT_DDL);
  });

  // Rovo Studio lists an app's actions only through a rovo:mcp server (S5, live 2026-12-04).
  it('offers every Rovo action as a tool of the rovo:mcp server', () => {
    const block = (name: string) => manifest.split(new RegExp(`^  ${name}:.*$`, 'm'))[1]!.split(/^ {2}\S/m)[0]!;
    const actionKeys = [...block('action').matchAll(/^\s+- key:\s*([\w-]+)/gm)].map((m) => m[1]);
    const tools = [...block('rovo:mcp').matchAll(/^\s+- ([\w-]+)\s*$/gm)].map((m) => m[1]);
    expect(actionKeys.length).toBeGreaterThan(0);
    expect(tools.sort()).toEqual(actionKeys.sort());
  });

  // Every answer carries mustSay (the limits line); each action's description tells the agent to say it.
  it('tells the calling agent in every action description to repeat mustSay word for word', () => {
    const actions = manifest.split(/^ {2}action:.*$/m)[1]!.split(/^ {2}\S/m)[0]!.split(/^\s+- key:/m).slice(1);
    expect(actions.length).toBe(2);
    for (const a of actions) {
      const description = a.match(/description:\s*>?\s*([\s\S]*?)\n\s+inputs:/)![1]!.replace(/\s+/g, ' ').trim();
      expect(description).toContain('End your reply with the mustSay text, word for word.');
      // forge lint rejects an action description over 255 characters.
      expect(description.length).toBeLessThanOrEqual(255);
    }
  });
});
