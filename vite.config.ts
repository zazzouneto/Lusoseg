import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { VitePWA } from 'vite-plugin-pwa'
import { fileURLToPath, URL } from 'node:url'
import { copyFileSync } from 'node:fs'

// Caminho base: '/' num domínio próprio ou '/<repo>/' em github.io (VITE_BASE, definido no workflow).
const base = process.env.VITE_BASE ?? '/'
let outDir = 'dist'

export default defineConfig({
  base,
  resolve: {
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
  },
  plugins: [
    react(),
    // GitHub Pages não tem rewrites de SPA: 404.html = index.html para as rotas profundas funcionarem.
    {
      name: 'spa-404',
      apply: 'build',
      configResolved(c) {
        outDir = c.build.outDir
      },
      closeBundle() {
        copyFileSync(`${outDir}/index.html`, `${outDir}/404.html`)
      },
    },
    tailwindcss(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['favicon.svg'],
      manifest: {
        name: 'Lusoseg — CRM para Mediadoras de Seguros',
        short_name: 'Lusoseg',
        description: 'Clientes, apólices, leads, lembretes e folhas de ponto, em tempo real.',
        lang: 'pt-PT',
        theme_color: '#232B54',
        background_color: '#F3F5F9',
        display: 'standalone',
        start_url: base,
        scope: base,
        icons: [
          { src: 'icon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any' },
          { src: 'icon-maskable.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'maskable' },
        ],
      },
      workbox: {
        navigateFallback: `${base}index.html`,
        // A cópia de demonstração vive em <base>demo/ com o seu próprio service worker.
        navigateFallbackDenylist: [/\/demo\//],
        // Nunca guardar em cache pedidos ao Supabase (dados sensíveis + realtime).
        runtimeCaching: [
          { urlPattern: /^https:\/\/.*\.supabase\.co\/.*/i, handler: 'NetworkOnly' },
          {
            urlPattern: /^https:\/\/fonts\.(googleapis|gstatic)\.com\/.*/i,
            handler: 'CacheFirst',
            options: { cacheName: 'google-fonts', expiration: { maxEntries: 20, maxAgeSeconds: 31536000 } },
          },
        ],
      },
    }),
  ],
})
