// ══════════════════════════════════════════════════════════════
// PASIHAI PUBLIC CHANNEL — PAGE 1 · CHANNEL IDENTITY
//
//   · Jina (required3–60) · @handle (required · unique — users +
//     channel handles · availability status) · maelezo (OPTIONAL,
//     polish §3) · kategoria REQUIRED (8 za brief — metadata tu)
//     · picha (validate · preview · replace/remove) · live preview.
//   · Handle auto-suggest kutoka jina (accountService.normalize)
//     — mmiliki anapohariri, mapendekezo HAYAFUTI uchaguzi.
//   · Reference data inaonyeshwa kama suggestion, SI defaults.
//   · Hakuna channel inayoUNDWA hapa — draft pekee.
// ══════════════════════════════════════════════════════════════

import { useEffect, useRef, useState } from 'react'
import { IconCheck, IconClose, IconInfo, IconPhoto, IconRefresh } from '../icons.jsx'
import { Button } from '../ui.jsx'
import { PcSection } from '../privateChannel/PcUi.jsx'
import { spacesService } from '../../services/spacesService.js'
import { accountService } from '../../services/accountService.js'
import { GROUP_IMAGE_TYPES, GROUP_DP_MAX_BYTES } from '../../config/groupLimits.js'
import {
  PUB_CATEGORIES,
  PUB_DESC_MAX,
  PUB_NAME_MAX,
  PUB_REFERENCE,
  suggestHandle,
  validatePage1,
} from './publicChannelDraft.js'

const IMAGE_MB = Math.round(GROUP_DP_MAX_BYTES / 1048576)

const USERNAME_STATUS = {
  idle: null,
  required: { tone: 'err', text: 'Channel handle is required.' },
  checking: { tone: 'busy', text: 'Checking availability…' },
  available: { tone: 'ok', text: 'This handle is available.' },
  taken: { tone: 'err', text: 'That handle is already taken.' },
  error: {
    tone: 'err',
    text: "Couldn't verify availability — check your connection and try again.",
  },
  invalid: {
    tone: 'err',
    text: 'Use only lowercase letters, numbers, dots and underscores (3–24).',
  },
}

