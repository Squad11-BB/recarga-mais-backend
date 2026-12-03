import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    include: ['tests/**/*.test.ts'],
    // Cada arquivo de teste sobe o próprio banco PGlite em memória, com os ~190 postos
    // simulados (~400 MB por arquivo). Um por núcleo esgota a memória e derruba os workers.
    maxWorkers: 4,
    testTimeout: 20_000,
    hookTimeout: 60_000,
  },
})
