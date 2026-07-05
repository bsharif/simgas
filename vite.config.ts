import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
  server: {
    proxy: {
      '/ws': {
        target: 'ws://localhost:4174',
        ws: true,
      },
    },
  },
  test: {
    environment: 'node',
    // engine/ holds the simulation logic; ui/ tests must be node-environment
    // pure functions (no DOM). Components are smoke-tested manually for now.
    include: ['engine/**/*.test.ts', 'ui/**/*.test.ts', 'server/**/*.test.ts'],
    coverage: {
      provider: 'v8',
      reporter: ['text', 'html', 'json-summary'],
      include: ['engine/**', 'server/**', 'ui/**'],
      exclude: ['**/*.test.ts', 'ui/main.tsx'],
      // Ratchet thresholds: set just below measured coverage (2026-07-05:
      // engine ~88/85/86/79, server ~85/83/90/71 lines/stmts/funcs/branches).
      // When coverage rises meaningfully, raise these; never lower them to
      // make a PR pass without a recorded decision (see AGENTS.md). UI
      // thresholds are deferred until component-test infrastructure lands.
      thresholds: {
        'engine/**': { lines: 82, statements: 80, functions: 80, branches: 73 },
        'server/**': { lines: 80, statements: 78, functions: 84, branches: 65 },
      },
    },
  },
})
