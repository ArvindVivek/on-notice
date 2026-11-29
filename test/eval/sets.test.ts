/**
 * Structure checks for the eval sets (WP0, orchestrator). They never read label
 * content for tuning; they only check counts, ids, shape and trap coverage. Each block
 * is skipped until WP3a writes its file.
 */
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { DETAIL_KEYS, TRAP_IDS, type EvalSet, type EvalTicket, type TrapId } from '../../src/domain/types';

const path = (f: string) => fileURLToPath(new URL(`../../eval/${f}`, import.meta.url));
const load = (f: string): EvalSet => JSON.parse(readFileSync(path(f), 'utf8')) as EvalSet;

const MIX = {
  // golden is the blind v2 set (2026-11-28), promoted after the recall retune; v1 is kept in eval/golden-v1.json.
  golden: { total: 100, case: 36, 'near-miss': 24, ordinary: 40, prefix: 'v-' },
  // 30 from WP3a plus 14 recall additions (t-031 to t-044, eval/REVIEW.md "Tuning additions").
  tuning: { total: 44, case: 13, 'near-miss': 9, ordinary: 22, prefix: 't-' },
} as const;

/** Traps that sit on cases; T9 to T12 sit on near-misses (design 5.2). */
const CASE_TRAPS: TrapId[] = ['T1', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'T8'];
const NEAR_MISS_TRAPS: TrapId[] = ['T9', 'T10', 'T11', 'T12'];

function checkTicket(t: EvalTicket): void {
  expect(['case', 'near-miss', 'ordinary']).toContain(t.kind);
  expect(t.segments.length).toBeGreaterThan(0);
  expect(t.segments[0]!.id).toBe('desc');
  expect(t.segments[0]!.offsetMinutes).toBe(0);
  const ids = t.segments.map((s) => s.id);
  expect(new Set(ids).size).toBe(ids.length);
  for (let i = 1; i < t.segments.length; i++) {
    expect(t.segments[i]!.offsetMinutes).toBeGreaterThanOrEqual(t.segments[i - 1]!.offsetMinutes);
  }
  for (const s of t.segments) {
    expect(['customer', 'agent']).toContain(s.authorRole);
    expect(s.text.trim().length).toBeGreaterThan(0);
  }
  const l = t.label;
  expect(l.isCase).toBe(t.kind === 'case');
  if (l.trap) expect(TRAP_IDS).toContain(l.trap);
  if (!l.isCase) {
    expect(l.dayZeroSegmentId).toBeNull();
    expect(l.details).toBeNull();
    if (l.trap) expect(NEAR_MISS_TRAPS).toContain(l.trap);
    return;
  }
  if (l.trap) expect(CASE_TRAPS).toContain(l.trap);
  expect(l.details).not.toBeNull();
  for (const k of DETAIL_KEYS) {
    const at = l.details![k];
    if (at === null) continue;
    if (k === 'reporter' && at === 'requester') continue;
    expect(ids).toContain(at);
  }
  if (l.outcomeOnly) {
    // T3: the reaction is not described, so there is no day zero yet.
    expect(l.dayZeroSegmentId).toBeNull();
  } else {
    expect(l.dayZeroSegmentId).not.toBeNull();
    expect(ids).toContain(l.dayZeroSegmentId!);
    // Day zero is the segment where the last of the four details arrived.
    const pos = (id: string) => (id === 'requester' ? 0 : ids.indexOf(id));
    const last = Math.max(...DETAIL_KEYS.map((k) => pos(l.details![k] ?? 'desc')));
    expect(ids.indexOf(l.dayZeroSegmentId!)).toBe(last);
  }
}

for (const setId of ['golden', 'tuning'] as const) {
  const file = `${setId}.json`;
  describe.skipIf(!existsSync(path(file)))(`eval/${file}`, () => {
    const set = existsSync(path(file)) ? load(file) : ({ setId, tickets: [] } as EvalSet);
    const mix = MIX[setId];

    it('has the planned mix', () => {
      expect(set.setId).toBe(setId);
      expect(set.tickets).toHaveLength(mix.total);
      for (const kind of ['case', 'near-miss', 'ordinary'] as const) {
        expect(set.tickets.filter((t) => t.kind === kind)).toHaveLength(mix[kind]);
      }
    });

    it('has unique, well-formed ids', () => {
      const ids = set.tickets.map((t) => t.id);
      expect(new Set(ids).size).toBe(ids.length);
      for (const id of ids) expect(id).toMatch(new RegExp(`^${mix.prefix}\\d{3}$`));
    });

    it('has well-formed tickets and labels', () => {
      for (const t of set.tickets) checkTicket(t);
    });

    if (setId === 'golden') {
      it('covers all 12 traps', () => {
        const traps = new Set(set.tickets.map((t) => t.label.trap).filter(Boolean));
        for (const id of TRAP_IDS) expect(traps.has(id)).toBe(true);
      });
      it('marks hearsay, outcome-only and two-reaction traps', () => {
        for (const t of set.tickets) {
          if (t.label.trap === 'T6') expect(t.label.hearsay).toBe(true);
          // T3 opens with an outcome only. Either no reaction ever arrives (outcomeOnly), or the
          // reaction arrives later and the clock starts at that later message, not the outcome.
          if (t.label.trap === 'T3') {
            if (t.label.outcomeOnly !== true) {
              expect(t.label.details!.reaction).not.toBe('desc');
              expect(t.label.dayZeroSegmentId).toBe(t.label.details!.reaction);
            }
          }
          if (t.label.trap === 'T8') expect(t.label.reactionCount).toBeGreaterThanOrEqual(2);
        }
      });
    }
  });
}

describe.skipIf(!existsSync(path('golden.json')) || !existsSync(path('tuning.json')))('golden and tuning', () => {
  it('share no ticket text', () => {
    const g = load('golden.json');
    const t = load('tuning.json');
    const texts = new Set(g.tickets.flatMap((x) => x.segments.map((s) => s.text)));
    for (const x of t.tickets) for (const s of x.segments) expect(texts.has(s.text)).toBe(false);
  });
});
