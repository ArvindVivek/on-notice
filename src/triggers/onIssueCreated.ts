/**
 * `avi:jira:created:issue` (design 2.6): enqueue `dz.screen` with the key
 * `screen:<issueId>:desc`, unless the request is outside the chosen project or is a
 * sample request.
 *
 * The cheapest correct skip check: the project and the `dz-sample` label usually come in
 * the event's own `issue.fields`, so the check costs one KVS read (settings) and no Jira
 * call. Only when the event lacks them is there one Jira GET for just `project,labels`.
 * It never calls loadSegments, which would read every comment and the seed table.
 * The label is the marker: the seeder adds it with an issue edit right after creating each
 * sample request (seeder.ts; JSM refuses labels on the request form), one call before the
 * seed tag in kit_seed_object. Both follow the create, so the skip relies on the event
 * arriving after the edit. Live on cg26-build (2026-12-03) the event came later every
 * time: 0 of 40 sample requests were screened, while a hand-written one was within a minute.
 */
import { SAMPLE_LABEL } from '../config';
import { jiraOk } from '../platform/jira';
import { getSettings } from '../store/settings';
import { enqueueScreen } from '../jobs/screenJob';

/** The parts of a Forge Jira issue event On Notice reads. */
export interface TriggerIssue {
  id: string;
  key: string;
  fields?: { project?: { key?: string }; labels?: string[] };
}

export interface IssueCreatedEvent {
  issue: TriggerIssue;
}

interface IssueFacts {
  projectKey: string | undefined;
  labels: string[];
}

async function factsOf(issue: TriggerIssue): Promise<IssueFacts> {
  const projectKey = issue.fields?.project?.key;
  const labels = issue.fields?.labels;
  if (projectKey !== undefined && Array.isArray(labels)) return { projectKey, labels };
  const res = (await jiraOk({
    as: 'app',
    method: 'GET',
    path: `/rest/api/3/issue/${encodeURIComponent(issue.id)}?fields=project,labels`,
  })) as { fields?: { project?: { key?: string }; labels?: string[] } } | null;
  return { projectKey: res?.fields?.project?.key ?? projectKey, labels: res?.fields?.labels ?? labels ?? [] };
}

/** True when a trigger should screen this request: the chosen project and not sample data. */
export async function shouldScreen(issue: TriggerIssue): Promise<boolean> {
  const { projectKey } = await getSettings();
  if (!projectKey) return false;
  // A key like "CF-12" already names a foreign project; that needs no Jira call either.
  if (issue.key && !issue.key.startsWith(`${projectKey}-`)) return false;
  const facts = await factsOf(issue);
  if (facts.projectKey !== projectKey) return false;
  return !facts.labels.includes(SAMPLE_LABEL);
}

export async function onIssueCreated(event: IssueCreatedEvent): Promise<void> {
  if (!event?.issue?.id) return;
  if (!(await shouldScreen(event.issue))) return;
  await enqueueScreen({ id: String(event.issue.id), key: event.issue.key }, 'desc', null);
}
