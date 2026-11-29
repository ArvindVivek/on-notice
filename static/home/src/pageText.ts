/**
 * The fixed words of each tab that its loading skeleton also needs. A skeleton keeps the exact
 * room these words take, wrapped lines and all, at any width (`Lines` in
 * components/Skeletons.tsx), so a page and its skeleton read them from this one file and cannot
 * drift apart. Not lazy: App shows a tab's skeleton while the tab's own code is on its way.
 * Check with `node static/home/scripts/skeletons.mjs` after changing anything here.
 */
import type { HomeApi } from '../../../src/domain/api';

// ---------------------------------------------------------------- Cases

export type CaseFilter = Parameters<HomeApi['listCases']>[0]['filter'];

export const CASE_FILTERS: { id: CaseFilter; label: string }[] = [
  { id: 'open', label: 'Open' },
  { id: 'confirmed', label: 'Confirmed' },
  { id: 'not-a-case', label: 'Closed as not a case' },
  { id: 'all', label: 'All' },
];

export const CASES_TITLE = 'Flagged requests';
export const CASES_SUB =
  'Every request On Notice flagged as a possible side effect, soonest deadline first. A person decides on each one.';

// ---------------------------------------------------------------- Sweep

export type SweepRefusal = 'running' | 'hourly-limit' | 'no-project';

/**
 * One plain sentence per refusal. Each is about as long as the page's subtitle, because a
 * refusal is shown in the subtitle's place (see the page head) and the slot is as tall as the
 * tallest of them.
 */
export const REFUSAL_TEXT: Record<SweepRefusal, string> = {
  running: 'A check is already running on this site. Wait for it to finish, then try again.',
  'hourly-limit': 'On Notice checks the last 30 days once an hour. Try again in the next hour.',
  'no-project': 'Pick a service project in Settings first. On Notice reads nothing until you do.',
};

export const SWEEP_TITLE = 'Look back over older requests';
export const SWEEP_BUTTON = 'Check the last 30 days';

export function sweepSubtitle(projectName: string | null): string {
  return projectName
    ? `Reads every request in ${projectName} created in the last 30 days, up to 200 requests.`
    : 'Pick a service project in Settings first. Nothing is read until you do.';
}

export const SWEEP_STEPS: { title: string; text: string }[] = [
  { title: '1. Reads each request', text: 'The description and every comment, for requests created in the last 30 days.' },
  { title: '2. Flags possible side effects', text: "Each flag comes with the customer's own words, checked against the text." },
  { title: '3. Starts the clock', text: 'At the message that completed the report, not on the day someone noticed it.' },
];

// ---------------------------------------------------------------- Check quality

export const QUALITY_TITLE = 'How well does On Notice find side effects?';
export const QUALITY_SUB =
  "100 made-up support tickets. The right answers were written and locked before On Notice's instructions were tuned.";

export const PROOF_LABEL = 'On Notice against a one-line prompt';

/** The five proof tiles, in order. The last two count mistakes. */
export const MEASURE_LABELS = ['Real cases found', 'Right start date', 'Quotes checked', 'Traps wrongly cleared', 'False alarms'] as const;
/** Every tile says which way is good, so the five are the same height and a big number is never misread. */
export const MORE_IS_BETTER = 'More is better.';
export const FEWER_IS_BETTER = 'Fewer is better.';
export const versusText = (plain: string): string => `One-line prompt: ${plain}`;

export const NUMBERS_TITLE = 'Every number, side by side';
export const NUMBERS_HINT = 'Every row ran on the same AI model and the same tickets.';
export const NUMBERS_FIRST_COLUMN = 'Check';
export const NUMBERS_COLUMNS = [
  'Gives a start date',
  'Quotes checked against the text',
  'Trap tickets wrongly cleared',
  'Found',
  'False alarms',
] as const;

export const ROW_BUILT = 'On Notice (measured when built)';
export const ROW_SITE = 'On Notice (measured on your site)';
export const ROW_PLAIN = 'Plain prompt (one line)';
export const ROW_CAREFUL = 'Careful prompt';
export const ROW_CAREFUL_HINT = 'A strong single prompt on the same model, so the comparison is not against a weak one.';
export const SHOW_PROMPT = 'Show prompt';
export const RUN_ON_SITE = 'Run it on this site';
export const RUN_HINT = "Takes about 10 minutes and uses about half of today's AI limit.";

export const droppedText = (count: number): string => `Quotes dropped because they were not in the text: ${count}.`;
export const DROPPED_HINT =
  'A small number here shows the check runs: On Notice throws away any quote the model proposes that is not in the ticket.';
export const TRAPS_TOGGLE = 'Trap tickets';
export const TRAPS_HINT = 'A trap is a ticket built to catch a known mistake, such as "the customer said it\'s unrelated".';
/** The evidence line, around its two fingerprints: before the first, between them, after the second. */
export const HASH_WORDS = [
  'Labels hash: ',
  ' (a fingerprint of the locked right answers). Prompt hash: ',
  " (a fingerprint of On Notice's instructions).",
] as const;
/** How many characters of a fingerprint the page shows. */
export const HASH_SHOWN = 12;
export const WRITTEN_WITH_AI = 'Sample tickets were written with AI help.';

// ---------------------------------------------------------------- Settings

export const CHECKS_TITLE = 'What On Notice checks';
export const YOUR_DATA_TITLE = 'Your data';
export const SAMPLE_DATA_TITLE = 'Sample data';

export const PROJECT_LABEL = 'Service project';
export const PROJECT_HELP = 'Nothing is checked and nothing is sent anywhere until you pick a project.';
export const RULES_LABEL = 'Reporting rules';
export const PRODUCT_TYPE_LABEL = 'Product type';
export const PRODUCT_TYPE_HELP = 'Cosmetics use a different list of what counts as serious.';
export const TIME_ZONE_LABEL = 'Time zone';
export const TIME_ZONE_HELP = 'Used to decide which day a message arrived on.';
export const PRODUCTS_LABEL = 'Products and nicknames';
export const PRODUCTS_HELP =
  'One product per line. Add nicknames after a colon, separated by commas. For example: Daily Magnesium: magnesium, the daily pills';
export const SAVE_SETTINGS = 'Save settings';

/** The "Your data" paragraph, around the one bold name in it. The judge guide repeats it word for word. */
export const YOUR_DATA_BEFORE =
  'On Notice sends only the text of request descriptions and comments in the project you picked, and only to check them for side effects. It never sends names, emails, attachments or other projects. When ';
export const USE_AI = 'Use AI';
export const YOUR_DATA_AFTER =
  ' below is off, nothing is sent; requests are then saved and wait for a person or for AI to be turned back on. Teams that need text to stay inside Atlassian can switch On Notice to Atlassian-hosted models (Forge LLMs), which run on the Atlassian platform; this option is off by default and is not yet tested at full quality.';

export const AI_ON_TEXT = 'On. Requests in the picked project are checked.';
export const SENT_TITLE = 'What On Notice sends outside Atlassian';
export function sentText(projectName: string | null): string {
  return `The text of requests and comments in ${projectName ?? 'the project you pick'} goes to Anthropic (api.anthropic.com) to be checked. On Notice does not add names, emails or attachments. Anthropic does not train on API data by default.`;
}

export function sampleCountText(count: number): string {
  return count === 0 ? 'No sample data on this site.' : `${count} sample ${count === 1 ? 'request' : 'requests'} on this site.`;
}
export const ADD_SAMPLE = 'Add sample data';
export const REMOVE_SAMPLE = 'Remove sample data';
export const ADVANCED = 'Advanced';
