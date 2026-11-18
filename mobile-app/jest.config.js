/**
 * Only the pure guard logic is unit-tested here.
 *
 * The decision function was written free of React and React Native precisely
 * so the race conditions could be tested as plain inputs and outputs, rather
 * than through a rendered component, a real timer and a real network stack —
 * which is where tests of this kind usually become slow and flaky without
 * actually pinning the behaviour that matters.
 */
module.exports = {
  preset: 'ts-jest',
  testEnvironment: 'node',
  testMatch: ['**/__tests__/**/*.test.ts'],
  transform: {
    '^.+\\.ts$': [
      'ts-jest',
      { tsconfig: { strict: true, esModuleInterop: true, types: ['jest', 'node'] } },
    ],
  },
};
