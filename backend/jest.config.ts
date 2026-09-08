export default {
  moduleFileExtensions: ['ts', 'js', 'json'],
  rootDir: '.',
  testRegex: '.*\\.spec\\.ts$',
  transform: { '^.+\\.ts$': 'ts-jest' },
  moduleNameMapper: {
    '^@modules/(.*)$': '<rootDir>/src/modules/$1',
    '^@common/(.*)$': '<rootDir>/src/common/$1',
    '^@lib/(.*)$': '<rootDir>/src/lib/$1',
    '^@workers/(.*)$': '<rootDir>/src/workers/$1',
  },
  collectCoverageFrom: ['src/**/*.ts', '!src/main.ts', '!src/tracing.ts'],
  coverageDirectory: 'coverage',
};
