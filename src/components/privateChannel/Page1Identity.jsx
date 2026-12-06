// ══════════════════════════════════════════════════════════════
// PASIHAI — PRIVATE CHANNEL · PAGE 1: CHANNEL IDENTITY
//
//   A. Channel name        — required · trim ·3–60
//   B. Channel username    — required · @prefix · normalize ·
//                            uniqueness kupitia accountService
//                            (mock/live identityRepository)
//   C. Channel description — required · multiline ·10–300 + counter
//   D. Channel category    — taxonomy ya JUZUI (spacesService)
//   E. Profile photo       — validate · preview · replace/remove ·
//                            upload kupitia spacesService
//                            (→ uploadMediaToCloudinary)
//   F. Cover photo         — kama E (asset tofauti)
//   G. Main language       — Swahili · English · Both
//   H. Channel purpose     — discussion · announcements · learning · mixed
//   + Live preview (actual selected/uploaded images, si placeholder
//     ya kudumu) · + privacy information section
//
// KANUNI:
//   · Hakuna channel inayoUNDWA hapa — draft pekee.
//   · Username HAIWEZI kutangazwa "available" bila ukaguzi halisi
//     (error → hali ya error, si available).
//   · Upload failure haipotezi data nyingine ya fomu (local preview
//     inabaki + jaribu tena).
//   · Hakuna cropper iliyopo kwenye utilities za sasa — preview
//     inatumia object-fit: cover (square frame kwa profile).
// ══════════════════════════════════════════════════════════════

import { useEffect, useRef, useState } from 'react'
import useAsyncData from '../../hooks/useAsyncData.js'
import { spacesService } from '../../services/spacesService.js'
import { accountService } from '../../services/accountService.js'
import { GROUP_IMAGE_TYPES, GROUP_DP_MAX_BYTES } from '../../config/groupLimits.js'
import { IconCheck, IconClose, IconInfo, IconLock, IconPhoto, IconRefresh } from '../icons.jsx'
import { Button } from '../ui.jsx'
import {
  PC_DESC_MAX,
  PC_DESC_MIN,
  PC_LANGUAGES,
  PC_NAME_MAX,
  PC_PURPOSES,
  validatePage1,
} from './privateChannelDraft.js'

const IMAGE_MB = Math.round(GROUP_DP_MAX_BYTES / 1048576)

const USERNAME_STATUS = {
  idle: null,
  required: { tone: 'err', text: 'Channel username is required.' },
  checking: { tone: 'busy', text: 'Checking availability…' },
  available: { tone: 'ok', text: 'Username is available.' },
  taken: { tone: 'err', text: 'This username is already taken.' },
  error: {
    tone: 'err',
    text: "Couldn't verify availability — check your connection and try again.",
  },
  invalid: {
    tone: 'err',
    text: 'Use only lowercase letters, numbers, dots and underscores (3–24).',
  },
}

