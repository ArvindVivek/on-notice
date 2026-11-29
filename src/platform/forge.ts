/**
 * The real Forge bindings for the platform adapters. Only src/runtime.ts imports this
 * file; tests never load it (and so never load `@forge/*`).
 */
import api, { assumeTrustedRoute, getAppContext } from '@forge/api';
import { kvs as forgeKvs } from '@forge/kvs';
import { sql as forgeSql } from '@forge/sql';
import type { JiraClient } from './jira';
import type { KvsClient } from './kvs';
import type { SqlExecutor } from './sql';

export const forgeJiraClient: JiraClient = async ({ as, method, path, body }) => {
  const requester = as === 'user' ? api.asUser() : api.asApp();
  const res = await requester.requestJira(assumeTrustedRoute(path), {
    method,
    headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  const text = await res.text();
  let json: unknown = null;
  if (text) {
    try {
      json = JSON.parse(text);
    } catch {
      json = null;
    }
  }
  return { status: res.status, json };
};

export const forgeKvsClient: KvsClient = {
  async get<T>(key: string) {
    return (await forgeKvs.get<T>(key)) ?? undefined;
  },
  async set(key, value) {
    await forgeKvs.set(key, value as never);
  },
  async delete(key) {
    await forgeKvs.delete(key);
  },
};

export const forgeSqlExecutor: SqlExecutor = async (statement, params = []) => {
  const result = (await forgeSql.prepare<Record<string, unknown>>(statement).bindParams(...params).execute()) as {
    rows: unknown;
  };
  const rows = Array.isArray(result.rows) ? (result.rows as Record<string, unknown>[]) : [];
  const affected = !Array.isArray(result.rows) ? (result.rows as { affectedRows?: number }).affectedRows : undefined;
  return affected === undefined ? { rows } : { rows, affectedRows: affected };
};

export function forgeSiteId(): string {
  return getAppContext().installationAri.installationId;
}
