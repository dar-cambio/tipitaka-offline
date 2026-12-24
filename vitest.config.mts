import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  // The app's screens and phone code import its own files as '@/…'.
  resolve: { alias: { '@': fileURLToPath(new URL('./apps/mobile/src', import.meta.url)) } },
  test: {
    include: ['packages/*/test/**/*.test.ts', 'tools/*/test/**/*.test.ts', 'apps/*/test/**/*.test.ts'],
    exclude: ['**/node_modules/**', '.source/**'],
    // node:sqlite is built into Node 22 but still prints an "experimental" notice.
    execArgv: ['--disable-warning=ExperimentalWarning'],
  },
})
