module.exports = {
  ...require('../ui/jest.config.cjs'),
  setupFilesAfterEnv: [...require('../ui/jest.config.cjs').setupFilesAfterEnv],
  testMatch: ['<rootDir>/tests/hooks/**/*.test.tsx'],
  collectCoverageFrom: ['hooks/**/*.{ts,tsx}'],
  coverageDirectory: '<rootDir>/coverage/hooks',
};
