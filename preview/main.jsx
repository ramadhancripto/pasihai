// ══════════════════════════════════════════════════════════════
// PASIHAI — PREVIEW ENTRY (si bidhaa)
//
// Lengo: mtu asiye na akaunti live (k.m. UI designer) aone skrini halisi
// za app ili ku-design. Kila kitu kinachorushwa hapa ni component halisi
// ya bidhaa; kinachobadilishwa ni CHANZO cha data tu.
//
// Tunatumia seams zilizopo tayari, hakuna mpya:
//   1. `setOverride()` — registry ya repositories. Inakataa kufanya kazi
//      bila PASIHAI_TEST_FIXTURES=1 (lazyRepo.js), kwa hiyo haiwezi
//      kuwashwa kwa bahati kwenye build ya bidhaa.
//   2. AuthContext stub — ukurasa wa Settings unaonyesha kitufe cha
//      "sign out" kinachotumia useAuth(); tunatoa no-op ili component
//      isivunjike. AuthGate ya bidhaa HAIJATUMIKA hapa na haijabadilishwa.
//
// Kinachoonyeshwa ni data ya fixtures (src/data/mock.js) — ndiyo maana
// skrini hizi ni za DESIGN, si uthibitisho wa data halisi.
// ══════════════════════════════════════════════════════════════

// CSS zote za bidhaa — mpangilio wa import ni ule ule wa src/main.jsx.
import '../src/styles/fonts.css'
import '../src/styles/tokens.css'
import '../src/styles/base.css'
import '../src/styles/components.css'
import '../src/styles/shell.css'
import '../src/styles/home.css'
import '../src/styles/panels.css'
import '../src/styles/feed.css'
import '../src/styles/placeholder.css'
import '../src/styles/system.css'
import '../src/styles/chat.css'
import '../src/styles/gundua.css'
import '../src/styles/spaces.css'
import '../src/styles/guide.css'
import '../src/styles/brand.css'
import '../src/styles/login.css'
import '../src/styles/visual-v2.css'
import '../src/styles/visual-v3.css'
import '../src/styles/visual-v4.css'
import '../src/styles/visual-v5.css'
import '../src/styles/visual-v5-spaces.css'
import '../src/styles/visual-v6-paper.css'
import '../src/styles/visual-v7-mobile.css'
import '../src/styles/visual-v8-cleanup.css'
import '../src/styles/visual-v9-topbar.css'
import '../src/styles/visual-v10-chat-nav.css'
import '../src/styles/quick-post.css'
import '../src/styles/mentions.css'
import '../src/styles/feed-modes.css'
import '../src/styles/post-studio.css'
import '../src/styles/video-reels.css'
import '../src/styles/feed-responsive.css'
import '../src/styles/status-studio.css'
import '../src/styles/chat-studio.css'
import '../src/styles/groups.css'

import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { AuthContext } from '../src/lib/AuthContext.jsx'
import App from '../src/App.jsx'

/* ── 1. Fixtures ──────────────────────────────────────────────
 * Repositories za fixtures ndizo zinazosoma src/data/mock.js. Tunaweka
 * override kwa kila moja kabla App ijarender, ili services zote
 * (homeService, chatService, gunduaService, spacesService…) zione data
 * mara moja.
 * ──────────────────────────────────────────────────────────── */
const [
  { mockContentRepository },
  { mockIdentityRepository },
  { mockActivityRepository },
  { mockSystemRepository },
  { mockGunduaRepository },
  { mockChatRepository },
  { mockContactsRepository },
  { mockSpacesRepository },
  { setOverride },
] = await Promise.all([
  import('../src/data/repositories/contentRepository.js'),
  import('../src/data/repositories/identityRepository.js'),
  import('../src/data/repositories/activityRepository.js'),
  import('../src/data/repositories/systemRepository.js'),
  import('../src/data/repositories/gunduaRepository.js'),
  import('../src/data/repositories/chatRepository.js'),
  import('../src/data/repositories/contactsRepository.js'),
  import('../src/data/repositories/spacesRepository.js'),
  import('../src/data/repositories/lazyRepo.js'),
])

setOverride('contentRepository', mockContentRepository)
setOverride('identityRepository', mockIdentityRepository)
setOverride('activityRepository', mockActivityRepository)
setOverride('systemRepository', mockSystemRepository)
setOverride('gunduaRepository', mockGunduaRepository)
setOverride('chatRepository', mockChatRepository)
setOverride('contactsRepository', mockContactsRepository)
setOverride('spacesRepository', mockSpacesRepository)

/* ── 2. Auth stub ─────────────────────────────────────────────
 * Components zinazoita useAuth() zinahitaji context. Hii ni stub ya
 * preview tu; hakuna auth ya kweli inayofanyika.
 * ──────────────────────────────────────────────────────────── */
const previewAuth = {
  user: { id: 'preview-user', email: 'designer@pasihai.preview' },
  session: null,
  loading: false,
  authEvent: null,
  isAuthenticated: true,
  signIn: async () => ({ error: null }),
  signUp: async () => ({ error: null }),
  signOut: async () => {},
  logout: async () => {},
  resetPassword: async () => ({ error: null }),
  updatePassword: async () => ({ error: null }),
}

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <AuthContext.Provider value={previewAuth}>
      <App />
    </AuthContext.Provider>
  </StrictMode>,
)
