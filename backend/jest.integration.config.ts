export default {
  moduleFileExtensions: ['ts', 'js', 'json'],
  rootDir: '.',
  testRegex: '.*\\.test\\.ts$',
  transform: { '^.+\\.ts$': 'ts-jest' },
  moduleNameMapper: {
    '^@modules/(.*)$': '<rootDir>/src/modules/$1',
    '^@common/(.*)$': '<rootDir>/src/common/$1',
    '^@lib/(.*)$': '<rootDir>/src/lib/$1',
    '^@workers/(.*)$': '<rootDir>/src/workers/$1',
  },
  collectCoverageFrom: ['src/**/*.ts', '!src/main.ts', '!src/tracing.ts'],
  coverageDirectory: 'coverage',
  testTimeout: 60000,
  // BullMQ workers + ioredis keep open handles alive, so Jest never exits on its
  // own. Force exit after the suite completes (and run serially so parallel
  // testcontainers don't contend).
  forceExit: true,
  maxWorkers: 1,
};
