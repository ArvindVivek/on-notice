/**
 * The panel's one door to the shared kit UI (`@kit/ui`, the synced src/kit/ui). The panel
 * uses the kit's skeleton rows and nothing else from it. Four kit components it used at the
 * rc1 sync are now drawn by the panel itself, each for a reason a later kit version can fix
 * (docs/STATUS.md, "Kit findings from the panel polish"):
 *   - AppShell: no compact option; its title row takes about 90px in a panel Jira already titles.
 *   - LimitsLine: v0.1.0 fixed its words, but at the limit it turns into "This sample has used
 *     today's AI limit", a second limit message (static/shared/UsageLine.tsx says why in full).
 *   - SampleLimitReached: said the limit message a second time, in other words.
 *   - ErrorState: centered, while every other panel state starts at the left.
 * test/panel/kit-ui.test.tsx pins this list, and how the kit components behave.
 */
export { LoadingState } from '@kit/ui';
