/** WP10: the panel resolvers over the fakes. No test here may reach a model. */
import Resolver from '@forge/resolver';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { PanelApi } from '../../src/domain/api';
import { CASE_PROPERTY, CHECKED_AT_PROPERTY } from '../../src/jira/properties';
import { registerJobs } from '../../src/jobs/register';
import { setSqlExecutor } from '../../src/platform/sql';
import { createPanelResolver, panelHandlers } from '../../src/resolvers/panel';
import { listAudit } from '../../src/store/audit';
import { getCase } from '../../src/store/cases';
import { ACCOUNT, DAY_ZERO, bodyMissingPatient, bodyValid, flagCase, setupSite, type Site } from './helpers';

const ctx = { accountId: ACCOUNT };
const issueKey = 'CF-1';
const NO_ACCESS = "You don't have access to that request.";

let s: Site;

beforeEach(async () => {
  s = await setupSite();
});

const llmCalls = () => s.f.kit.llm.calls.length;

describe('access', () => {
  it('refuses every method for a person who cannot see the request, and reads nothing else', async () => {
    await flagCase();
    s.f.jira.denyView(s.f.jira.actingAccountId, issueKey);
    const before = s.f.jira.calls.length;
    const calls: Promise<unknown>[] = [
      panelHandlers.getPanel({ issueKey }, ctx),
      panelHandlers.checkNow({ issueKey }, ctx),
      panelHandlers.saveSeriousness({ issueKey, decided: 'not-serious' }, ctx),
      panelHandlers.draftReply({ issueKey }, ctx),
      panelHandlers.sendReply({ issueKey, text: 'Hello', askedFor: ['patient'] }, ctx),
      panelHandlers.confirmMissing({ issueKey, detail: 'patient' }, ctx),
      panelHandlers.confirmCase({ issueKey }, ctx),
      panelHandlers.markNotACase({ issueKey, reason: 'test-or-spam' }, ctx),
      panelHandlers.handoffSummary({ issueKey }, ctx),
    ];
    for (const c of calls) await expect(c).rejects.toThrow(NO_ACCESS);
    // Only the nine permission checks, no issue reads and no writes.
    const made = s.f.jira.calls.slice(before);
    expect(made).toHaveLength(9);
    expect(made.every((c) => c.path.startsWith('/rest/api/3/mypermissions'))).toBe(true);
    expect((await getCase(issueKey))?.body.followUps).toEqual([]);
    expect(await listAudit(issueKey)).toEqual([]);
    expect(llmCalls()).toBe(0);
  });
});

