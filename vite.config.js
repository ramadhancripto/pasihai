import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { createHash } from 'node:crypto'
import { readdirSync } from 'node:fs'

function offlineShell() {
  return {
    name: 'pasihai-offline-shell',
    apply: 'build',
    enforce: 'post',
    generateBundle(_options, bundle) {
      const hash = createHash('sha256')
      const files = Object.keys(bundle).sort()
      const publicFiles = ['manifest.json', 'favicon.svg', 'icon-192.png', 'icon-512.png', 'apple-touch-icon.png',
        ...readdirSync(new URL('./public/fonts/', import.meta.url)).map((name) => `fonts/${name}`)]
      for (const file of files) {
        const entry = bundle[file]
        hash.update(file).update(entry.type === 'chunk' ? entry.code : entry.source)
      }
      this.emitFile({
        type: 'asset', fileName: 'offline-shell.js',
        source: `self.PASIHAI_OFFLINE_SHELL = ${JSON.stringify({ version: hash.digest('hex').slice(0, 16), files: [...files, ...publicFiles] })};`,
      })
    },
  }
}

// PASIHAI prototype — dev server imewekwa tayari kwa preview ya sandbox:
// host: true      → inasikiliza 0.0.0.0 (inaonekana kwenye browser)
// allowedHosts: true → inaruhusu host ya preview proxy
export default defineConfig({
  plugins: [react(), offlineShell()],
  build: {
    rollupOptions: {
      output: {
        manualChunks: (id) => {
          const normalized = id.replace(/\\/g, '/')
          if (normalized.includes('/node_modules/')) {
            if (normalized.includes('/node_modules/react/') || normalized.includes('/node_modules/react-dom/') || normalized.includes('/node_modules/scheduler/')) {
              return 'react-vendor'
            }
            if (normalized.includes('/node_modules/@supabase/')) {
              return 'supabase-vendor'
            }
            if (normalized.includes('/node_modules/@capacitor/')) {
              return 'capacitor-vendor'
            }
            if (normalized.includes('/node_modules/libphonenumber-js/')) {
              return 'phone-vendor'
            }
            return undefined
          }
          if (normalized.includes('/src/data/mock.js')) return 'mock-data'
          return undefined
        },
      },
    },
  },
  server: {
    host: true,
    port: 5173,
    strictPort: true,
    allowedHosts: true,
  },
  preview: {
    host: true,
    port: 4173,
    allowedHosts: true,
  },
})