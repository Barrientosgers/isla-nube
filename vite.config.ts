import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'
import { viewerOnly } from './scripts/viewer-only.ts'

// https://vite.dev/config/
export default defineConfig({
  // GitHub Pages serves the site from /isla-nube/, not from the domain root.
  base: '/isla-nube/',
  // viewerOnly fails the build if owner code would end up on the public site.
  plugins: [react(), viewerOnly()],
  test: {
    include: ['src/**/*.test.ts', 'src/**/*.test.tsx'],
    // The engine has no browser APIs, so plain Node is the right test environment.
    environment: 'node',
  },
})
