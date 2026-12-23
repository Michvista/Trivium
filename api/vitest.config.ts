import { defineConfig } from 'vitest/config';

export default defineConfig({
  // Load the same copy of graphql that Node does. Two copies refuse each other's types.
  resolve: { alias: { graphql: import.meta.resolve('graphql').replace('file://', '') } },
  test: {
    setupFiles: ['test/setup.ts'],
    testTimeout: 15_000,
  },
});
