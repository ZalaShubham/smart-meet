module.exports = {
  testEnvironment: 'node',
  testMatch: ['**/tests/**/*.test.js'],
  setupFilesAfterEnv: ['<rootDir>/tests/setup.js'],
  moduleNameMapper: {
    '^pdfkit$': '<rootDir>/node_modules/pdfkit/js/pdfkit.standalone.js',
  },
  verbose: true,
  testTimeout: 30000,
};
