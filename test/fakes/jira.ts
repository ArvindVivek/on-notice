/**
 * In-memory Jira and JSM fake, as a JiraClient router. Supported routes (anything else
 * returns 404 and is recorded, so a test can assert no unexpected calls):
 *
 * - GET  /rest/api/3/issue/{keyOrId}[?fields=...]          -> { id, key, fields }
 * - PUT  /rest/api/3/issue/{keyOrId}  { update: { labels: [{ add } | { remove }] } } -> 204 (labels only)
 * - GET  /rest/api/3/issue/{keyOrId}/comment?startAt=&maxResults=  -> { startAt, maxResults, total, comments }
 * - GET  /rest/api/3/issue/{keyOrId}/properties/{prop}     -> { key, value } | 404
 * - PUT  /rest/api/3/issue/{keyOrId}/properties/{prop}     (body = value) -> 200
 * - POST /rest/servicedeskapi/request/{keyOrId}/comment   { body, public } -> { id, body, public, author, created }
 * - POST /rest/api/3/search/jql   { jql, maxResults, nextPageToken? } -> { issues: [{ id, key, fields }], nextPageToken? }
 *        (honors `project = X`, `labels = x`, `labels != x` / `labels not in (x)`, and ORDER BY created ASC|DESC)
 * - GET  /rest/api/3/project/search  -> { values: [{ key, name }] }
 * - GET  /rest/api/3/mypermissions?issueKey=K&permissions=BROWSE_PROJECTS -> { permissions: { BROWSE_PROJECTS: { havePermission } } }
 *        (also ADMINISTER, and ADMINISTER_PROJECTS with projectKey=P, from `siteAdmins` and `projectAdmins`;
 *        BROWSE_PROJECTS with projectKey=P is allowed unless listed in `projectBrowseDenied`)
 * - POST /rest/api/3/issue/bulkfetch   { issueIdsOrKeys (max 100) } -> { issues: [{ id, key, fields }], issueErrors }
 *        (a `user` call lists denied issues under issueErrors, like a missing one)
 *
 * Comment and description bodies are ADF; `adf(text)` builds one paragraph per line.
 */
import type { JiraClient, JiraRequest } from '../../src/platform/jira';

export interface AdfDoc {
  type: 'doc';
  version: 1;
  content: unknown[];
}

export function adf(text: string): AdfDoc {
  return {
    type: 'doc',
    version: 1,
    content: text.split('\n').map((line) => ({
      type: 'paragraph',
      content: line ? [{ type: 'text', text: line }] : [],
    })),
  };
}

export interface FakeComment {
  id: string;
  author: { accountId: string; displayName: string; accountType: 'atlassian' | 'customer' | 'app' };
  created: string;
  body: AdfDoc;
  jsdPublic: boolean;
}

export interface FakeIssue {
  id: string;
  key: string;
  fields: {
    summary: string;
    description: AdfDoc | null;
    created: string;
    labels: string[];
    project: { key: string; name: string };
    issuetype: { name: string };
    reporter: { accountId: string; displayName: string };
  };
  comments: FakeComment[];
  properties: Record<string, unknown>;
}

export interface FakeJira {
  client: JiraClient;
  issues: FakeIssue[];
  projects: { key: string; name: string }[];
  calls: JiraRequest[];
  /** The accountId the app posts as. */
  appAccountId: string;
  addIssue(p: {
    key: string;
    summary?: string;
    description?: string;
    created: string;
    labels?: string[];
    reporterAccountId?: string;
  }): FakeIssue;
  addComment(
    issueKey: string,
    p: { text: string; created: string; accountId?: string; role?: 'customer' | 'agent' | 'app'; public?: boolean },
  ): FakeComment;
  /** Deny BROWSE_PROJECTS for one account on one issue (default: allowed). */
  denyView(accountId: string, issueKey: string): void;
  /** The account a `user` call acts as (default 'user-1'). */
  actingAccountId: string;
  /** Next POST to the JSM comment route fails with this status (once). */
  failNextCommentWith: number | null;
  /** Every bulk fetch fails with this status while set (default null). */
  failBulkFetchWith: number | null;
  /** Accounts with the global ADMINISTER permission (default: the default acting account). */
  siteAdmins: Set<string>;
  /** `${accountId}|${projectKey}` pairs with ADMINISTER_PROJECTS (default: none). */
  projectAdmins: Set<string>;
  /** `${accountId}|${projectKey}` pairs denied BROWSE_PROJECTS on a project (default: none). */
  projectBrowseDenied: Set<string>;
}