export default function Page1Identity({
  draft,
  setDraft,
  uploads,
  setUploads,
  registerLocal,
  revokeLocal,
  onToast,
  descRequired = true,
}) {
  const [touched, setTouched] = useState({})
  const model = useAsyncData(() => spacesService.getCreateModel(), [])
  const categories = model?.categories ?? []
  const checkSeq = useRef(0)

  const { errors } = validatePage1(draft, { descRequired })
  const set = (patch) => setDraft(patch)
  const touch = (field) => setTouched((t) => ({ ...t, [field]: true }))

  /* ── B. Username: normalize wakati wa kuandika + check ──── */
  const runCheck = (username) => {
    const my = ++checkSeq.current
    if (!username) {
      set({ usernameStatus: 'idle' })
      return
    }
    const valid = accountService.validateChannelUsername(username)
    if (!valid.ok) {
      set({ usernameStatus: valid.reason === 'required' ? 'required' : 'invalid' })
      return
    }
    set({ usernameStatus: 'checking' })
    accountService
      .checkUsernameAvailable(username)
      .then((res) => {
        if (checkSeq.current !== my) return // sequence ya zamani — tupa
        if (!res.ok) set({ usernameStatus: 'invalid' })
        else set({ usernameStatus: res.available ? 'available' : 'taken' })
      })
      .catch(() => {
        if (checkSeq.current !== my) return
        set({ usernameStatus: 'error' }) // UKWELI: si "available"
      })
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

  const onUsernameChange = (e) => {
    const username = accountService.normalizeChannelUsername(e.target.value)
    set({ username, usernameStatus: 'idle' })
  }

  /* ── A. Jina: trim kwenye blur ──────────────────────────── */
  const onNameBlur = () => {
    touch('name')
    const trimmed = draft.name.trim()
    if (trimmed !== draft.name) set({ name: trimmed })
  }

  /* ── E/F. Upload (validate → preview → upload) ──────────── */
  const kindKey = (kind) => (kind === 'profile' ? 'profileUrl' : 'coverUrl')

  const setUploadError = (kind, error) => {
    setUploads((u) => ({
      ...u,
      [kind]: { ...(u[kind] || {}), uploading: false, error },
    }))
  }

  const doUpload = async (kind, file) => {
    try {
      const { url } = await spacesService.uploadChannelImage(file)
      set({ [kindKey(kind)]: url })
      setUploads((u) => ({
        ...u,
        [kind]: { ...(u[kind] || {}), uploading: false, error: '' },
      }))
      onToast?.('Picha imepakishwa.')
    } catch (err) {
      // Ujumbe wa ValidationError/NetworkError ni salama kwa mtumiaji.
      setUploadError(kind, err?.message || 'Upload failed. Try again.')
    }
  }

  const pickImage = (kind) => (ev) => {
    const file = ev.target.files?.[0]
    ev.target.value = ''
    if (!file) return
    if (!GROUP_IMAGE_TYPES.includes(file.type)) {
      setUploadError(kind, 'Unsupported image type (JPEG · PNG · WebP · GIF).')
      return
    }
    if (file.size > GROUP_DP_MAX_BYTES) {
      setUploadError(kind, `Image is too large — limit is ${IMAGE_MB}MB.`)
      return
    }
    const prev = uploads[kind]
    if (prev?.localUrl) revokeLocal(prev.localUrl)
    const localUrl = URL.createObjectURL(file)
    registerLocal(localUrl)
    setUploads((u) => ({
      ...u,
      [kind]: { file, localUrl, uploading: true, error: '' },
    }))
    doUpload(kind, file)
  }

  const retryUpload = (kind) => {
    const st = uploads[kind]
    if (!st?.file || st.uploading) return
    setUploads((u) => ({ ...u, [kind]: { ...u[kind], uploading: true, error: '' } }))
    doUpload(kind, st.file)
  }

  const removeImage = (kind) => {
    const prev = uploads[kind]
    if (prev?.localUrl) revokeLocal(prev.localUrl)
    setUploads((u) => ({ ...u, [kind]: null }))
    set({ [kindKey(kind)]: '' })
  }

  const profileSrc = draft.profileUrl || uploads.profile?.localUrl || ''
  const coverSrc = draft.coverUrl || uploads.cover?.localUrl || ''
  const descLen = draft.description.trim().length

  const showErr = (field) => (touched[field] && errors[field] ? errors[field] : null)
  const usernameState = USERNAME_STATUS[draft.usernameStatus] || null

  const langLabel =
    PC_LANGUAGES.find((l) => l.id === draft.language)?.label || 'Swahili'

  const imageBlock = (kind, label, hint) => {
    const st = uploads[kind]
    const src = kind === 'profile' ? profileSrc : coverSrc
    const inputId = `pcw-${kind}-input`
    return (
      <div className="psh-pcw__field">
        <span className="psh-pcw__label" id={`pcw-${kind}-label`}>
          {label}
        </span>
        <div className={`psh-pcw__imgRow ${kind === 'cover' ? 'is-cover' : ''}`}>
          <span className={`psh-pcw__thumb ${kind === 'cover' ? 'is-cover' : ''}`}>
            {src ? (
              <img src={src} alt="" />
            ) : (
              <IconPhoto size={kind === 'cover' ? 16 : 18} />
            )}
          </span>
          <div className="psh-pcw__imgActions">
            <label className="psh-btn psh-btn--sm psh-pcw__fileBtn" htmlFor={inputId}>
              {src ? 'Replace image' : 'Choose image'}
              <input
                id={inputId}
                className="u-sr"
                type="file"
                accept={GROUP_IMAGE_TYPES.join(',')}
                onChange={pickImage(kind)}
                aria-labelledby={`pcw-${kind}-label`}
              />
            </label>
            {src ? (
              <Button
                variant="ghost"
                size="sm"
                onClick={() => removeImage(kind)}
                disabled={Boolean(st?.uploading)}
              >
                Remove
              </Button>
            ) : null}
            {st?.uploading ? (
              <span className="psh-pcw__upl" role="status">
                <span className="psh-pcw__spin" aria-hidden="true" />
                Uploading…
              </span>
            ) : null}
            {st?.error ? (
              <span className="psh-pcw__err" role="alert">
                {st.error}{' '}
                <button
                  type="button"
                  className="psh-pcw__retry"
                  onClick={() => retryUpload(kind)}
                  disabled={Boolean(st?.uploading)}
                >
                  <IconRefresh size={12} /> Try again
                </button>
              </span>
            ) : null}
          </div>
        </div>
        <span className="psh-pcw__hint">{hint}</span>
      </div>
    )
  }

  return (
    <div className="psh-pcw__page">
      <div className="psh-pcw__fields">
        {/* ── A. Channel name ─────────────────────────────── */}
        <div className="psh-pcw__field">
          <label className="psh-pcw__label" htmlFor="pcw-name">
            Channel name <span className="psh-pcw__req">*</span>
          </label>
          <input
            id="pcw-name"
            className="psh-pcw__input"
            type="text"
            value={draft.name}
            onChange={(e) => set({ name: e.target.value })}
            onBlur={onNameBlur}
            placeholder="e.g. Sauti Yetu"
            autoComplete="off"
            maxLength={PC_NAME_MAX}
            aria-invalid={showErr('name') ? 'true' : undefined}
            aria-describedby={showErr('name') ? 'pcw-name-err' : undefined}
          />
          {showErr('name') ? (
            <span className="psh-pcw__err" id="pcw-name-err" role="alert">
              {errors.name}
            </span>
          ) : null}
        </div>

        {/* ── B. Channel username ─────────────────────────── */}
        <div className="psh-pcw__field">
          <label className="psh-pcw__label" htmlFor="pcw-username">
            Channel username <span className="psh-pcw__req">*</span>
          </label>
          <div
            className={`psh-pcw__inputWrap ${
              draft.usernameStatus === 'available'
                ? 'is-ok'
                : draft.usernameStatus === 'taken' || draft.usernameStatus === 'error'
                  ? 'is-err'
                  : ''
            }`}
          >
            <span className="psh-pcw__prefix" aria-hidden="true">
              @
            </span>
            <input
              id="pcw-username"
              className="psh-pcw__input psh-pcw__input--prefixed"
              type="text"
              value={draft.username}
              onChange={onUsernameChange}
              onBlur={() => {
                touch('username')
                runCheck(draft.username)
              }}
              placeholder="username"
              autoComplete="off"
              spellCheck={false}
              aria-invalid={
                draft.usernameStatus === 'taken' || draft.usernameStatus === 'error'
                  ? 'true'
                  : undefined
              }
              aria-describedby="pcw-username-status"
            />
          </div>
          <span
            className="psh-pcw__hint"
            id="pcw-username-status"
            aria-live="polite"
          >
            {usernameState ? (
              <span className={`psh-pcw__status is-${usernameState.tone}`}>
                {usernameState.tone === 'busy' ? (
                  <span className="psh-pcw__spin" aria-hidden="true" />
                ) : usernameState.tone === 'ok' ? (
                  <IconCheck size={13} />
                ) : (
                  <IconClose size={13} />
                )}
                {usernameState.text}
                {draft.usernameStatus === 'error' ? (
                  <button
                    type="button"
                    className="psh-pcw__retry"
                    onClick={() => runCheck(draft.username)}
                  >
                    <IconRefresh size={12} /> Retry
                  </button>
                ) : null}
              </span>
            ) : (
              'Lowercase letters, numbers, dots and underscores · 3–24 characters.'
            )}
          </span>
        </div>

        {/* ── C. Channel description ──────────────────────── */}
        <div className="psh-pcw__field">
          <label className="psh-pcw__label" htmlFor="pcw-desc">
            Channel description{' '}
            {descRequired ? (
              <span className="psh-pcw__req">*</span>
            ) : (
              <span className="psh-pcw__hint">(optional)</span>
            )}
          </label>
          <textarea
            id="pcw-desc"
            className="psh-pcw__input psh-pcw__input--area"
            rows={4}
            value={draft.description}
            onChange={(e) => set({ description: e.target.value })}
            onBlur={() => touch('description')}
            placeholder="What is this private community about? Who is it for?"
            maxLength={PC_DESC_MAX}
            aria-invalid={showErr('description') ? 'true' : undefined}
            aria-describedby={showErr('description') ? 'pcw-desc-err' : 'pcw-desc-count'}
          />
          <span className="psh-pcw__counter" id="pcw-desc-count">
            {descLen}/{PC_DESC_MAX}
            {descLen > 0 && descLen < PC_DESC_MIN ? ` · min ${PC_DESC_MIN}` : ''}
          </span>
          {showErr('description') ? (
            <span className="psh-pcw__err" id="pcw-desc-err" role="alert">
              {errors.description}
            </span>
          ) : null}
        </div>

        {/* ── D. Channel category (taxonomy ya sasa) ───────── */}
        <fieldset className="psh-pcw__field">
          <legend className="psh-pcw__label">Channel category</legend>
          <div className="psh-pcw__chips">
            {categories.map((c) => (
              <button
                key={c}
                type="button"
                className={`psh-pcw__chip ${draft.category === c ? 'is-active' : ''}`}
                aria-pressed={draft.category === c}
                onClick={() => set({ category: c })}
              >
                {c}
              </button>
            ))}
          </div>
          <span className="psh-pcw__hint">
            Existing PasiHai category taxonomy — no duplicate list.
          </span>
        </fieldset>

        {/* ── E. Profile photo ────────────────────────────── */}
        {imageBlock(
          'profile',
          'Channel profile photo',
          `JPEG · PNG · WebP · GIF · max ${IMAGE_MB}MB · shown square in preview.`,
        )}

        {/* ── F. Cover photo ──────────────────────────────── */}
        {imageBlock(
          'cover',
          'Channel cover photo',
          `Wide image · JPEG · PNG · WebP · GIF · max ${IMAGE_MB}MB.`,
        )}

        {/* ── G. Main language ────────────────────────────── */}
        <fieldset className="psh-pcw__field">
          <legend className="psh-pcw__label">Main language</legend>
          <div className="psh-pcw__chips">
            {PC_LANGUAGES.map((l) => (
              <button
                key={l.id}
                type="button"
                className={`psh-pcw__chip ${draft.language === l.id ? 'is-active' : ''}`}
                aria-pressed={draft.language === l.id}
                onClick={() => set({ language: l.id })}
              >
                {l.label}
              </button>
            ))}
          </div>
          <span className="psh-pcw__hint">
            The primary language of the community — it does not restrict members from
            using other languages.
          </span>
        </fieldset>

        {/* ── H. Channel purpose ──────────────────────────── */}
        <fieldset className="psh-pcw__field">
          <legend className="psh-pcw__label">Channel purpose</legend>
          <div className="psh-pcw__chips">
            {PC_PURPOSES.map((p) => (
              <button
                key={p.id}
                type="button"
                className={`psh-pcw__chip ${draft.purpose === p.id ? 'is-active' : ''}`}
                aria-pressed={draft.purpose === p.id}
                onClick={() => set({ purpose: p.id })}
              >
                {p.label}
              </button>
            ))}
          </div>
        </fieldset>
      </div>

      {/* ── Live preview (picha halisi zilizochaguliwa) ────── */}
      <aside className="psh-pcw__preview" aria-label="Live channel preview">
        <p className="psh-pcw__previewLabel">Live preview</p>
        <div className="psh-pcw__pvCard">
          <div className="psh-pcw__pvCover">
            {coverSrc ? (
              <img src={coverSrc} alt="" />
            ) : (
              <span className="psh-pcw__pvPh" aria-hidden="true">
                <IconLock size={16} />
              </span>
            )}
          </div>
          <div className="psh-pcw__pvBody">
            <span className="psh-pcw__pvAvatar">
              {profileSrc ? (
                <img src={profileSrc} alt="" />
              ) : (
                <IconLock size={18} />
              )}
            </span>
            <span className="psh-pcw__pvPrivate">
              <IconLock size={11} /> Private
            </span>
            <h3 className="psh-pcw__pvName">
              {draft.name.trim() || 'Your channel name'}
            </h3>
            <p className="psh-pcw__pvHandle">
              {draft.username ? `@${draft.username}` : '@username'}
            </p>
            <p className="psh-pcw__pvDesc">
              {draft.description.trim() || 'Your description will appear here.'}
            </p>
            <div className="psh-pcw__pvMeta">
              <span className="psh-pcw__pvTag">{draft.category}</span>
              <span className="psh-pcw__pvTag">{langLabel}</span>
            </div>
            <p className="psh-pcw__pvMembers">
              <IconLock size={11} /> Private membership · approved members only
            </p>
          </div>
        </div>
      </aside>

      {/* ── Privacy information (Page1 §7) ─────────────────── */}
      <p className="psh-pcw__privacy">
        <IconInfo size={15} />
        <span>
          Private Channel content is not distributed to PasiHai Public Home. Only
          authorized members can access internal posts and channel content.
        </span>
      </p>
    </div>
  )
}
