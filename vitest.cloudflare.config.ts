import { cloudflareTest } from '@cloudflare/vitest-pool-workers'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  plugins: [
    cloudflareTest({
      wrangler: {
        configPath: './wrangler.cloudflare-test.jsonc',
      },
    }),
  ],
  test: {
    include: ['tests/cloudflare/**/*.test.ts'],
  },
})
