import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'

export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      // New name + inline registration: Cloudflare held an old /sw.js, which kept phones on an old version
      filename: 'service-worker.js',
      injectRegister: 'inline',
      includeAssets: ['icon.svg', 'apple-touch-icon.png'],
      manifest: {
        name: 'Stackwise',
        short_name: 'Stackwise',
        description: 'Learn architecture, networking, DevOps, infra and automation one question at a time.',
        theme_color: '#0d1117',
        background_color: '#0d1117',
        display: 'standalone',
        orientation: 'portrait',
        start_url: '/',
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        // Take over the open page straight away, so diagrams seen on the very first visit are kept too
        skipWaiting: true,
        clientsClaim: true,
        // Install only the app itself. The diagram library (about 200 files) is fetched the first time a diagram
        // is opened, then kept for offline use.
        globPatterns: ['index.html', '*.{svg,png}', 'assets/{index,preload}-*.{js,css}', 'assets/*.woff2'],
        runtimeCaching: [
          {
            urlPattern: ({ url, sameOrigin }) => sameOrigin && url.pathname.startsWith('/assets/'),
            handler: 'CacheFirst',
            options: { cacheName: 'diagrams', cacheableResponse: { statuses: [200] }, expiration: { maxEntries: 400 } },
          },
        ],
        navigateFallbackDenylist: [/^\/api/],
      },
    }),
  ],
  build: {
    rolldownOptions: {
      output: {
        // Vite's small loader gets its own file. Inside the main one, every deploy would rename the diagram
        // files too and throw away the copies saved for offline.
        codeSplitting: { groups: [{ name: 'preload', test: /vite\/preload-helper/ }] },
      },
    },
  },
  server: { port: 5173, host: true, proxy: { '/api': 'http://localhost:3700' } },
})
