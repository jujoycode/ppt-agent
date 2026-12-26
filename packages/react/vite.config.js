import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  base: './',
  plugins: [react()],
  build: {
    assetsDir: '',
    lib: { entry: 'src/index.ts', formats: ['es'], fileName: 'index', cssFileName: 'styles' },
    rollupOptions: {
      external: /^(react(?:-dom)?(?:\/|$)|@tanstack\/react-query$|lucide-react$|pptxgenjs$|html-to-image$)/,
      output: { banner: "'use client';" },
    },
  },
});
