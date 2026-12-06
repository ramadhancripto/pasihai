// ══════════════════════════════════════════════════════════════
// PASIHAI — COMMUNITY CREATION · STAGE 1: COMMUNITY IDENTITY
//
// Hatua ya utambulisho wa Jumuiya ndani ya SpaceWizard (type=community):
//   A. Cover (hiari) · B. Logo (hiari) · C. Jina (lazima)
//   D. Handle (@, lazima — backend availability) · E. Kategoria (hiari)
//   F. Maelezo (hiari, kikomo 500) · Advanced (collapsible) · Live preview
//
// REUSE (hakuna mfumo mpya):
//   · accountService.checkChannelHandleAvailable — uniqueness (watu +
//     spaces.slug live) + validate; ni chanzo kimoja cha ukweli.
//   · suggestHandle (publicChannelDraft) — pendekezo la handle kutoka jina.
//   · spacesService.uploadChannelImage — storage iliyopo (Cloudinary util,
//     GROUP_IMAGE_TYPES · GROUP_DP_MAX_BYTES). Preview ya ndani ni ya
//     papo hapo; URL halali hutoka kwenye upload.
//   · PublicPage1 availability pattern — debounce450ms + sequence guard
//     (hakuna race; state: idle/checking/available/taken/error/invalid).
//   · Tone fallback (green/blue/teal/gold) bado hubaki style ya msingi
//     pale hakuna picha.
//
// SCOPE: Stage 1 pekee — hakuna creation ya jumuiya hapa (Stage 10),
// hakuna access/discoverability/membership (Stages 2–9).
// ══════════════════════════════════════════════════════════════

import { useEffect, useRef, useState } from 'react'

import { accountService } from '../../services/accountService.js'
import { spacesService } from '../../services/spacesService.js'
import { GROUP_DP_MAX_BYTES, GROUP_IMAGE_TYPES } from '../../config/groupLimits.js'
import { suggestHandle } from '../publicChannel/publicChannelDraft.js'
import { IconCheck, IconChevronDown, IconClose, IconImage, IconPeople, IconPhoto } from '../icons.jsx'

/* Kategoria za Stage 1 (discovery metadata tu — hakuna architecturya aina). */
export const COMMUNITY_CATEGORIES = [
  'General',
  'Technology',
  'Education',
  'Business',
  'Entertainment',
  'Sports',
  'Health & Lifestyle',
  'Arts & Culture',
  'Other',
]

const TAGLINE_MAX = 80
const NAME_MAX = 100
const IMAGE_MB = Math.round(GROUP_DP_MAX_BYTES / 1048576)

/* Handle: herufi ndogo · namba · underscore (kanuni ya accountService
   ndiyo chanzo — hapa tunasafisha tu input kuwa charset hiyo). */
export function normalizeCommunityHandle(raw) {
  return String(raw ?? '')
    .trim()
    .toLowerCase()
    .replace(/^@+/, '')
    .replace(/[^a-z0-9_]+/g, '')
}

const HANDLE_STATUS = {
  idle: null,
  required: { tone: 'err', text: 'Community handle is required.' },
  checking: { tone: 'busy', text: 'Checking availability…' },
  available: { tone: 'ok', text: 'This handle is available.' },
  taken: { tone: 'err', text: 'That handle is already taken.' },
  error: {
    tone: 'err',
    text: "Couldn't verify availability — check your connection and try again.",
  },
  invalid: { tone: 'err', text: 'Use only lowercase letters, numbers and underscores (3–24).' },
}

