/**
 * Reads a request as segments: the description, then each comment, as plain text with an
 * author role and a time (design 2.3). Sample requests (seed tag `dz-sample`) also get:
 * - the demo timeline: business-day offsets from today, keeping the real time of day;
 * - seeded comment roles from seed/requests.json, because the app is their author (kit C13);
 * - the S2 fallback: a dated transcript in the description becomes one segment per line.
 * Real requests are never shifted.
 */
import bundledSeed from '../../seed/requests.json';
import { SAMPLE_SEED_TAG } from '../config';
import { addBusinessDays } from '../domain/clock';
import type { Segment, SeedFile, SeedRequest } from '../domain/types';
import { jira, jiraOk } from '../platform/jira';
import { execute } from '../platform/sql';
import { now } from '../platform/time';
import { fetchAllComments, type JiraComment } from './comments';
import { getDemoTimeline } from './properties';

// ---------------------------------------------------------------- seed file (injectable)

const BUNDLED_SEED = bundledSeed as unknown as SeedFile;
let seedFile: SeedFile = BUNDLED_SEED;

/** Tests supply their own seed data; null restores the bundled seed/requests.json. */
export function setSeedFile(file: SeedFile | null): void {
  seedFile = file ?? BUNDLED_SEED;
}

// ---------------------------------------------------------------- ADF to plain text

interface AdfNode {
  type?: string;
  text?: string;
  attrs?: Record<string, unknown>;
  content?: AdfNode[];
}

/** Nodes whose children are inline (text, mentions, breaks), so they join with nothing. */
const INLINE_PARENTS = new Set(['paragraph', 'heading']);

function str(v: unknown): string {
  return typeof v === 'string' ? v : '';
}

function render(node: AdfNode): string {
  const kids = node.content ?? [];
  switch (node.type) {
    case 'text':
      return node.text ?? '';
    case 'hardBreak':
      return '\n';
    case 'mention': {
      const name = str(node.attrs?.text) || str(node.attrs?.displayName) || 'user';
      return `@${name.replace(/^@/, '')}`;
    }
    case 'emoji':
      return str(node.attrs?.text) || str(node.attrs?.shortName);
    case 'inlineCard':
    case 'blockCard':
    case 'embedCard':
      return str(node.attrs?.url);
    case 'status':
      return str(node.attrs?.text);
    case 'date': {
      const ms = Number(node.attrs?.timestamp);
      return Number.isFinite(ms) ? new Date(ms).toISOString().slice(0, 10) : '';
    }
    case 'rule':
    case 'media':
    case 'mediaSingle':
    case 'mediaGroup':
    case 'mediaInline':
      return '';
    case 'codeBlock':
      return kids.map(render).join('');
    case 'bulletList':
      return kids.map((li) => `- ${render(li)}`).join('\n');
    case 'orderedList': {
      const start = Number(node.attrs?.order ?? 1);
      const first = Number.isFinite(start) ? start : 1;
      return kids.map((li, i) => `${first + i}. ${render(li)}`).join('\n');
    }
    default:
      if (node.type && INLINE_PARENTS.has(node.type)) return kids.map(render).join('');
      if (kids.length === 0) return node.text ?? '';
      // doc, listItem, blockquote, panel, table cells and anything new: block children, one per line.
      return kids.map(render).join('\n');
  }
}

/** Collapses runs of whitespace inside each line, trims lines and drops empty ones. */
export function normalizeWhitespace(text: string): string {
  return text
    .split('\n')
    .map((line) => line.replace(/\s+/g, ' ').trim())
    .filter((line) => line.length > 0)
    .join('\n');
}

/** ADF (or a plain string) to whitespace-normalized plain text; one line per block. */
export function adfToText(doc: unknown): string {
  if (typeof doc === 'string') return normalizeWhitespace(doc);
  if (!doc || typeof doc !== 'object') return '';
  return normalizeWhitespace(render(doc as AdfNode));
}

// ---------------------------------------------------------------- seed lookup

interface SeedInfo {
  tag: string | null;
  externalKey: string;
  /** Jira comment id to its seed key (kit_seed_object.external_key). */
  commentKeys: Map<string, string>;
}

/**
 * Finds the request's kit_seed_object row (by key or id) and its seeded comments. A
 * missing table means nothing was ever seeded, so the request is treated as real: the
 * safe direction, because On Notice never shifts dates on a real request.
 */
