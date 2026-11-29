import js from '@eslint/js';
import globals from 'globals';
import tseslint from 'typescript-eslint';

/**
 * dz_audit is INSERT-only (CLAUDE.md). Any string or template literal that holds an
 * UPDATE or DELETE on it is a lint error; test/lint/auditRule.test.ts proves the rule fires.
 */
const AUDIT_WRITE = '/\\b(UPDATE\\s+`?dz_audit|DELETE\\s+FROM\\s+`?dz_audit|TRUNCATE\\s+(TABLE\\s+)?`?dz_audit|DROP\\s+TABLE\\s+(IF\\s+EXISTS\\s+)?`?dz_audit)\\b/i';
const AUDIT_MESSAGE = 'dz_audit is INSERT-only: never UPDATE, DELETE, TRUNCATE or DROP it.';

export const auditRule = {
  'no-restricted-syntax': [
    'error',
    { selector: `Literal[value=${AUDIT_WRITE}]`, message: AUDIT_MESSAGE },
    { selector: `TemplateElement[value.raw=${AUDIT_WRITE}]`, message: AUDIT_MESSAGE },
  ],
};

export default tseslint.config(
  {
    ignores: ['node_modules/**', 'static/*/dist/**', 'src/kit/**', 'coverage/**', '**/*.d.ts'],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ['**/*.{ts,tsx,mjs,js}'],
    languageOptions: {
      ecmaVersion: 2023,
      sourceType: 'module',
      globals: { ...globals.node },
    },
    rules: {
      ...auditRule,
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_', varsIgnorePattern: '^_' }],
      '@typescript-eslint/consistent-type-imports': ['error', { fixStyle: 'inline-type-imports' }],
    },
  },
  {
    // App code reaches the kit and Forge only through src/platform (testable adapters).
    files: ['src/**/*.ts'],
    ignores: ['src/platform/**', 'src/runtime.ts', 'src/index.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            { group: ['@forge/*'], message: 'Use the adapters in src/platform/ instead.' },
            // The negation keeps the sanctioned adapter path (../platform/kit) allowed.
            { group: ['**/kit', '**/kit/**', './kit', '!**/platform/kit'], message: 'Import kit functions from src/platform/kit.' },
          ],
        },
      ],
    },
  },
  {
    // Domain logic is pure: no I/O, no adapters, no clock (CLAUDE.md layout).
    files: ['src/domain/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        { patterns: [{ group: ['**/platform/**', '@forge/*', '**/kit', '**/kit/**'], message: 'src/domain is pure: pass values in.' }] },
      ],
    },
  },
  {
    files: ['static/**/*.{ts,tsx}', 'test/panel/**', 'test/home/**'],
    languageOptions: { globals: { ...globals.browser } },
  },
  {
    // Atlaskit icons are CommonJS only: a production build wraps a direct default import as
    // `{ default: Icon }` and React throws error #130. static/shared/icons.ts unwraps them.
    files: ['static/**/*.{ts,tsx}'],
    ignores: ['static/shared/icons.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        { patterns: [{ group: ['@atlaskit/icon/*', '@atlaskit/icon'], message: 'Import icons from static/shared/icons.ts (it unwraps the CommonJS default).' }] },
      ],
    },
  },
);
