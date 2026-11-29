/**
 * Every icon the panel and the global page use, from @atlaskit/icon. Import icons from here,
 * never from `@atlaskit/icon/core/*` directly. Atlaskit's icon files are CommonJS only, and a
 * production Vite build hands back the whole exports object (`{ default: Icon }`) for a default
 * import, which React rejects (minified error #130). Unwrapping here covers both shapes;
 * test/panel/icons.test.ts pins it, and a lint rule blocks direct icon imports elsewhere.
 */
import CheckCircleModule from '@atlaskit/icon/core/check-circle';
import ChevronDownModule from '@atlaskit/icon/core/chevron-down';
import ChevronRightModule from '@atlaskit/icon/core/chevron-right';
import ChevronUpModule from '@atlaskit/icon/core/chevron-up';
import CrossCircleModule from '@atlaskit/icon/core/cross-circle';
import ClockModule from '@atlaskit/icon/core/clock';
import CommentModule from '@atlaskit/icon/core/comment';
import CopyModule from '@atlaskit/icon/core/copy';
import InformationCircleModule from '@atlaskit/icon/core/information-circle';
import LockLockedModule from '@atlaskit/icon/core/lock-locked';
import PersonModule from '@atlaskit/icon/core/person';
import PulseModule from '@atlaskit/icon/core/pulse';
import StatusErrorModule from '@atlaskit/icon/core/status-error';
import StatusInformationModule from '@atlaskit/icon/core/status-information';
import TagModule from '@atlaskit/icon/core/tag';
import WarningModule from '@atlaskit/icon/core/warning';

export function unwrap<T>(m: T | { default: T }): T {
  return typeof m === 'object' && m !== null && 'default' in m ? (m as { default: T }).default : (m as T);
}

export const CheckCircleIcon = unwrap(CheckCircleModule);
export const ChevronDownIcon = unwrap(ChevronDownModule);
export const ChevronRightIcon = unwrap(ChevronRightModule);
export const ChevronUpIcon = unwrap(ChevronUpModule);
export const CrossCircleIcon = unwrap(CrossCircleModule);
export const ClockIcon = unwrap(ClockModule);
export const CommentIcon = unwrap(CommentModule);
export const CopyIcon = unwrap(CopyModule);
export const InformationCircleIcon = unwrap(InformationCircleModule);
export const LockIcon = unwrap(LockLockedModule);
export const PersonIcon = unwrap(PersonModule);
export const PulseIcon = unwrap(PulseModule);
export const ErrorIcon = unwrap(StatusErrorModule);
export const InfoIcon = unwrap(StatusInformationModule);
export const TagIcon = unwrap(TagModule);
export const WarningIcon = unwrap(WarningModule);
