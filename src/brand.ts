/**
 * The one place that names the product. The name was decided on 2026-11-28 (build-plan
 * U16): "On Notice", because the legal clock starts the day the support desk is put on
 * notice. It was "Day Zero" before. A rename touches this file, manifest.yml (which cannot
 * import TypeScript), the UI copy and the docs.
 *
 * Note: "day zero" in lower case is the domain term for the day the legal clock starts.
 * It is not the product name and stays as is: in the UI, in identifiers such as
 * `dayZeroAt`, and in the `dayzero` issue property and eval variant keys.
 */
export const BRAND = {
  /** Display name in titles, the agent name and the limits line. */
  name: 'On Notice',
  /**
   * What the app does, shown wherever the name stands alone in listing or README copy.
   * On the Marketplace "notice" often means a banner, so the name never ships without it.
   */
  tagline: 'side-effect intake for Jira Service Management',
  /** Machine slug: the package name, the Rovo agent key, the audit actor and log prefix. */
  slug: 'on-notice',
  /**
   * Short prefix for tables, KVS keys and job names (`dz_case`, `dz:settings`, `dz.screen`).
   * Kept from the first name: the kit contract freezes the `dz_` table prefix.
   */
  prefix: 'dz',
  /** Teal accent, light and dark (design 1.3). Text on it is measured in WP17. */
  accent: { light: '#0F766E', dark: '#2DD4BF' },
} as const;

/** The limits line: the footer of every screen and the end of every Rovo answer (design 1.2). */
export const LIMITS_LINE =
  `Triage aid, not a validated system of record. Sample data is made up. A person confirms every case. ${BRAND.name} never files a report.`;

/**
 * "Day zero" in plain words. The term stays (see the note at the top), so every screen that
 * uses it shows this sentence in view with it: the panel's clock block and the Cases table.
 */
export const DAY_ZERO_LINE = 'Day zero is the day your company received the report. The legal clock starts then, even if nobody had read it yet.';

/** The name with its line, for any place the name would otherwise stand alone. */
export const BRAND_LINE = `${BRAND.name}: ${BRAND.tagline}`;

/** The short form the Rovo actions return in their `limits` field (design 3.3). */
export const LIMITS_LINE_SHORT = 'Triage aid, not a validated system of record. A person confirms every case.';
