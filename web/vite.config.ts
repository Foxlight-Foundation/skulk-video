import { defineConfig, type ProxyOptions } from 'vite';
import react from '@vitejs/plugin-react';

/**
 * The app is served by the capability's child under a token path
 * (`/s/<token>/`), so every asset URL is relative to the page rather than
 * the origin root. In development the Vite server proxies the routes the
 * child owns (`/api`, `/media`, `/notice`) to a running child so the page
 * works against the real backend. `STUDIO_CHILD_URL` names that child,
 * ticket path included, and the proxy presents the child's own origin,
 * which is the only origin the child accepts writes from.
 */
const child = new URL(process.env['STUDIO_CHILD_URL'] ?? 'http://127.0.0.1:63077/');
const toChild: ProxyOptions = {
  target: child.origin,
  changeOrigin: true,
  rewrite: (path) => `${child.pathname.replace(/\/$/, '')}${path}`,
  configure: (proxy) => {
    proxy.on('proxyReq', (request) => {
      request.setHeader('Origin', child.origin);
    });
  },
};

export default defineConfig({
  base: './',
  plugins: [react()],
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    sourcemap: false,
  },
  server: {
    port: 5175,
    proxy: Object.fromEntries(['/api', '/media', '/notice'].map((route) => [route, toChild])),
  },
});
