import path from 'node:path';
import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import { invertixServer } from './server/plugin';

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  const n8nUrl = env.N8N_URL || 'http://127.0.0.1:5678';
  // Standard 5173. Mit DASHBOARD_PORT (Umgebung oder .env) lässt sich ein anderer Port wählen, zum Beispiel wenn 5173 belegt ist.
  const port = Number(process.env.DASHBOARD_PORT || env.DASHBOARD_PORT || 5173);
  return {
    plugins: [
      react(),
      invertixServer({
        n8nUrl,
        webhookPfad: env.VITE_N8N_WEBHOOK_PFAD || 'webhook',
        cacheOrdner: path.resolve(process.cwd(), 'cache'),
        callbackBasis: `http://localhost:${port}`,
        passwort: env.DASHBOARD_PASSWORT || undefined,
        geminiSchluessel: Boolean(env.GEMINI_API_KEY),
        geminiModell: env.GEMINI_MODEL || 'gemini-3.5-flash-lite',
        nhtsaUrl: env.NHTSA_BASE_URL || undefined,
      }),
    ],
    server: { port, strictPort: true },
    // „vite preview“ liefert den fertigen Build aus. Der Tunnel (cloudflared) kommt mit eigenem Hostnamen, deshalb alle erlauben.
    preview: { port, strictPort: true, allowedHosts: true },
    test: { environment: 'node' },
  };
});
