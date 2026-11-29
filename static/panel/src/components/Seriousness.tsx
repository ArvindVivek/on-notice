/**
 * "Is it serious? A person decides." (design 1.3 A). On Notice only suggests: a suggested
 * criterion is pre-ticked with a dashed outline, the label "Suggested" and the words it came
 * from. Nothing counts until a person saves, and saving records who decided and when. Once a
 * person has decided, the dashes go: the ticks are then that person's, and the words stay as
 * the evidence. A confirmed or closed case shows the decision as text, not as a disabled form.
 */
import { useEffect, useState } from 'react';
import Button from '@atlaskit/button/new';
import { Checkbox } from '@atlaskit/checkbox';
import type { PanelView } from '../../../../src/domain/api';
import type { CaseBody, Seriousness as Criterion } from '../../../../src/domain/types';
import { COSMETIC_ONLY_SERIOUSNESS, SERIOUSNESS } from '../../../../src/domain/types';
import { api } from '../api';
import { SERIOUSNESS_LABEL, dateTime, listWords, quoted } from '../format';
import { CheckCircleIcon } from '../../../shared/icons';
import { MessageLink, SectionHead, Who } from './bits';

export const SERIOUS_TITLE = 'Is it serious?';
export const SERIOUS_HINT = 'A person decides. On Notice only suggests, and shows the words it read.';
export const NOT_SERIOUS_LABEL = 'Not serious: none of these apply';
export const SUGGESTIONS_NOTE = 'Ticks in a dashed box are suggestions until you save.';
/**
 * Why this list is longer on some requests: the cosmetics law (MoCRA) adds two ways a report
 * can be serious, so they are offered only when the product type is cosmetic.
 */
export const COSMETIC_NOTE = `The product type is cosmetic, so this list adds ${listWords(COSMETIC_ONLY_SERIOUSNESS.map((c) => SERIOUSNESS_LABEL[c]))}.`;

type Hint = CaseBody['seriousness']['suggested'][number];

interface Selection {
  ticks: Criterion[];
  /** "Not serious: none of these apply". Never ticked together with a criterion. */
  none: boolean;
}

function savedSelection(body: CaseBody): Selection {
  const decided = body.seriousness.decided;
  if (decided === 'not-serious') return { ticks: [], none: true };
  // Until a person decides, the ticks are On Notice's suggestions.
  if (decided === null) return { ticks: [...new Set(body.seriousness.suggested.map((s) => s.criterion))], none: false };
  return { ticks: [...decided], none: false };
}

/**
 * How many columns the plain options (the ones with no quote under them) lay out in. Two is
 * the default. An odd count would leave the last option alone in its row: five of them, which
 * is every request with one suggestion, go three across (3 + 2), and three fill one row.
 * Seven would still end on a lone option either way, so they stay in two columns.
 */
export function criteriaColumns(plain: number): 2 | 3 {
  return plain % 2 === 1 && plain % 3 !== 1 ? 3 : 2;
}

function sameChoice(a: Selection, b: Selection): boolean {
  return a.none === b.none && a.ticks.length === b.ticks.length && a.ticks.every((t) => b.ticks.includes(t));
}

/** The customer's words behind a criterion, and the message they are in. */
function Evidence(props: { hints: Hint[]; suggestion: boolean; segments: PanelView['segments']; onShowMessage: (segmentId: string) => void }) {
  return (
    <>
      {props.hints.map((h) => {
        const segment = props.segments.find((s) => s.id === h.segmentId);
        return (
          <p key={`${h.segmentId}|${h.quote}`} className="dz-criterion-hint">
            {props.suggestion ? (
              <span className="dz-pill" data-tone="accent">
                Suggested
              </span>
            ) : null}
            <span className="dz-inline-quote">{quoted(h.quote)}</span>
            {segment ? (
              <MessageLink quiet label={`View ${segment.label.toLowerCase()}`} onClick={() => props.onShowMessage(segment.id)}>
                {segment.label}
              </MessageLink>
            ) : null}
          </p>
        );
      })}
    </>
  );
}

