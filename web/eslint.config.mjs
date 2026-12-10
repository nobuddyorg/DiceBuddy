import nextCoreWebVitals from 'eslint-config-next/core-web-vitals';
import nextTypescript from 'eslint-config-next/typescript';
import tseslint from 'typescript-eslint';
import jsxA11y from 'eslint-plugin-jsx-a11y';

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
      '.e2e-serve/**',
      'test-results/**',
      'playwright-report/**',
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
  // The engine is the maths: pure TypeScript, no React, no browser storage, testable in Node.
  {
    files: ['src/engine/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: [
                'react',
                'react-dom',
                'next',
                'next/*',
                '**/components/**',
                '**/i18n/**',
                '**/state/**',
                '**/storage/**',
              ],
              message:
                'src/engine/ is pure logic: no React, no Next, no UI, no storage.',
            },
          ],
        },
      ],
    },
  },
];

export default eslintConfig;
