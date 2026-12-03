import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    include: ['tests/**/*.test.ts'],
    // Cada arquivo de teste sobe o próprio banco PGlite em memória.
    testTimeout: 20_000,
    hookTimeout: 60_000,
  },
})
