import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    environment: 'jsdom',
    exclude: ['tests/e2e/**', 'node_modules/**', 'dist/**'],
    coverage: {
      provider: 'v8',
      include: [
        'src/config.ts',
        'src/midi.ts',
        'src/performance.ts',
        'src/visualizer.ts',
      ],
      reporter: ['text', 'html'],
    },
  },
})