describe('getPanel', () => {
  it('is not-checked with no case and no checkedAt, with message labels and the rule text', async () => {
    s.f.jira.addComment(issueKey, { text: "It's my husband, 64.", created: '2026-12-04T15:00:00.000Z', role: 'customer' });
    const v = await panelHandlers.getPanel({ issueKey }, ctx);
    expect(v.state).toBe('not-checked');
    expect(v.mode).toBe('us-consumer');
    expect(v.productType).toBe('supplement');
    expect(v.segments.map((x) => x.label)).toEqual(['Message 1', 'Message 2']);
    expect(v.segments[1]).toMatchObject({ authorRole: 'customer', text: "It's my husband, 64." });
    expect(v.ruleText).toContain('15 business days after day zero');
    expect(v.caseRow).toBeUndefined();
  });

  it('is clear once the request was checked and not flagged', async () => {
    s.issue.properties[CHECKED_AT_PROPERTY] = '2026-12-10T10:00:00.000Z';
    const v = await panelHandlers.getPanel({ issueKey }, ctx);
    expect(v).toMatchObject({ state: 'clear', checkedAt: '2026-12-10T10:00:00.000Z' });
  });

  it('is case with a computed row and the stored body', async () => {
    await flagCase({
      status: 'valid',
      dayZeroAt: DAY_ZERO,
      dueDate: '2026-12-24',
      dueIfSerious: '2026-12-24',
      body: bodyValid(),
    });
    const v = await panelHandlers.getPanel({ issueKey }, ctx);
    expect(v.state).toBe('case');
    expect(v.body?.dayZero?.at).toBe(DAY_ZERO);
    // Thu Dec 17 to Thu Dec 24: 5 business days (18, 21, 22, 23, 24); flagged 14 days ago.
    expect(v.caseRow).toMatchObject({
      issueKey,
      product: 'Restwell Sleep Gummies',
      status: 'valid',
      daysLeft: { n: 5, unit: 'business', pastDue: false },
      daysInReview: 14,
      demoTimeline: false,
    });
  });

  it('is checking while a manual check runs, then the limit state when it finishes with the AI off', async () => {
    registerJobs();
    const { jobId } = await panelHandlers.checkNow({ issueKey }, ctx);
    expect((await panelHandlers.getPanel({ issueKey }, ctx)).state).toBe('checking');
    // A second click while it runs returns the same job.
    expect(await panelHandlers.checkNow({ issueKey }, ctx)).toEqual({ jobId });
    await s.f.kit.drain();
    // Acceptance check 11: AI off shows the themed limit state, not "Not checked yet", and says why.
    expect(await panelHandlers.getPanel({ issueKey }, ctx)).toMatchObject({ state: 'limit', limitReason: 'ai-off' });
    // Once finished, a manual check starts a fresh job (the trigger's key would not run again).
    s.f.setNow('2026-12-17T15:05:00.000Z');
    const again = await panelHandlers.checkNow({ issueKey }, ctx);
    expect(again.jobId).not.toBe(jobId);
    expect(s.f.kit.jobs.every((j) => j.type === 'dz.screen')).toBe(true);
    await s.f.kit.drain();
    // A day later it is still saved for the recheck, so the panel keeps saying so.
    s.f.setNow('2026-12-18T09:00:00.000Z');
    expect((await panelHandlers.getPanel({ issueKey }, ctx)).state).toBe('limit');
  });

  it('returns the error state, never a raw error, when something breaks', async () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    setSqlExecutor(async () => {
      throw new Error('database is down');
    });
    const v = await panelHandlers.getPanel({ issueKey }, ctx);
    expect(v.state).toBe('error');
    expect(v.segments).toEqual([]);
    expect(spy).toHaveBeenCalled();
  });
});

