/** Settings live in KVS at `dz:settings:<siteId>` (design 2.3). */
import type { Settings } from '../domain/api';
import { SAMPLE_PRODUCTS } from '../config';
import { siteId } from '../platform/context';
import { kvs } from '../platform/kvs';

export function settingsKey(): string {
  return `dz:settings:${siteId()}`;
}

export function defaultSettings(): Settings {
  return {
    projectKey: null,
    mode: 'us-consumer',
    productType: 'supplement',
    timeZone: 'America/New_York',
    products: SAMPLE_PRODUCTS.map((p) => ({ name: p.name, nicknames: [...p.nicknames] })),
    // 'shifted' is the safe default: only the owner's video site uses 'real' (WP4).
    sampleDates: 'shifted',
  };
}

/** Stored values over the defaults, so a key added later still has a value on old installs. */
export async function getSettings(): Promise<Settings> {
  const stored = await kvs().get<Partial<Settings>>(settingsKey());
  return { ...defaultSettings(), ...(stored ?? {}) };
}

function isValidTimeZone(tz: string): boolean {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

/** Throws an Error with a plain message the UI can show. Returns what was stored. */
export async function saveSettings(s: Settings): Promise<Settings> {
  if (!isValidTimeZone(s.timeZone)) {
    throw new Error(`"${s.timeZone}" is not a time zone we know. Try one like America/New_York.`);
  }
  for (const p of s.products) {
    if (p.name.trim() === '') throw new Error('Every product needs a name.');
  }
  const clean: Settings = {
    ...s,
    products: s.products.map((p) => ({
      name: p.name.trim(),
      nicknames: p.nicknames.map((n) => n.trim()).filter((n) => n !== ''),
    })),
  };
  await kvs().set(settingsKey(), clean);
  return clean;
}
