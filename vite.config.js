import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// The API address can be overridden when the server runs on another port: API_URL=http://localhost:9000 npm run dev:web
const api = process.env.API_URL || 'http://localhost:8787'

export default defineConfig({
  plugins: [react()],
  server: {
    proxy: {
      '/api': api,
      '/uploads': api,
    },
  },
  build: {
    chunkSizeWarningLimit: 1400,
  },
})
