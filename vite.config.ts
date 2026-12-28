import { loadEnv } from 'vite';
import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';

const env = loadEnv('production', process.cwd(), 'VITE_');

/**
 * Publishes connect.json so the game hub uses the same login and report sheet.
 * It holds only values that are already public in the built game.
 */
const connectFile = {
  name: 'connect-file',
  generateBundle(this: { emitFile: (file: { type: 'asset'; fileName: string; source: string }) => string }) {
    this.emitFile({
      type: 'asset',
      fileName: 'connect.json',
      source: JSON.stringify({
        reports: env.VITE_ERROR_WEBHOOK_URL ?? '',
        firebase: {
          apiKey: env.VITE_FIREBASE_API_KEY ?? '',
          authDomain: env.VITE_FIREBASE_AUTH_DOMAIN ?? '',
          projectId: env.VITE_FIREBASE_PROJECT_ID ?? '',
          appId: env.VITE_FIREBASE_APP_ID ?? '',
        },
      }),
    });
  },
};

export default defineConfig({
  base: '/killer-escape/',
  plugins: [react(), connectFile],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  test: {
    environment: 'node',
  },
});
