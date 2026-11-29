/**
 * What the person who clicked may see and change. Every call here runs as the user
 * (`as: 'user'`, Forge `asUser()`), so Jira's own permission checks decide.
 *
 * - `visibleIssueKeys`: the subset of issue keys the person can browse. Every resolver
 *   that returns issue keys, summaries or quotes from more than one request filters
 *   through it (CLAUDE.md gotcha). It throws on any Jira error so callers fail closed.
 * - `canAdministerOnNotice`: Jira admin, or project admin on the configured project(s).
 * - `canBrowseProject`: browse access to a project (the sweep needs it).
 */
import { jira, jiraOk } from '../platform/jira';

/**
 * Keys per bulk fetch: the documented maximum of `POST /rest/api/3/issue/bulkfetch`.
 *
 * Why bulk fetch and not a JQL `issueKey in (...)` search: JQL rejects the whole query
 * with a 400 when any listed key does not exist for the caller, and a key the person
 * cannot browse looks exactly like one that does not exist. One hidden request would
 * then fail the check for every row. Bulk fetch returns the visible issues and lists
 * the rest under `issueErrors`, so the filter stays per issue.
 */
export const VISIBLE_KEYS_CHUNK = 100;

interface BulkFetchPage {
  issues?: { key?: unknown }[];
}

/**
 * The keys in `keys` the person can browse. Batched, one call per 100 keys. Throws
 * JiraError on any non-2xx answer; the caller must then return nothing.
 */
export async function visibleIssueKeys(keys: readonly string[]): Promise<Set<string>> {
  const unique = [...new Set(keys)];
  const visible = new Set<string>();
  for (let i = 0; i < unique.length; i += VISIBLE_KEYS_CHUNK) {
    const chunk = unique.slice(i, i + VISIBLE_KEYS_CHUNK);
    const asked = new Set(chunk);
    const page = (await jiraOk({
      as: 'user',
      method: 'POST',
      path: '/rest/api/3/issue/bulkfetch',
      body: { issueIdsOrKeys: chunk, fields: ['summary'] },
    })) as BulkFetchPage | null;
    // Only keys we asked about count; anything else in the answer is ignored.
    for (const issue of page?.issues ?? []) {
      if (typeof issue.key === 'string' && asked.has(issue.key)) visible.add(issue.key);
    }
  }
  return visible;
}

type PermissionName = 'ADMINISTER' | 'ADMINISTER_PROJECTS' | 'BROWSE_PROJECTS';

/** One `mypermissions` read as the user. Any non-2xx answer or odd body means no. */
async function hasPermission(permission: PermissionName, projectKey?: string): Promise<boolean> {
  const project = projectKey ? `projectKey=${encodeURIComponent(projectKey)}&` : '';
  const res = await jira({ as: 'user', method: 'GET', path: `/rest/api/3/mypermissions?${project}permissions=${permission}` });
  if (res.status < 200 || res.status > 299) return false;
  const perms = (res.json as { permissions?: Record<string, { havePermission?: boolean }> } | null)?.permissions;
  return perms?.[permission]?.havePermission === true;
}

/** True when the person can browse the project. Fails closed: any error means false. */
export async function canBrowseProject(projectKey: string): Promise<boolean> {
  try {
    return await hasPermission('BROWSE_PROJECTS', projectKey);
  } catch (err) {
    console.error('on-notice: could not check project access', err instanceof Error ? err.message : String(err));
    return false;
  }
}

/**
 * True when the person may change On Notice's site settings and sample data: a Jira
 * admin, or a project admin on every key in `projectKeys` (the configured project, plus
 * the new one when Settings switch projects). With no project keys only a Jira admin
 * qualifies. Fails closed: any error means false, logged to the console only.
 */
export async function canAdministerOnNotice(projectKeys: readonly string[]): Promise<boolean> {
  try {
    if (await hasPermission('ADMINISTER')) return true;
    const keys = [...new Set(projectKeys.filter((k) => k !== ''))];
    if (keys.length === 0) return false;
    for (const key of keys) if (!(await hasPermission('ADMINISTER_PROJECTS', key))) return false;
    return true;
  } catch (err) {
    console.error('on-notice: could not check admin permission', err instanceof Error ? err.message : String(err));
    return false;
  }
}
