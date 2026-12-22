import { defineConfig } from 'vitest/config'

/**
 * Pinned here so the tests never depend on where the repo was cloned.
 *
 * With no config of its own, Vitest walks up the folder tree looking for one -
 * and a stray vite.config.ts in a parent directory (or the root of the drive)
 * stops every test from starting, with an error about someone else's plugins.
 */
export default defineConfig({
  test: { include: ['tests/**/*.test.ts'] }
})