export default function PublicPage1({ draft, setDraft, onToast }) {
  const [touched, setTouched] = useState({})
  const [uploads, setUploads] = useState({ uploading: false, localUrl: '', error: '' })
  const localUrlsRef = useRef(new Set())
  const checkSeq = useRef(0)

  const set = (patch) => setDraft(patch)
  const touch = (f) => setTouched((t) => ({ ...t, [f]: true }))

  const errors = validatePage1(draft).errors
  const showErr = (f) => (touched[f] && errors[f] ? errors[f] : null)

  /* ── Handle auto-suggest (identity → default) ──────────── */
  useEffect(() => {
    if (!draft.usernameEdited && !draft.username && draft.name) {
      const suggested = suggestHandle(draft.name)
      if (suggested) set({ username: suggested })
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draft.name])

  /* ── Availability check: debounced450ms · sequence-guarded ── */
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

  const onUsernameChange = (e) => {
    const username = accountService.normalizeChannelUsername(e.target.value)
    set({ username, usernameStatus: 'idle', usernameEdited: true })
  }

  /* ── Name: trim on blur ────────────────────────────────── */
  const onNameBlur = () => {
    touch('name')
    const trimmed = draft.name.trim()
    if (trimmed !== draft.name) set({ name: trimmed })
  }

  /* ── Profile image: validate → preview → upload ────────── */
  const registerLocal = (url) => url && localUrlsRef.current.add(url)
  const revokeLocal = (url) => {
    if (!url) return
    localUrlsRef.current.delete(url)
    URL.revokeObjectURL(url)
  }

  useEffect(() => {
    const registry = localUrlsRef.current
    return () => {
      for (const url of registry) URL.revokeObjectURL(url)
      registry.clear()
    }
  }, [])

  const setUpl = (patch) => setUploads((u) => ({ ...u, ...patch }))

  const doUpload = async (file, localUrl) => {
    try {
      const { url } = await spacesService.uploadChannelImage(file)
      set({ profileUrl: url })
      setUpl({ uploading: false, error: '' })
      onToast?.('Picha imepakishwa.')
    } catch (err) {
      setUpl({ uploading: false, error: err?.message || 'Upload failed. Try again.' })
    }
  }

  const pickImage = (ev) => {
    const file = ev.target.files?.[0]
    ev.target.value = ''
    if (!file) return
    if (!GROUP_IMAGE_TYPES.includes(file.type)) {
      setUpl({ error: 'Unsupported image type (JPEG · PNG · WebP · GIF).' })
      return
    }
    if (file.size > GROUP_DP_MAX_BYTES) {
      setUpl({ error: `Image is too large — limit is ${IMAGE_MB}MB.` })
      return
    }
    if (uploads.localUrl) revokeLocal(uploads.localUrl)
    const localUrl = URL.createObjectURL(file)
    registerLocal(localUrl)
    setUpl({ uploading: true, localUrl, error: '' })
    doUpload(file, localUrl)
  }

  const removeImage = () => {
    if (uploads.localUrl) revokeLocal(uploads.localUrl)
    setUpl({ uploading: false, localUrl: '', error: '' })
    set({ profileUrl: '' })
  }

  const previewUrl = draft.profileUrl || uploads.localUrl || ''
  const usernameState = USERNAME_STATUS[draft.usernameStatus] || null
  const descLen = draft.description.trim().length
  const v1 = validatePage1(draft)

  return (
    <div className="psh-pcw__page">
      <div className="psh-pcw__intro">
        <h2 className="psh-pcw__title">Channel Identity</h2>
        <p className="psh-pcw__sub">
          Create a clear, recognizable public identity. A profile picture, handle, name,
          description and category help people understand what your channel publishes.
        </p>
        {!v1.ok ? (
          <span className="psh-pcw__recRow">
            <span
              className="psh-pcw__rec"
              style={{ background: 'transparent', color: 'var(--danger, #c0392b)' }}
            >
              <IconInfo size={12} />{' '}
              {Object.keys(touched).length
                ? Object.values(v1.errors)[0]
                : 'Complete the required fields: name · handle · category.'}
            </span>
          </span>
        ) : (
          <span className="psh-pcw__recRow">
            <span className="psh-pcw__rec">
              <IconCheck size={12} /> Ready to continue
            </span>
          </span>
        )}
      </div>

      <div className="psh-pcw__fields">
        {/* ── Profile photo ──────────────────────────────── */}
        <div className="psh-pcw__field">
          <span className="psh-pcw__label" id="pub-photo-label">
            Channel profile picture
          </span>
          <div className="psh-pcw__imgRow">
            <span className="psh-pcw__thumb">
              {previewUrl ? (
                <img src={previewUrl} alt="" />
              ) : (
                <IconPhoto size={18} />
              )}
            </span>
            <div className="psh-pcw__imgActions">
              <label className="psh-btn psh-btn--sm psh-pcw__fileBtn" htmlFor="pub-photo-input">
                {previewUrl ? 'Replace image' : 'Choose image'}
                <input
                  id="pub-photo-input"
                  className="u-sr"
                  type="file"
                  accept={GROUP_IMAGE_TYPES.join(',')}
                  onChange={pickImage}
                  aria-labelledby="pub-photo-label"
                />
              </label>
              {previewUrl ? (
                <Button variant="ghost" size="sm" onClick={removeImage} disabled={uploads.uploading}>
                  Remove
                </Button>
              ) : null}
              {uploads.uploading ? (
                <span className="psh-pcw__upl" role="status">
                  <span className="psh-pcw__spin" aria-hidden="true" />
                  Uploading…
                </span>
              ) : null}
              {uploads.error ? (
                <span className="psh-pcw__err" role="alert">
                  {uploads.error}{' '}
                  <button
                    type="button"
                    className="psh-pcw__retry"
                    onClick={() => setUploads((u) => ({ ...u, error: '' }))}
                  >
                    <IconRefresh size={12} /> Dismiss
                  </button>
                </span>
              ) : null}
            </div>
          </div>
          <span className="psh-pcw__hint">
            JPEG · PNG · WebP · GIF · max {IMAGE_MB}MB · preview appears before publishing.
          </span>
        </div>

        {/* ── Name ───────────────────────────────────────── */}
        <div className="psh-pcw__field">
          <label className="psh-pcw__label" htmlFor="pub-name">
            Channel name <span className="psh-pcw__req">*</span>
          </label>
          <input
            id="pub-name"
            className="psh-pcw__input"
            type="text"
            value={draft.name}
            onChange={(e) => set({ name: e.target.value })}
            onBlur={onNameBlur}
            placeholder={`e.g. ${PUB_REFERENCE.name}`}
            autoComplete="off"
            maxLength={PUB_NAME_MAX}
            aria-invalid={showErr('name') ? 'true' : undefined}
            aria-describedby={showErr('name') ? 'pub-name-err' : undefined}
          />
          <span className="psh-pcw__hint">
            Public, clear and recognizable. Suggested: {PUB_REFERENCE.name}
          </span>
          {showErr('name') ? (
            <span className="psh-pcw__err" id="pub-name-err" role="alert">
              {errors.name}
            </span>
          ) : null}
        </div>

        {/* ── Handle ─────────────────────────────────────── */}
        <div className="psh-pcw__field">
          <label className="psh-pcw__label" htmlFor="pub-username">
            Unique public handle <span className="psh-pcw__req">*</span>
          </label>
          <div
            className={`psh-pcw__inputWrap ${
              draft.usernameStatus === 'available'
                ? 'is-ok'
                : draft.usernameStatus === 'taken' || draft.usernameStatus === 'error' || draft.usernameStatus === 'invalid'
                  ? 'is-err'
                  : ''
            }`}
          >
            <span className="psh-pcw__prefix" aria-hidden="true">
              @
            </span>
            <input
              id="pub-username"
              className="psh-pcw__input psh-pcw__input--prefixed"
              type="text"
              value={draft.username}
              onChange={onUsernameChange}
              onBlur={() => {
                touch('username')
                runCheck(draft.username)
              }}
              placeholder={PUB_REFERENCE.username}
              autoComplete="off"
              spellCheck={false}
              aria-invalid={
                draft.usernameStatus === 'taken' || draft.usernameStatus === 'error'
                  ? 'true'
                  : undefined
              }
              aria-describedby="pub-username-status"
            />
          </div>
          <span className="psh-pcw__hint" id="pub-username-status" aria-live="polite">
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
              `Public URL: pasihai.app/@${draft.username || 'channelhandle'} · Suggested: @${PUB_REFERENCE.username}`
            )}
          </span>
          {showErr('username') ? (
            <span className="psh-pcw__err" id="pub-username-err" role="alert">
              {errors.username}
            </span>
          ) : null}
        </div>

        {/* ── Description (OPTIONAL) ──────────────────────── */}
        <div className="psh-pcw__field">
          <label className="psh-pcw__label" htmlFor="pub-desc">
            Channel description <span className="psh-pcw__hint">(optional)</span>
          </label>
          <textarea
            id="pub-desc"
            className="psh-pcw__input psh-pcw__input--area"
            rows={4}
            value={draft.description}
            onChange={(e) => set({ description: e.target.value })}
            onBlur={() => touch('description')}
            placeholder={PUB_REFERENCE.description}
            maxLength={PUB_DESC_MAX}
            aria-invalid={showErr('description') ? 'true' : undefined}
            aria-describedby={showErr('description') ? 'pub-desc-err' : 'pub-desc-count'}
          />
          <span className="psh-pcw__counter" id="pub-desc-count">
            {descLen}/{PUB_DESC_MAX}
          </span>
          {showErr('description') ? (
            <span className="psh-pcw__err" id="pub-desc-err" role="alert">
              {errors.description}
            </span>
          ) : null}
        </div>

        {/* ── Category (REQUIRED · metadata tu) ───────────── */}
        <fieldset className="psh-pcw__field">
          <legend className="psh-pcw__label">
            Channel category <span className="psh-pcw__req">*</span>
          </legend>
          <div className="psh-pcw__chips">
            {PUB_CATEGORIES.map((c) => (
              <button
                key={c.id}
                type="button"
                className={`psh-pcw__chip ${draft.category === c.id ? 'is-active' : ''}`}
                aria-pressed={draft.category === c.id}
                onClick={() => {
                  set({ category: c.id })
                  touch('category')
                }}
              >
                {c.label}
              </button>
            ))}
          </div>
          <span className="psh-pcw__hint">
            Required — this is metadata for search and discovery, not a channel type.
          </span>
          {showErr('category') ? (
            <span className="psh-pcw__err" role="alert">
              {errors.category}
            </span>
          ) : null}
        </fieldset>

        {/* ── Live preview ────────────────────────────────── */}
        <div className="psh-pcw__field">
          <span className="psh-pcw__label">Live preview</span>
          <div className="psh-pcw__preview">
            <div className="psh-pcw__previewRow">
              <span className="psh-pcw__thumb">
                {previewUrl ? <img src={previewUrl} alt="" /> : <IconPhoto size={16} />}
              </span>
              <div>
                <strong>{draft.name.trim() || 'Untitled channel'}</strong>
                <p className="psh-pcw__hint">
                  {draft.username ? `@${draft.username}` : '@handle'} ·{' '}
                  {draft.category || 'No category'}
                </p>
              </div>
            </div>
            {draft.description.trim() ? (
              <p className="psh-pcw__previewDesc">{draft.description.trim()}</p>
            ) : null}
          </div>
          <span className="psh-pcw__hint">
            <IconInfo size={12} /> UI preview — the real channel exists after creation.
          </span>
        </div>
      </div>
    </div>
  )
}
