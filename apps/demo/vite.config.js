import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

const web = {
  host: '0.0.0.0',
  port: 3000,
  strictPort: true,
  allowedHosts: process.env.CODEX_PREVIEW_HOST ? [process.env.CODEX_PREVIEW_HOST] : [],
  proxy: {
    '/api': {
      target: process.env.PPT_AGENT_API || process.env.SLIDECRAFT_API || 'http://127.0.0.1:3001',
      changeOrigin: true,
    },
  },
};

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  server: {
    ...web,
    fs: { deny: ['.env', '.env.*', '*.{crt,pem}', '**/.git/**', '**/apps/demo-api/**', '**/packages/agents/**'] },
  },
  preview: web,
});
