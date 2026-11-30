import { defineConfig } from 'vitest/config'
import path from 'path'

export default defineConfig({
  test: {
    globals: true,
    environment: 'happy-dom',
    include: ['tests/**/*.test.{ts,tsx}'],
    coverage: {
      provider: 'v8',
      reporter: ['text', 'html', 'lcov', 'json'],
      include: ['src/**/*.{ts,tsx}'],
      exclude: [
        'src/**/*.d.ts',
        'src/types.ts',
        // Re-export barrels only (src/index.ts and the adapter/plugin entries are covered)
        'src/kernel/index.ts',
        'src/strategies/index.ts',
        'src/utils/index.ts',
        'src/plugins/index.ts',
      ],
      thresholds: {
        statements: 93,
        branches: 88,
        functions: 95,
        lines: 93,
      },
    },
  },
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
})
