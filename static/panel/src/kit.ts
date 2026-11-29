/**
 * The panel's one door to the shared kit UI (`@kit/ui`, the synced src/kit/ui). The panel
 * uses the kit's skeleton rows and nothing else from it. Four kit components it used at the
 * rc1 sync are drawn by the panel itself. Kit v0.1.1 added options for three of them
 * (`AppShell compact`, `ErrorState align="left"`, `LimitsLine atLimit="line"`); they were read
 * against the panel and kept out, for these reasons (docs/STATUS.md, "Kit v0.1.1 sync"):
 *   - AppShell: `compact` draws a 16px heading; the panel's name row is the small font that
 *     test/panel/states.test.tsx pins, inside the panel's own padding and theme variables.
 *   - LimitsLine: `atLimit="line"` fixes the second limit message, but the panel's UsageLine
 *     also reads the Jira profile time zone and says "less than 1%" (static/shared/UsageLine.tsx).
 *   - SampleLimitReached: said the limit message a second time, in other words.
 *   - ErrorState: `align="left"` fits, but it has one title and the panel says two short parts.
 * test/panel/kit-ui.test.tsx pins this list, and how the kit components behave.
 */
export { LoadingState } from '@kit/ui';
