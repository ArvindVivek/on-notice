/**
 * `avi:jira:commented:issue` (design 2.6): enqueue `dz.screen` with the key
 * `screen:<issueId>:<commentId>`. The screen reads the whole thread, so a detail in a
 * later message is seen in context. Agent comments are screened too: "Customer called,
 * says she got a rash" is a report received by personnel.
 *
 * Skipped: comments the app wrote (its follow-ups and seeded comments), requests outside
 * the chosen project, and sample requests (same check as onIssueCreated).
 */
import { enqueueScreen } from '../jobs/screenJob';
import { shouldScreen, type TriggerIssue } from './onIssueCreated';

export interface CommentEvent {
  issue: TriggerIssue;
  comment: { id: string | number; author?: { accountId?: string; accountType?: string } | null };
}

/** The comment author is the app. segments.ts uses the same test for the 'app' role. */
export function isAppComment(comment: CommentEvent['comment']): boolean {
  return comment.author?.accountType === 'app';
}

export async function onComment(event: CommentEvent): Promise<void> {
  if (!event?.issue?.id || event.comment?.id === undefined) return;
  if (isAppComment(event.comment)) return;
  if (!(await shouldScreen(event.issue))) return;
  await enqueueScreen({ id: String(event.issue.id), key: event.issue.key }, String(event.comment.id), null);
}
