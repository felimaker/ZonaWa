import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { fileURLToPath } from 'node:url'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      'next/navigation': fileURLToPath(new URL('./src/lib/nextNavigationStub.js', import.meta.url)),
    },
  },
  ssr: {
    noExternal: ['nextstepjs', 'motion'],
  },
})
