/// <reference types="vitest/config" />
import { defineConfig } from 'vite';

export default defineConfig({
  base: './',
  server: {
    // Dev relay to Koofr (production uses Caddy). No cookies and no native Basic-auth prompt.
    proxy: {
      '/koofr': {
        target: 'https://app.koofr.net',
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/koofr/, ''),
        configure: (proxy) => {
          // The config file is not type-checked against node typings, so `on` is typed loosely here.
          const emitter = proxy as unknown as {
            on(event: 'proxyRes', cb: (res: { headers: Record<string, unknown> }) => void): void;
          };
          emitter.on('proxyRes', (res) => {
            delete res.headers['set-cookie'];
            delete res.headers['www-authenticate'];
          });
        },
      },
    },
  },
  test: {
    environment: 'jsdom',
    passWithNoTests: true,
  },
});
