/**
 * An in-memory PanelApi for the local harness and the component tests. It starts from a
 * fixture view and changes it the way the real resolvers do, using the same pure domain
 * functions (the follow-up template, the confirm-missing rule, the handoff text), so the
 * panel is exercised against real rules rather than canned answers. No network, no AI.
 */
import type { PanelApi, PanelView } from '../../../../src/domain/api';
import { draftFollowUp } from '../../../../src/domain/followup';
import { confirmMissing as confirmMissingRule } from '../../../../src/domain/rules';
import { handoffText } from '../../../../src/domain/summary';
import { DETAIL_KEYS } from '../../../../src/domain/types';
import type { CaseBody, Segment } from '../../../../src/domain/types';
import type { Invoke } from '../../../shared/invoke';
import { FAKE_NOW, ME } from './fixtures';

export interface FakeOptions {
  /** What a check lands on. Left out, a check never finishes. */
  afterCheck?: PanelView;
  /** How many getPanel calls report "checking" before the check finishes. */
  pollsUntilChecked?: number;
  /** Methods that reject, to show the themed failure paths. */
  failOn?: readonly (keyof PanelApi)[];
  /** Artificial latency, so loading states can be seen in the harness. */
  delayMs?: number;
  now?: string;
  me?: string;
}

export interface FakePanelApi extends PanelApi {
  /** The current view, for assertions. */
  current(): PanelView;
  /** Every call made, in order, for assertions. */
  calls: { method: keyof PanelApi; payload: unknown }[];
}

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

export function createFakePanelApi(start: PanelView, options: FakeOptions = {}): FakePanelApi {
  const now = options.now ?? FAKE_NOW;
  const me = options.me ?? ME;
  let view = clone(start);
  // A view that starts mid-check is still checking on the first look, like one started here.
  let pollsLeft = start.state === 'checking' ? (options.pollsUntilChecked ?? 1) : 0;
  let commentSeq = 10500;
  const calls: FakePanelApi['calls'] = [];

  const step = async (method: keyof PanelApi, payload: unknown): Promise<void> => {
    calls.push({ method, payload });
    if (options.delayMs) await new Promise((r) => setTimeout(r, options.delayMs));
    if (options.failOn?.includes(method)) throw new Error(`fake ${method} failed (this text must never reach the screen)`);
  };

  const needCase = (): { body: CaseBody; row: NonNullable<PanelView['caseRow']> } => {
    if (view.state !== 'case' || !view.body || !view.caseRow) throw new Error('On Notice has not flagged this request yet.');
    return { body: view.body, row: view.caseRow };
  };

  const setBody = (body: CaseBody, row: Partial<NonNullable<PanelView['caseRow']>> = {}): PanelView => {
    const { row: current } = needCase();
    view = { ...view, body, caseRow: { ...current, ...row } };
    return clone(view);
  };

  return {
    calls,
    current: () => clone(view),

    async getPanel(p) {
      await step('getPanel', p);
      if (view.state === 'checking' && options.afterCheck) {
        if (pollsLeft <= 0) view = clone(options.afterCheck);
        else pollsLeft -= 1;
      }
      return clone(view);
    },

    async checkNow(p) {
      await step('checkNow', p);
      pollsLeft = options.pollsUntilChecked ?? 1;
      view = { ...view, state: 'checking' };
      delete view.caseRow;
      delete view.body;
      delete view.checkedAt;
      return { jobId: 'job-check-1' };
    },

    async saveSeriousness(p) {
      await step('saveSeriousness', p);
      const { body, row } = needCase();
      const decided: CaseBody['seriousness']['decided'] =
        p.decided === 'not-serious' ? 'not-serious' : p.decided.length > 0 ? [...new Set(p.decided)] : null;
      const { decidedBy: _by, decidedAt: _at, ...rest } = body.seriousness;
      const seriousness = decided === null ? { ...rest, decided: null } : { ...rest, decided, decidedBy: me, decidedAt: now };
      // US clock: a serious report takes the "if serious" date; a non-serious one has no deadline.
      const serious = Array.isArray(decided);
      const due = serious ? row.dueIfSerious : null;
      const daysLeft = decided === 'not-serious' && view.mode === 'us-consumer' ? null : row.daysLeft;
      return setBody({ ...body, seriousness }, { due, daysLeft });
    },

    async draftReply(p) {
      await step('draftReply', p);
      const { body } = needCase();
      const product = body.details.product;
      return draftFollowUp(body, product.state === 'found' ? product.quote : null);
    },

    async sendReply(p) {
      await step('sendReply', p);
      const { body } = needCase();
      commentSeq += 1;
      const followUp = { at: now, byAccountId: me, commentId: String(commentSeq), askedFor: [...new Set(p.askedFor)] };
      return setBody({ ...body, followUps: [...body.followUps, followUp] });
    },

    async confirmMissing(p) {
      await step('confirmMissing', p);
      const { body } = needCase();
      // The real rule: it throws unless a logged follow-up asked for this detail.
      return setBody(confirmMissingRule(body, p.detail, me, now), { status: 'needs-details' });
    },

    async confirmCase(p) {
      await step('confirmCase', p);
      const { body } = needCase();
      if (DETAIL_KEYS.some((k) => body.details[k].state === 'not-found-yet')) throw new Error('A detail is still missing.');
      if (body.seriousness.decided === null) throw new Error('Seriousness is not decided.');
      return setBody({ ...body, confirmedBy: me, confirmedAt: now }, { status: 'confirmed' });
    },

    async markNotACase(p) {
      await step('markNotACase', p);
      const { body } = needCase();
      const note = p.note?.trim();
      const notACase = {
        reason: p.reason,
        ...(note ? { note } : {}),
        ...(p.reason === 'duplicate' && p.duplicateOf ? { duplicateOf: p.duplicateOf.trim() } : {}),
        by: me,
        at: now,
      };
      return setBody({ ...body, notACase }, { status: 'not-a-case', daysLeft: null });
    },

    async handoffSummary(p) {
      await step('handoffSummary', p);
      const { body } = needCase();
      const segments = view.segments.map((s) => ({ id: s.id, authorRole: s.authorRole, createdAt: s.createdAt, text: s.text }) as Segment);
      return { text: handoffText(body, segments, p.issueKey, view.ruleText) };
    },
  };
}

/** Today's made-up AI usage, for the kit's LimitsLine. */
export const FAKE_LIMITS = { aiOn: true, usedTokens: 12_400, dailyLimit: 400_000, resetsAt: '2026-12-18T00:00:00.000Z' };

/** Routes resolver function keys to the fake, the way the Forge bridge routes them to the resolver. */
export function fakeInvoke(api: PanelApi, extra: Record<string, () => unknown> = {}): Invoke {
  const handlers = api as unknown as Record<string, (payload: unknown) => Promise<unknown>>;
  return async (functionKey, payload) => {
    if (functionKey in extra) return (extra[functionKey] as () => unknown)();
    if (functionKey === 'kit.limits') return FAKE_LIMITS;
    const handler = handlers[functionKey];
    if (typeof handler !== 'function') throw new Error(`The fake has no resolver named ${functionKey}`);
    return handler(payload);
  };
}
