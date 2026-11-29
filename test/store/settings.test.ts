import { beforeEach, describe, expect, it } from 'vitest';
import { SAMPLE_PRODUCTS } from '../../src/config';
import { defaultSettings, getSettings, saveSettings, settingsKey } from '../../src/store/settings';
import { setupFakes, type Fakes } from '../fakes';

let f: Fakes;

beforeEach(() => {
  f = setupFakes({ siteId: 'site-abc' });
});

describe('settings', () => {
  it('returns the defaults when nothing is stored', async () => {
    const s = await getSettings();
    expect(s).toEqual({
      projectKey: null,
      mode: 'us-consumer',
      productType: 'supplement',
      timeZone: 'America/New_York',
      products: SAMPLE_PRODUCTS.map((p) => ({ name: p.name, nicknames: [...p.nicknames] })),
      sampleDates: 'shifted',
    });
  });

  it('hands out a fresh copy of the defaults each time', () => {
    const a = defaultSettings();
    a.products[0]!.nicknames.push('changed');
    expect(defaultSettings().products[0]!.nicknames).not.toContain('changed');
  });

  it('stores under dz:settings:<siteId> and reads it back', async () => {
    const s = { ...defaultSettings(), projectKey: 'CF', mode: 'eu-medicine' as const, productType: 'medicine' as const };
    await saveSettings(s);
    expect(settingsKey()).toBe('dz:settings:site-abc');
    expect(await f.kvs.get('dz:settings:site-abc')).toEqual(s);
    expect(await getSettings()).toEqual(s);
  });

  it('merges stored values over the defaults', async () => {
    await f.kvs.set('dz:settings:site-abc', { projectKey: 'CF', timeZone: 'Europe/Dublin' });
    const s = await getSettings();
    expect(s.projectKey).toBe('CF');
    expect(s.timeZone).toBe('Europe/Dublin');
    expect(s.mode).toBe('us-consumer');
    expect(s.sampleDates).toBe('shifted');
    expect(s.products).toHaveLength(SAMPLE_PRODUCTS.length);
  });

  it('rejects an unknown time zone and stores nothing', async () => {
    await expect(saveSettings({ ...defaultSettings(), timeZone: 'Mars/Olympus' })).rejects.toThrow(/time zone/);
    expect(await f.kvs.get('dz:settings:site-abc')).toBeUndefined();
  });

  it('rejects a product with an empty name', async () => {
    const s = { ...defaultSettings(), products: [{ name: '   ', nicknames: [] }] };
    await expect(saveSettings(s)).rejects.toThrow(/name/);
    expect(await f.kvs.get('dz:settings:site-abc')).toBeUndefined();
  });

  it('trims product names and drops blank nicknames', async () => {
    const saved = await saveSettings({
      ...defaultSettings(),
      products: [{ name: '  Restwell  ', nicknames: [' the gummies ', '', '  '] }],
    });
    expect(saved.products).toEqual([{ name: 'Restwell', nicknames: ['the gummies'] }]);
  });

  it('keeps settings separate per site', async () => {
    await saveSettings({ ...defaultSettings(), projectKey: 'AAA' });
    const g = setupFakes({ siteId: 'site-other' });
    expect((await getSettings()).projectKey).toBeNull();
    expect(g.siteId).toBe('site-other');
  });
});
