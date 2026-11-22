// ══════════════════════════════════════════════════════════════
// PASIHAI — build config for `npm run smoke` ONLY.
//
// The smoke suite asserts on the FIXTURE data model, so it must not inherit a
// developer's `.env.local`. Without this, a configured checkout makes Vite
// inline VITE_SUPABASE_MODE=live, the composition root becomes live-backed,
// and five scenario assertions silently read "synced" instead of exercising
// the offline/mesh/relay state machine. The suite then fails for a reason
// that has nothing to do with the code under test — or worse, passes while
// testing nothing.
//
// `envDir: false` tells Vite to load no env files at all, so the harness is
// hermetic: same result on a bare checkout and on a fully configured one.
//
// This file is used only by `vite build --config scripts/smoke.config.mjs`.
// `npm run build` and `npm run dev` keep using the project vite.config.js and
// still read .env.local as normal.
// ══════════════════════════════════════════════════════════════

import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
  envDir: false,          // do not read .env / .env.local for the smoke build
  define: {
    // Pin the mode the harness expects, regardless of the shell environment.
    'import.meta.env.VITE_SUPABASE_MODE': JSON.stringify(''),
    'import.meta.env.VITE_SUPABASE_URL': JSON.stringify(''),
    'import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY': JSON.stringify(''),
  },
  logLevel: 'error',
})
