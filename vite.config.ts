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
    // Two projects so the fast node suite doesn't pay jsdom startup:
    //  - node:  engine/server logic + pure ui helpers (*.test.ts)
    //  - jsdom: React component render/interaction tests (*.test.tsx)
    projects: [
      {
        extends: true,
        test: {
          name: 'node',
          environment: 'node',
          include: ['engine/**/*.test.ts', 'server/**/*.test.ts', 'shared/**/*.test.ts', 'ui/**/*.test.ts'],
        },
      },
      {
        extends: true,
        test: {
          name: 'jsdom',
          environment: 'jsdom',
          include: ['ui/**/*.test.tsx'],
          setupFiles: ['./ui/test/setup.ts'],
        },
      },
    ],
    coverage: {
      provider: 'v8',
      reporter: ['text', 'html', 'json-summary'],
      include: ['engine/**', 'server/**', 'ui/**'],
      // Exclude test files and test-only infrastructure from product coverage.
      exclude: ['**/*.test.ts', '**/*.test.tsx', 'ui/main.tsx', 'server/testUtils.ts', 'ui/test/**'],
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
