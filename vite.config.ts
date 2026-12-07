import { defineConfig } from 'vitest/config';
import { VitePWA } from 'vite-plugin-pwa';

// GitHub Pages serves the repo at /surf/. Local dev and tests use /.
const base = process.env.PAGES_BASE ?? '/';

export default defineConfig({
  base,
  build: { target: 'es2022', assetsInlineLimit: 0, chunkSizeWarningLimit: 900 },
  plugins: [
    VitePWA({
      registerType: 'prompt',
      injectRegister: false,
      includeAssets: ['icons/*.png', 'models/**/*.glb'],
      manifest: {
        name: 'Rampline',
        short_name: 'Rampline',
        description: 'One-thumb surf racer with collectible cases.',
        display: 'standalone',
        orientation: 'portrait',
        background_color: '#0e141b',
        theme_color: '#0e141b',
        start_url: '.',
        scope: '.',
        icons: [
          { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icons/maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,png,glb,webmanifest,woff2}'],
        maximumFileSizeToCacheInBytes: 4 * 1024 * 1024,
        cleanupOutdatedCaches: true,
      },
    }),
  ],
  test: { environment: 'node', include: ['test/**/*.test.ts'], testTimeout: 120000 },
});
