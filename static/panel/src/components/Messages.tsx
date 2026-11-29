/**
 * The Messages drawer: every message on the request, oldest first, with the quoted words
 * highlighted in the color of the detail they support (design 1.3 A). The highlight offsets
 * come from the same `verify` the rules use (see ../highlight.ts), so a highlight can only sit
 * on words the customer actually wrote.
 */
import { useEffect, useRef } from 'react';
import type { PanelView } from '../../../../src/domain/api';
import type { CaseBody } from '../../../../src/domain/types';
import { DETAIL_LABEL, dateTime } from '../format';
import { highlight, marksFor, type MarkKind, type Piece } from '../highlight';

const ROLE_LABEL: Record<string, string> = { customer: 'Customer', agent: 'Support agent', app: 'On Notice' };

const KIND_LABEL: Record<MarkKind, string> = {
  ...DETAIL_LABEL,
  view: "Customer's view",
  serious: 'Seriousness cue',
};

const LEGEND_ORDER: readonly MarkKind[] = ['patient', 'reporter', 'reaction', 'product', 'view', 'serious'];

function PieceText({ piece }: { piece: Piece }) {
  const under = piece.under.length > 0 ? piece.under.join(' ') : undefined;
  if (piece.fill) {
    const also = piece.under.map((u) => KIND_LABEL[u].toLowerCase());
    const title = [KIND_LABEL[piece.fill], ...also].join(', ');
    return (
      <mark className="dz-hl" data-kind={piece.fill} data-under={under} title={title}>
        {piece.text}
      </mark>
    );
  }
  if (under) {
    return (
      <span data-under={under} title={piece.under.map((u) => KIND_LABEL[u]).join(', ')}>
        {piece.text}
      </span>
    );
  }
  return <>{piece.text}</>;
}

export function Messages(props: {
  id: string;
  segments: PanelView['segments'];
  body: CaseBody;
  timeZone: string;
  /** The message to bring into view, with a counter so the same message can be asked for twice. */
  focus: { segmentId: string | null; tick: number };
}) {
  const { segments, body, focus } = props;
  const marks = marksFor(body);
  const kinds = LEGEND_ORDER.filter((k) => marks.some((m) => m.kind === k));
  const root = useRef<HTMLElement>(null);
  const items = useRef(new Map<string, HTMLLIElement>());

  useEffect(() => {
    // Opened from a card or the clock: go to that message. Opened from the toggle: focus stays on the toggle.
    const message = focus.segmentId ? items.current.get(focus.segmentId) : null;
    if (message) message.focus({ preventScroll: true });
    const target = message ?? root.current;
    if (target && typeof target.scrollIntoView === 'function') target.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }, [focus.segmentId, focus.tick]);

  return (
    <section className="dz-messages" id={props.id} aria-label="Messages" tabIndex={-1} ref={root} data-testid="dz-messages">
      <div className="dz-messages-head">
        <h3 className="dz-section-title">Messages</h3>
        {kinds.length > 0 ? (
          <p className="dz-legend">
            <span>Highlighted:</span>
            {kinds.map((k) => (
              <span key={k} className="dz-chip" data-kind={k}>
                {KIND_LABEL[k]}
              </span>
            ))}
          </p>
        ) : null}
      </div>
      <ol>
        {segments.map((segment) => (
          <li
            key={segment.id}
            className="dz-message"
            tabIndex={-1}
            data-focus={focus.segmentId === segment.id ? '' : undefined}
            data-testid={`dz-message-${segment.id}`}
            ref={(node) => {
              if (node) items.current.set(segment.id, node);
              else items.current.delete(segment.id);
            }}
          >
            <p className="dz-message-head">
              <strong>{segment.label}</strong>
              <span>{ROLE_LABEL[segment.authorRole] ?? 'Message'}</span>
              <span>{dateTime(segment.createdAt, props.timeZone)}</span>
              {body.dayZero?.segmentId === segment.id ? (
                <span className="dz-pill" data-tone="accent">
                  Day zero
                </span>
              ) : null}
            </p>
            <p className="dz-message-text">
              {highlight(segment, marks).map((piece, i) => (
                <PieceText key={i} piece={piece} />
              ))}
            </p>
          </li>
        ))}
      </ol>
    </section>
  );
}
