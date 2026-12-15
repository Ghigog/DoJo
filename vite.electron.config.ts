// Builds the desktop app's main process (electron/main.ts, with the YouTube helper it runs) into one file,
// dist-electron/main.js. The page itself is `vite build --mode desktop`; see "Desktop app" in README.md.
import { builtinModules } from 'node:module';
import { defineConfig } from 'vite';

export default defineConfig({
  build: {
    ssr: 'electron/main.ts',
    outDir: 'dist-electron',
    emptyOutDir: true,
    target: 'node22',
    rollupOptions: {
      external: ['electron', ...builtinModules, ...builtinModules.map((m) => `node:${m}`)],
      output: { format: 'es', entryFileNames: 'main.js' },
    },
  },
  ssr: { noExternal: true },
});
