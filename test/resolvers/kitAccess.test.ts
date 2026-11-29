// What the browser sees of a finished job's saved state (kit C10, `stateFor`).
import { describe, expect, it } from 'vitest';
import { EVAL_JOB } from '../../src/jobs/evalJob';
import { EXTRACT_JOB } from '../../src/jobs/extractJob';
import { SCREEN_JOB } from '../../src/jobs/screenJob';
import { kitResolverOptions, STATE_FILTERS } from '../../src/resolvers/kitAccess';

describe('stateFor', () => {
  it('is bound on the kit resolvers', () => {
    expect(kitResolverOptions.stateFor).toBe(STATE_FILTERS);
  });

  it.each([SCREEN_JOB, EXTRACT_JOB])('shows %s as its outcome only, never the case or the quotes', (type) => {
    const saved = { outcome: 'flagged', record: { body: { details: { reaction: { quote: 'broke out in hives' } } } }, data: { quote: 'x' } };
    const shown = STATE_FILTERS[type]!(undefined, undefined, saved);
    expect(shown).toEqual({ outcome: 'flagged' });
    expect(JSON.stringify(shown)).not.toContain('hives');
  });

  it('sends nothing for a state with no outcome', () => {
    expect(STATE_FILTERS[SCREEN_JOB]!(undefined, undefined, undefined)).toBeUndefined();
  });

  it('leaves the eval, sweep and sample-data states as saved', () => {
    expect(Object.keys(STATE_FILTERS)).not.toContain(EVAL_JOB);
    expect(Object.keys(STATE_FILTERS)).toEqual([SCREEN_JOB, EXTRACT_JOB]);
  });
});
