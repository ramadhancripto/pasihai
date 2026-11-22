// ══════════════════════════════════════════════════════════════
// PASIHAI — PREVIEW CONFIG (si bidhaa)
//
// Hutumika tu na: npm run dev:preview
//
// Kwa nini config tofauti badala ya `vite` ya kawaida:
//   * envDir: false — .env.local (yenye live URL + key) HAIINGII kwenye
//     build ya preview. Preview ikiwa na credentials ingejaribu kuzungumza
//     na Supabase halisi; sisi tunataka fixtures pekee. Hii ni sababu ile
//     ile iliyoharibu `npm run smoke` kabla ya scripts/smoke.config.mjs.
//   * VITE_SUPABASE_* zimebanwa kuwa tupu, kwa hiyo `isLive` ni false na
//     hakuna mwitiko wa mtandao kwa backend.
//   * PASIHAI_TEST_FIXTURES=1 — ndiyo latch inayoruhusu setOverride().
//
// Entry ni preview/index.html, si index.html ya bidhaa.
// ══════════════════════════════════════════════════════════════

import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
  envDir: false,
  define: {
    'import.meta.env.VITE_SUPABASE_MODE': JSON.stringify(''),
    'import.meta.env.VITE_SUPABASE_URL': JSON.stringify(''),
    'import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY': JSON.stringify(''),
    'process.env.PASIHAI_TEST_FIXTURES': JSON.stringify('1'),
  },
  server: {
    host: true,
    port: 5180,
    strictPort: true,
    allowedHosts: true,
  },
  build: {
    outDir: 'dist-preview',
  },
})
