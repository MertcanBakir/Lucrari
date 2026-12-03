module.exports = {
  ...require('../ui/jest.config.cjs'),
  setupFilesAfterEnv: [...require('../ui/jest.config.cjs').setupFilesAfterEnv],
  testMatch: ['<rootDir>/tests/app/**/*.test.tsx'],
  collectCoverageFrom: ['app/**/*.{ts,tsx}'],
  coverageDirectory: '<rootDir>/coverage/app',
};
