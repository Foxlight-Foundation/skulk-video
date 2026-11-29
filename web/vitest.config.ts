import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  // styled-components picks its browser build through the package's
  // `browser` field. Without it Vitest loads the server build, whose
  // createGlobalStyle injects nothing under jsdom, so global styles could
  // not be tested; the app is built with the browser build, so tests run it too.
  resolve: { mainFields: ['browser', 'module', 'jsnext:main', 'jsnext'] },
  test: {
    environment: 'jsdom',
    globals: false,
    // Whole screens are large trees to mount under jsdom; the integration
    // tests need more than the default five seconds.
    testTimeout: 20000,
    setupFiles: ['./src/test/setup.ts'],
    include: ['src/**/*.test.{ts,tsx}'],
    coverage: {
      provider: 'v8',
      include: ['src/**/*.{ts,tsx}'],
      exclude: ['src/**/*.stories.tsx', 'src/**/*.test.{ts,tsx}', 'src/test/**'],
    },
  },
});
