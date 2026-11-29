/**
 * The global page's empty and error states. Both start at the left, in a card as wide as the
 * table or form they stand in for, so a page keeps its shape whatever the answer is. The kit's
 * EmptyState and ErrorState are centered, which leaves a small island in a wide page.
 */
import type { ReactNode } from 'react';
import Button from '@atlaskit/button/new';
import { ErrorIcon, InformationCircleIcon } from '../../../shared/icons';

interface QuietProps {
  title: string;
  /** One or two plain sentences under the title. */
  body?: string;
  /** Defaults to the "i" in a circle. */
  icon?: ReactNode;
  /** A button or link under the text. */
  action?: ReactNode;
  testId?: string;
}

/** Nothing to show, said plainly: "No possible cases yet". */
export function Quiet({ title, body, icon, action, testId }: QuietProps) {
  return (
    <div className="dz-card dz-quiet" data-testid={testId}>
      <span className="dz-quiet-badge" aria-hidden="true">
        {icon ?? <InformationCircleIcon label="" />}
      </span>
      <div className="dz-quiet-body">
        <p className="dz-quiet-title">{title}</p>
        {body ? <p className="dz-quiet-text">{body}</p> : null}
        {action ? <div className="dz-quiet-action">{action}</div> : null}
      </div>
    </div>
  );
}

/** Something could not load. The raw error is already in the console; the person gets the title and a way to retry. */
export function Failed({ title, body, onRetry, testId }: { title: string; body?: string; onRetry?: () => void; testId?: string }) {
  return (
    <div className="dz-card dz-quiet" data-tone="danger" role="alert" data-testid={testId}>
      <span className="dz-quiet-badge" aria-hidden="true">
        <ErrorIcon label="" />
      </span>
      <div className="dz-quiet-body">
        <p className="dz-quiet-title">{title}</p>
        {body ? <p className="dz-quiet-text">{body}</p> : null}
        {onRetry ? (
          <div className="dz-quiet-action">
            <Button onClick={onRetry}>Try again</Button>
          </div>
        ) : null}
      </div>
    </div>
  );
}
