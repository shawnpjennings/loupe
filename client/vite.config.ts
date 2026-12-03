import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

const clientPort = Number(process.env.LOUPE_CLIENT_PORT || 5176);

export default defineConfig({
  plugins: [react()],
  // One dependency cache per client port. Vite 8 locks <cacheDir>/lock and refuses a second
  // dev server on the same cache ("Found another Vite dev process"), and two servers sharing
  // one cache race when they re-optimize deps. Loupe runs several on purpose: the user's app
  // on 5176, the e2e client on 5191, and the specs' own (lo-j7n4).
  cacheDir: clientPort === 5176 ? 'node_modules/.vite' : `node_modules/.vite-port-${clientPort}`,
  define: {
    // react-grid-layout / react-draggable call log() which reads process.env.NODE_ENV
    'process.env.NODE_ENV': JSON.stringify(process.env.NODE_ENV ?? 'production'),
  },
  build: {
    chunkSizeWarningLimit: 600,
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('node_modules/konva') || id.includes('node_modules/react-konva')) {
            return 'konva';
          }
          if (
            id.includes('node_modules/react-grid-layout') ||
            id.includes('node_modules/react-resizable')
          ) {
            return 'grid-layout';
          }
          if (id.includes('node_modules/@uiw/react-md-editor')) {
            return 'md-editor';
          }
        },
      },
    },
  },
  server: {
    // Dev ports and binding (lo-h3n3, lo-7zdn). LOUPE_CLIENT_PORT moves the client;
    // the /api proxy follows PORT (the API port) unless VITE_API_PORT overrides it.
    port: clientPort,
    strictPort: true,
    // localhost only unless LOUPE_HOST opts in (e.g. 0.0.0.0 for LAN / tailnet access).
    host: process.env.LOUPE_HOST || undefined,
    // Extra hostnames the dev server answers to (for example a tailnet name), comma-separated,
    // from LOUPE_ALLOWED_HOSTS in the untracked .env. Hostnames stay out of the repo.
    allowedHosts: (process.env.LOUPE_ALLOWED_HOSTS ?? '')
      .split(',')
      .map((h) => h.trim())
      .filter(Boolean),
    proxy: {
      '/api': {
        target: `http://localhost:${process.env.VITE_API_PORT || process.env.PORT || '3002'}`,
        changeOrigin: true,
      },
    },
  },
});