describe('writes', () => {
  it('audits the context accountId, ignores one in the payload, and updates the issue property', async () => {
    await flagCase({ status: 'valid', dayZeroAt: DAY_ZERO, body: bodyValid() });
    const payload = { issueKey, decided: ['hospitalization' as const], accountId: 'someone-else', actor: 'someone-else' };
    const v = await panelHandlers.saveSeriousness(payload, ctx);

    expect(v.body?.seriousness).toMatchObject({ decided: ['hospitalization'], decidedBy: ACCOUNT });
    expect(v.caseRow).toMatchObject({ due: '2026-12-24', dueIfSerious: '2026-12-24' });
    const audit = await listAudit(issueKey);
    expect(audit).toHaveLength(1);
    expect(audit[0]).toMatchObject({ actor: ACCOUNT, action: 'seriousness-decided', model: null, tokens: null });
    expect(audit[0]?.before?.seriousness.decided).toBeNull();
    expect(audit[0]?.after?.seriousness.decided).toEqual(['hospitalization']);
    expect(s.issue.properties[CASE_PROPERTY]).toEqual({ status: 'valid', due: '2026-12-24' });
  });

  it('removes the due date for not serious in the US and refuses cosmetic-only criteria for other products', async () => {
    await flagCase({ status: 'valid', dayZeroAt: DAY_ZERO, dueDate: '2026-12-24', dueIfSerious: '2026-12-24', body: bodyValid() });
    await expect(panelHandlers.saveSeriousness({ issueKey, decided: ['infection'] }, ctx)).rejects.toThrow('cosmetics only');
    const v = await panelHandlers.saveSeriousness({ issueKey, decided: 'not-serious' }, ctx);
    expect(v.body?.seriousness.decided).toBe('not-serious');
    expect(v.caseRow?.due).toBeNull();
    expect(v.caseRow?.dueIfSerious).toBe('2026-12-24');
  });

  it('refuses a write with no case, and with no signed-in person', async () => {
    await expect(panelHandlers.saveSeriousness({ issueKey, decided: 'not-serious' }, ctx)).rejects.toThrow('has not flagged');
    await flagCase();
    await expect(panelHandlers.confirmMissing({ issueKey, detail: 'patient' }, { accountId: '' })).rejects.toThrow('who you are');
    expect(await listAudit(issueKey)).toEqual([]);
  });

  it('confirmMissing is refused without a logged follow-up and allowed after sendReply', async () => {
    await flagCase();
    await expect(panelHandlers.confirmMissing({ issueKey, detail: 'patient' }, ctx)).rejects.toThrow(
      'Ask the customer first. The rules require a recorded attempt.',
    );
    expect(await listAudit(issueKey)).toEqual([]);

    const draft = await panelHandlers.draftReply({ issueKey }, ctx);
    const sent = await panelHandlers.sendReply({ issueKey, text: draft.text, askedFor: draft.askedFor }, ctx);
    expect(sent.body?.followUps).toHaveLength(1);
    expect(sent.body?.followUps[0]).toMatchObject({ byAccountId: ACCOUNT, askedFor: ['patient'] });
    // The reply is a public comment posted as the person who clicked.
    const posted = s.issue.comments[s.issue.comments.length - 1]!;
    expect(posted).toMatchObject({ jsdPublic: true, author: { accountId: s.f.jira.actingAccountId } });
    expect(sent.body?.followUps[0]?.commentId).toBe(posted.id);

    const v = await panelHandlers.confirmMissing({ issueKey, detail: 'patient' }, ctx);
    expect(v.body?.details.patient).toMatchObject({ state: 'confirmed-missing', confirmedMissingBy: ACCOUNT });
    expect((await listAudit(issueKey)).map((a) => [a.action, a.actor])).toEqual([
      ['follow-up-sent', ACCOUNT],
      ['confirmed-missing', ACCOUNT],
    ]);
  });

  it('refuses to mark a detail missing when it is already found', async () => {
    await flagCase({ body: { ...bodyMissingPatient(), followUps: [{ at: DAY_ZERO, byAccountId: ACCOUNT, commentId: '1', askedFor: ['product'] }] } });
    await expect(panelHandlers.confirmMissing({ issueKey, detail: 'product' }, ctx)).rejects.toThrow('already found');
  });

  it('keeps the reply text out of the case when the post fails', async () => {
    await flagCase();
    s.f.jira.failNextCommentWith = 500;
    await expect(panelHandlers.sendReply({ issueKey, text: 'Hello', askedFor: ['patient'] }, ctx)).rejects.toThrow();
    expect((await getCase(issueKey))?.body.followUps).toEqual([]);
    expect(await listAudit(issueKey)).toEqual([]);
    await expect(panelHandlers.sendReply({ issueKey, text: '   ', askedFor: ['patient'] }, ctx)).rejects.toThrow('Write a reply');
  });

  it('confirms a case only when every detail is found or marked missing and seriousness is decided', async () => {
    await flagCase();
    await expect(panelHandlers.confirmCase({ issueKey }, ctx)).rejects.toThrow('four details');
    await panelHandlers.sendReply({ issueKey, text: 'Who was it?', askedFor: ['patient'] }, ctx);
    await panelHandlers.confirmMissing({ issueKey, detail: 'patient' }, ctx);
    await expect(panelHandlers.confirmCase({ issueKey }, ctx)).rejects.toThrow('seriousness');
    await panelHandlers.saveSeriousness({ issueKey, decided: 'not-serious' }, ctx);

    const v = await panelHandlers.confirmCase({ issueKey }, ctx);
    expect(v.caseRow?.status).toBe('confirmed');
    expect(v.body).toMatchObject({ confirmedBy: ACCOUNT });
    expect(s.issue.properties[CASE_PROPERTY]).toMatchObject({ status: 'confirmed' });
    const actions = (await listAudit(issueKey)).map((a) => a.action);
    expect(actions).toEqual(['follow-up-sent', 'confirmed-missing', 'seriousness-decided', 'confirmed']);
    // Confirming again changes nothing and writes no second row.
    await panelHandlers.confirmCase({ issueKey }, ctx);
    expect(await listAudit(issueKey)).toHaveLength(4);
  });

  it('markNotACase records the reason and person, and has no "unrelated" reason', async () => {
    await flagCase();
    await expect(panelHandlers.markNotACase({ issueKey, reason: 'unrelated' as never }, ctx)).rejects.toThrow('Choose a reason');
    await expect(panelHandlers.markNotACase({ issueKey, reason: 'duplicate' }, ctx)).rejects.toThrow('key of the request');
    await expect(panelHandlers.markNotACase({ issueKey, reason: 'other', note: 'too short' }, ctx)).rejects.toThrow('at least 10');

    const v = await panelHandlers.markNotACase({ issueKey, reason: 'duplicate', duplicateOf: ' CF-9 ', note: 'Same customer' }, ctx);
    expect(v.caseRow?.status).toBe('not-a-case');
    expect(v.body?.notACase).toEqual({ reason: 'duplicate', note: 'Same customer', duplicateOf: 'CF-9', by: ACCOUNT, at: expect.any(String) });
    expect((await listAudit(issueKey)).map((a) => [a.action, a.actor])).toEqual([['not-a-case', ACCOUNT]]);
    expect(s.issue.properties[CASE_PROPERTY]).toMatchObject({ status: 'not-a-case' });
  });
});

