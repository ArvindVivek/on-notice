/**
 * The one place that names the product. The name is under review (build-plan U16:
 * "Day Zero" or the fallback "Case Zero"), so a rename touches this file, manifest.yml
 * (which cannot import TypeScript) and the docs. Everything else reads from here.
 *
 * Note: "day zero" in lower case is also the domain term for the day the legal clock
 * starts. That term stays as is in a rename; only the product name below changes.
 */
export const BRAND = {
  /** Display name in titles, the agent name and the limits line. */
  name: 'Day Zero',
  /** Machine slug: KVS key prefix base, job-name prefix base, module keys. */
  slug: 'day-zero',
  /** Short prefix for tables, KVS keys and job names (`dz_case`, `dz:settings`, `dz.screen`). */
  prefix: 'dz',
  /** Teal accent, light and dark (design 1.3). Text on it is measured in WP17. */
  accent: { light: '#0F766E', dark: '#2DD4BF' },
} as const;

/** The limits line: the footer of every screen and the end of every Rovo answer (design 1.2). */
export const LIMITS_LINE =
  `Triage aid, not a validated system of record. Sample data is made up. A person confirms every case. ${BRAND.name} never files a report.`;

/** The short form the Rovo actions return in their `limits` field (design 3.3). */
export const LIMITS_LINE_SHORT = 'Triage aid, not a validated system of record. A person confirms every case.';
