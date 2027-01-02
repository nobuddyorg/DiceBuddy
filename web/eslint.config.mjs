import nextCoreWebVitals from 'eslint-config-next/core-web-vitals';
import nextTypescript from 'eslint-config-next/typescript';
import tseslint from 'typescript-eslint';
import jsxA11y from 'eslint-plugin-jsx-a11y';

import { LOGIC_EXCLUDE, LOGIC_INCLUDE } from './mutation-targets.mjs';

const REACT_VERSION = '19.3.0';

const eslintConfig = [
  // Generated output.
  {
    ignores: [
      'coverage/**',
      'reports/**',
      '.stryker-tmp/**',
      'out/**',
      '.next/**',
      'test-results/**',
      'playwright-report/**',
      'lighthouse-reports/**',
      '.lighthouseci/**',
      'next-env.d.ts',
      'public/sw.js',
    ],
  },
  ...nextCoreWebVitals,
  ...nextTypescript,
  // eslint-plugin-react's version auto-detection calls context.getFilename(), which newer ESLint removed.
  {
    settings: { react: { version: REACT_VERSION } },
  },
  // Type-aware linting for src/ only: e2e/ would need a second tsconfig.
  ...tseslint.configs.recommendedTypeChecked.map((config) => ({
    ...config,
    files: ['src/**/*.{ts,tsx}'],
  })),
  {
    files: ['src/**/*.{ts,tsx}'],
    languageOptions: {
      parserOptions: {
        projectService: true,
        tsconfigRootDir: import.meta.dirname,
      },
    },
  },
  // A mock standing in for an async API rarely needs to await anything.
  {
    files: ['src/**/*.test.{ts,tsx}'],
    rules: {
      '@typescript-eslint/require-await': 'off',
    },
  },
  // Playwright fixtures hand their value to a callback named `use`, which is not React's hook.
  {
    files: ['e2e/**/*.ts'],
    rules: {
      'react-hooks/rules-of-hooks': 'off',
    },
  },
  // core-web-vitals already registers jsx-a11y; redeclaring `plugins` errors, so only rules go here.
  {
    files: ['src/**/*.tsx'],
    ignores: ['src/**/*.test.tsx'],
    rules: {
      ...jsxA11y.flatConfigs.strict.rules,
    },
  },
  // The logic (mutation-targets.mjs) is plain TypeScript, unit- and mutation-tested in Node: no React, no Next, no
  // hooks and no app state, which would tie it to a page.
  {
    files: LOGIC_INCLUDE,
    ignores: [...LOGIC_EXCLUDE, '**/*.test.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: [
                'react',
                'react-dom',
                'react/*',
                'next',
                'next/*',
                '**/state/AppState',
                '**/use[A-Z]*',
              ],
              message:
                'This module is pure logic (mutation-targets.mjs): no React, no Next, no hooks, no app state.',
            },
          ],
        },
      ],
    },
  },
  // The engine is the maths: it imports nothing of the app around it (its tests may use the shared test helpers).
  {
    files: ['src/engine/**/*.ts'],
    ignores: ['**/*.test.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: [
                'react',
                'react-dom',
                'react/*',
                'next',
                'next/*',
                '**/app/**',
                '**/appearance/**',
                '**/camera/**',
                '**/components/**',
                '**/effects/**',
                '**/feedback/**',
                '**/i18n/**',
                '**/lib/**',
                '**/share/**',
                '**/smartdice/**',
                '**/state/**',
                '**/storage/**',
              ],
              message:
                'src/engine/ is the maths: it imports only from src/engine/, no React, no Next, nothing of the app.',
            },
          ],
        },
      ],
    },
  },
];

export default eslintConfig;
