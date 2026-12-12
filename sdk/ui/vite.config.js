import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

/*
 * One build serves every simulator: the app's own fields (address, identity, endpoints) come from
 * /api/meta at runtime. In production the simulator serves dist/ itself on its UI port.
 * `npm run dev` proxies /api and /ws to a running simulator: SIM_URL (default http://localhost:8080).
 */
const target = process.env.SIM_URL || 'http://localhost:8080';

export default defineConfig({
  plugins: [react()],
  /* the vendored shared-ui kit pins its MUI imports (@mui/material@5.18.0/Box), as the Fuuz sandbox bundler needs */
  resolve: { alias: [{ find: /^@mui\/material@5\.18\.0\/(.*)$/, replacement: '@mui/material/$1' }] },
  server: {
    host: process.env.VITE_HOST || '127.0.0.1',
    port: Number(process.env.VITE_PORT || 5180),
    proxy: {
      '/api': { target, changeOrigin: true },
      '/ws': { target: target.replace(/^http/, 'ws'), ws: true }
    }
  },
  /* relative asset paths: the same build is served at a simulator's own / and under a proxy's path (the launch panel's
     /probe/<port>/); the API and WebSocket calls follow the page's path too (src/lib/live.js url(), wsUrl()) */
  base: './',
  build: { outDir: 'dist', emptyOutDir: true, chunkSizeWarningLimit: 700 }
});
