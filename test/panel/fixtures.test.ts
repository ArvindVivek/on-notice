/**
 * Keeps the made-up panel views honest. The harness screenshots and the component tests are
 * only worth something if the fixtures could have come from the real backend, so every quote
 * is checked with the real `verify`, and every date and day count with the real clock on the
 * harness's "now". The fake API is checked against the real rules the same way.
 */
import { describe, expect, it } from 'vitest';
import type { PanelView } from '../../src/domain/api';
import { computeDue, daysLeft, formatLongDate, localDate } from '../../src/domain/clock';
import { verify } from '../../src/domain/quotes';
import { DETAIL_KEYS } from '../../src/domain/types';
import type { Segment } from '../../src/domain/types';
import { FAKE_LIMITS, createFakePanelApi, fakeInvoke } from '../../static/panel/src/dev/fakeApi';
import {
  CHECKING,
  CLEAR,
  ERROR,
  EU,
  FAKE_NOW,
  FAKE_PEOPLE,
  FAKE_TIME_ZONE,
  H1,
  H1_DECIDED,
  H2,
  H3,
  H3_ASKED,
  LATE,
  LIMIT,
  ME,
  NOT_CHECKED,
  SAM,
  SCENARIOS,
  scenarioById,
} from '../../static/panel/src/dev/fixtures';
import seedFile from '../../seed/requests.json';
import smokeFile from '../fixtures/smoke-llm.json';

// No DOM here: this file runs in plain Node, so it does not use the helpers that mount the panel.
function bodyOf(view: PanelView) {
  if (!view.body) throw new Error('This fixture is not a case.');
  return view.body;
}

const CASES = SCENARIOS.filter((s) => s.view.state === 'case').map((s) => [s.id, s.view] as [string, PanelView]);
const TODAY = localDate(FAKE_NOW, FAKE_TIME_ZONE);

function segmentOf(view: PanelView, id: string | null): Segment {
  const s = view.segments.find((x) => x.id === id);
  if (!s) throw new Error(`No message ${String(id)}`);
  return { id: s.id, text: s.text, authorRole: s.authorRole as Segment['authorRole'], createdAt: s.createdAt };
}

function rowOf(view: PanelView) {
  if (!view.caseRow) throw new Error('This fixture has no case row.');
  return view.caseRow;
}

describe('the harness clock', () => {
  it('is Thu, Dec 17, 2026 in New York, the day the video line is true', () => {
    expect(TODAY).toBe('2026-12-17');
    expect(formatLongDate(TODAY)).toBe('Thu, Dec 17, 2026');
  });

  it('gives H1 the numbers the video reads out: received 14 days ago, 5 business days left', () => {
    expect(rowOf(H1).daysInReview).toBe(14);
    expect(rowOf(H1).daysLeft).toEqual({ n: 5, unit: 'business', pastDue: false });
    expect(formatLongDate(rowOf(H1).dueIfSerious ?? '')).toBe('Thu, Dec 24, 2026');
  });
});

describe('the scenarios', () => {
  it('cover the three hero requests and every panel state', () => {
    const ids = SCENARIOS.map((s) => s.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ['h1', 'h2', 'h3']) expect(scenarioById(id).view.state).toBe('case');
    expect(new Set(SCENARIOS.map((s) => s.view.state))).toEqual(new Set(['not-checked', 'checking', 'clear', 'case', 'limit', 'error']));
    expect(scenarioById('no-such-scenario').id).toBe('h1');
    expect(scenarioById(null).id).toBe('h1');
  });

  it('give a quiet state no case, and a case both its row and its details', () => {
    for (const view of [NOT_CHECKED, CHECKING, CLEAR, LIMIT, ERROR]) {
      expect(view.caseRow).toBeUndefined();
      expect(view.body).toBeUndefined();
    }
    expect(CASES.length).toBeGreaterThanOrEqual(10);
    for (const [, view] of CASES) {
      expect(view.caseRow).toBeDefined();
      expect(view.body).toBeDefined();
      expect(view.segments.length).toBeGreaterThan(0);
      expect(view.segments.map((s) => s.label)).toEqual(view.segments.map((_, i) => `Message ${i + 1}`));
    }
  });

  it('name only made-up people the harness can look up', () => {
    expect(Object.keys(FAKE_PEOPLE).sort()).toEqual([ME, SAM].sort());
  });
});

