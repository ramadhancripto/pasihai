import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'

import './styles/fonts.css'
import './styles/tokens.css'
import './styles/base.css'
import './styles/components.css'
import './styles/shell.css'
import './styles/home.css'
import './styles/panels.css'
import './styles/feed.css'
import './styles/placeholder.css'
import './styles/system.css'
import './styles/chat.css'
import './styles/gundua.css'
import './styles/spaces.css'
import './styles/guide.css'
import './styles/brand.css'
import './styles/login.css'
import './styles/visual-v2.css'
import './styles/visual-v3.css'
import './styles/visual-v4.css'
import './styles/visual-v5.css'
import './styles/visual-v5-spaces.css'
import './styles/visual-v6-paper.css'
import './styles/visual-v7-mobile.css'
import './styles/visual-v8-cleanup.css'
import './styles/visual-v9-topbar.css'
import './styles/visual-v10-chat-nav.css'
import './styles/quick-post.css'
import './styles/mentions.css'
import './styles/feed-modes.css'
import './styles/post-studio.css'
import './styles/video-reels.css'
// Safu ya juu ya Home feed (upana · media ya adaptive · desktop layout)
import './styles/feed-responsive.css'
// Safu ya juu ya Status (uundaji · preview · muonekano wa story)
import './styles/status-studio.css'
import './styles/chat-studio.css'
// Safu ya ChatHai Groups (wizard ya uundaji · DP/cover · settings)
import './styles/groups.css'
import './styles/private-channel.css'
import './styles/business.css'

import App from './App.jsx'
import Splash from './components/Splash.jsx'
import { AuthProvider } from './lib/AuthContext.jsx'
import { AuthGate } from './lib/AuthGate.jsx'
import { Capacitor } from '@capacitor/core'

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <AuthProvider>
      <AuthGate>
        <Splash>
          <App />
        </Splash>
      </AuthGate>
    </AuthProvider>
  </StrictMode>,
)

// ── Service Worker Registration ────────────────────────────
// Dev preview: SW ya 'cache-first' (pasihai-v1) inaweza kuhifadhi HTML/JS
// iliyokufa wakati server ilikuwa chini na kusababisha UKURASA MWEUPE
// hata tab mpya. Kwenye dev, ondoa SW + cache zote za pasihai.
// Kwenye production build, SW inasajiliwa kama kawaida (offline feature).
if ('serviceWorker' in navigator && !Capacitor.isNativePlatform()) {
  window.addEventListener('load', () => {
    if (import.meta.env.DEV) {
      navigator.serviceWorker
        .getRegistrations()
        .then((regs) => Promise.all(regs
          .filter((r) => (r.active || r.waiting || r.installing)?.scriptURL === new URL('/service-worker.js', location.origin).href)
          .map((r) => r.unregister())))
        .then(() => (window.caches ? caches.keys() : []))
        .then((keys) =>
          Promise.all(
            (keys || [])
              .filter((k) => k.startsWith('pasihai-'))
              .map((k) => caches.delete(k))
          )
        )
        .then(() => console.log('[Main] Dev: stale service worker + caches cleared'))
        .catch((error) => console.warn('[Main] SW cleanup failed:', error))
      return
    }
    navigator.serviceWorker
      .register('/service-worker.js', { updateViaCache: 'none' })
      .then((registration) => {
        console.log('[Main] Service Worker registered:', registration.scope)
      })
      .catch((error) => {
        console.warn('[Main] Service Worker registration failed:', error)
      })
  })
}