/* ── Uploader mdogo: validate → preview ya papo hapo → upload ── */
function useImageUploads(set, onToast) {
  const [uploads, setUploads] = useState({
    logo: { localUrl: '', uploading: false, error: '' },
    cover: { localUrl: '', uploading: false, error: '' },
  })
  const urlsRef = useRef(new Set())

  const register = (url) => url && urlsRef.current.add(url)
  const revoke = (url) => {
    if (!url) return
    urlsRef.current.delete(url)
    URL.revokeObjectURL(url)
  }

  useEffect(() => {
    const registry = urlsRef.current
    return () => {
      for (const url of registry) URL.revokeObjectURL(url)
      registry.clear()
    }
  }, [])

  const patch = (kind, p) => setUploads((u) => ({ ...u, [kind]: { ...u[kind], ...p } }))

  const doUpload = async (kind, file, localUrl) => {
    const field = kind === 'logo' ? 'profileUrl' : 'coverUrl'
    try {
      const { url } = await spacesService.uploadChannelImage(file)
      set({ [field]: url })
      patch(kind, { uploading: false, error: '' })
      onToast?.(kind === 'logo' ? 'Logo imepakishwa.' : 'Cover imepakishwa.')
    } catch (err) {
      /* Preview ya ndani inabaki (hakuna upotevu wa data) — hitilafu
         ya wazi (mf. Cloudinary haijaandaliwa) inaonyeshwa chini. */
      patch(kind, { uploading: false, error: err?.message || 'Upload failed. Try again.' })
    } finally {
      if (localUrl) revoke(localUrl)
    }
  }

  const pick = (kind) => (ev) => {
    const file = ev.target.files?.[0]
    ev.target.value = ''
    if (!file) return
    if (!GROUP_IMAGE_TYPES.includes(file.type)) {
      patch(kind, { error: 'Unsupported image type (JPEG · PNG · WebP · GIF).' })
      return
    }
    if (file.size > GROUP_DP_MAX_BYTES) {
      patch(kind, { error: `Image is too large — limit is ${IMAGE_MB}MB.` })
      return
    }
    const prev = uploads[kind].localUrl
    revoke(prev)
    const localUrl = URL.createObjectURL(file)
    register(localUrl)
    patch(kind, { uploading: true, localUrl, error: '' })
    doUpload(kind, file, localUrl)
  }

  const remove = (kind) => {
    const field = kind === 'logo' ? 'profileUrl' : 'coverUrl'
    revoke(uploads[kind].localUrl)
    patch(kind, { localUrl: '', uploading: false, error: '' })
    set({ [field]: '' })
  }

  return { uploads, pick, remove }
}