describe.each(CASES)('fixture %s', (_id, view) => {
  const body = bodyOf(view);
  const row = rowOf(view);

  it('quotes only words the customer wrote', () => {
    const quotes: { quote: string; segmentId: string | null }[] = [
      ...DETAIL_KEYS.map((k) => body.details[k]).filter((d) => d.source === 'quote').map((d) => ({ quote: d.quote ?? '', segmentId: d.segmentId })),
      ...body.reactions,
      ...body.seriousness.suggested,
      ...(body.reporterView ? [body.reporterView] : []),
      ...body.screenQuotes.map((q) => ({ quote: q.text, segmentId: q.segmentId })),
    ];
    expect(quotes.length).toBeGreaterThan(0);
    for (const q of quotes) {
      const segment = segmentOf(view, q.segmentId);
      const checked = verify(q.quote, segment);
      expect(checked.ok, `"${q.quote}" in ${segment.id}`).toBe(true);
    }
  });

  it('dates each found detail by the message it is in, and searched only messages that exist', () => {
    const ids = view.segments.map((s) => s.id);
    for (const k of DETAIL_KEYS) {
      const d = body.details[k];
      expect(d.searchedSegmentIds.every((id) => ids.includes(id))).toBe(true);
      if (d.state === 'found') expect(d.foundAt).toBe(segmentOf(view, d.segmentId).createdAt);
      else expect(d.quote).toBeNull();
      if (d.source === 'requester') expect(d.quote).toBeNull();
    }
  });

  it('starts the clock at the message where the last detail arrived, or not at all', () => {
    const details = DETAIL_KEYS.map((k) => body.details[k]);
    expect(row.dayZero).toBe(body.dayZero?.at ?? null);
    if (details.every((d) => d.state === 'found')) {
      const last = details.map((d) => d.foundAt ?? '').sort().at(-1);
      expect(body.dayZero?.at).toBe(last);
      expect(segmentOf(view, body.dayZero?.segmentId ?? null).createdAt).toBe(last);
    } else {
      expect(body.dayZero).toBeNull();
    }
  });

  it('carries the due dates, the day count and the rule text the real clock gives', () => {
    if (!body.dayZero) {
      expect([row.due, row.dueIfSerious, row.daysLeft]).toEqual([null, null, null]);
      return;
    }
    const decided = body.seriousness.decided;
    const clock = computeDue({ mode: view.mode, dayZeroAt: body.dayZero.at, timeZone: FAKE_TIME_ZONE, seriousness: decided });
    expect(row.dueIfSerious).toBe(clock.dueIfSerious);
    expect(row.due).toBe(clock.due);
    expect(view.ruleText).toBe(clock.rule);
    if (row.status === 'not-a-case') {
      expect(row.daysLeft).toBeNull();
    } else {
      // Until a person decides, the count runs to the earlier, if-serious date.
      const target = clock.due ?? clock.dueIfSerious;
      expect(row.daysLeft).toEqual(daysLeft(target, TODAY, view.mode));
    }
  });

  it('is in a state the rules allow', () => {
    for (const k of DETAIL_KEYS) {
      const d = body.details[k];
      if (d.state !== 'confirmed-missing') continue;
      // Confirmed missing only after a logged follow-up that asked for it.
      expect(body.followUps.some((f) => f.askedFor.includes(k))).toBe(true);
      expect(d.confirmedMissingBy).toBeTruthy();
      expect(d.confirmedMissingAt).toBeTruthy();
    }
    if (row.status === 'confirmed') {
      expect(body.confirmedBy).toBeTruthy();
      expect(body.seriousness.decided).not.toBeNull();
      expect(DETAIL_KEYS.some((k) => body.details[k].state === 'not-found-yet')).toBe(false);
    }
    expect(row.status === 'not-a-case').toBe(body.notACase !== undefined);
    if (body.seriousness.decided !== null) expect(body.seriousness.decidedBy).toBeTruthy();
  });
});

