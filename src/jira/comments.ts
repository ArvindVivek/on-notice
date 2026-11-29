/**
 * Jira comments: read every comment on a request (paged), and post a public reply to
 * the customer through the JSM API (WP6).
 */
import { jiraOk } from '../platform/jira';

/** One comment as Jira Cloud REST v3 returns it (only the fields On Notice reads). */
export interface JiraComment {
  id: string;
  author?: { accountId?: string; displayName?: string; accountType?: string } | null;
  /** Jira's own format, for example "2026-12-03T10:15:00.000+0000". */
  created: string;
  /** ADF document. */
  body: unknown;
  /** JSM only: false for an internal note. Missing on non-JSM projects. */
  jsdPublic?: boolean;
}

interface CommentPage {
  startAt?: number;
  maxResults?: number;
  total?: number;
  comments?: JiraComment[];
}

/**
 * Comments per page. Jira Cloud caps maxResults on this route; 100 keeps a long thread
 * to a few calls without relying on a larger server cap. Shorter pages are handled.
 */
const COMMENT_PAGE_SIZE = 100;

/** Safety stop for a server that keeps paging forever: 200 pages is 20,000 comments. */
const MAX_COMMENT_PAGES = 200;

/** Every comment on the issue, oldest first, following startAt/maxResults until done. */
export async function fetchAllComments(issueIdOrKey: string, as: 'app' | 'user' = 'app'): Promise<JiraComment[]> {
  const all: JiraComment[] = [];
  let startAt = 0;
  for (let page = 0; page < MAX_COMMENT_PAGES; page++) {
    const res = (await jiraOk({
      as,
      method: 'GET',
      path: `/rest/api/3/issue/${encodeURIComponent(issueIdOrKey)}/comment?startAt=${startAt}&maxResults=${COMMENT_PAGE_SIZE}&orderBy=created`,
    })) as CommentPage | null;
    const comments = res?.comments ?? [];
    all.push(...comments);
    startAt += comments.length;
    const total = res?.total ?? startAt;
    if (comments.length === 0 || startAt >= total) return all;
  }
  return all;
}

/**
 * Posts a reply the customer can see, as the person who clicked (so it shows their name
 * and follows their permissions). Throws JiraError on a non-2xx status.
 */
export async function postPublicReply(issueKey: string, text: string): Promise<{ commentId: string }> {
  const res = (await jiraOk({
    as: 'user',
    method: 'POST',
    path: `/rest/servicedeskapi/request/${encodeURIComponent(issueKey)}/comment`,
    body: { body: text, public: true },
  })) as { id?: string | number } | null;
  if (res?.id === undefined || res.id === null) throw new Error('JSM comment response had no id');
  return { commentId: String(res.id) };
}