async function lookupSeed(issueKey: string, issueId: string): Promise<SeedInfo | null> {
  let rows: Record<string, unknown>[];
  try {
    rows = (
      await execute('SELECT type, seed_tag, external_key FROM kit_seed_object WHERE object_id IN (?, ?)', [issueKey, issueId])
    ).rows;
  } catch (err) {
    console.warn('on-notice: seed lookup failed; treating the request as real', err);
    return null;
  }
  const row = rows.find((r) => r.type === 'request' || r.type === 'issue');
  if (!row || typeof row.external_key !== 'string') return null;
  const externalKey = row.external_key;
  const children = (
    await execute('SELECT type, object_id, external_key FROM kit_seed_object WHERE parent_key = ?', [externalKey])
  ).rows;
  const commentKeys = new Map<string, string>();
  for (const c of children) {
    if (c.type === 'comment' && typeof c.external_key === 'string') commentKeys.set(String(c.object_id), c.external_key);
  }
  return { tag: typeof row.seed_tag === 'string' ? row.seed_tag : null, externalKey, commentKeys };
}

/** "H1:m2" (or "H1-m2", "H1/m2") under parent "H1" gives "m2". */
function refFromSeedKey(key: string, parentKey: string): string {
  const rest = key.startsWith(parentKey) ? key.slice(parentKey.length) : key;
  return rest.replace(/^[^A-Za-z0-9]+/, '');
}

// ---------------------------------------------------------------- times

/** Jira writes "+0000" offsets; Date wants "+00:00". Returns a canonical ISO instant. */
function toIso(jiraTime: string): string {
  const d = new Date(jiraTime.replace(/([+-]\d{2})(\d{2})$/, '$1:$2'));
  if (Number.isNaN(d.getTime())) throw new Error(`Unreadable Jira time: ${jiraTime}`);
  return d.toISOString();
}

/** UTC calendar date of the pinned clock, the day the demo offsets count back from. */
function todayYmd(): string {
  return now().toISOString().slice(0, 10);
}

/** Moves an instant to `offset` business days from today, keeping its UTC time of day. */
function shift(realIso: string, offset: number): string {
  return `${addBusinessDays(todayYmd(), offset)}${realIso.slice(10)}`;
}

// ---------------------------------------------------------------- S2 transcript fallback

const MONTHS: Record<string, number> = {
  jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12,
};