/**
 * Two hand-written mocks stand in for the model: these panel views and the canned answers of
 * the offline smoke test. Both once named a patient the real extract never returns for a
 * customer who writes about themself ("my cheek", "I took one"; live check, Nov 28), so the
 * sample requests looked complete in the mocks and had no patient and no clock on a real site.
 * The sample texts now give an age, and these checks tie both mocks to the sample texts.
 */
describe('the mocks follow the sample requests', () => {
  const seedMessages = (key: string) => {
    const request = seedFile.requests.find((r) => r.externalKey === key);
    if (!request) throw new Error(`No sample request ${key}`);
    return request.segments;
  };
  const smokePatient = (key: string) => {
    const tickets = smokeFile.tickets as Record<string, { 'dz.extract'?: { patient: { found: boolean; quote: string; segmentId: string } } }>;
    const patient = tickets[key]?.['dz.extract']?.patient;
    if (!patient) throw new Error(`The smoke fixture has no extract answer for ${key}`);
    return patient;
  };
  /** What the extract prompt asks of a patient quote, as far as the sample set needs: an age or a relative. */
  const NAMES_A_PERSON = /\d|\b(?:husband|wife|father|mother|dad|mom|son|daughter|brother|sister|partner|child|baby)\b/i;

  const PANEL: [string, PanelView][] = [
    ['H1', H1],
    ['H2', H2],
    ['H3', H3],
    ['H5', LATE],
    ['H6', EU],
  ];

  it.each(PANEL)('%s: the panel fixture shows the sample request, word for word', (key, view) => {
    expect(view.segments.map((s) => s.text)).toEqual(seedMessages(key).map((s) => s.text));
  });

  it.each(PANEL)('%s: both mocks quote the same patient, in the sample text, and the words name a person', (key, view) => {
    const panel = bodyOf(view).details.patient;
    const smoke = smokePatient(key);
    expect(panel.source).toBe('quote');
    expect(smoke.found).toBe(true);
    expect(smoke.quote).toBe(panel.quote);
    // The quote is a substring of the message each mock says it is in.
    const messages = seedMessages(key);
    const panelIndex = view.segments.findIndex((s) => s.id === panel.segmentId);
    expect(messages[panelIndex]?.text).toContain(panel.quote);
    expect(messages.find((s) => s.ref === smoke.segmentId)?.text).toContain(smoke.quote);
    expect(panel.quote).toMatch(NAMES_A_PERSON);
  });

  it('gives the customers who write about themselves an age to quote (H2, H5)', () => {
    expect(bodyOf(H2).details.patient.quote).toBe("I'm 29");
    expect(bodyOf(LATE).details.patient.quote).toBe("I'm 67");
    for (const key of ['H2', 'H5']) expect(seedMessages(key)[0]?.text).toContain(smokePatient(key).quote);
  });

  it('names a person in every patient quote of the smoke fixture, and only words from the sample text', () => {
    const keys = seedFile.requests.filter((r) => r.expected.isCase).map((r) => r.externalKey);
    expect(keys).toEqual(['H1', 'H2', 'H3', 'H4', 'H5', 'H6']);
    for (const key of keys) {
      const patient = smokePatient(key);
      expect(patient.found, key).toBe(true);
      expect(seedMessages(key).find((s) => s.ref === patient.segmentId)?.text, key).toContain(patient.quote);
      expect(patient.quote, key).toMatch(NAMES_A_PERSON);
    }
  });
});

