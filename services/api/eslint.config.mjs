import eslint from '@eslint/js';
import tseslint from 'typescript-eslint';
import prettierConfig from 'eslint-config-prettier';
import importPlugin from 'eslint-plugin-import';

export default tseslint.config(
  eslint.configs.recommended,
  ...tseslint.configs.recommended,
  prettierConfig,
  {
    plugins: {
      import: importPlugin,
    },
    rules: {
      '@typescript-eslint/no-unused-vars': ['warn', { argsIgnorePattern: '^_', ignoreRestSiblings: true }],
      '@typescript-eslint/explicit-function-return-type': 'off',
      '@typescript-eslint/no-explicit-any': 'warn',
    },
  },
  // Module boundaries (docs/architecture/ARCHITECTURE.md R1): another module
  // is imported only through its barrel (`../content`, `../modules/content`),
  // never its files. The previous glob form (`../*/!(index)`) matched nothing,
  // which is how deep imports crept in; these regexes match exactly.
  {
    files: ['src/modules/**/*.ts'],
    ignores: ['src/modules/**/*.spec.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              regex: '^\.\./[a-z-]+/(?!index$)[^/].*$',
              message: 'Import another module through its barrel: ../<module> (ARCHITECTURE.md R1).',
            },
            {
              regex: '^(\.\./)+modules/[a-z-]+/.+$',
              message: 'Import another module through its barrel: ../<module> (ARCHITECTURE.md R1).',
            },
          ],
        },
      ],
    },
  },
  {
    files: ['src/workers/**/*.ts', 'src/infra/**/*.ts', 'src/domain/**/*.ts', 'src/common/**/*.ts'],
    ignores: ['**/*.spec.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              regex: '^(\.\./)+modules/[a-z-]+/.+$',
              message: 'Import a module through its barrel: ../modules/<module> (ARCHITECTURE.md R1).',
            },
          ],
        },
      ],
    },
  },
  { ignores: ['dist/', 'node_modules/'] }
);
