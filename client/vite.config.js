import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import path from 'path';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: { '@': path.resolve(__dirname, 'src') }
  },
  build: {
    outDir: '../Public',
    emptyOutDir: false,
    assetsDir: 'assets',
    chunkSizeWarningLimit: 800
  },
  server: {
    proxy: {
      '/api': 'http://localhost:3000'
    }
  }
});
