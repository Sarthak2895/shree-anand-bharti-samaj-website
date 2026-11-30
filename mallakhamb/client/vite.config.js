import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// The app is served by the main website under /mallakhamb
export default defineConfig({
  base: '/mallakhamb/',
  plugins: [react()],
  build: { outDir: 'dist', emptyOutDir: true },
  server: {
    port: 3001,
    proxy: {
      '/mallakhamb-api': {
        target: process.env.API_PROXY_TARGET || 'http://localhost:5000',
        changeOrigin: true,
        rewrite: (p) => p.replace(/^\/mallakhamb-api/, '/api'),
      },
    },
  },
})
