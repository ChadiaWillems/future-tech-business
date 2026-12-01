import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'

// De frontend praat met de NestJS-API via /api (zonder CORS-gedoe in de browser).
export default defineConfig({
  plugins: [vue()],
  server: {
    port: 5173,
    proxy: {
      '/api': {
        target: process.env.API_URL ?? 'http://localhost:3000',
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/api/, ''),
      },
    },
  },
})
