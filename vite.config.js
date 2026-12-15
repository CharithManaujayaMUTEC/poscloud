import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'
import { resolve } from 'node:path'
import fs from 'node:fs'

// Dev server: /app/* is the POS (its own HTML page); everything else that is not a file is the marketing site + admin SPA.
const pages = () => ({
  name: 'poscloud-pages',
  configureServer(server) {
    server.middlewares.use((req, _res, next) => {
      const url = (req.url || '').split('?')[0]
      if (url.startsWith('/app') && !url.includes('.') ) req.url = '/app/index.html'
      next()
    })
  },
})

export default defineConfig({
  plugins: [
    pages(),
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['favicon.png', 'apple-touch-icon.png', 'mark.png', 'logo.png'],
      manifest: {
        name: 'PosCloud POS', short_name: 'PosCloud', description: 'Offline-first point of sale',
        theme_color: '#16a34a', background_color: '#f3f6f4', display: 'standalone',
        start_url: '/app/', scope: '/app/',
        icons: [
          { src: '/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
          { src: '/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
          { src: '/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        // Only the POS (/app/) is an installable offline app; the marketing site and admin always load fresh.
        navigateFallback: '/app/index.html',
        navigateFallbackAllowlist: [/^\/app(\/|$)/],
        globPatterns: ['**/*.{js,css,html,svg,woff2}'],
        
        runtimeCaching: [{
          urlPattern: ({ url }) => url.pathname.startsWith('/products/'),
          handler: 'CacheFirst',
          options: { cacheName: 'product-images', expiration: { maxEntries: 300 } },
        }],
      },
    }),
  ],
  build: {
    rollupOptions: { input: { main: resolve(import.meta.dirname, 'index.html'), app: resolve(import.meta.dirname, 'app/index.html') } },
  },
  server: { port: 5173, proxy: { '/api': process.env.API_URL || 'http://localhost:3001' } },
})
