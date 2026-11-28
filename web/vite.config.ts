import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    port: 5173,
    // Polling wajib di Docker Desktop Windows supaya hot reload jalan.
    watch: { usePolling: true, interval: 300 },
    proxy: {
      // Di Docker: http://api:8080 (diset di docker-compose). Tanpa Docker: localhost.
      '/api': { target: process.env.VITE_API_PROXY ?? 'http://localhost:8080', changeOrigin: true },
    },
  },
})
