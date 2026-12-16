// ══════════════════════════════════════════════════════════════
// PASIHAI — PANELS (Hatua 1)
// Notifications · Profile/Account · Create · More (+ View mode,
// Mapendeleo ya mkondo, Mapendeleo ya maudhui, Zilizohifadhiwa)
// ══════════════════════════════════════════════════════════════

import { useEffect, useId, useRef, useState } from 'react'
import { useAuth } from '../lib/AuthContext.jsx'
import { isSupabaseLive } from '../lib/supabaseClient.js'
import { accountService } from '../services/accountService.js'
import { spacesService } from '../services/spacesService.js'
import { feedService } from '../services/feedService.js'
import { gunduaService } from '../services/gunduaService.js'
import { chatService } from '../services/chatService.js'
import { systemService } from '../services/systemService.js'
import { notificationService } from '../services/notificationService.js'
import {
  getPostMediaType,
  postMediaErrorMessage,
  POST_IMAGE_ACCEPT,
  POST_VIDEO_ACCEPT,
  validatePostMediaFile,
} from '../utils/postMedia.js'
import { settingsService } from '../services/settingsService.js'
import useAsyncData from '../hooks/useAsyncData.js'
import {
  Avatar,
  Button,
  Chip,
  CheckRow,
  EntityAction,
  Identity,
  Segmented,
  defaultRelationship,
} from '../components/ui.jsx'
import {
  IconBell,
  IconComment,
  IconHeart,
  IconHub,
  IconMegaphone,
  IconLive,
  IconStorefront,
  IconEye,
  IconSliders,
  IconSpark,
  IconBookmark,
  IconGauge,
  IconRefresh,
  IconSettings,
  IconCheck,
  IconLock,
  IconPlus,
  IconPhoto,
  IconVideo,
  IconReel,
  IconMic,
  IconPoll,
  IconUser,
  IconGlobe,
  IconArrowRight,
  IconInfo,
  IconRadar,
  IconTimer,
  IconShield,
  IconDatabase,
  IconSwap,
} from '../components/icons.jsx'
import { followOutcome } from '../utils/followResult.js'

/* ── Moon/Sun icons ──────────────────────────────────────── */
const IconMoon = ({ size = 20 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z" />
  </svg>
)
const IconSun = ({ size = 20 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <circle cx="12" cy="12" r="5" /><line x1="12" y1="1" x2="12" y2="3" /><line x1="12" y1="21" x2="12" y2="23" /><line x1="4.22" y1="4.22" x2="5.64" y2="5.64" /><line x1="18.36" y1="18.36" x2="19.78" y2="19.78" /><line x1="1" y1="12" x2="3" y2="12" /><line x1="21" y1="12" x2="23" y2="12" /><line x1="4.22" y1="19.78" x2="5.64" y2="18.36" /><line x1="18.36" y1="5.64" x2="19.78" y2="4.22" />
  </svg>
)

/* ── Switch ───────────────────────────────────────────────── */

export function Switch({ on, onChange, label }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      className={`psh-switch ${on ? 'is-on' : ''}`}
      onClick={() => onChange(!on)}
    >
      <span className="psh-switch__knob" />
    </button>
  )
}

/* ── Taarifa (Notifications) ──────────────────────────────── */

const N_ICON = {
  comment: IconComment,
  hub: IconHub,
  megaphone: IconMegaphone,
  heart: IconHeart,
  live: IconLive,
  store: IconStorefront,
  none: null,
}

export function NotificationsPanel({ onOpenProfile, onToast }) {
  const [scope, setScope] = useState('zote')
  const [version, setVersion] = useState(0)
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    const refresh = () => setVersion((v) => v + 1)
    const unsubscribe = notificationService.subscribe(refresh)
    window.addEventListener('online', refresh)
    return () => {
      unsubscribe()
      window.removeEventListener('online', refresh)
    }
  }, [])
  const result = useAsyncData(async () => {
    try {
      const [list, unread] = await Promise.all([notificationService.list({ scope }), notificationService.countUnread()])
      return { list, unread }
    } catch (error) {
      return { error: error?.message || 'Taarifa hazikupakiwa.' }
    }
  }, [scope, version])

  if (!result) return <p role="status">Inapakia taarifa…</p>
  if (result.error) return (
    <div className="psh-panelstack">
      <p role="alert">{result.error}</p>
      <Button onClick={() => setVersion((v) => v + 1)}>Jaribu tena</Button>
    </div>
  )
  const { list, unread } = result

  const markAll = async () => {
    setBusy(true)
    try {
      await notificationService.markAllRead()
      setVersion((v) => v + 1)
      window.dispatchEvent(new CustomEvent('pasihai-notifications-updated'))
      onToast?.('Taarifa zote zimewekwa kama zilizosomwa')
    } catch {
      onToast?.('Imeshindikana kuweka taarifa kama zilizosomwa. Jaribu tena.')
    } finally {
      setBusy(false)
    }
  }

  const openOne = async (n) => {
    if (n.unread) {
      try {
        await notificationService.markRead(n.id)
        setVersion((v) => v + 1)
        window.dispatchEvent(new CustomEvent('pasihai-notifications-updated'))
      } catch {
        onToast?.('Imeshindikana kuweka taarifa kama imesomwa.')
      }
    }
    if (n.userId) onOpenProfile?.(n.userId)
  }

  return (
    <div className="psh-panelstack">
      <div className="psh-panelstack__toolbar">
        <Segmented
          name="Kichujio cha taarifa"
          value={scope}
          onChange={setScope}
          options={[
            { id: 'zote', label: 'Zote' },
            { id: 'mpya', label: 'Mpya' },
          ]}
        />
        <span className="psh-panelstack__count">{unread} mpya</span>
        <Button
          size="sm"
          variant="ghost"
          loading={busy}
          loadingLabel="Inasoma…"
          disabled={unread === 0}
          onClick={markAll}
        >
          Soma zote
        </Button>
      </div>

      <ul className="psh-notifs">
        {list.map((n) => {
          const user = n.user
          const Icon = N_ICON[n.icon] || IconBell
          return (
            <li key={n.id} className={`psh-notif ${n.unread ? 'is-unread' : ''}`}>
              <div className="psh-notif__ava">
                <Avatar user={user} size={40} />
                {Icon ? (
                  <span className={`psh-notif__kind psh-notif__kind--${n.type}`}>
                    <Icon size={12} strokeWidth={2.1} />
                  </span>
                ) : null}
              </div>
              <div className="psh-notif__body">
                <p className="psh-notif__text">{n.text}</p>
                <p className="psh-notif__meta">
                  <span className={`psh-ident__rel psh-ident__rel--${user?.type}`}>
                    {defaultRelationship(user)}
                  </span>
                  <span className="psh-ident__sep">·</span>
                  {n.time}
                </p>
              </div>
              {n.unread ? <span className="psh-notif__dot" aria-label="Haijasomwa" /> : null}
              <button
                type="button"
                className="psh-notif__open"
                onClick={() => openOne(n)}
                aria-label={user?.name ? `Fungua ${user.name}` : 'Fungua taarifa'}
              />
            </li>
          )
        })}
        {list.length === 0 ? (
          <li className="psh-empty">
            <IconBell size={22} />
            <p>Hakuna taarifa mpya kwa sasa.</p>
          </li>
        ) : null}
      </ul>
    </div>
  )
}

/* ── Wasifu / Akaunti ─────────────────────────────────────── */

const MY_TABS = [
  { id: 'posts', label: 'Machapisho' },
  { id: 'liked', label: 'Nilizopenda' },
  { id: 'saved', label: 'Zilizohifadhiwa' },
  /* Nafasi Zangu: object moja (Hub · Jumuiya · Channel) — §39 */
  { id: 'spaces', label: 'Nafasi Zangu' },
]

/* ── Friends & Connections (Account) ─────────────────────────
   Chanzo: gunduaService (maombi yaliyopokelewa · yaliyotumwa · marafiki · PYMK).
   Counts ni za majaribio (mock) — backend bado haipo. */
const FC_VIEWS = [
  { id: 'requests', label: 'Maombi yaliyopokelewa' },
  { id: 'sent', label: 'Maombi yaliyotumwa' },
  { id: 'friends', label: 'Marafiki' },
  { id: 'suggest', label: 'Watu unaoweza kuwajua' },
]

/* ── Profile → Connections → Follow Requests (067/069) ─────────────
   Orodha inatoka DB (follows.status='pending' kwa ajili yangu). Kukubali/kukataa
   kunathibitishwa na DB (`ok`), kisha orodha inasomwa upya — hakuna hali ya kubuni. */
