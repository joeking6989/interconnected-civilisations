import js from '@eslint/js';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  { ignores: ['dist', 'node_modules'] },
  js.configs.recommended,
  ...tseslint.configs.strict,
  { rules: { '@typescript-eslint/no-unused-vars': ['error', { ignoreRestSiblings: true }] } },
  {
    files: ['packages/simulation/src/**', 'packages/rules/src/**'],
    rules: {
      // The simulation must replay identically everywhere: no wall clock, no ambient randomness.
      'no-restricted-properties': [
        'error',
        { object: 'Math', property: 'random', message: 'Use the seeded streams in rng.ts.' },
        { object: 'Date', property: 'now', message: 'Time is counted in beats.' },
      ],
    },
  },
  {
    files: ['examples/**'],
    languageOptions: {
      globals: Object.fromEntries(
        [
          'document',
          'performance',
          'requestAnimationFrame',
          'innerWidth',
          'devicePixelRatio',
          'location',
          'URLSearchParams',
        ].map((name) => [name, 'readonly']),
      ),
    },
  },
  {
    files: ['scripts/**', 'tests/e2e/**'],
    languageOptions: {
      globals: Object.fromEntries(
        ['process', 'console', 'URL', 'window', 'fetch', 'localStorage', 'performance', 'setTimeout'].map(
          (name) => [name, 'readonly'],
        ),
      ),
    },
  },
);
