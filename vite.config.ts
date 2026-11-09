import path from 'node:path';
import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import { invertixServer } from './server/plugin';

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  const n8nUrl = env.N8N_URL || 'http://127.0.0.1:5678';
  return {
    plugins: [react(), invertixServer({ n8nUrl, webhookPfad: env.VITE_N8N_WEBHOOK_PFAD || 'webhook', cacheOrdner: path.resolve(process.cwd(), 'cache') })],
    server: {
      port: 5173,
      strictPort: true,
      // Das Dashboard ruft n8n über /n8n auf, damit der Browser keine fremde Adresse anspricht (kein CORS).
      proxy: {
        '/n8n': { target: n8nUrl, changeOrigin: true, rewrite: (p: string) => p.replace(/^\/n8n/, '') },
      },
    },
    test: { environment: 'node' },
  };
});
