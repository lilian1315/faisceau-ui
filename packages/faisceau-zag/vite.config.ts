import { playwright } from 'vite-plus/test/browser-playwright'
import { defineConfig } from 'vite-plus'

export default defineConfig({
  pack: {
    dts: true,
    entry: ['src/index.ts', 'src/anatomy/index.ts', 'src/anatomy/jsx-runtime.ts'],
    format: ['esm'],
    sourcemap: true,
    publint: true,
  },
  test: {
    browser: {
      enabled: true,
      headless: true,
      instances: [{ browser: 'chromium', name: 'chrome' }],
      provider: playwright({ launchOptions: { channel: 'chromium' } }),
    },
    include: ['src/**/*.test.ts'],
    typecheck: {
      enabled: true,
    },
  },
})