export default function CommunityIdentityStep({ draft, set, onToast }) {
  const [touched, setTouched] = useState({})
  const [advOpen, setAdvOpen] = useState(false)
  const checkSeq = useRef(0)
  const { uploads, pick, remove } = useImageUploads(set, onToast)

  const touch = (k) => setTouched((t) => ({ ...t, [k]: true }))

  /* ── Handle auto-suggest (jina → default, hadi mtumiaji aharuibu) ── */
  useEffect(() => {
    if (!draft.usernameEdited && !draft.username && draft.name) {
      const suggested = suggestHandle(draft.name)
      if (suggested) set({ username: suggested, usernameStatus: 'idle' })
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draft.name])

  /* ── Availability: debounced450ms · sequence-guarded (anti-race) ── */
  const runCheck = async (raw) => {
    const username = String(raw || '').trim()
    const seq = ++checkSeq.current
    if (!username) {
      set({ usernameStatus: 'idle' })
      return
    }
    const v = accountService.validateChannelUsername(username)
    if (!v.ok) {
      set({ usernameStatus: 'invalid' })
      return
    }
    set({ usernameStatus: 'checking' })
    try {
      const check = await accountService.checkChannelHandleAvailable(username)
      if (seq !== checkSeq.current) return
      if (!check.ok) set({ usernameStatus: 'error' }) // UKWELI: si "available"
      else set({ usernameStatus: check.available ? 'available' : 'taken' })
    } catch {
      if (seq !== checkSeq.current) return
      set({ usernameStatus: 'error' })
    }
  }

  useEffect(() => {
    const username = draft.username
    if (!username) {
      set({ usernameStatus: 'idle' })
      return undefined
    }
    const timer = setTimeout(() => runCheck(username), 450)
    return () => clearTimeout(timer)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draft.username])

  const onHandleChange = (e) => {
    const username = normalizeCommunityHandle(e.target.value)
    set({ username, usernameStatus: 'idle', usernameEdited: true })
  }

  const onNameBlur = () => {
    touch('name')
    const trimmed = draft.name.trim()
    if (trimmed !== draft.name) set({ name: trimmed })
  }

  const nameTrimmed = draft.name.trim()
  const nameInvalid = touched.name && nameTrimmed.length < 3
  const handleState = HANDLE_STATUS[draft.usernameStatus] || null
  const handleInputState =
    draft.usernameStatus === 'available'
      ? 'ok'
      : draft.usernameStatus === 'checking'
        ? 'busy'
        : draft.usernameStatus &&
            ['taken', 'error', 'invalid'].includes(draft.usernameStatus)
          ? 'err'
          : ''

  const logoSrc = draft.profileUrl || uploads.logo.localUrl || ''
  const coverSrc = draft.coverUrl || uploads.cover.localUrl || ''

  return (
    <div className="psh-swz__idGrid">
      <div className="psh-swz__idForm">
        {/* ── A. Community Cover (hiari) ─────────────────────── */}
        <div className="psh-swz__idBlock">
          <p className="psh-swz__label psh-swz__label--plain">
            Community Cover <span className="psh-swz__opt">Optional</span>
          </p>
          <div className={`psh-swz__cover psh-swz__cover--upload ${coverSrc ? 'has-img' : ''}`} data-tone={draft.cover}>
            {coverSrc ? (
              <img
                src={coverSrc}
                alt="Community cover preview"
                aria-label="Community cover preview"
                className="psh-swz__coverImg"
              />
            ) : (
              <span className="psh-swz__coverIc" aria-hidden="true">
                <IconImage size={34} />
              </span>
            )}
          </div>
          <div className="psh-swz__upRow">
            <label className="psh-swz__upBtn">
              <IconPhoto size={15} aria-hidden="true" />
              {coverSrc ? 'Replace cover' : 'Upload cover'}
              <input
                type="file"
                className="psh-swz__file"
                accept={GROUP_IMAGE_TYPES.join(',')}
                onChange={pick('cover')}
                aria-label="Choose community cover image"
              />
            </label>
            {coverSrc ? (
              <button type="button" className="psh-swz__upBtn psh-swz__upBtn--ghost" onClick={() => remove('cover')}>
                <IconClose size={14} aria-hidden="true" /> Remove
              </button>
            ) : null}
            {uploads.cover.uploading ? (
              <span className="psh-swz__upState" data-tone="busy">
                Uploading…
              </span>
            ) : null}
          </div>
          {uploads.cover.error ? (
            <p className="psh-swz__upError" role="alert">
              {uploads.cover.error}
            </p>
          ) : (
            <span className="psh-swz__hintText">
              Recommended 1280 × 720 · JPEG · PNG · WebP · GIF · max {IMAGE_MB}MB. Default tone is
              used when empty.
            </span>
          )}
          <div className="psh-swz__chips" role="group" aria-label="Default cover tone">
            {['green', 'blue', 'teal', 'gold'].map((tone) => (
              <button
                key={tone}
                type="button"
                className={`psh-swz__chip psh-swz__chip--${tone} ${draft.cover === tone ? 'is-active' : ''}`}
                aria-pressed={draft.cover === tone}
                onClick={() => set({ cover: tone })}
              >
                {tone.charAt(0).toUpperCase() + tone.slice(1)}
              </button>
            ))}
          </div>
        </div>

        {/* ── B. Community Logo (hiari) ──────────────────────── */}
        <div className="psh-swz__idBlock">
          <p className="psh-swz__label psh-swz__label--plain">
            Community Logo <span className="psh-swz__opt">Optional</span>
          </p>
          <div className="psh-swz__logoRow">
            <span className="psh-swz__avatar psh-swz__avatar--logo" data-tone={draft.cover} aria-hidden={!logoSrc}>
              {logoSrc ? (
                <img
                  src={logoSrc}
                  alt="Community logo preview"
                  aria-label="Community logo preview"
                  className="psh-swz__logoImg"
                />
              ) : (
                <IconPeople size={30} />
              )}
            </span>
            <div className="psh-swz__logoCtrls">
              <div className="psh-swz__upRow">
                <label className="psh-swz__upBtn">
                  <IconPhoto size={15} aria-hidden="true" />
                  {logoSrc ? 'Replace logo' : 'Upload logo'}
                  <input
                    type="file"
                    className="psh-swz__file"
                    accept={GROUP_IMAGE_TYPES.join(',')}
                    onChange={pick('logo')}
                    aria-label="Choose community logo image"
                  />
                </label>
                {logoSrc ? (
                  <button type="button" className="psh-swz__upBtn psh-swz__upBtn--ghost" onClick={() => remove('logo')}>
                    <IconClose size={14} aria-hidden="true" /> Remove
                  </button>
                ) : null}
                {uploads.logo.uploading ? (
                  <span className="psh-swz__upState" data-tone="busy">
                    Uploading…
                  </span>
                ) : null}
              </div>
              {uploads.logo.error ? (
                <p className="psh-swz__upError" role="alert">
                  {uploads.logo.error}
                </p>
              ) : (
                <span className="psh-swz__hintText">
                  Default community icon is used when empty · recommended 512 × 512 · max{' '}
                  {IMAGE_MB}MB.
                </span>
              )}
            </div>
          </div>
        </div>

        {/* ── C. Community Name (lazima) ─────────────────────── */}
        <label className="psh-swz__field">
          <span className="psh-swz__label">
            Community Name<sup aria-hidden="true">*</sup>
          </span>
          <input
            className="psh-swz__input"
            value={draft.name}
            onChange={(e) => set({ name: e.target.value })}
            onBlur={onNameBlur}
            placeholder="Tech Innovators"
            maxLength={NAME_MAX}
            autoComplete="off"
            aria-required="true"
            aria-invalid={nameInvalid ? 'true' : undefined}
          />
          <span className="psh-swz__counter">{draft.name.length}/{NAME_MAX}</span>
          {nameInvalid ? (
            <span className="psh-swz__fieldErr" role="alert">
              Community name must be at least 3 characters.
            </span>
          ) : (
            <span className="psh-swz__hintText">Required — at least 3 characters.</span>
          )}
        </label>

        {/* ── D. Community Handle (lazima · backend check) ────── */}
        <label className="psh-swz__field">
          <span className="psh-swz__label">
            Community Handle<sup aria-hidden="true">*</sup>
          </span>
          <span className="psh-swz__handleWrap">
            <span className="psh-swz__handleAt" aria-hidden="true">
              @
            </span>
            <input
              className="psh-swz__input psh-swz__input--handle"
              value={draft.username}
              onChange={onHandleChange}
              placeholder="techinnovators"
              maxLength={24}
              autoComplete="off"
              spellCheck={false}
              aria-required="true"
              aria-invalid={handleInputState === 'err' ? 'true' : undefined}
            />
            {draft.usernameStatus === 'available' ? (
              <span className="psh-swz__handleOk" aria-label="Handle available">
                <IconCheck size={15} strokeWidth={2.6} />
              </span>
            ) : null}
          </span>
          <span className="psh-swz__handleStatus" data-tone={handleInputState || 'idle'} role="status">
            {handleState ? handleState.text : 'Letters, numbers and underscores — we check availability.'}
          </span>
        </label>

        {/* ── E. Community Category (hiari) ──────────────────── */}
        <label className="psh-swz__field">
          <span className="psh-swz__label">
            Community Category <span className="psh-swz__opt">Optional</span>
          </span>
          <span className="psh-swz__selectWrap">
            <select
              className="psh-swz__input psh-swz__select"
              value={draft.category}
              onChange={(e) => set({ category: e.target.value })}
            >
              <option value="">Select category</option>
              {COMMUNITY_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
            <IconChevronDown size={16} aria-hidden="true" />
          </span>
          <span className="psh-swz__hintText">Discovery metadata only — optional.</span>
        </label>

        {/* ── F. Community Description (hiari ·500) ──────────── */}
        <label className="psh-swz__field">
          <span className="psh-swz__label">
            Community Description <span className="psh-swz__opt">Optional</span>
          </span>
          <textarea
            className="psh-swz__input psh-swz__area"
            rows={3}
            value={draft.purpose}
            onChange={(e) => set({ purpose: e.target.value })}
            placeholder="What is this community about? You can add this later."
            maxLength={500}
          />
          <span className="psh-swz__counter">{draft.purpose.length}/500</span>
          <span className="psh-swz__hintText">You can skip this and edit it later.</span>
        </label>

        {/* ── Advanced Settings (collapsible — si lazima) ────── */}
        <div className="psh-swz__adv">
          <button
            type="button"
            className="psh-swz__advToggle"
            aria-expanded={advOpen}
            onClick={() => setAdvOpen((v) => !v)}
          >
            Advanced Settings
            <IconChevronDown size={15} aria-hidden="true" />
          </button>
          {advOpen ? (
            <div className="psh-swz__advBody">
              <label className="psh-swz__field">
                <span className="psh-swz__label">
                  Short tagline <span className="psh-swz__opt">Optional</span>
                </span>
                <input
                  className="psh-swz__input"
                  value={draft.tagline}
                  onChange={(e) => set({ tagline: e.target.value })}
                  placeholder="A short line for your community"
                  maxLength={TAGLINE_MAX}
                  autoComplete="off"
                />
                <span className="psh-swz__counter">
                  {(draft.tagline || '').length}/{TAGLINE_MAX}
                </span>
              </label>
              <label className="psh-swz__check">
                <input
                  type="checkbox"
                  checked={draft.showCategory}
                  onChange={(e) => set({ showCategory: e.target.checked })}
                />
                <span>Show category on the Community profile</span>
              </label>
              <p className="psh-swz__hintText">
                Community address uses the existing handle system — {draft.username ? `@${draft.username}` : '@handle'}{' '}
                becomes available after creation. No separate URL settings.
              </p>
            </div>
          ) : null}
        </div>
      </div>

      {/* ── Live identity preview (halisi — si mapambo) ──────── */}
      <aside className="psh-swz__idPrev" aria-label="Community identity preview">
        <span className="psh-swz__idPrevLabel">Live preview</span>
        <div className="psh-swz__idPrevCover" data-tone={draft.cover}>
          {coverSrc ? (
            <img src={coverSrc} alt="" aria-hidden="true" />
          ) : (
            <IconImage size={22} aria-hidden="true" />
          )}
        </div>
        <div className="psh-swz__idPrevId">
          <span className="psh-swz__idPrevAv" data-tone={draft.cover} aria-hidden="true">
            {logoSrc ? <img src={logoSrc} alt="" /> : <IconPeople size={24} />}
          </span>
          <span className="psh-swz__idPrevMeta">
            <strong className="psh-swz__idPrevName">{nameTrimmed || 'Your Community'}</strong>
            <span className="psh-swz__idPrevHandle">@{draft.username || 'handle'}</span>
          </span>
        </div>
        {draft.showCategory && draft.category ? (
          <span className="psh-swz__idPrevChip">{draft.category}</span>
        ) : null}
        {draft.tagline ? <p className="psh-swz__idPrevTag">{draft.tagline}</p> : null}
        {draft.purpose ? (
          <p className="psh-swz__idPrevDesc">{draft.purpose}</p>
        ) : (
          <p className="psh-swz__idPrevDesc psh-swz__idPrevDesc--empty">Description appears here once added.</p>
        )}
      </aside>
    </div>
  )
}
