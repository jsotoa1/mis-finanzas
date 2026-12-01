import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'
import { execSync } from 'node:child_process'

// BASE_PATH permite publicar en GitHub Pages bajo /cuadra/ sin tocar código.
const base = process.env.BASE_PATH ?? '/'
let sha = 'dev'
try { sha = execSync('git rev-parse --short HEAD').toString().trim() } catch { /* sin git */ }
const version = `${new Date().toISOString().slice(0, 16).replace('T', ' ')} · ${sha}`

export default defineConfig({
  base,
  define: { __APP_VERSION__: JSON.stringify(version) },
  plugins: [
    react(),
    VitePWA({
      strategies: 'injectManifest',
      srcDir: 'src',
      filename: 'sw.ts',
      registerType: 'autoUpdate',
      includeAssets: ['apple-touch-icon.png', 'favicon.png'],
      manifest: {
        name: 'Mis Finanzas',
        short_name: 'Mis Finanzas',
        description: 'Gastos, tarjetas, deudas, metas y proyectos en un solo lugar.',
        lang: 'es',
        start_url: base,
        scope: base,
        display: 'standalone',
        background_color: '#f5f5f7',
        theme_color: '#2f6fed',
        icons: [
          { src: 'pwa-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'pwa-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'pwa-512-maskable.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      injectManifest: {
        globPatterns: ['**/*.{js,css,html,png,svg,woff2}'],
      },
    }),
  ],
  server: { port: 5173, host: true },
})
