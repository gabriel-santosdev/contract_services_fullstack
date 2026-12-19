/** @type {import('jest').Config} */
module.exports = {
  testEnvironment: 'node',
  testMatch: ['**/*.test.ts'],
  testPathIgnorePatterns: ['/node_modules/', '/e2e/', '/.next/', '/dist/'],
  modulePathIgnorePatterns: ['/.next/', '/dist/'],
  transform: { '^.+\\.[jt]s$': ['@swc/jest', { jsc: { target: 'es2022', parser: { syntax: 'typescript' } } }] },
  // Estes só são publicados como módulos ES, que o Jest ainda precisa converter.
  transformIgnorePatterns: ['/node_modules/(?!(jose|kysely|cookie)/)'],
  testTimeout: 30_000,
};
