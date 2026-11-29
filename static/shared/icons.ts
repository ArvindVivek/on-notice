/**
 * Every icon the panel and the global page use, from @atlaskit/icon, under the names the screens
 * import. Atlaskit's icon files are CommonJS only; the Vite config (static/vite.shared.ts) sets
 * the kit preset's `cjsInterop`, so a plain default import is the component in the production
 * build too. Without that, React throws minified error #130 (test/panel/icons.test.ts pins it).
 */
export { default as CheckCircleIcon } from '@atlaskit/icon/core/check-circle';
export { default as ChevronDownIcon } from '@atlaskit/icon/core/chevron-down';
export { default as ChevronRightIcon } from '@atlaskit/icon/core/chevron-right';
export { default as ChevronUpIcon } from '@atlaskit/icon/core/chevron-up';
export { default as CrossCircleIcon } from '@atlaskit/icon/core/cross-circle';
export { default as ClockIcon } from '@atlaskit/icon/core/clock';
export { default as CommentIcon } from '@atlaskit/icon/core/comment';
export { default as CopyIcon } from '@atlaskit/icon/core/copy';
export { default as InformationCircleIcon } from '@atlaskit/icon/core/information-circle';
export { default as LockIcon } from '@atlaskit/icon/core/lock-locked';
export { default as PersonIcon } from '@atlaskit/icon/core/person';
export { default as PulseIcon } from '@atlaskit/icon/core/pulse';
export { default as ErrorIcon } from '@atlaskit/icon/core/status-error';
export { default as InfoIcon } from '@atlaskit/icon/core/status-information';
export { default as TagIcon } from '@atlaskit/icon/core/tag';
export { default as WarningIcon } from '@atlaskit/icon/core/warning';
