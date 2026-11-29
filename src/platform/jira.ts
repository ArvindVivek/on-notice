/**
 * Jira REST adapter. App code calls `jira()` with an already-encoded path; the real
 * client (src/platform/forge/jira.ts) is bound by src/runtime.ts, and tests bind
 * `test/fakes/jira.ts`. `as: 'user'` acts as the person who clicked (permission
 * checks follow them); `as: 'app'` acts as the app (triggers, jobs, seeding).
 */
export interface JiraRequest {
  as: 'app' | 'user';
  method: 'GET' | 'POST' | 'PUT' | 'DELETE';
  /** Starts with /rest/. Callers encode path parts with encodeURIComponent. */
  path: string;
  body?: unknown;
}

export interface JiraResponse {
  status: number;
  /** Parsed JSON body, or null for an empty body (204). */
  json: unknown;
}

export type JiraClient = (req: JiraRequest) => Promise<JiraResponse>;

let client: JiraClient | null = null;

export function setJiraClient(c: JiraClient): void {
  client = c;
}

export function jira(req: JiraRequest): Promise<JiraResponse> {
  if (!client) throw new Error('jira adapter used before setJiraClient()');
  return client(req);
}

/** Thrown for a non-2xx response the caller did not expect. The message holds no ticket content. */
export class JiraError extends Error {
  constructor(
    readonly status: number,
    readonly path: string,
  ) {
    super(`Jira ${status} on ${path.split('?')[0]}`);
    this.name = 'JiraError';
  }
}

/** `jira()` that throws JiraError unless the status is 2xx. */
export async function jiraOk(req: JiraRequest): Promise<unknown> {
  const res = await jira(req);
  if (res.status < 200 || res.status > 299) throw new JiraError(res.status, req.path);
  return res.json;
}
