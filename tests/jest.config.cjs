module.exports = {
  rootDir: '..',
  preset: 'jest-expo',
  testMatch: ['<rootDir>/tests/*.test.ts'],
  setupFilesAfterEnv: ['<rootDir>/tests/setup-file-system.ts', '<rootDir>/tests/setup-network.ts'],
};
