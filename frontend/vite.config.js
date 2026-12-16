/* global process -- dibaca saat Vite berjalan di Node */
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  resolve: {
    // Pastikan @react-three/fiber, drei, dan app memakai satu instance React & Three di dev server.
    dedupe: ['react', 'react-dom', 'three'],
  },
  optimizeDeps: {
    // Pre-bundle modul 3D lazy-loaded bersama React sejak awal agar tidak memicu re-optimasi
    // mendadak saat membuka halaman simulasi (yang dapat membuat browser memuat dua salinan React).
    include: [
      'react',
      'react-dom',
      'react-dom/client',
      'react/jsx-runtime',
      'react/jsx-dev-runtime',
      '@react-three/fiber',
      '@react-three/drei',
      'three',
    ],
  },
  server: {
    proxy: {
      '/api': {
        target: process.env.API_PROXY_TARGET || 'http://127.0.0.1:8000', // isi untuk menguji ke backend yang sudah di-deploy
        changeOrigin: true,
      },
    },
  },
})