describe('text without AI', () => {
  it('draftReply names only the missing details, in the customer words', async () => {
    await flagCase();
    const d = await panelHandlers.draftReply({ issueKey }, ctx);
    expect(d.askedFor).toEqual(['patient']);
    expect(d.text).toContain('about Restwell Sleep Gummies');
    expect(d.text).toContain('Who had the problem');
    expect(d.text).not.toContain('Which product it was');
    expect(llmCalls()).toBe(0);
  });

  it('handoffSummary cites messages and carries the rule text', async () => {
    await flagCase({ status: 'valid', dayZeroAt: DAY_ZERO, body: bodyValid() });
    const { text } = await panelHandlers.handoffSummary({ issueKey }, ctx);
    expect(text).toContain('Handoff summary for CF-1');
    expect(text).toContain('Patient (D)');
    expect(text).toContain('[CF-1, message 1,');
    expect(text).toContain('15 business days after day zero');
    expect(llmCalls()).toBe(0);
  });
});

describe('createPanelResolver', () => {
  it('defines every PanelApi key and the kit keys, and no kit.getAiEnabled', async () => {
    const keys: string[] = [];
    const proto = Resolver.prototype as unknown as { define: (k: string, cb: unknown) => unknown };
    const original = proto.define;
    vi.spyOn(proto, 'define').mockImplementation(function (this: unknown, k: string, cb: unknown) {
      keys.push(k);
      return original.call(this, k, cb);
    });
    const definitions = createPanelResolver();
    const api: (keyof PanelApi)[] = [
      'getPanel',
      'checkNow',
      'saveSeriousness',
      'draftReply',
      'sendReply',
      'confirmMissing',
      'confirmCase',
      'markNotACase',
      'handoffSummary',
    ];
    for (const k of api) expect(keys).toContain(k);
    for (const k of ['kit.getJob', 'kit.limits', 'kit.setAiEnabled']) expect(keys).toContain(k);
    expect(keys).not.toContain('kit.getAiEnabled');

    // Through the real Forge wrapper: the accountId comes from the principal, not the payload.
    await flagCase({ status: 'valid', dayZeroAt: DAY_ZERO, body: bodyValid() });
    const view = (await definitions(
      { call: { functionKey: 'getPanel', payload: { issueKey } }, context: {} } as never,
      { principal: { accountId: 'acct-9' } },
    )) as { state: string };
    expect(view.state).toBe('case');
    await definitions(
      { call: { functionKey: 'markNotACase', payload: { issueKey, reason: 'test-or-spam', accountId: 'evil' } }, context: {} } as never,
      { principal: { accountId: 'acct-9' } },
    );
    expect((await listAudit(issueKey))[0]?.actor).toBe('acct-9');
  });
});
