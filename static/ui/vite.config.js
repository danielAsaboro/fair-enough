import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { resolve } from 'node:path';

// Each Forge resource must be a self-contained folder, so each entry builds on its own.
// Only the panel carries the on-device speech model (panel/public/models).
const entry = process.env.ENTRY;
const devBridge = process.env.DEV_BRIDGE === '1';

export default defineConfig({
  plugins: [react()],
  base: './',
  root: entry ? resolve(__dirname, entry) : __dirname,
  publicDir: !entry || entry === 'panel' ? resolve(__dirname, 'panel/public') : false,
  resolve: {
    alias: devBridge ? { '@forge/bridge': resolve(__dirname, '../../dev/bridge-shim.js') } : {},
  },
  worker: { format: 'es' },
  optimizeDeps: { exclude: ['@huggingface/transformers', 'onnxruntime-web'] },
  // The pull request panel belongs to the separate Bitbucket app.
  build: { outDir: entry === 'pr' ? resolve(__dirname, '../../bitbucket/static/pr') : resolve(__dirname, 'dist', entry || 'all'), emptyOutDir: true, chunkSizeWarningLimit: 2000 },
  server: { port: 5630, strictPort: true, fs: { allow: [resolve(__dirname, '../..')] } },
});
