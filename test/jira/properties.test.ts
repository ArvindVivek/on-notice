import { beforeEach, describe, expect, it } from 'vitest';
import { getDemoTimeline, setCaseProperty, setCheckedAt, setDemoTimeline } from '../../src/jira/properties';
import { setupFakes, type Fakes } from '../fakes';
import type { FakeIssue } from '../fakes/jira';
import timelineFixture from './fixtures/demo-timeline-property.json';

let f: Fakes;
let issue: FakeIssue;
beforeEach(() => {
  f = setupFakes({ now: '2026-12-17T15:00:00.000Z' });
  issue = f.jira.addIssue({ key: 'SUP-1', created: '2026-12-01T10:00:00.000Z' });
});

describe('setCaseProperty', () => {
  it('writes { status, due } to the dayzero property as the app', async () => {
    await setCaseProperty('SUP-1', { status: 'needs-details', due: '2026-12-24' });
    expect(issue.properties.dayzero).toEqual({ status: 'needs-details', due: '2026-12-24' });
    expect(f.jira.calls.at(-1)).toMatchObject({ as: 'app', method: 'PUT', path: '/rest/api/3/issue/SUP-1/properties/dayzero' });
    await setCaseProperty('SUP-1', { status: 'not-a-case', due: null });
    expect(issue.properties.dayzero).toEqual({ status: 'not-a-case', due: null });
  });

  it('throws for a missing issue', async () => {
    await expect(setCaseProperty('SUP-404', { status: 'possible', due: null })).rejects.toMatchObject({ status: 404 });
  });
});

describe('setCheckedAt', () => {
  it('writes the screen time, defaulting to now', async () => {
    await setCheckedAt('SUP-1');
    expect(issue.properties['dayzero.checkedAt']).toBe('2026-12-17T15:00:00.000Z');
  });
});

describe('setDemoTimeline', () => {
  it('writes signed offsets that getDemoTimeline reads back', async () => {
    await setDemoTimeline('SUP-1', { desc: -14, m2: -13 });
    expect(f.jira.calls.at(-1)).toMatchObject({ as: 'app', method: 'PUT', path: '/rest/api/3/issue/SUP-1/properties/dayzero.demoTimeline' });
    expect(await getDemoTimeline('SUP-1')).toEqual({ desc: -14, m2: -13 });
  });
});

describe('getDemoTimeline', () => {
  it('is null when the property is missing', async () => {
    expect(await getDemoTimeline('SUP-1')).toBeNull();
  });

  it('returns whole-number offsets from the REST fixture and drops the rest', async () => {
    issue.properties[timelineFixture.key] = timelineFixture.value;
    expect(await getDemoTimeline('SUP-1')).toEqual({ desc: -14, m2: -13 });
    expect(f.jira.calls.at(-1)).toMatchObject({ as: 'app', path: '/rest/api/3/issue/SUP-1/properties/dayzero.demoTimeline' });
  });

  it('is null for a value that is not an offset map', async () => {
    issue.properties['dayzero.demoTimeline'] = [1, 2];
    expect(await getDemoTimeline('SUP-1')).toBeNull();
    issue.properties['dayzero.demoTimeline'] = { desc: 'soon' };
    expect(await getDemoTimeline('SUP-1')).toBeNull();
  });
});