export function createFakeJira(opts: { now?: () => string } = {}): FakeJira {
  const now = opts.now ?? (() => new Date().toISOString());
  const issues: FakeIssue[] = [];
  const projects: { key: string; name: string }[] = [];
  const calls: JiraRequest[] = [];
  const denied = new Set<string>();
  let nextId = 10000;
  let nextComment = 20000;

  const find = (keyOrId: string) => issues.find((i) => i.key === keyOrId || i.id === keyOrId);
  const json = (status: number, body: unknown = null) => ({ status, json: body });

  const fake: FakeJira = {
    issues,
    projects,
    calls,
    appAccountId: 'app-dayzero',
    actingAccountId: 'user-1',
    failNextCommentWith: null,
    failBulkFetchWith: null,
    siteAdmins: new Set(['user-1']),
    projectAdmins: new Set(),
    projectBrowseDenied: new Set(),
    addIssue(p) {
      const projectKey = p.key.split('-')[0]!;
      if (!projects.some((x) => x.key === projectKey)) projects.push({ key: projectKey, name: `${projectKey} support` });
      const issue: FakeIssue = {
        id: String(nextId++),
        key: p.key,
        fields: {
          summary: p.summary ?? p.key,
          description: p.description === undefined ? null : adf(p.description),
          created: p.created,
          labels: p.labels ?? [],
          project: { key: projectKey, name: projects.find((x) => x.key === projectKey)!.name },
          issuetype: { name: 'Get help' },
          reporter: { accountId: p.reporterAccountId ?? 'customer-1', displayName: 'Customer' },
        },
        comments: [],
        properties: {},
      };
      issues.push(issue);
      return issue;
    },
    addComment(issueKey, p) {
      const issue = find(issueKey);
      if (!issue) throw new Error(`fake jira: no issue ${issueKey}`);
      const role = p.role ?? 'customer';
      const c: FakeComment = {
        id: String(nextComment++),
        author: {
          accountId: p.accountId ?? (role === 'app' ? fake.appAccountId : role === 'agent' ? 'agent-1' : 'customer-1'),
          displayName: role,
          accountType: role === 'app' ? 'app' : role === 'customer' ? 'customer' : 'atlassian',
        },
        created: p.created,
        body: adf(p.text),
        jsdPublic: p.public ?? true,
      };
      issue.comments.push(c);
      return c;
    },
    denyView(accountId, issueKey) {
      denied.add(`${accountId}|${issueKey}`);
    },
    client: async (req) => {
      calls.push(structuredClone(req));
      const [pathOnly, query = ''] = req.path.split('?');
      const q = new URLSearchParams(query);
      const parts = pathOnly!.split('/').filter(Boolean).map(decodeURIComponent);
      // ['rest', 'api', '3', 'issue', key, ...]
      if (parts[0] !== 'rest') return json(404);

      if (parts[1] === 'api' && parts[3] === 'issue' && parts[4] === 'bulkfetch' && req.method === 'POST') {
        if (fake.failBulkFetchWith !== null) return json(fake.failBulkFetchWith);
        const body = req.body as { issueIdsOrKeys: string[] };
        if (body.issueIdsOrKeys.length > 100) return json(400, { errorMessages: ['Too many issues'] });
        const out: { id: string; key: string; fields: { summary: string } }[] = [];
        const issueErrors: { issueIdOrKey: string }[] = [];
        for (const k of body.issueIdsOrKeys) {
          const issue = find(k);
          const hidden = !issue || (req.as === 'user' && denied.has(`${fake.actingAccountId}|${issue.key}`));
          if (hidden) issueErrors.push({ issueIdOrKey: k });
          else out.push({ id: issue.id, key: issue.key, fields: { summary: issue.fields.summary } });
        }
        return json(200, { issues: out, issueErrors });
      }

      if (parts[1] === 'api' && parts[3] === 'issue' && parts[4]) {
        const issue = find(parts[4]);
        if (!issue) return json(404, { errorMessages: ['Issue does not exist'] });
        if (req.as === 'user' && denied.has(`${fake.actingAccountId}|${issue.key}`)) return json(404);
        if (parts.length === 5 && req.method === 'GET') {
          return json(200, { id: issue.id, key: issue.key, fields: structuredClone(issue.fields) });
        }
        if (parts.length === 5 && req.method === 'PUT') {
          const ops = (req.body as { update?: { labels?: { add?: string; remove?: string }[] } }).update?.labels ?? [];
          for (const op of ops) {
            if (op.add && !issue.fields.labels.includes(op.add)) issue.fields.labels.push(op.add);
            if (op.remove) issue.fields.labels = issue.fields.labels.filter((l) => l !== op.remove);
          }
          return json(204);
        }
        if (parts[5] === 'comment' && req.method === 'GET') {
          const startAt = Number(q.get('startAt') ?? 0);
          const maxResults = Number(q.get('maxResults') ?? 50);
          const sorted = [...issue.comments].sort((a, b) => a.created.localeCompare(b.created));
          return json(200, {
            startAt,
            maxResults,
            total: sorted.length,
            comments: structuredClone(sorted.slice(startAt, startAt + maxResults)),
          });
        }
        if (parts[5] === 'properties' && parts[6]) {
          if (req.method === 'GET') {
            return parts[6] in issue.properties
              ? json(200, { key: parts[6], value: structuredClone(issue.properties[parts[6]]) })
              : json(404);
          }
          if (req.method === 'PUT') {
            issue.properties[parts[6]] = structuredClone(req.body);
            return json(200);
          }
        }
      }

      if (parts[1] === 'servicedeskapi' && parts[2] === 'request' && parts[4] === 'comment' && req.method === 'POST') {
        const issue = find(parts[3]!);
        if (!issue) return json(404);
        if (fake.failNextCommentWith !== null) {
          const status = fake.failNextCommentWith;
          fake.failNextCommentWith = null;
          return json(status);
        }
        const body = req.body as { body: string; public: boolean };
        const c = fake.addComment(issue.key, {
          text: body.body,
          created: now(),
          accountId: req.as === 'user' ? fake.actingAccountId : fake.appAccountId,
          role: req.as === 'user' ? 'agent' : 'app',
          public: body.public,
        });
        return json(201, { id: c.id, body: body.body, public: body.public, author: c.author, created: { iso8601: c.created } });
      }

      if (parts[1] === 'api' && parts[3] === 'search' && parts[4] === 'jql' && req.method === 'POST') {
        const body = req.body as { jql: string; maxResults?: number; nextPageToken?: string };
        let list = [...issues];
        const proj = /project\s*=\s*"?([A-Z0-9]+)"?/i.exec(body.jql);
        if (proj) list = list.filter((i) => i.fields.project.key === proj[1]);
        const labelEq = /labels\s*=\s*"?([\w-]+)"?/i.exec(body.jql);
        if (labelEq) list = list.filter((i) => i.fields.labels.includes(labelEq[1]!));
        const labelNot = /labels\s*(?:!=|not in\s*\()\s*"?([\w-]+)"?/i.exec(body.jql);
        if (labelNot) list = list.filter((i) => !i.fields.labels.includes(labelNot[1]!));
        const desc = /order by created desc/i.test(body.jql);
        list.sort((a, b) => a.fields.created.localeCompare(b.fields.created) * (desc ? -1 : 1));
        const start = Number(body.nextPageToken ?? 0);
        const max = body.maxResults ?? 50;
        const page = list.slice(start, start + max);
        const more = start + max < list.length;
        return json(200, {
          issues: page.map((i) => ({ id: i.id, key: i.key, fields: structuredClone(i.fields) })),
          ...(more ? { nextPageToken: String(start + max) } : {}),
        });
      }

      if (parts[1] === 'api' && parts[3] === 'project' && parts[4] === 'search' && req.method === 'GET') {
        return json(200, { values: structuredClone(projects), isLast: true });
      }

      if (parts[1] === 'api' && parts[3] === 'mypermissions' && req.method === 'GET') {
        const wanted = (q.get('permissions') ?? '').split(',');
        const permissions: Record<string, { havePermission: boolean }> = {};
        if (wanted.includes('BROWSE_PROJECTS')) {
          const key = q.get('issueKey');
          const project = q.get('projectKey');
          permissions.BROWSE_PROJECTS = {
            havePermission:
              key !== null
                ? Boolean(find(key)) && !denied.has(`${fake.actingAccountId}|${key}`)
                : project !== null && !fake.projectBrowseDenied.has(`${fake.actingAccountId}|${project}`),
          };
        }
        if (wanted.includes('ADMINISTER')) permissions.ADMINISTER = { havePermission: fake.siteAdmins.has(fake.actingAccountId) };
        if (wanted.includes('ADMINISTER_PROJECTS')) {
          const project = q.get('projectKey') ?? '';
          permissions.ADMINISTER_PROJECTS = { havePermission: fake.projectAdmins.has(`${fake.actingAccountId}|${project}`) };
        }
        return json(200, { permissions });
      }

      return json(404);
    },
  };
  return fake;
}
