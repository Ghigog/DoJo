/// <reference types="vitest/config" />
import { defineConfig } from 'vite';

export default defineConfig({
  base: './',
  plugins: [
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
    // The coach icon test reads tokens.css?raw; other CSS stays stubbed in tests.
    css: { include: [/tokens\.css/] },
  },
});
