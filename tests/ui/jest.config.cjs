module.exports = {
  rootDir: '../..',
  preset: 'jest-expo',
  testMatch: ['<rootDir>/tests/ui/**/*.test.tsx'],
  setupFilesAfterEnv: ['<rootDir>/tests/setup/setup-file-system.ts', '<rootDir>/tests/setup/setup-network.ts', '<rootDir>/tests/setup/logger.ts', '<rootDir>/tests/ui/setup.ts'],
  collectCoverageFrom: ['components/**/*.{ts,tsx}'],
  coverageDirectory: '<rootDir>/coverage/ui',
  coverageReporters: ['text', 'lcov'],
};
