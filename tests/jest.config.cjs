module.exports = {
  rootDir: '..',
  preset: 'jest-expo',
  testMatch: ['<rootDir>/tests/{services,utils}/**/*.test.ts'],
  setupFilesAfterEnv: ['<rootDir>/tests/setup/setup-file-system.ts', '<rootDir>/tests/setup/setup-network.ts', '<rootDir>/tests/setup/logger.ts'],
};