export function FollowRequestsSection({ onToast }) {
  const [version, setVersion] = useState(0)
  const [busyId, setBusyId] = useState(null)
  const requests = useAsyncData(() => gunduaService.listFollowRequests(), [version])
  if (!requests) return null
  const respond = async (r, accept) => {
    setBusyId(r.id)
    try {
      const res = await gunduaService.respondFollowRequest(r.id, accept)
      onToast?.(res?.ok
        ? (accept ? `Umemkubali ${r.name} kukufuata` : `Ombi la ${r.name} limekataliwa`)
        : 'Haikuwezekana kujibu ombi. Jaribu tena.')
    } finally {
      setBusyId(null)
      setVersion((v) => v + 1)
    }
  }
  return (
    <section className="psh-profile__section" aria-labelledby="psh-follow-requests-h" data-testid="follow-requests">
      <h3 id="psh-follow-requests-h" className="psh-panelstack__h">Maombi ya kufuata ({requests.length})</h3>
      {requests.length === 0 ? (
        <p className="psh-empty">Hakuna maombi ya kufuata yanayosubiri.</p>
      ) : (
        <ul className="psh-list">
          {requests.map((r) => (
            <li key={r.id} className="psh-list__row" data-testid="follow-request">
              <span>
                <b>{r.name}</b> <small>{r.handle}</small>
              </span>
              <span>
                <Button size="sm" loading={busyId === r.id} onClick={() => respond(r, true)}>Kubali</Button>{' '}
                <Button size="sm" variant="quiet" disabled={busyId === r.id} onClick={() => respond(r, false)}>Kataa</Button>
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

/* ── Profile → Settings → Privacy (067 is_private, 070 read_receipts) ──
   Kila switch inaonyesha thamani iliyohifadhiwa kwenye DB; baada ya kubadilisha
   thamani inasomwa upya kutoka DB (si kutoka kwenye click). */
export function PrivacySettingsSection({ onToast }) {
  const [version, setVersion] = useState(0)
  const [busy, setBusy] = useState(null)
  const settings = useAsyncData(() => gunduaService.getPrivacySettings(), [version])
  if (!settings) return null
  const toggle = async (key, fn, onMsg, offMsg) => {
    setBusy(key)
    try {
      const next = !settings[key]
      const res = await fn(next)
      onToast?.(res?.ok ? (next ? onMsg : offMsg) : 'Mpangilio haukuhifadhiwa. Jaribu tena.')
    } finally {
      setBusy(null)
      setVersion((v) => v + 1)
    }
  }
  return (
    <section className="psh-profile__section" aria-labelledby="psh-privacy-h" data-testid="privacy-settings">
      <h3 id="psh-privacy-h" className="psh-panelstack__h">Mipangilio · Faragha</h3>
      <label className="psh-switch">
        <input type="checkbox" role="switch" aria-label="Akaunti binafsi" checked={settings.isPrivate} disabled={busy === 'isPrivate'}
          onChange={() => toggle('isPrivate', (v) => gunduaService.setAccountPrivate(v),
            'Akaunti yako sasa ni binafsi — wafuasi wapya wanahitaji idhini yako', 'Akaunti yako sasa ni ya wazi')} />
        <span>Akaunti binafsi — wanaotaka kukufuata wanatuma ombi</span>
      </label>
      <label className="psh-switch">
        <input type="checkbox" role="switch" aria-label="Risiti za kusoma" checked={settings.readReceipts} disabled={busy === 'readReceipts'}
          onChange={() => toggle('readReceipts', (v) => gunduaService.setReadReceipts(v),
            'Risiti za kusoma zimewashwa', 'Risiti za kusoma zimezimwa — wengine hawataona ulichosoma, nawe hutaona chao')} />
        <span>Risiti za kusoma (✓✓ ya buluu) — ukizima, huoni za wengine pia</span>
      </label>
    </section>
  )
}

export function FriendsConnections({ onToast }) {
  const [view, setView] = useState(null)
  const [version, setVersion] = useState(0)
  const [busyId, setBusyId] = useState(null)
  const friends = useAsyncData(() => gunduaService.getFriends({}), [version])
  const incoming = useAsyncData(() => gunduaService.getFriendRequests(), [version])

  if (!friends || !incoming) return null

  const counts = {
    requests: incoming.length,
    sent: friends.sent.length,
    friends: friends.myFriends.length,
    suggest: friends.discover.length,
  }
  const lists = {
    requests: incoming.map((r) => ({ ...r.person, id: r.from })),
    sent: friends.sent,
    friends: friends.myFriends,
    suggest: friends.discover,
  }

  const refresh = () => setVersion((v) => v + 1)
  const run = async (person, fn, msg) => {
    setBusyId(person.id)
    try {
      const res = await fn()
      // Ujumbe wa mafanikio unafuata matokeo halisi ya backend (changed), si kitendo tu.
      onToast?.(res?.changed === false ? res.hint || 'Hakuna mabadiliko' : msg)
      refresh()
    } catch (err) {
      onToast?.(err?.message || 'Imeshindikana. Jaribu tena.')
      refresh()
    } finally {
      setBusyId(null)
    }
  }

  const rowActions = (kind, p) => {
    const busy = busyId === p.id
    if (kind === 'requests')
      return (
        <div className="psh-fc__acts">
          <Button size="sm" variant="primary" disabled={busy} onClick={() => run(p, () => gunduaService.respondFriend(p.id, 'accept'), 'Sasa ni rafiki')}>Kubali</Button>
          <Button size="sm" variant="ghost" disabled={busy} onClick={() => run(p, () => gunduaService.respondFriend(p.id, 'decline'), 'Ombi limekataliwa')}>Kataa</Button>
        </div>
      )
    if (kind === 'sent')
      return (
        <div className="psh-fc__acts">
          <Button size="sm" variant="ghost" disabled={busy} onClick={() => run(p, () => gunduaService.cancelFriend(p.id), 'Ombi limeondolewa')}>Ghairi</Button>
        </div>
      )
    if (kind === 'suggest')
      return (
        <div className="psh-fc__acts">
          <Button size="sm" variant="primary" disabled={busy} onClick={() => run(p, () => gunduaService.addFriend(p.id), 'Ombi la urafiki limetumwa')}>Ongeza</Button>
        </div>
      )
    return null
  }

  const active = FC_VIEWS.find((v) => v.id === view)

  return (
    <section className="psh-fc" aria-label="Friends & Connections">
      <header className="psh-fc__head">
        <h4 className="psh-fc__title">Friends &amp; Connections</h4>
        <p className="psh-fc__mock">Data ya majaribio (mock) — backend bado haipo.</p>
      </header>

      {!active ? (
        <ul className="psh-fc__grid">
          {FC_VIEWS.map((v) => (
            <li key={v.id}>
              <button type="button" className="psh-fc__tile" onClick={() => setView(v.id)}>
                <span className="psh-fc__label">{v.label}</span>
                <span className="psh-fc__count">
                  {v.id === 'requests' && counts.requests > 0 ? (
                    <span className="psh-fc__badge" aria-label={`${counts.requests} mapya`}>{counts.requests}</span>
                  ) : (
                    <strong>{counts[v.id]}</strong>
                  )}
                </span>
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <div className="psh-fc__panel">
          <button type="button" className="psh-fc__back" onClick={() => setView(null)}>← Rudi</button>
          <h5 className="psh-fc__ptitle">{active.label} <span>({counts[active.id]})</span></h5>
          {lists[active.id].length === 0 ? (
            <p className="psh-fc__empty">Hakuna kitu hapa kwa sasa.</p>
          ) : (
            <ul className="psh-fc__list">
              {lists[active.id].map((p) => (
                <li key={p.id} className="psh-fc__row">
                  <Avatar user={p} size={40} />
                  <div className="psh-fc__who">
                    <strong>{p.name}</strong>
                    {p.discoverReason ? <span>{p.discoverReason}</span> : null}
                  </div>
                  {rowActions(active.id, p)}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </section>
  )
}

export function ProfilePanel({ userId = 'me', onToast, onInteract, onOpenItem, onOpenSpace, onOpenChat }) {
  // Wasifu unatoka kwa account service (service inajua 'me' vs entity nyingine).
  // Hooks zote ziko mbele ya early-return — mpangilio wa hooks hauvunjiki.
  const { signOut } = useAuth()
  const [version, setVersion] = useState(0)
  const [tabIndex, setTabIndex] = useState(0)
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState({ name: '', bio: '', location: '' })
  const [busy, setBusy] = useState(null)
  const avatarInputRef = useRef(null)
  const coverInputRef = useRef(null)

  const user = useAsyncData(() => accountService.getProfile(userId), [userId, version])
  const vocab = useAsyncData(() => accountService.getEntityVocabulary(), [])
  const myContent = useAsyncData(
    () => (userId === 'me' ? accountService.getMyContent(MY_TABS[tabIndex].id) : Promise.resolve(null)),
    [userId, tabIndex, version],
  )
  /* Nafasi Zangu: chanzo kimoja — Spaces (Hub · Jumuiya · Channel) */
  const mySpaces = useAsyncData(
    () => (userId === 'me' && MY_TABS[tabIndex].id === 'spaces' ? spacesService.getMySpaces() : Promise.resolve(null)),
    [userId, tabIndex, version],
  )
  const [acted, setActed] = useState(false)
  /* Muhtasari wa nafasi (chanzo kimoja: spacesService) — kwa safu ya wasifu */
  const navSpaces = useAsyncData(() => spacesService.getMySpaces(), [version])

  if (!user) return null

  const isMe = userId === 'me'
  const role = vocab?.roles?.[user.type] ?? null
  const action = vocab?.actions?.[user.type] ?? null
  const myRel = user.relationship ?? defaultRelationship(user)
  const stats = isMe
    ? user.stats
    : [
        { key: 'friends', label: 'Marafiki', value: user.friends ?? null, hide: user.friends == null },
        { key: 'following', label: 'Anafuatilia', value: user.following ?? null, hide: user.following == null },
        { key: 'followers', label: 'Wanaomfuatilia', value: user.followers ?? null, hide: user.followers == null },
        { key: 'members', label: 'Wanachama', value: user.members ?? null, hide: user.members == null },
      ].filter((s) => !s.hide)

  const handleMediaPick = async (kind, event) => {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    if (file.size > 5 * 1024 * 1024) {
      onToast?.('Picha ni kubwa sana (kikomo 5 MB).')
      return
    }
    setBusy(kind)
    try {
      if (kind === 'avatar') await accountService.uploadAvatar(file)
      else await accountService.uploadCover(file)
      setVersion((v) => v + 1)
      onInteract?.('me', kind === 'avatar' ? 'avatar-updated' : 'cover-updated')
      onToast?.(kind === 'avatar' ? 'Picha ya wasifu imesasishwa' : 'Picha ya nyuma imesasishwa')
    } catch (error) {
      onToast?.(error?.message || 'Upakiaji wa picha umeshindikana. Jaribu tena.')
    } finally {
      setBusy(null)
    }
  }

  const coverUrl = typeof user.coverUrl === 'string' && /^(https?:\/\/|data:image\/|blob:)/i.test(user.coverUrl)
    ? user.coverUrl
    : null

  return (
    <div className="psh-profile">
      <div className="psh-profile__hero">
        <span
          className="psh-profile__cover"
          aria-hidden="true"
          style={coverUrl ? { backgroundImage: `url("${coverUrl.replace(/"/g, '%22')}")`, backgroundSize: 'cover', backgroundPosition: 'center' } : undefined}
        />
        {isMe ? (
          <>
            <input
              ref={coverInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp,image/gif"
              style={{ display: 'none' }}
              aria-label="Chagua picha ya nyuma"
              onChange={(e) => handleMediaPick('cover', e)}
            />
            <button
              type="button"
              className="psh-profile__coverBtn"
              aria-label="Badilisha background"
              disabled={busy === 'cover'}
              onClick={() => coverInputRef.current?.click()}
            >
              <IconPhoto size={16} />
            </button>
          </>
        ) : null}
        <div className="psh-profile__top">
          <div className="psh-profile__avatarWrap">
            <Avatar user={user} size={78} badge />
            {isMe ? (
              <>
                <input
                  ref={avatarInputRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp,image/gif"
                  style={{ display: 'none' }}
                  aria-label="Chagua picha ya profaili"
                  onChange={(e) => handleMediaPick('avatar', e)}
                />
                <button
                  type="button"
                  className="psh-profile__avatarBtn"
                  aria-label="Badilisha picha ya profaili"
                  disabled={busy === 'avatar'}
                  onClick={() => avatarInputRef.current?.click()}
                >
                  <IconPhoto size={14} />
                </button>
              </>
            ) : null}
          </div>
          <div className="psh-profile__meta">
            <h3 className="psh-profile__name">{user.name}</h3>
            <p className="psh-profile__line">
              {role ? <span className="psh-profile__role">{role}</span> : null}
              <span className="psh-ident__sep">·</span>
              <span>{user.handle}</span>
            </p>
            {!isMe && myRel ? (
              <p className="psh-profile__rel">{myRel}</p>
            ) : null}
          </div>
        </div>
        <p className="psh-profile__bio">{user.bio}</p>
        <p className="psh-profile__since">{user.since}</p>
      </div>

      <ul className="psh-profile__stats">
        {stats.map((s) => (
          <li key={s.key} className={s.value === 0 ? 'is-zero' : ''}>
            <strong>{s.value}</strong>
            <span>{s.label}</span>
          </li>
        ))}
      </ul>

      {isMe ? <FriendsConnections onToast={onToast} /> : null}
      {isMe ? <FollowRequestsSection onToast={onToast} /> : null}
      {isMe ? <PrivacySettingsSection onToast={onToast} /> : null}

      {/* Kumbuka: mtumiaji wa kawaida anaweza kuwa na followers 0. */}

      {isMe && editing ? (
        <div className="psh-profile__edit">
          <label className="psh-field">
            <span>Jina</span>
            <input
              type="text"
              value={draft.name}
              onChange={(e) => setDraft((d) => ({ ...d, name: e.target.value }))}
              placeholder={user.name}
            />
          </label>
          <label className="psh-field">
            <span>Kuhusu</span>
            <input
              type="text"
              value={draft.bio}
              onChange={(e) => setDraft((d) => ({ ...d, bio: e.target.value }))}
              placeholder={user.bio}
            />
          </label>
          <label className="psh-field">
            <span>Mahali</span>
            <input
              type="text"
              value={draft.location}
              onChange={(e) => setDraft((d) => ({ ...d, location: e.target.value }))}
              placeholder={user.location || 'Dar es Salaam'}
              disabled={isSupabaseLive}
              aria-describedby={isSupabaseLive ? 'profile-location-unavailable' : undefined}
            />
            {isSupabaseLive ? <small id="profile-location-unavailable">Kuhifadhi eneo kunahitaji usanidi wa backend ambao haujathibitishwa.</small> : null}
          </label>
          <div className="psh-panelstack__actions">
            <Button
              variant="primary"
              loading={busy === 'save'}
              loadingLabel="Inahifadhi…"
              onClick={async () => {
                setBusy('save')
                try {
                  const patch = isSupabaseLive
                    ? { displayName: draft.name.trim(), bio: draft.bio.trim() }
                    : { name: draft.name.trim(), bio: draft.bio.trim(), location: draft.location.trim() }
                  const saved = await accountService.updateMyProfile(patch)
                  if (!saved) throw new Error('Wasifu haukuhifadhiwa. Jaribu tena.')
                  setEditing(false)
                  setVersion((v) => v + 1)
                  onToast?.(saved.queued
                    ? 'Mabadiliko yamehifadhiwa kwenye kifaa na yatasawazishwa mtandao ukirudi.'
                    : 'Wasifu wako umesasishwa')
                  onInteract?.('me', 'profile-updated')
                } catch (error) {
                  onToast?.(error?.message || 'Wasifu haukuhifadhiwa. Jaribu tena.')
                } finally {
                  setBusy(null)
                }
              }}
            >
              Hifadhi mabadiliko
            </Button>
            <Button variant="quiet" onClick={() => setEditing(false)}>
              Ghairi
            </Button>
          </div>
        </div>
      ) : null}

      <div className="psh-profile__actions">
        {isMe ? (
          <>
            <Button
              variant="primary"
              onClick={() => {
                setDraft({ name: user.name || '', bio: user.bio || '', location: user.location || '' })
                setEditing((v) => !v)
              }}
            >
              {editing ? 'Funga uhariri' : 'Hariri wasifu'}
            </Button>
            <Button
              loading={busy === 'share'}
              loadingLabel="Inanakili…"
              onClick={async () => {
                setBusy('share')
                const link = `https://pasihai.app/u/${(user.handle || 'mimi').replace('@', '')}`
                try {
                  await navigator.clipboard?.writeText(link)
                  onToast?.('Kiungo cha wasifu kimenakiliwa')
                } catch {
                  onToast?.(`Kiungo cha wasifu: ${link}`)
                }
                setBusy(null)
              }}
            >
              Shiriki wasifu
            </Button>
            {/* Logout button - inavyoonekana tu katika live mode */}
            {isSupabaseLive && (
              <Button
                variant="quiet"
                onClick={async () => {
                  let result = await signOut()
                  if (result.requiresDiscardConfirmation) {
                    if (!window.confirm(`${result.error} Unataka kuendelea?`)) return
                    result = await signOut({ allowDiscardPending: true })
                  }
                  if (!result.success) onToast?.(`Hitilafu ya kutoka: ${result.error}`)
                }}
              >
                Toka
              </Button>
            )}
          </>
        ) : (
          <>
            <EntityAction
              vocab={action}
              isDone={acted || myRel === action?.done}
              busy={busy === 'relate'}
              onClick={async () => {
                setBusy('relate')
                try {
                  const done = action?.done ?? 'Unafuatilia'
                  const wasDone = acted || myRel === done
                  const res = await feedService.toggleFollow(userId, !wasDone)
                  const out = followOutcome(res, user.name, `${done}:`)
                  if (out.ok) setActed(out.following)
                  setVersion((v) => v + 1)
                  if (out.ok) onInteract?.(userId, out.following ? 'follow' : 'unfollow')
                  onToast?.(out.message)
                } catch (error) {
                  onToast?.(error?.message || 'Imeshindikana kusasisha uhusiano.')
                } finally {
                  setBusy(null)
                }
              }}
            />
            {action?.secondary ? (
              <Button
                loading={busy === 'message'}
                loadingLabel="Inafungua…"
                onClick={async () => {
                  setBusy('message')
                  try {
                    const res = await chatService.startDirect(userId)
                    if (!res?.conversation?.id) {
                      onToast?.('Mazungumzo hayakuweza kuanzishwa')
                      return
                    }
                    onInteract?.(userId, 'message')
                    onToast?.(`Mazungumzo na ${user.name} yamefunguliwa kwenye Chat`)
                    onOpenChat?.(res.conversation.id)
                  } catch (error) {
                    onToast?.(error?.message || 'Mazungumzo hayakuweza kuanzishwa')
                  } finally {
                    setBusy(null)
                  }
                }}
              >
                {action.secondary}
              </Button>
            ) : null}
          </>
        )}
      </div>

      {isMe ? (
        <>
          <ul className="psh-profile__list" role="tablist" aria-label="Maudhui yangu">
            {MY_TABS.map((t, i) => (
              <li key={t.id}>
                <button
                  type="button"
                  role="tab"
                  aria-selected={tabIndex === i}
                  className={tabIndex === i ? 'is-active' : ''}
                  onClick={() => setTabIndex(i)}
                >
                  {t.label}
                </button>
              </li>
            ))}
          </ul>

          {/* Nafasi Zangu — Hub · Jumuiya · Channel (object moja) */}
          {MY_TABS[tabIndex].id === 'spaces' ? (
            !mySpaces ? (
              <p className="psh-empty">Inapakia nafasi zako…</p>
            ) : mySpaces.items.length === 0 ? (
              <div className="psh-empty">
                <IconInfo size={22} />
                <p>
                  Hujaunga na nafasi yoyote bado. Nafasi unazojiunga au kumiliki zitaonekana hapa —
                  anza kwenye Spaces.
                </p>
              </div>
            ) : (
              <>
                <p className="psh-profile__note">
                  <IconInfo size={16} />
                  Nafasi {mySpaces.counts.total} · umiliki {mySpaces.counts.owned} · umejiunga{' '}
                  {mySpaces.counts.joined}. {mySpaces.note}
                </p>
                <ul className="psh-profile__content">
                  {mySpaces.items.map((sp) => (
                    <li key={sp.id}>
                      <button
                        type="button"
                        className="psh-profile__row"
                        onClick={() => onOpenSpace?.(sp)}
                      >
                        <span className="psh-profile__rowkind">{sp.type}</span>
                        <span className="psh-profile__rowtext">
                          {sp.name}
                          {sp.owned ? ' · nafasi yako' : sp.joined ? ' · umejiunga' : ''}
                        </span>
                        <IconArrowRight size={16} />
                      </button>
                    </li>
                  ))}
                </ul>
              </>
            )
          ) : !myContent ? (
            <p className="psh-empty">Inapakia maudhui yako…</p>
          ) : myContent.length === 0 ? (
            <div className="psh-empty">
              <IconInfo size={22} />
              <p>
                {MY_TABS[tabIndex].id === 'posts'
                  ? 'Hujachapisha kitu bado. Anza kwa kuandika chapisho kwenye Home.'
                  : MY_TABS[tabIndex].id === 'liked'
                    ? 'Hujapenda chapisho lolote bado.'
                    : 'Hujahifadhi chapisho lolote bado.'}
              </p>
            </div>
          ) : (
            <ul className="psh-profile__content">
              {myContent.map((it) => (
                <li key={it.id}>
                  <button type="button" className="psh-profile__row" onClick={() => onOpenItem?.(it)}>
                    <span className="psh-profile__rowkind">{it.kind}</span>
                    <span className="psh-profile__rowtext">
                      {it.text || it.poll?.question || it.media?.caption || 'Chapisho'}
                    </span>
                    <IconArrowRight size={16} />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </>
      ) : (
        <ul className="psh-kv">
          {user.subtitle ? (
            <li>
              <span>Aina</span>
              <strong>{user.subtitle}</strong>
            </li>
          ) : null}
          {user.category ? (
            <li>
              <span>Kategoria</span>
              <strong>{user.category}</strong>
            </li>
          ) : null}
          {user.location ? (
            <li>
              <span>Mahali</span>
              <strong>{user.location}</strong>
            </li>
          ) : null}
          {navSpaces?.counts?.total ? (
            <li>
              <span>Nafasi zangu</span>
              <strong>
                {navSpaces.counts.total} ({navSpaces.counts.owned} umiliki)
              </strong>
            </li>
          ) : null}
          {user.rating ? (
            <li>
              <span>Kiwango</span>
              <strong>{user.rating} / 5</strong>
            </li>
          ) : null}
        </ul>
      )}
    </div>
  )
}

/* ── Create ───────────────────────────────────────────────── */

export const CREATE_ITEMS = [
  { id: 'studio', label: 'Creator Studio', Icon: IconSpark, hint: 'Machapisho, media, takwimu na zaidi' },
  { id: 'post', label: 'Chapisho', Icon: IconPlus, hint: 'Maandishi' },
  { id: 'photo', label: 'Picha', Icon: IconPhoto, hint: '' },
  { id: 'video', label: 'Video', Icon: IconVideo, hint: '' },
  { id: 'reel', label: 'Reel', Icon: IconReel, hint: 'Video fupi' },
  { id: 'story', label: 'Story', Icon: IconGlobe, hint: 'Saa 24' },
  { id: 'status', label: 'Status', Icon: IconUser, hint: '' },
  { id: 'live', label: 'Live', Icon: IconLive, hint: 'Papo hapo' },
  { id: 'poll', label: 'Kura', Icon: IconPoll, hint: '' },
]

/* Aina za Space — kitu kimoja kinachoundwa kutoka Home au Spaces (§40).
   Groups HAZIPO hapa: vikundi ni vya Chat. */
export const CREATE_SPACE_ITEMS = [
  { id: 'community', label: 'Jumuiya', Icon: IconGlobe },
  { id: 'channel', label: 'Channel', Icon: IconMegaphone },
  { id: 'private-channel', label: 'Private Channel', Icon: IconLock, hint: 'Jamii ya binafsi · hatua 8' },
]

export function CreatePanel({
  onToast,
  onCompose,
  onStatus,
  onLive,
  onCreateSpace,
  onCreatePrivateChannel,
  onStudio,
}) {
  return (
    <div className="psh-create">
      <p className="psh-create__lead">
        Anza kitu kipya. Kila kitu unachochapisha kitaonekana kwa hadhira inayofaa — marafiki,
        wanaokufuatilia au channel yako.
      </p>
      <ul className="psh-create__grid">
        {CREATE_ITEMS.map(({ id, label, Icon, hint }) => (
          <li key={id}>
            <button
              type="button"
              className="psh-create__item"
              onClick={() => {
                // Kila aina ina njia yake halisi ya kuunda (hali ya kikao).
                if (id === 'story' || id === 'status') return onStatus?.()
                if (id === 'live') return onLive?.()
                if (id === 'studio') return onStudio?.()
                return onCompose?.(id)
              }}
            >
              <span className="psh-create__icon">
                <Icon size={22} />
              </span>
              <span className="psh-create__label">{label}</span>
              {hint ? <span className="psh-create__hint">{hint}</span> : null}
            </button>
          </li>
        ))}
      </ul>
      {/* Spaces: Hub · Jumuiya · Channel — mchakato ule ule wa hatua 3 */}
      <div className="psh-create__group" aria-label="Anza Space">
        <h3 className="psh-create__groupTitle">Anza Space</h3>
        <ul className="psh-create__grid psh-create__grid--spaces">
          {CREATE_SPACE_ITEMS.map(({ id, label, Icon, hint }) => (
            <li key={id}>
              <button
                type="button"
                className="psh-create__item"
                onClick={() =>
                  id === 'private-channel'
                    ? onCreatePrivateChannel?.()
                    : onCreateSpace?.(id)
                }
              >
                <span className="psh-create__icon">
                  <Icon size={22} />
                </span>
                <span className="psh-create__label">{label}</span>
                {hint ? <span className="psh-create__hint">{hint}</span> : null}
              </button>
            </li>
          ))}
        </ul>
      </div>

      <p className="psh-create__foot">
        <IconInfo size={16} />
        Kila unachounda kinabaki kwenye kikao hiki cha app — hakuna backend, na hakuna data yako
        inayotumwa mahali popote.
      </p>
    </div>
  )
}

/* ── Chapisho (Composer) — Post MOJA, uwasilishaji ni metadata ─
   Hakuna "Local Post" button wala "Global Post" button: ni post
   ileile, na mfumo unaamua chaguo lipi linafaa SASA.               */

const COMPOSE_KINDS = {
  text: { label: 'Chapisho', placeholder: 'Nini kinaendelea?', hint: 'Maandishi' },
  photo: { label: 'Media', placeholder: 'Eleza picha au video yako…', hint: 'Picha au video moja' },
  image: { label: 'Picha', placeholder: 'Eleza picha yako…', hint: 'Picha moja' },
  video: { label: 'Video', placeholder: 'Eleza video yako…', hint: 'Video' },
  reel: { label: 'Reel', placeholder: 'Andika maelezo mafupi…', hint: 'Video fupi ya wima' },
  poll: { label: 'Kura', placeholder: 'Swali lako…', hint: 'Kura — chagua maswali na majibu' },
  audio: { label: 'Sauti', placeholder: 'Eleza sauti yako…', hint: 'Sauti' },
}

function formatComposerMediaSize(bytes) {
  if (!Number.isFinite(bytes) || bytes <= 0) return ''
  return bytes < 1024 * 1024
    ? `${Math.max(1, Math.round(bytes / 1024))} KB`
    : `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

export function ComposerPanel({ kind: initialKind = 'text', spaceId = null, onToast, onClose, onPosted, scheduleIntent = false }) {
  /* C2: aina MOJA inabadilika ndani ya composer uliopo (hakuna composer mpya) */
  const [kind, setKind] = useState(initialKind)
  const meta = COMPOSE_KINDS[kind] || COMPOSE_KINDS.text
  const [text, setText] = useState('')
  const [options, setOptions] = useState(['', ''])
  const [picked, setPicked] = useState(null)
  const [file, setFile] = useState(null)
  const [previewUrl, setPreviewUrl] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  /* Hatua 5: utambulisho (Personal/Channel/Hidden) — private channel pekee */
  const [identity, setIdentity] = useState('personal')
  const [identityFor, setIdentityFor] = useState(null)
  /* Hati ya kuchapisha (Jumuiya): all | approval | admins */
  const [rights, setRights] = useState(null)
  /* C2: ratiba — rekodi tu (scheduledFor), hakuna timer ya kivinjari */
  const [schedOpen, setSchedOpen] = useState(!!scheduleIntent)
  const [schedAt, setSchedAt] = useState('')
  const imageInputId = useId()
  const videoInputId = useId()
  const view = useAsyncData(() => systemService.getDeliveryOptions(), [])

  useEffect(() => {
    if (!spaceId) {
      setRights(null)
      return undefined
    }
    let alive = true
    spacesService
      .getPostingRights(spaceId)
      .then((r) => {
        if (alive) setRights(r)
      })
      .catch(() => {})
    spacesService
      .getChannel(spaceId)
      .then(async (ch) => {
        /* C2: utambulisho (Binafsi/Chaneli/Siri) kwa CHANNEL YOTE — si kibinafsi pekee */
        if (!alive || ch?.missing) return
        const idn = await spacesService.getIdentity(spaceId)
        if (alive) {
          setIdentityFor(spaceId)
          setIdentity(idn?.mode || 'personal')
        }
      })
      .catch(() => {})
    return () => {
      alive = false
    }
  }, [spaceId])

  useEffect(() => {
    if (!file) {
      setPreviewUrl('')
      return undefined
    }
    const objectUrl = URL.createObjectURL(file)
    setPreviewUrl(objectUrl)
    return () => URL.revokeObjectURL(objectUrl)
  }, [file])

  if (!view) {
    return (
      <div className="psh-panelstack">
        <p className="psh-compose-media__state" role="status" aria-busy="true">
          Inapakia chaguo za chapisho…
        </p>
      </div>
    )
  }

  const isPoll = kind === 'poll'
  const supportsMedia = ['text', 'post', 'photo', 'image', 'video', 'reel'].includes(kind)
  const allowsImage = ['text', 'post', 'photo', 'image'].includes(kind)
  const allowsVideo = ['text', 'post', 'photo', 'video', 'reel'].includes(kind)
  const isDedicatedMediaPost = ['photo', 'image', 'video', 'reel'].includes(kind)
  const mediaType = file ? getPostMediaType(file) : null
  const filled = options.filter((o) => o.trim())
  const ready = isPoll
    ? Boolean(text.trim() && filled.length >= 2)
    : isDedicatedMediaPost
      ? Boolean(file)
      : Boolean(text.trim() || file)

  const selected = view.options.find((o) => o.id === picked) || view.options.find((o) => o.id === view.recommended)
  const queuedNow = !!selected?.queues

  const chooseFile = (event, expectedType) => {
    const chosenFile = event.currentTarget.files?.[0]
    event.currentTarget.value = ''
    if (!chosenFile) return
    try {
      validatePostMediaFile(chosenFile, expectedType)
      setFile(chosenFile)
      setError('')
    } catch (validationError) {
      setError(postMediaErrorMessage(validationError))
    }
  }

  const removeFile = () => {
    setFile(null)
    setError('')
  }

  /* C2: kizuizi cha aina zilizoruhusiwa (publicConfig.formats) */
  const formatsBlocked = !!(
    rights?.formats?.length &&
    spaceId &&
    !rights.formats.includes(kind)
  )

  const submit = async () => {
    if (!ready || busy || rights?.blocked || formatsBlocked) return
    setBusy(true)
    setError('')
    const caption = text.trim()

    try {
      const post = await feedService.createPost({
        kind,
        text: caption,
        file: file || undefined,
        mediaType: mediaType || undefined,
        options: isPoll ? filled : undefined,
        spaceId: spaceId || undefined,
        identityMode: identityFor ? identity : undefined,
        status: schedAt && spaceId ? 'scheduled' : rights?.needsApproval ? 'pending' : undefined,
        scheduledFor: schedAt && spaceId ? schedAt : undefined,
      })
      if (!post?.id) {
        throw new Error('Chapisho halijahifadhiwa: mfumo haukurudisha kitambulisho cha post.')
      }

      if (post.queued) {
        onPosted?.(post)
        onToast?.('Limehifadhiwa kwenye kifaa. Bado halijachapishwa.')
        onClose?.()
        return
      }

      let delivery = null
      let deliveryWarning = false
      if (selected?.id && !(schedAt && spaceId)) {
        try {
          const short = caption.slice(0, 42)
          delivery = await systemService.queueFromDelivery(
            selected.id,
            short ? `Chapisho: “${short}${caption.length > 42 ? '…' : ''}”` : 'Chapisho jipya',
          )
        } catch {
          // Post tayari imehifadhiwa; usiite upload/post iliyofaulu kuwa imeshindwa.
          deliveryWarning = true
        }
      }

      onPosted?.(post)
      onToast?.(
        schedAt && spaceId
          ? `Kimepangwa: ${schedAt} (rekodi tu — hakuna kipima muda cha kivinjari)`
          : rights?.needsApproval
          ? 'Chapisho: kimepangwa kwa kaguzi ya wenyeji (hali: Inasubiri kaguzi)'
          : deliveryWarning
            ? 'Chapisho limehifadhiwa; hali ya delivery haikupatikana.'
            : delivery?.queued
              ? `${selected.label}: kimeundwa — kiko kwenye foleni (Waiting for sync)`
              : `${selected?.label || 'Chapisho'}: limehifadhiwa na linaonekana kwenye mkondo`,
      )
      onClose?.()
    } catch (submitError) {
      setError(postMediaErrorMessage(submitError))
    } finally {
      setBusy(false)
    }
  }

  /* C2: Hifadhi Rasimu — status 'draft' kwenye layer uliopo (hakuna engine mpya) */
  const saveDraft = async () => {
    if (busy || rights?.blocked || formatsBlocked) return
    const caption = text.trim()
    if (!caption && !isPoll) {
      setError('Andika maandishi ya rasimu kwanza.')
      return
    }
    setBusy(true)
    setError('')
    try {
      await feedService.createPost({
        kind,
        text: caption,
        options: isPoll ? filled : undefined,
        spaceId: spaceId || undefined,
        identityMode: identityFor ? identity : undefined,
        status: 'draft',
      })
      onToast?.(file ? 'Rasimu imehifadhiwa (maandishi pekee — media haijaunganishwa na rasimu bado)' : 'Rasimu imehifadhiwa')
      onClose?.()
    } catch (draftError) {
      setError(postMediaErrorMessage(draftError))
    } finally {
      setBusy(false)
    }
  }

  const emptyMediaPrompt = allowsImage && allowsVideo
    ? 'Hakuna media iliyochaguliwa. Chagua picha au video kuiona hapa.'
    : allowsVideo
      ? 'Hakuna video iliyochaguliwa. Chagua video kuiona hapa.'
      : 'Hakuna picha iliyochaguliwa. Chagua picha kuiona hapa.'

  return (
    <div className="psh-panelstack">
      <p className="psh-panelstack__lead">
        Post ni MOJA. Uwasilishaji ni metadata — mfumo huchagua kile kinachowezekana sasa, na
        kile kinachosubiri mtandao.
      </p>

      <p className="psh-compose__kind">
        {meta.label} · {meta.hint}
      </p>

      {/* C2: aina zilizoruhusiwa kwa channel hii (publicConfig.formats) */}
      {spaceId && rights?.formats?.length ? (
        <div className="psh-wsp__chips psh-compose__formats" role="radiogroup" aria-label="Aina za uchapishaji zilizoruhusiwa">
          <span className="psh-compose__formatsLbl">Aina:</span>
          {rights.formats
            .filter((f) => COMPOSE_KINDS[f])
            .map((f) => (
              <button
                key={f}
                type="button"
                role="radio"
                aria-checked={kind === f}
                className={`psh-spth__tab ${kind === f ? 'is-active' : ''}`}
                onClick={() => setKind(f)}
              >
                {COMPOSE_KINDS[f].label}
              </button>
            ))}
        </div>
      ) : null}
      {formatsBlocked ? (
        <p className="psh-compose-hint" data-rights="blocked" role="alert">
          Aina “{meta.label}” hairuhusiwa kwenye channel hii. Chagua aina iliyo orodhani.
        </p>
      ) : null}

      <label className="psh-compose">
        <span className="u-sr">Maandishi ya chapisho</span>
        <textarea
          className="psh-compose__input"
          rows={4}
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={meta.placeholder}
        />
      </label>

      {supportsMedia ? (
        <section className="psh-compose-media" aria-label="Picha au video ya chapisho">
          <div className="psh-compose-media__pickers">
            {allowsImage ? (
              <>
                <input
                  id={imageInputId}
                  className="u-sr"
                  type="file"
                  accept={POST_IMAGE_ACCEPT}
                  aria-label="Chagua faili la picha"
                  disabled={busy}
                  onChange={(event) => chooseFile(event, 'image')}
                />
                <label
                  className="psh-btn psh-btn--soft psh-btn--sm psh-compose-media__picker"
                  htmlFor={imageInputId}
                  aria-disabled={busy || undefined}
                  onClick={(event) => { if (busy) event.preventDefault() }}
                >
                  <IconPhoto size={16} />
                  {file && mediaType === 'image' ? 'Badilisha picha' : 'Chagua picha'}
                </label>
              </>
            ) : null}
            {allowsVideo ? (
              <>
                <input
                  id={videoInputId}
                  className="u-sr"
                  type="file"
                  accept={POST_VIDEO_ACCEPT}
                  aria-label="Chagua faili la video"
                  disabled={busy}
                  onChange={(event) => chooseFile(event, 'video')}
                />
                <label
                  className="psh-btn psh-btn--soft psh-btn--sm psh-compose-media__picker"
                  htmlFor={videoInputId}
                  aria-disabled={busy || undefined}
                  onClick={(event) => { if (busy) event.preventDefault() }}
                >
                  <IconVideo size={16} />
                  {file && mediaType === 'video' ? 'Badilisha video' : 'Chagua video'}
                </label>
              </>
            ) : null}
          </div>

          {file && previewUrl ? (
            <div className="psh-compose-media__preview" aria-label="Preview ya media uliyochagua">
              {mediaType === 'video' ? (
                <video
                  src={previewUrl}
                  controls
                  playsInline
                  preload="metadata"
                  aria-label="Preview ya video uliyochagua"
                />
              ) : (
                <img src={previewUrl} alt={`Preview ya picha: ${file.name}`} />
              )}
              <div className="psh-compose-media__fileline">
                <span title={file.name}>{file.name} · {formatComposerMediaSize(file.size)}</span>
                <Button size="sm" variant="quiet" disabled={busy} onClick={removeFile}>
                  Ondoa
                </Button>
              </div>
            </div>
          ) : file ? (
            <p className="psh-compose-media__state" role="status" aria-busy="true">
              Inatayarisha preview ya media…
            </p>
          ) : (
            <div className="psh-compose-media__empty" role="status">
              <IconPhoto size={18} />
              <IconVideo size={18} />
              <p>{emptyMediaPrompt}</p>
            </div>
          )}
        </section>
      ) : null}

      {error ? <p className="psh-compose__error" role="alert">{error}</p> : null}

      {isPoll ? (
        <>
          <h3 className="psh-panelstack__h">Majibu ya kura</h3>
          <ul className="psh-pollform">
            {options.map((opt, i) => (
              <li key={i}>
                <input
                  type="text"
                  className="psh-field__input"
                  value={opt}
                  placeholder={`Jibu la ${i + 1}`}
                  aria-label={`Jibu la ${i + 1}`}
                  onChange={(e) =>
                    setOptions((o) => o.map((v, j) => (j === i ? e.target.value : v)))
                  }
                />
                {options.length > 2 ? (
                  <Button
                    size="sm"
                    variant="quiet"
                    onClick={() => setOptions((o) => o.filter((_, j) => j !== i))}
                  >
                    Ondoa
                  </Button>
                ) : null}
              </li>
            ))}
          </ul>
          {options.length < 5 ? (
            <Button size="sm" variant="soft" onClick={() => setOptions((o) => [...o, ''])}>
              Ongeza jibu
            </Button>
          ) : null}
        </>
      ) : null}

      {spaceId && rights?.canPublish ? (
        <section className="psh-compose__sched" aria-label="Ratiba ya uchapishaji">
          <h3 className="psh-panelstack__h">Ratiba ya uchapishaji</h3>
          <label className="psh-compose__schedRow">
            <input
              type="checkbox"
              checked={schedOpen}
              onChange={(e) => setSchedOpen(e.target.checked)}
              disabled={busy}
            />
            <span>Panga uchapishaji (rekodi — hakuna kipima muda cha kivinjari)</span>
          </label>
          {schedOpen ? (
            <label className="psh-compose__schedRow">
              <span className="u-sr">Tarehe na saa</span>
              <input
                type="datetime-local"
                className="psh-field__input"
                value={schedAt}
                onChange={(e) => setSchedAt(e.target.value)}
                disabled={busy}
                aria-label="Tarehe na saa za uchapishaji"
              />
            </label>
          ) : null}
        </section>
      ) : null}

      <h3 className="psh-panelstack__h">Uwasilishaji (delivery)</h3>
      <ul className="psh-checkrows psh-checkrows--tight">
        {view.options.map((o) => (
          <li key={o.id}>
            <CheckRow
              radio
              checked={selected?.id === o.id}
              label={o.label}
              hint={o.available ? o.hint : `${o.hint} · ${o.reason}`}
              onSelect={() => setPicked(o.id)}
            />
          </li>
        ))}
      </ul>

      <p className="psh-note">
        <IconShield size={16} />
        Identity, uhusiano, uonekani na ruhusa ni tabaka tofauti. Uwasilishaji hauonekani kama
        kigezo cha aina ya post.
      </p>

      {identityFor ? (
        <div className="psh-wsp__chips" role="radiogroup" aria-label="Chapisha kama">
          <span className="psh-wsset__id" style={{ marginRight: 4 }}>
            <b>Chapisha kama</b>
          </span>
          {[
            { id: 'personal', label: 'Binafsi' },
            { id: 'channel', label: 'Chaneli' },
            { id: 'hidden', label: 'Siri' },
          ].map((m) => (
            <button
              key={m.id}
              type="button"
              role="radio"
              aria-checked={identity === m.id}
              aria-label={`Chapisha kama: ${m.label}`}
              className={`psh-spth__tab ${identity === m.id ? 'is-active' : ''}`}
              onClick={() => setIdentity(m.id)}
            >
              {m.label}
            </button>
          ))}
        </div>
      ) : null}

      {rights?.blocked ? (
        <p className="psh-compose-hint" data-rights="blocked" role="status">
          Sheria ya jumuiya (C · Wenyeji pekee): wanachama hawachapishi hapa. Unaweza kusoma tu.
        </p>
      ) : rights?.needsApproval ? (
        <p className="psh-compose-hint" data-rights="approval" role="status">
          Sheria ya jumuiya (B · Kukaguliwa): chapisho litakaguliwa na wenyeji kabla ya kuonekana kwenye jumuiya.
        </p>
      ) : null}

      <div className="psh-panelstack__toolbar">
        <span className="psh-panelstack__count">
          {queuedNow && !(schedAt && spaceId) ? (
            <>
              <IconTimer size={14} /> Itasubiri sync
            </>
          ) : schedAt && spaceId ? (
            <>
              <IconTimer size={14} /> Ratiba: {schedAt.replace('T', ' ')}
            </>
          ) : (
            <>
              <IconRadar size={14} /> Inaweza kupelekwa sasa
            </>
          )}
        </span>
        {spaceId ? (
          <Button
            variant="quiet"
            disabled={busy || rights?.blocked || formatsBlocked}
            onClick={saveDraft}
          >
            Hifadhi Rasimu
          </Button>
        ) : null}
        <Button
          variant="primary"
          loading={busy}
          loadingLabel="Inatuma…"
          disabled={!ready || rights?.blocked || formatsBlocked}
          onClick={submit}
        >
          {rights?.blocked
            ? 'Huna ruhusa ya kuchapisha'
            : formatsBlocked
              ? 'Aina hairuhusiwa'
              : schedAt && spaceId
                ? 'Panga uchapishaji'
                : rights?.needsApproval
                  ? 'Wasilisha kwa kaguzi'
                  : queuedNow
                    ? 'Chapisha — itasubiri sync'
                    : 'Chapisha'}
        </Button>
      </div>
    </div>
  )
}

/* ── More (Home pekee) ────────────────────────────────────── */

export function MorePanel({ viewMode, onOpenPanel, onViewMode, onToast, dataSaver, setDataSaver, onRefresh, isDark, onToggleTheme }) {
  // Labels za muonekano zinatoka kwa settings service.
  const modes = useAsyncData(() => settingsService.getViewModes(), [])
  const [busy, setBusy] = useState(null)

  if (!modes) return null

  const vm = modes.find((v) => v.id === viewMode)
  return (
    <ul className="psh-menu">
      <li>
        <button type="button" className="psh-menu__row" onClick={onToggleTheme}>
          <span className="psh-menu__icon">
            {isDark ? <IconSun size={20} /> : <IconMoon size={20} />}
          </span>
          <span className="psh-menu__text">
            <span className="psh-menu__label">{isDark ? 'Mandhari ya mwanga' : 'Mandhari ya giza'}</span>
          </span>
        </button>
      </li>
      <li>
        <button type="button" className="psh-menu__row" onClick={() => onOpenPanel('datasaved')}>
          <span className="psh-menu__icon">
            <IconDatabase size={20} />
          </span>
          <span className="psh-menu__text">
            <span className="psh-menu__label">Data Saved</span>
          </span>
          <IconArrowRight size={18} />
        </button>
      </li>
      <li>
        <button type="button" className="psh-menu__row" onClick={() => onOpenPanel('system')}>
          <span className="psh-menu__icon">
            <IconSwap size={20} />
          </span>
          <span className="psh-menu__text">
            <span className="psh-menu__label">System</span>
          </span>
          <IconArrowRight size={18} />
        </button>
      </li>

      <li className="psh-menu__sep" aria-hidden="true" />

      <li>
        <button type="button" className="psh-menu__row" onClick={() => onOpenPanel('viewmode')}>
          <span className="psh-menu__icon">
            <IconEye size={20} />
          </span>
          <span className="psh-menu__text">
            <span className="psh-menu__label">Muonekano</span>
            <span className="psh-menu__hint">{vm?.label}</span>
          </span>
          <IconArrowRight size={18} />
        </button>
      </li>
      <li>
        <button type="button" className="psh-menu__row" onClick={() => onOpenPanel('feedprefs')}>
          <span className="psh-menu__icon">
            <IconSliders size={20} />
          </span>
          <span className="psh-menu__text">
            <span className="psh-menu__label">Mapendeleo</span>
          </span>
          <IconArrowRight size={18} />
        </button>
      </li>
      <li>
        <button type="button" className="psh-menu__row" onClick={() => onOpenPanel('contentprefs')}>
          <span className="psh-menu__icon">
            <IconSpark size={20} />
          </span>
          <span className="psh-menu__text">
            <span className="psh-menu__label">Mapendeleo ya maudhui</span>
            <span className="psh-menu__hint">Maslahi unayopenda kuona</span>
          </span>
          <IconArrowRight size={18} />
        </button>
      </li>
      <li>
        <button type="button" className="psh-menu__row" onClick={() => onOpenPanel('saved')}>
          <span className="psh-menu__icon">
            <IconBookmark size={20} />
          </span>
          <span className="psh-menu__text">
            <span className="psh-menu__label">Zilizohifadhiwa</span>
            <span className="psh-menu__hint">Machapisho na maeneo uliyohifadhi</span>
          </span>
          <IconArrowRight size={18} />
        </button>
      </li>

      <li className="psh-menu__sep" aria-hidden="true" />

      <li>
        <div className="psh-menu__row psh-menu__row--static">
          <span className="psh-menu__icon">
            <IconGauge size={20} />
          </span>
          <span className="psh-menu__text">
            <span className="psh-menu__label">Kuokoa data</span>
            <span className="psh-menu__hint">Punguza video kiotomatiki</span>
          </span>
          <Switch on={dataSaver} onChange={setDataSaver} label="Kuokoa data" />
        </div>
      </li>
      <li>
        <button
          type="button"
          className="psh-menu__row"
          onClick={async () => {
            setBusy('refresh')
            await onRefresh?.()
            setBusy(null)
            onToast('Mkondo umesasishwa — maudhui mapya yameangaliwa')
          }}
        >
          <span className="psh-menu__icon">
            <IconRefresh size={20} />
          </span>
          <span className="psh-menu__text">
            <span className="psh-menu__label">Sasisha</span>
            <span className="psh-menu__hint">
              {busy === 'refresh' ? 'Inasasisha…' : 'Angalia maudhui mapya sasa'}
            </span>
          </span>
        </button>
      </li>
    </ul>
  )
}

/* ── View mode ────────────────────────────────────────────── */

export function ViewModePanel({ value, onChange, onToast }) {
  // Orodha ya view modes inatoka kwa settings service.
  const modes = useAsyncData(() => settingsService.getViewModes(), [])
  // `picked` = chaguo kwenye paneli hii; bila hiyo, thamani ya sasa inatumika.
  const [picked, setPicked] = useState(null)

  if (!modes) return null

  const selected = picked ?? value

  return (
    <div className="psh-panelstack">
      <p className="psh-panelstack__lead">
        Chagua jinsi maudhui yanavyoonyeshwa. Automatic inachagua muonekano unaofaa kwa kila
        chapisho — kwa hivyo hauhitaji kuchagua mwenyewe kila mara.
      </p>
      <ul className="psh-vmodes">
        {modes.map((m) => {
          const active = selected === m.id
          return (
            <li key={m.id}>
              <button
                type="button"
                className={`psh-vmode ${active ? 'is-active' : ''}`}
                onClick={() => setPicked(m.id)}
                role="radio"
                aria-checked={active}
              >
                <span className="psh-vmode__mark" aria-hidden="true">
                  {active ? <IconCheck size={14} strokeWidth={2.4} /> : null}
                </span>
                <span className="psh-vmode__text">
                  <span className="psh-vmode__label">{m.label}</span>
                  <span className="psh-vmode__desc">{m.desc}</span>
                </span>
                <ViewModeGlyph id={m.id} />
              </button>
            </li>
          )
        })}
      </ul>
      <div className="psh-panelstack__actions">
        <button
          type="button"
          className="psh-btn psh-btn--primary"
          onClick={() => {
            onChange(selected)
            onToast(`Muonekano: ${modes.find((m) => m.id === selected)?.label}`)
          }}
        >
          Tumia muonekano huu
        </button>
        <button type="button" className="psh-btn" onClick={() => setPicked('auto')}>
          Rudisha kwa Automatic
        </button>
      </div>
      <p className="psh-panelstack__foot">
        <IconInfo size={16} />
        Chaguo hili linahifadhiwa kwenye kikao hiki na linaonekana kwenye mstari wa hali wa Home
        (“Unatazama”). Muonekano hubadilisha jinsi mkondo unavyopangwa kwenye skrini.
      </p>
    </div>
  )
}

function ViewModeGlyph({ id }) {
  return (
    <span className={`psh-vglyph psh-vglyph--${id}`} aria-hidden="true">
      <i />
      <i />
      <i />
    </span>
  )
}

/* ── Mapendeleo ya mkondo ─────────────────────────────────── */

export function FeedPrefsPanel({ onToast, onChanged }) {
  // Mapendeleo yanatoka kwa settings service; yaliyochaguliwa huhifadhiwa
  // kwenye hali ya kikao / profile prefs.
  const prefs = useAsyncData(() => settingsService.getFeedPreferences(), [])
  const stored = useAsyncData(() => settingsService.getUserPrefs(), [])
  const [sort, setSort] = useState(null)
  const [showOverrides, setShowOverrides] = useState({})
  const [busy, setBusy] = useState(false)

  if (!prefs || !stored) return null

  const activeSort = sort ?? stored.feedSort ?? prefs.sort[0]?.id
  const show = Object.fromEntries(
    prefs.show.map((s) => [s.id, showOverrides[s.id] ?? stored.feedShow?.[s.id] ?? s.on]),
  )

  const persist = async (patch, successMessage) => {
    setBusy(true)
    try {
      await settingsService.saveUserPrefs(patch)
      onChanged?.()
      if (successMessage) onToast?.(successMessage)
    } catch (error) {
      onToast?.(error?.message || 'Imeshindikana kuhifadhi mapendeleo.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="psh-panelstack">
      <h3 className="psh-panelstack__h">Mpangilio</h3>
      <ul className="psh-checkrows">
        {prefs.sort.map((s) => (
          <li key={s.id}>
            <CheckRow
              radio
              checked={activeSort === s.id}
              label={s.label}
              hint={s.desc}
              onSelect={() => {
                setSort(s.id)
                persist({ feedSort: s.id }, `Mpangilio: ${s.label}`)
              }}
            />
          </li>
        ))}
      </ul>

      <h3 className="psh-panelstack__h">Kile kinachoonekana kwenye mkondo</h3>
      <ul className="psh-switchrows">
        {prefs.show.map((s) => (
          <li key={s.id}>
            <span className="psh-switchrows__label">{s.label}</span>
            <Switch
              on={show[s.id]}
              onChange={(v) => {
                const nextShow = { ...show, [s.id]: v }
                setShowOverrides((prev) => ({ ...prev, [s.id]: v }))
                persist({ feedShow: nextShow }, `${s.label}: ${v ? 'imewashwa' : 'imezimwa'}`)
              }}
              label={s.label}
            />
          </li>
        ))}
      </ul>
    </div>
  )
}

/* ── Mapendeleo ya maudhui ────────────────────────────────── */

const INTERESTS = ['Teknolojia', 'Elimu', 'Biashara', 'Burudani', 'Michezo', 'Habari', 'Jumuiya', 'Kupika', 'Sanaa', 'Kilimo']

export function ContentPrefsPanel({ onToast, onChanged }) {
  const stored = useAsyncData(() => settingsService.getUserPrefs(), [])
  const [picked, setPicked] = useState(null)
  const [busy, setBusy] = useState(false)

  if (!stored) return null

  const chosen = picked ?? stored.contentInterests ?? []
  const toggle = (t) => {
    setPicked((p) => {
      const list = p ?? stored.contentInterests ?? []
      return list.includes(t) ? list.filter((x) => x !== t) : [...list, t]
    })
  }
  const save = async () => {
    setBusy(true)
    try {
      await settingsService.saveUserPrefs({ contentInterests: chosen })
      onChanged?.()
      onToast?.('Mapendeleo yamehifadhiwa - maslahi ' + chosen.length)
    } catch (error) {
      onToast?.(error?.message || 'Imeshindikana kuhifadhi mapendeleo.')
    } finally {
      setBusy(false)
    }
  }
  return (
    <div className="psh-panelstack">
      <p className="psh-panelstack__lead">
        Chagua maslahi unayopenda. Hii inasaidia Home kuonyesha maudhui yanayofaa — bila kuacha
        marafiki nyuma.
      </p>
      <ul className="psh-chips">
        {INTERESTS.map((t) => (
          <li key={t}>
            <button
              type="button"
              className={`psh-chipbtn ${chosen.includes(t) ? 'is-on' : ''}`}
              aria-pressed={chosen.includes(t)}
              onClick={() => toggle(t)}
            >
              {chosen.includes(t) ? <IconCheck size={14} strokeWidth={2.4} /> : null}
              {t}
            </button>
          </li>
        ))}
      </ul>
      <p className="psh-panelstack__foot">
        <IconInfo size={16} />
        Umechagua {chosen.length} maslahi. Haya yanatumika kwenye Gundua na Mchanganyiko.
      </p>
      <div className="psh-panelstack__actions">
        <Button variant="primary" loading={busy} loadingLabel="Inahifadhi…" onClick={save}>
          Hifadhi mapendeleo
        </Button>
      </div>
    </div>
  )
}

/* ── Zilizohifadhiwa ──────────────────────────────────────── */

export function SavedPanel({ onToast, onOpenItem, onGoReels, onOpenPlace }) {
  const [version, setVersion] = useState(0)
  const [busy, setBusy] = useState(null)
  const savedResult = useAsyncData(async () => {
    try {
      return { items: await feedService.listSaved() }
    } catch (error) {
      return { error: error?.message || 'Zilizohifadhiwa hazikupakiwa.' }
    }
  }, [version])
  const saved = savedResult?.items
  const places = useAsyncData(() => feedService.listSavedEntities(), [version])

  const unsave = async (entity) => {
    setBusy(entity.id)
    await feedService.saveEntity({ id: entity.id }, false)
    setBusy(null)
    setVersion((v) => v + 1)
    onToast?.(`${entity.name} imeondolewa kwenye zilizohifadhiwa`)
  }

  const remove = async (item) => {
    setBusy(item.id)
    try {
      const result = await feedService.toggleSaved(item, { desired: false })
      if (result === true || result?.saved === true) throw new Error('Chapisho bado limehifadhiwa.')
      setVersion((v) => v + 1)
      onToast?.('Kimeondolewa kwenye zilizohifadhiwa')
    } catch (error) {
      onToast?.(error?.message || 'Chapisho halikuondolewa.')
    } finally {
      setBusy(null)
    }
  }

  if (savedResult?.error) return (
    <div className="psh-panelstack">
      <p role="alert">{savedResult.error}</p>
      <Button onClick={() => setVersion((v) => v + 1)}>Jaribu tena</Button>
    </div>
  )
  if (!saved) return <p role="status">Inapakia zilizohifadhiwa…</p>

  if (saved.length === 0 && (places || []).length === 0) {
    return (
      <div className="psh-panelstack">
        <div className="psh-saved">
          <span className="psh-saved__icon">
            <IconBookmark size={22} />
          </span>
          <h3>Hakuna zilizohifadhiwa bado</h3>
          <p>
            Unapoona chapisho, video au bidhaa unayotaka kuirudia, gusa alama ya kuhifadhi na
            utaipata hapa.
          </p>
          <Button onClick={() => onGoReels?.()}>Tazama Reels</Button>
        </div>
      </div>
    )
  }

  return (
    <div className="psh-panelstack">
      <p className="psh-panelstack__lead">
        {saved.length + (places || []).length}
      </p>

      {(places || []).length ? (
        <>
          <h3 className="psh-panelstack__h">Watu · biashara · channels</h3>
          <ul className="psh-savedlist">
            {places.map((p) => (
              <li key={p.id}>
                <button
                  type="button"
                  className="psh-savedlist__row"
                  onClick={() => onOpenPlace?.(p)}
                >
                  <span className="psh-savedlist__kind">{p.kind}</span>
                  <span className="psh-savedlist__text">
                    <b>{p.name}</b>
                    <span>{p.subtitle || 'Ulihifadhi kutoka Gundua'}</span>
                  </span>
                </button>
                <Button
                  size="sm"
                  variant="quiet"
                  loading={busy === p.id}
                  onClick={() => unsave(p)}
                >
                  Ondoa
                </Button>
              </li>
            ))}
          </ul>
        </>
      ) : null}
      <ul className="psh-savedlist">
        {saved.map((item) => (
          <li key={item.id}>
            <button
              type="button"
              className="psh-savedlist__row"
              onClick={() => onOpenItem?.(item)}
            >
              <span className="psh-savedlist__kind">{item.kind}</span>
              <span className="psh-savedlist__text">
                <b>{item.entity?.name || item.author?.name || item.user?.name || 'Chapisho lako'}</b>
                <span>{item.text || item.media?.caption || item.poll?.question || 'Bila maandishi'}</span>
              </span>
            </button>
            <Button
              size="sm"
              variant="quiet"
              loading={busy === item.id}
              onClick={() => remove(item)}
            >
              Ondoa
            </Button>
          </li>
        ))}
      </ul>
      <p className="psh-panelstack__foot">
        <IconInfo size={16} />
        Inaondolewa hapa pekee — chapisho haliondolewi kwa mwandishi.
      </p>
    </div>
  )
}

/* ── Chips za haraka (kwa Home filter) ────────────────────── */

export function FilterMenu({ filters, value, onChange }) {
  return (
    <ul className="psh-checkrows psh-checkrows--tight">
      {filters.map((f) => (
        <li key={f.id}>
          <CheckRow
            radio
            checked={value === f.id}
            label={f.label}
            onSelect={() => onChange(f.id)}
          />
        </li>
      ))}
    </ul>
  )
}