describe('the fake API follows the real rules', () => {
  it('refuses "confirmed missing" until a follow-up asked for that detail', async () => {
    const api = createFakePanelApi(H3);
    await expect(api.confirmMissing({ issueKey: 'SUP-142', detail: 'reaction' })).rejects.toThrow();
    expect(bodyOf(api.current()).details.reaction.state).toBe('not-found-yet');

    const draft = await api.draftReply({ issueKey: 'SUP-142' });
    expect(draft.askedFor).toEqual(['reaction']);
    await api.sendReply({ issueKey: 'SUP-142', text: draft.text, askedFor: draft.askedFor });
    const after = await api.confirmMissing({ issueKey: 'SUP-142', detail: 'reaction' });
    expect(bodyOf(after).details.reaction).toMatchObject({ state: 'confirmed-missing', confirmedMissingBy: ME, confirmedMissingAt: FAKE_NOW });
  });

  it('refuses to confirm a case with an open detail or no seriousness decision', async () => {
    await expect(createFakePanelApi(H3_ASKED).confirmCase({ issueKey: 'SUP-142' })).rejects.toThrow('A detail is still missing.');
    await expect(createFakePanelApi(H1).confirmCase({ issueKey: 'SUP-140' })).rejects.toThrow('Seriousness is not decided.');
    const confirmed = await createFakePanelApi(H1_DECIDED).confirmCase({ issueKey: 'SUP-140' });
    expect(rowOf(confirmed).status).toBe('confirmed');
    expect(bodyOf(confirmed)).toMatchObject({ confirmedBy: ME, confirmedAt: FAKE_NOW });
  });

  it('sets the due date from the seriousness decision, and clears it when the decision is cleared', async () => {
    const api = createFakePanelApi(H1);
    const serious = await api.saveSeriousness({ issueKey: 'SUP-140', decided: ['hospitalization', 'hospitalization'] });
    expect(bodyOf(serious).seriousness).toMatchObject({ decided: ['hospitalization'], decidedBy: ME, decidedAt: FAKE_NOW });
    expect(rowOf(serious).due).toBe('2026-12-24');

    const notSerious = await api.saveSeriousness({ issueKey: 'SUP-140', decided: 'not-serious' });
    expect(rowOf(notSerious)).toMatchObject({ due: null, daysLeft: null });

    const cleared = await api.saveSeriousness({ issueKey: 'SUP-140', decided: [] });
    expect(bodyOf(cleared).seriousness.decided).toBeNull();
    expect(bodyOf(cleared).seriousness.decidedBy).toBeUndefined();
  });

  it('runs a check: checking for the looks it is told to, then the result', async () => {
    const api = createFakePanelApi(NOT_CHECKED, { afterCheck: CLEAR, pollsUntilChecked: 2 });
    expect(await api.checkNow({ issueKey: 'SUP-139' })).toEqual({ jobId: 'job-check-1' });
    const states: string[] = [];
    for (let i = 0; i < 4; i++) states.push((await api.getPanel({ issueKey: 'SUP-139' })).state);
    expect(states).toEqual(['checking', 'checking', 'clear', 'clear']);
  });

  it('records every call, fails the ones it is told to, and never hands out its own state', async () => {
    const api = createFakePanelApi(H1, { failOn: ['handoffSummary'] });
    const view = await api.getPanel({ issueKey: 'SUP-140' });
    bodyOf(view).followUps.push({ at: FAKE_NOW, byAccountId: ME, commentId: '1', askedFor: ['patient'] });
    expect(bodyOf(api.current()).followUps).toHaveLength(0);
    expect(bodyOf(H1).followUps).toHaveLength(0);
    await expect(api.handoffSummary({ issueKey: 'SUP-140' })).rejects.toThrow();
    expect(api.calls.map((c) => c.method)).toEqual(['getPanel', 'handoffSummary']);
  });

  it('routes resolver keys the way the bridge does', async () => {
    const api = createFakePanelApi(CLEAR);
    const invoke = fakeInvoke(api, { 'extra.key': () => 'extra' });
    expect(await invoke('getPanel', { issueKey: 'SUP-139' })).toMatchObject({ state: 'clear' });
    expect(await invoke('kit.limits')).toEqual(FAKE_LIMITS);
    expect(await invoke('extra.key')).toBe('extra');
    await expect(invoke('noSuchResolver')).rejects.toThrow('The fake has no resolver named noSuchResolver');
  });
});
