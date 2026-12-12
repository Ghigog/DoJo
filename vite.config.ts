/// <reference types="vitest/config" />
import { defineConfig } from 'vite';
import { youtubeHelper } from './scripts/youtube-helper.ts';

export default defineConfig({
  base: './',
  plugins: [
    // Private YouTube loading: dev server only, never in `vite build`. DOJO_YOUTUBE=0 turns it off.
    youtubeHelper(),
    {
      // The CSP's connect-src 'self' does not cover Vite's HMR websocket, so
      // live reload fails in dev. Widen it for the dev server only; the built
      // index.html keeps the strict policy.
      name: 'dojo-dev-csp-hmr',
      apply: 'serve',
      transformIndexHtml(html) {
        return html.replace('connect-src ', 'connect-src ws://localhost:* ws://127.0.0.1:* ');
      },
    },
  ],
  test: {
    environment: 'jsdom',
    passWithNoTests: true,
    // e2e/ is the Playwright suite (`npm run e2e`), not Vitest's.
    exclude: ['**/node_modules/**', 'e2e/**', 'test-results/**'],
    // The coach icon test reads tokens.css?raw; other CSS stays stubbed in tests.
    css: { include: [/tokens\.css/] },
  },
});