/** "Customer, Dec 3: text" or "Agent, Dec 4: text". */
const TRANSCRIPT_LINE =
  /^([A-Za-z][A-Za-z .&'-]{0,40}?),\s*(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\.?\s+(\d{1,2})\s*:\s*(.*)$/i;

interface TranscriptLine {
  role: 'customer' | 'agent';
  month: number;
  day: number;
  text: string;
}

/** The lines, or null when the description does not open with a dated transcript line. */
export function parseTranscript(text: string): TranscriptLine[] | null {
  const lines = text.split('\n');
  if (!lines[0] || !TRANSCRIPT_LINE.test(lines[0])) return null;
  const out: TranscriptLine[] = [];
  for (const line of lines) {
    const m = TRANSCRIPT_LINE.exec(line);
    if (m) {
      out.push({
        role: /^customer$/i.test(m[1]!.trim()) ? 'customer' : 'agent',
        month: MONTHS[m[2]!.slice(0, 3).toLowerCase()]!,
        day: Number(m[3]),
        text: m[4]!.trim(),
      });
    } else {
      // A line without a speaker continues the previous message.
      const last = out[out.length - 1]!;
      last.text = last.text ? `${last.text}\n${line}` : line;
    }
  }
  return out;
}

/** The transcript's own date at the request's time of day, in the latest year not after the request. */
function transcriptDate(line: TranscriptLine, createdIso: string): string {
  const year = Number(createdIso.slice(0, 4));
  const mmdd = `${String(line.month).padStart(2, '0')}-${String(line.day).padStart(2, '0')}`;
  const sameYear = `${year}-${mmdd}`;
  const ymd = sameYear > createdIso.slice(0, 10) ? `${year - 1}-${mmdd}` : sameYear;
  return `${ymd}${createdIso.slice(10)}`;
}

// ---------------------------------------------------------------- loadSegments

interface JiraIssue {
  id: string;
  key: string;
  fields: {
    summary?: string;
    description?: unknown;
    created: string;
    reporter?: { accountId?: string } | null;
    project?: { key?: string };
  };
}

function commentRole(c: JiraComment, requesterAccountId: string): Segment['authorRole'] {
  if (c.author?.accountType === 'app') return 'app';
  if (requesterAccountId && c.author?.accountId === requesterAccountId && c.jsdPublic !== false) return 'customer';
  return 'agent';
}

export async function loadSegments(issueIdOrKey: string): Promise<{
  segments: Segment[];
  requesterAccountId: string;
  projectKey: string;
  summary: string;
  seedTag: string | null;
}> {
  const issue = (await jiraOk({
    as: 'app',
    method: 'GET',
    path: `/rest/api/3/issue/${encodeURIComponent(issueIdOrKey)}?fields=summary,description,created,reporter,project`,
  })) as JiraIssue;
  const comments = await fetchAllComments(issue.key);
  const seed = await lookupSeed(issue.key, issue.id);
  const seedTag = seed?.tag ?? null;
  const isSample = seedTag === SAMPLE_SEED_TAG;
  const timeline = isSample ? await getDemoTimeline(issue.key) : null;
  const seedRequest: SeedRequest | undefined = isSample
    ? seedFile.requests.find((r) => r.externalKey === seed?.externalKey)
    : undefined;
  const requesterAccountId = issue.fields.reporter?.accountId ?? '';
  const createdIso = toIso(issue.fields.created);

  const timed = (realIso: string, keys: (string | undefined)[]): string => {
    if (!timeline) return realIso;
    for (const k of keys) {
      if (k !== undefined && timeline[k] !== undefined) return shift(realIso, timeline[k]);
    }
    return realIso;
  };

  const segments: Segment[] = [];
  const descText = adfToText(issue.fields.description);
  const transcript = isSample && descText ? parseTranscript(descText) : null;
  if (transcript) {
    transcript.forEach((line, i) => {
      const id = i === 0 ? 'desc' : `desc-${i + 1}`;
      const realIso = transcriptDate(line, createdIso);
      segments.push({
        id,
        authorRole: line.role,
        createdAt: timed(realIso, [id, seedRequest?.segments[i]?.ref]),
        text: normalizeWhitespace(line.text),
      });
    });
  } else if (descText) {
    const seedDesc = seedRequest?.segments.find((s) => s.ref === 'desc');
    segments.push({
      id: 'desc',
      // The requester wrote the description; a seeded one takes its role from the seed file.
      authorRole: seedDesc?.authorRole ?? 'customer',
      createdAt: timed(createdIso, ['desc']),
      text: descText,
    });
  }

  for (const c of comments) {
    const text = adfToText(c.body);
    if (!text) continue;
    const id = String(c.id);
    const seedKey = isSample ? seed?.commentKeys.get(id) : undefined;
    const ref = seedKey !== undefined && seed ? refFromSeedKey(seedKey, seed.externalKey) : undefined;
    const seedSegment = ref !== undefined ? seedRequest?.segments.find((s) => s.ref === ref || s.ref === seedKey) : undefined;
    if (seedKey !== undefined && !seedSegment) {
      console.warn(`on-notice: seeded comment ${id} has no seed file entry; using its Jira author`);
    }
    segments.push({
      id,
      authorRole: seedSegment?.authorRole ?? commentRole(c, requesterAccountId),
      createdAt: timed(toIso(c.created), [ref, id]),
      text,
    });
  }

  return {
    segments,
    requesterAccountId,
    projectKey: issue.fields.project?.key ?? issue.key.split('-')[0] ?? '',
    summary: issue.fields.summary ?? '',
    seedTag,
  };
}

// ---------------------------------------------------------------- permissions

/** True when the person who clicked can browse the issue. Any non-2xx answer means no. */
export async function canUserView(issueKey: string): Promise<boolean> {
  const res = await jira({
    as: 'user',
    method: 'GET',
    path: `/rest/api/3/mypermissions?issueKey=${encodeURIComponent(issueKey)}&permissions=BROWSE_PROJECTS`,
  });
  if (res.status < 200 || res.status > 299) return false;
  const perms = (res.json as { permissions?: Record<string, { havePermission?: boolean }> } | null)?.permissions;
  return perms?.BROWSE_PROJECTS?.havePermission === true;
}