function DecidedLine(props: { body: CaseBody; timeZone: string; nameOf: (accountId: string | undefined) => string | null; extra?: string }) {
  const { decidedAt, decidedBy } = props.body.seriousness;
  return (
    <p data-testid="dz-seriousness-status">
      Decided by <Who name={props.nameOf(decidedBy)} />
      {decidedAt ? ` on ${dateTime(decidedAt, props.timeZone)}` : ''}.{props.extra ?? ''}
    </p>
  );
}

export function Seriousness(props: {
  view: PanelView;
  body: CaseBody;
  issueKey: string;
  timeZone: string;
  /** The case is confirmed or closed: the decision is shown, not edited. */
  readOnly: boolean;
  nameOf: (accountId: string | undefined) => string | null;
  onView: (view: PanelView) => void;
  onShowMessage: (segmentId: string) => void;
}) {
  const { view, body, readOnly } = props;
  const { suggested, decided } = body.seriousness;
  const saved = savedSelection(body);
  const signature = JSON.stringify([decided, saved.ticks]);
  const [choice, setChoice] = useState<Selection>(saved);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  // A new saved decision (from this panel or a reload) replaces whatever was ticked here.
  // (`signature` stands for the parts of `body` this depends on.)
  useEffect(() => {
    const [nextDecided, nextTicks] = JSON.parse(signature) as [CaseBody['seriousness']['decided'], Criterion[]];
    setChoice({ ticks: nextDecided === 'not-serious' ? [] : nextTicks, none: nextDecided === 'not-serious' });
  }, [signature]);

  const hintsFor = (c: Criterion) => suggested.filter((s) => s.criterion === c);
  const isSuggested = (c: Criterion) => hintsFor(c).length > 0;
  // The list of options differs by product type, so the editable form says so where it does.
  const cosmetic = !readOnly && view.productType === 'cosmetic';
  const head = (
    <SectionHead
      id="dz-h-serious"
      title={SERIOUS_TITLE}
      hint={
        <>
          {SERIOUS_HINT}
          {cosmetic ? <span data-testid="dz-cosmetic-note"> {COSMETIC_NOTE}</span> : null}
        </>
      }
    />
  );

  if (readOnly) {
    // Suggestions a person never acted on are still only suggestions, and say so.
    const rows = decided === null ? SERIOUSNESS.filter(isSuggested) : decided === 'not-serious' ? [] : SERIOUSNESS.filter((c) => decided.includes(c));
    return (
      <section className="dz-rule" aria-labelledby="dz-h-serious" data-testid="dz-seriousness" data-read-only="">
        {head}
        <ul className="dz-decision" data-testid="dz-decision">
          {decided === 'not-serious' ? (
            <li className="dz-decision-item">
              <span className="dz-decision-label">
                <span className="dz-decision-check">
                  <CheckCircleIcon label="" size="small" />
                </span>
                {NOT_SERIOUS_LABEL}
              </span>
            </li>
          ) : null}
          {rows.map((c) => (
            <li key={c} className="dz-decision-item" data-suggested={decided === null ? '' : undefined} data-testid={`dz-criterion-${c}`}>
              <span className="dz-decision-label">
                {decided === null ? null : (
                  <span className="dz-decision-check">
                    <CheckCircleIcon label="" size="small" />
                  </span>
                )}
                {SERIOUSNESS_LABEL[c]}
              </span>
              <Evidence hints={hintsFor(c)} suggestion={decided === null} segments={view.segments} onShowMessage={props.onShowMessage} />
            </li>
          ))}
        </ul>
        <div className="dz-save-row">
          {decided === null ? (
            <p data-testid="dz-seriousness-status">Not decided. The case was closed first.</p>
          ) : (
            <DecidedLine body={body} timeZone={props.timeZone} nameOf={props.nameOf} />
          )}
        </div>
      </section>
    );
  }

  const shown = SERIOUSNESS.filter(
    (c) => view.productType === 'cosmetic' || !COSMETIC_ONLY_SERIOUSNESS.includes(c) || isSuggested(c) || saved.ticks.includes(c),
  );
  // Suggestions first: they are what a person needs to check.
  const ordered = [...shown.filter(isSuggested), ...shown.filter((c) => !isSuggested(c))];

  const plain = shown.filter((c) => !isSuggested(c));
  const columns = criteriaColumns(plain.length);
  // In a last row of two, the second option takes both columns that are left. No track is then
  // sized by the longest label alone, so the three columns come out about even.
  const wide = columns === 3 && plain.length % 3 === 2 ? plain[plain.length - 1] : undefined;

  const changed = decided === null || !sameChoice(choice, saved);
  const empty = choice.ticks.length === 0 && !choice.none;
  const canSave = !busy && (decided === null ? !empty : changed);

  const toggle = (c: Criterion, on: boolean) => {
    setFailed(false);
    setChoice((prev) => ({ none: false, ticks: on ? [...prev.ticks.filter((t) => t !== c), c] : prev.ticks.filter((t) => t !== c) }));
  };

  const save = async () => {
    setBusy(true);
    setFailed(false);
    const res = await api.saveSeriousness({
      issueKey: props.issueKey,
      decided: choice.none ? 'not-serious' : SERIOUSNESS.filter((c) => choice.ticks.includes(c)),
    });
    setBusy(false);
    if (res.ok) props.onView(res.data);
    else setFailed(true);
  };

  return (
    <section className="dz-rule" aria-labelledby="dz-h-serious" data-testid="dz-seriousness">
      {head}
      <fieldset>
        <legend className="dz-sr">What makes this report serious</legend>
        <div className="dz-criteria" data-columns={columns} data-testid="dz-criteria">
          {ordered.map((c) => {
            const hints = hintsFor(c);
            // Dashed only while nobody has decided. After that the words are evidence, not a suggestion.
            const state = hints.length === 0 ? {} : decided === null ? { 'data-suggested': '' } : { 'data-evidence': '' };
            return (
              <div key={c} className="dz-criterion" {...state} data-wide={c === wide ? '' : undefined} data-testid={`dz-criterion-${c}`}>
                <Checkbox
                  label={SERIOUSNESS_LABEL[c]}
                  name="dz-serious"
                  value={c}
                  isChecked={choice.ticks.includes(c)}
                  isDisabled={busy}
                  onChange={(e) => toggle(c, e.target.checked)}
                />
                <Evidence hints={hints} suggestion={decided === null} segments={view.segments} onShowMessage={props.onShowMessage} />
              </div>
            );
          })}
          <div className="dz-criterion" data-none="">
            <Checkbox
              label={NOT_SERIOUS_LABEL}
              name="dz-serious"
              value="not-serious"
              isChecked={choice.none}
              isDisabled={busy}
              onChange={(e) => {
                setFailed(false);
                setChoice(e.target.checked ? { ticks: [], none: true } : { ticks: [], none: false });
              }}
            />
          </div>
        </div>
      </fieldset>
      <div className="dz-save-row">
        <Button appearance="primary" isDisabled={!canSave} isLoading={busy} onClick={() => void save()} testId="dz-save-seriousness">
          {decided !== null && empty ? 'Clear decision' : 'Save decision'}
        </Button>
        {failed ? (
          <p className="dz-alert" role="alert">
            The decision was not saved. Try again.
          </p>
        ) : decided === null ? (
          <p data-testid="dz-seriousness-status">Not decided yet.{suggested.length > 0 ? ` ${SUGGESTIONS_NOTE}` : ''}</p>
        ) : (
          <DecidedLine body={body} timeZone={props.timeZone} nameOf={props.nameOf} extra={changed ? ' You have changes that are not saved.' : ''} />
        )}
      </div>
    </section>
  );
}
