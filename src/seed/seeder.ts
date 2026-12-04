/**
 * The sample-data seeder (design 4, WP4). It turns seed/requests.json into 40 tagged
 * service requests: the description first, then each later message as a comment, one
 * parent at a time and in order. Every kit call is idempotent by seed key, so a re-run
 * creates nothing new. Seeding never screens a request and never starts `dz.eval`.
 */
import bundledSeed from '../../seed/requests.json';
import { SAMPLE_LABEL, SAMPLE_SEED_TAG } from '../config';
import { addBusinessDays } from '../domain/clock';
import type { SeedFile, SeedRequest } from '../domain/types';
import { setDemoTimeline } from '../jira/properties';
import { jira, JiraError, jiraOk } from '../platform/jira';
import { ensureComment, ensureRequest, getServiceDeskId, kitUserError, removeAll, withSeedTag } from '../platform/kit';
import { now } from '../platform/time';

export const BUNDLED_SEED = bundledSeed as unknown as SeedFile;

/**
 * Spike S2 fallback. When it is on, comments are not posted: the whole conversation goes
 * into the description as dated lines ("Customer, Dec 3: text") that segments.ts
 * parseTranscript reads back as one segment per line. Off by default: the S2 spike found
 * that the kit's seeded comments work, and a real comment keeps its own time.
 */
export const SEED_FLAGS = { transcriptFallback: false };

export interface SeedRunResult {
  /** Seed external key to Jira issue key, for every request ensured in this run. */
  issueKeys: Record<string, string>;
  /** External keys left out through `skipExternalKeys`. */
  skipped: string[];
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function todayYmd(): string {
  return now().toISOString().slice(0, 10);
}

/** "Dec 3" for a UTC calendar date such as "2026-12-03". */
function monthDay(ymd: string): string {
  return `${MONTHS[Number(ymd.slice(5, 7)) - 1]} ${Number(ymd.slice(8, 10))}`;
}

/**
 * The transcript form of a request. Each line is "Customer, Dec 3: text" or "Agent, Dec 3: text".
 * With the demo timeline the date is the shifted one; with real dates every line is today.
 */
export function toTranscript(request: SeedRequest, demoTimeline: boolean): string {
  return request.segments
    .map((s) => {
      const ymd = demoTimeline ? addBusinessDays(todayYmd(), -s.demoOffsetBusinessDays) : todayYmd();
      return `${s.authorRole === 'customer' ? 'Customer' : 'Agent'}, ${monthDay(ymd)}: ${s.text}`;
    })
    .join('\n');
}

/**
 * Maps the seed's request type names to the service desk's own ids. A name the desk does
 * not have falls back to the desk's first request type, so any project can hold the sample.
 */
async function requestTypeIds(serviceDeskId: string, names: string[]): Promise<Map<string, string>> {
  const path = `/rest/servicedeskapi/servicedesk/${encodeURIComponent(serviceDeskId)}/requesttype?limit=100`;
  const res = await jira({ as: 'app', method: 'GET', path });
  if (res.status < 200 || res.status > 299) throw new JiraError(res.status, path);
  const types = ((res.json as { values?: { id?: unknown; name?: unknown }[] } | null)?.values ?? []).filter(
    (t): t is { id: string; name: string } => typeof t.id === 'string' && typeof t.name === 'string',
  );
  const first = types[0];
  if (!first) throw kitUserError('This project has no request types yet. Add one in the project settings, then try again.');
  const out = new Map<string, string>();
  for (const name of names) {
    out.set(name, (types.find((t) => t.name.toLowerCase() === name.toLowerCase()) ?? first).id);
  }
  return out;
}

/**
 * Step 1: ensures every request and its comments, all tagged `dz-sample`. Safe to repeat.
 * Comments go in one parent at a time, in order, public so a customer message reads as
 * the customer's (the app is still the author; segments.ts takes the role from the seed file).
 */
export async function seedRequests(
  projectKey: string,
  opts: { skipExternalKeys?: string[]; file?: SeedFile; transcript?: boolean; demoTimeline?: boolean } = {},
): Promise<SeedRunResult> {
  const file = opts.file ?? BUNDLED_SEED;
  const transcript = opts.transcript ?? SEED_FLAGS.transcriptFallback;
  const skip = new Set(opts.skipExternalKeys ?? []);
  const wanted = file.requests.filter((r) => !skip.has(r.externalKey));

  return withSeedTag(SAMPLE_SEED_TAG, async () => {
    const serviceDeskId = await getServiceDeskId(projectKey);
    const typeIds = await requestTypeIds(serviceDeskId, [...new Set(wanted.map((r) => r.requestType))]);
    const issueKeys: Record<string, string> = {};
    for (const request of wanted) {
      const [first, ...rest] = request.segments;
      if (!first || first.ref !== 'desc') throw new Error(`Seed request ${request.externalKey} must start with a "desc" segment`);
      const description = transcript ? toTranscript(request, opts.demoTimeline ?? false) : first.text;
      issueKeys[request.externalKey] = await ensureRequest(request.externalKey, serviceDeskId, {
        requestTypeId: typeIds.get(request.requestType)!,
        summary: request.summary,
        description,
      });
      // The label goes on with an issue edit, not in the request form: JSM refuses a field the
      // request type form lacks (live 400 "The field 'labels' is not valid for this request type").
      // Adding a label that is already there changes nothing, so a re-run stays idempotent.
      await jiraOk({
        as: 'app',
        method: 'PUT',
        path: `/rest/api/3/issue/${encodeURIComponent(issueKeys[request.externalKey]!)}`,
        body: { update: { labels: [{ add: SAMPLE_LABEL }] } },
      });
      if (transcript) continue;
      for (const seg of rest) {
        await ensureComment(`${request.externalKey}:${seg.ref}`, request.externalKey, seg.text, { visibility: 'public' });
      }
    }
    return { issueKeys, skipped: file.requests.filter((r) => skip.has(r.externalKey)).map((r) => r.externalKey) };
  });
}

/**
 * Step 2 (judges' sites only): writes `dayzero.demoTimeline` for each request, keyed by
 * segment ref. The file holds positive business days before seeding; the property holds
 * the negative offsets the clock expects.
 */
export async function writeTimelines(issueKeys: Record<string, string>, file: SeedFile = BUNDLED_SEED): Promise<number> {
  let written = 0;
  for (const request of file.requests) {
    const issueKey = issueKeys[request.externalKey];
    if (!issueKey) continue;
    const offsets: Record<string, number> = {};
    for (const seg of request.segments) offsets[seg.ref] = -seg.demoOffsetBusinessDays;
    await setDemoTimeline(issueKey, offsets);
    written++;
  }
  return written;
}

/** Removes everything tagged `dz-sample` (requests and comments). Case rows are the caller's. */
export function removeSampleRequests(): Promise<{ removed: number }> {
  return removeAll(SAMPLE_SEED_TAG);
}
