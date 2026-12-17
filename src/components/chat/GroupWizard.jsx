// ══════════════════════════════════════════════════════════════
// PASIHAI — UNIVERSAL GROUP CREATION: WIZARD YA KIKUNDI (hatua 1–10)
//
// ENGINE MOJA kwa vikundi vyote (standalone + vya Jumuiya): hatua
//   1 Group Identity · 2 Purpose & Category · 3 Privacy & Access
//   4 Membership · 5 Roles & Permissions · 6 Chat Settings
//   7 Safety & Moderation · 8 Notifications · 9 Review & Create
//   10 Success → Group Home
//
// Body za hatua ziko kwenye GroupWizardStages.jsx. Data yote inahifadhiwa
// kwenye draft HII (sessionStorage = Save Progress/Exit), kisha
// chatService.createGroup → groupSettingsShape (model mmoja) →
// chat_group_settings (safu 033 + discoverability/stage_config [043]).
// Hakuna Group record kabla ya Stage 9 · double-submit inazuiwa ·
// Owner = muundaji (backend role='owner').
// ══════════════════════════════════════════════════════════════

import { useEffect, useRef, useState } from 'react'

import useAsyncData from '../../hooks/useAsyncData.js'
import { chatService } from '../../services/chatService.js'
import { spacesService } from '../../services/spacesService.js'
import { normalizeMimeType } from '../../utils/postMedia.js'
import {
  GROUP_COVER_MAX_BYTES,
  GROUP_DP_MAX_BYTES,
  GROUP_IMAGE_TYPES,
  GROUP_NAME_MAX,
  groupMemberLimit,
} from '../../config/groupLimits.js'
import {
  GROUP_CREATION_STAGES,
  defaultStageConfig,
  validateCrossStage,
} from '../../config/groupCreationStages.js'
import { ChatAvatar } from './ChatBits.jsx'
import {
  stageIdentity,
  stagePurpose,
  stagePrivacy,
  stageMembership,
  stageRoles,
  stageChat,
  stageSafety,
  stageNotifications,
  stageReview,
} from './GroupWizardStages.jsx'
import { IconCheck, IconLock, IconGlobe, IconInfo } from '../icons.jsx'

const DRAFT_KEY = 'pasihai_group_creation_draft'

function initialDraft(initialParent) {
  return {
    name: '',
    tone: 'green',
    type: 'normal',
    /* Faragha: default salama iliyoidhinishwa (private) — HAIITHIRIWI
       na parent (Stage 3 spec: independent privacy). */
    privacy: 'private',
    discoverability: 'hidden', // spec §8 safe default
    joinRule: 'approval',
    joinMethod: 'request',
    description: '',
    purpose: '',
    goals: '',
    language: 'en',
    foundingLocation: '',
    locationVisibility: 'hidden',
    rules: '',
    procedures: '',
    warnings: '',
    consequences: '',
    parentContext: initialParent || null,
    whoCanAdd: 'owner_admins',
    whoCanReply: 'all',
    whoCanReact: 'all',
    announcementSenders: 'owner_admins',
    slowModeSeconds: 0,
    memberLimit: undefined,
    stageConfig: defaultStageConfig(),
  }
}

export default function GroupWizard({
  view: viewProp = null,
  initialParent = null, // { type:'community', label, spaceId, visibility } — kutoka Jumuiya
  onCreate,
  onOpenGroup,
  onClose,
  onToast,
}) {
  const fetched = useAsyncData(() => chatService.getNewChat(), [])
  const spacesView = useAsyncData(() => spacesService.listSpaces(), [])
  const view = viewProp || fetched
  const [step, setStep] = useState(0)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [fieldErrors, setFieldErrors] = useState({})
  const [created, setCreated] = useState(null)
  const [draft, setDraft] = useState(() => initialDraft(initialParent))
  const [picked, setPicked] = useState([])
  const [dp, setDp] = useState(null) // { file, url }
  const [cover, setCover] = useState(null) // { file, url }
  const [q, setQ] = useState('')
  const [restored, setRestored] = useState(false)
  const [dirty, setDirty] = useState(false)
  const restoredRef = useRef(false)
  const requestId = useRef(
    (typeof crypto !== 'undefined' && crypto.randomUUID?.()) || `gw-${Date.now()}`,
  )

  const limit = groupMemberLimit(draft.type)
  const set = (patch) => {
    setDirty(true)
    setDraft((d) => ({ ...d, ...patch }))
  }
  const clearErr = (key) => setFieldErrors((f) => ({ ...f, [key]: undefined }))
  const stepDef = GROUP_CREATION_STAGES[step] || GROUP_CREATION_STAGES[0]

  /* Object URLs za preview — zinafutwa tunapoondoka (hakuna kuvuja memory). */
  useEffect(() => {
    return () => {
      if (dp?.url) URL.revokeObjectURL(dp.url)
      if (cover?.url) URL.revokeObjectURL(cover.url)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  /* ── Save Progress / Exit: rasimu kwenye sessionStorage ──────
     Hakuna discard kimya: kila mabadiliko huhifadhiwa; ondoka
     kidurufu kurudi pale ulipoishia. Imefutwa mara tu Group
     imefanikiwa kuundwa. */
  useEffect(() => {
    if (restoredRef.current) return
    restoredRef.current = true
    try {
      const raw = sessionStorage.getItem(DRAFT_KEY)
      if (!raw) return
      const saved = JSON.parse(raw)
      if (!saved || !saved.draft) return
      setDraft((d) => ({
        ...d,
        ...saved.draft,
        stageConfig: saved.draft.stageConfig || d.stageConfig,
        parentContext: saved.draft.parentContext ?? d.parentContext,
      }))
      if (Array.isArray(saved.picked)) setPicked(saved.picked)
      setRestored(true)
    } catch {
      /* rasimu isiyo sahihi — anza safi (si hitilafu) */
    }
  }, [])

  useEffect(() => {
    if (!dirty) return
    try {
      sessionStorage.setItem(DRAFT_KEY, JSON.stringify({ draft, picked }))
    } catch {
      /* kikopo kimejaa — Save Progress bado hufanya kazi wakati huu */
    }
  }, [dirty, draft, picked])

  const saveProgress = () => {
    try {
      sessionStorage.setItem(DRAFT_KEY, JSON.stringify({ draft, picked }))
      onToast?.('Rasimu imehifadhiwa — unaweza kuendelea baadaye')
    } catch {
      onToast?.('Rasimu haiwezi kuhifadhiwa sasa (kikopo kimejaza)')
    }
  }

  const startOver = () => {
    try {
      sessionStorage.removeItem(DRAFT_KEY)
    } catch {}
    setDraft(initialDraft(initialParent))
    setPicked([])
    setRestored(false)
    setDirty(false)
    setFieldErrors({})
    setError('')
    setStep(0)
    requestId.current = (typeof crypto !== 'undefined' && crypto.randomUUID?.()) || `gw-${Date.now()}`
  }

  const toggle = (id) => {
    setDirty(true)
    setPicked((p) => {
      if (p.includes(id)) return p.filter((x) => x !== id)
      if (p.length + 1 >= limit) return p
      return [...p, id]
    })
  }

  const pickImage = (kind) => (ev) => {
    const file = ev.target.files?.[0]
    ev.target.value = ''
    if (!file) return
    const max = kind === 'dp' ? GROUP_DP_MAX_BYTES : GROUP_COVER_MAX_BYTES
    if (!GROUP_IMAGE_TYPES.includes(normalizeMimeType(file.type))) {
      setFieldErrors((f) => ({ ...f, [kind]: 'Aina ya picha haitumiki (JPEG · PNG · WebP · GIF).' }))
      return
    }
    if (file.size > max) {
      setFieldErrors((f) => ({
        ...f,
        [kind]: `Picha ni kubwa mno — kikomo ni ${Math.round(max / 1048576)}MB.`,
      }))
      return
    }
    const url = URL.createObjectURL(file)
    setDirty(true)
    if (kind === 'dp') {
      if (dp?.url) URL.revokeObjectURL(dp.url)
      setDp({ file, url })
    } else {
      if (cover?.url) URL.revokeObjectURL(cover.url)
      setCover({ file, url })
    }
    setFieldErrors((f) => ({ ...f, [kind]: undefined }))
  }

  const clearImage = (kind) => {
    setDirty(true)
    if (kind === 'dp') {
      if (dp?.url) URL.revokeObjectURL(dp.url)
      setDp(null)
    } else {
      if (cover?.url) URL.revokeObjectURL(cover.url)
      setCover(null)
    }
  }

  /* ── Validation kwa hatua (spec §5: optional haziuzuwi) ────── */
  const stepErrors = (id) => {
    const errors = {}
    if (id === 'identity') {
      const name = draft.name.trim()
      if (!name) errors.name = 'Jina la kikundi linahitajika.'
      else if (name.length > GROUP_NAME_MAX) errors.name = `Jina lisiwe zaidi ya herufi ${GROUP_NAME_MAX}.`
    }
    if (id === 'membership' || id === 'roles' || id === 'safety' || id === 'privacy') {
      Object.assign(errors, validateCrossStage(draft))
      /* maudhui ya hatua husika na hatua hiyo pekee */
      if (id !== 'privacy') delete errors.privacy
      if (id !== 'privacy') delete errors.discoverability
      if (id !== 'privacy') delete errors.joinRule
      if (id !== 'roles') delete errors.roles
      if (id !== 'safety') delete errors.customRules
      if (id !== 'membership') delete errors.joinQuestions
    }
    if (id === 'review') {
      if (picked.length === 0) errors.members = 'Chagua angalau contact mmoja.'
      else if (picked.length + 1 > limit)
        errors.members = `Kikomo cha wanachama kwa aina hii ni ${limit} (wewe unahesabiwa).`
      Object.assign(errors, validateCrossStage(draft))
      const { ok, errors: gErr } = chatService.validateGroupDraft({ ...draft, members: picked })
      if (!ok) Object.assign(errors, gErr)
    }
    return errors
  }

  const goNext = () => {
    const errors = stepErrors(stepDef.id)
    if (Object.keys(errors).length) {
      setFieldErrors(errors)
      return
    }
    setFieldErrors({})
    setError('')
    setStep((s) => Math.min(s + 1, GROUP_CREATION_STAGES.length - 1))
  }

  const goBack = () => {
    setError('')
    setFieldErrors({})
    setStep((s) => Math.max(0, s - 1))
  }

  const submit = async () => {
    if (busy) return // kuzuia double submission
    const all = { ...stepErrors('identity'), ...stepErrors('review') }
    if (Object.keys(all).length) {
      setFieldErrors(all)
      if (all.name) setStep(0)
      else if (all.members || Object.keys(validateCrossStage(draft)).length)
        setStep(GROUP_CREATION_STAGES.findIndex((s) => s.id === 'review'))
      return
    }
    setBusy(true)
    setError('')
    try {
      const result = await onCreate({
        ...draft,
        members: picked,
        files: { dp: dp?.file || null, cover: cover?.file || null },
        creationRequestId: requestId.current,
      })
      /* Mafanikio: hatua 10 — rasimu IMEFUTWA (haipatiwi kutumika tena). */
      try {
        sessionStorage.removeItem(DRAFT_KEY)
      } catch {}
      setCreated(result || null)
      setStep(GROUP_CREATION_STAGES.length - 1)
      setBusy(false)
    } catch (err) {
      setError(
        err?.errors ? Object.values(err.errors)[0] : err?.message || 'Kikundi hakikuweza kuundwa. Jaribu tena.',
      )
      setBusy(false)
    }
  }

  if (!view) {
    return (
      <div className="psh-panelstack" aria-busy="true">
        <p className="psh-note">
          <IconInfo size={16} /> Inapakia…
        </p>
      </div>
    )
  }

  const all = [...view.savedFriends, ...view.pasihaiFriends, ...view.accounts]
  const list = q ? all.filter((c) => c.name.toLowerCase().includes(q.toLowerCase())) : all
  const atLimit = picked.length + 1 >= limit
  const nameOk = draft.name.trim().length > 0 && draft.name.trim().length <= GROUP_NAME_MAX
  const stepKey = stepDef.id

  /* ── Hatua 10: Success → Group Home (spec §1–4, §12) ───────── */
  if (stepKey === 'success') {
    const createdId = created?.id || null
    return (
      <div className="psh-swz" data-stage="group-success" data-step="10">
        <div className="psh-swz__success">
          <div className="psh-swz__confetti" aria-hidden="true">
            {[
              ['8%', '12%', 'gold'],
              ['22%', '4%', 'tomato'],
              ['38%', '14%', 'royalblue'],
              ['58%', '6%', 'mediumseagreen'],
              ['74%', '13%', 'darkorange'],
              ['90%', '7%', 'crimson'],
              ['14%', '26%', 'royalblue'],
              ['84%', '24%', 'gold'],
              ['48%', '2%', 'crimson'],
              ['66%', '22%', 'mediumseagreen'],
            ].map(([left, top, color], i) => (
              <span key={i} className="psh-swz__bit" style={{ left, top, background: color }} />
            ))}
          </div>
          <span className="psh-swz__successIc" aria-hidden="true">
            <IconCheck size={44} strokeWidth={2.6} />
          </span>
          <h3 className="psh-swz__successTitle">Group Created Successfully!</h3>
          <p className="psh-swz__successSub">Your Group is ready.</p>
          <p className="psh-swz__successSub">
            Hongera! Group yako imeundwa kwa mafanikio. Sasa unaweza kuisimamia, kuandaa
            shughuli zake na kuwaalika wanachama.
          </p>
          <div className="psh-swz__successCard">
            <ChatAvatar
              tone={draft.tone}
              name={(draft.name || 'G').slice(0, 2).toUpperCase()}
              size={54}
              src={dp?.url || null}
            />
            <span className="psh-swz__successMeta">
              <span className="psh-swz__successName">{draft.name}</span>
              <span className="psh-swz__successHandle">Wewe ni Owner wa kikundi hiki</span>
              <span className="psh-swz__badge" data-vis={draft.privacy === 'private' ? 'private' : 'public'}>
                {draft.privacy === 'private' ? <IconLock size={12} /> : <IconGlobe size={12} />}
                {draft.privacy === 'private' ? 'Private' : 'Public'}
              </span>
            </span>
          </div>
          <div className="psh-swz__successActions">
            <button
              type="button"
              className="psh-btn psh-btn--primary psh-swz__successBtn"
              aria-label="Open Group Home"
              onClick={() => {
                if (createdId) onOpenGroup?.(created)
                else onClose?.()
              }}
            >
              Open Group Home
            </button>
            <button
              type="button"
              className="psh-btn psh-swz__successBtn"
              onClick={() => onClose?.()}
            >
              Explore Groups
            </button>
          </div>
          <p className="psh-swz__hint" style={{ textAlign: 'center' }}>
            Group Chat inapatikana ndani ya Group Home ikiwa imewashwa.
          </p>
        </div>
      </div>
    )
  }

  const ctx = {
    draft,
    set,
    fieldErrors,
    setFieldErrors,
    clearErr,
    dp,
    cover,
    pickImage,
    clearImage,
    onToast,
    spacesView,
    picked,
    toggle,
    q,
    setQ,
    list,
    all,
    limit,
    atLimit,
    onEdit: (i) => {
      setFieldErrors({})
      setError('')
      setStep(i)
    },
    busy,
    onSubmit: submit,
    nameOk,
    restored,
  }

  return (
    <div className="psh-swz" data-stage="group-wizard" data-step={step + 1}>
      {/* ── Dots 1–10 ────────────────────────────────────────── */}
      <ol className="psh-swz__dots" aria-label={`Stage ${step + 1} of 10`}>
        {GROUP_CREATION_STAGES.map((s, i) => {
          const n = i + 1
          const state = n === step + 1 ? 'is-active' : n < step + 1 ? 'is-done' : ''
          return (
            <li
              key={s.id}
              className={`psh-swz__dot ${state}`}
              aria-current={n === step + 1 ? 'step' : undefined}
              title={s.title}
            >
              {n < step + 1 ? <IconCheck size={12} strokeWidth={2.6} /> : n}
            </li>
          )
        })}
      </ol>

      {restored && step === 0 ? (
        <div className="psh-gw-banner" role="status">
          <IconInfo size={14} aria-hidden="true" /> Rasimu iliyohifadhiwa imepigwa — data yako
          ipo.{' '}
          <button type="button" className="psh-swz__editBtn" onClick={startOver}>
            Anza upya
          </button>
        </div>
      ) : null}

      {error ? (
        <p className="psh-gw-banner psh-gw-banner--err" role="alert">
          {error}
        </p>
      ) : null}

      {/* ── Stage bodies (engine moja) ────────────────────────── */}
      {stepKey === 'identity' ? stageIdentity(ctx) : null}
      {stepKey === 'purpose' ? stagePurpose(ctx) : null}
      {stepKey === 'privacy' ? stagePrivacy(ctx) : null}
      {stepKey === 'membership' ? stageMembership(ctx) : null}
      {stepKey === 'roles' ? stageRoles(ctx) : null}
      {stepKey === 'chat' ? stageChat(ctx) : null}
      {stepKey === 'safety' ? stageSafety(ctx) : null}
      {stepKey === 'notifications' ? stageNotifications(ctx) : null}
      {stepKey === 'review' ? stageReview(ctx) : null}

      {/* ── Navigation ────────────────────────────────────────── */}
      <div className="psh-swz__foot">
        <div>
          {step > 0 ? (
            <button type="button" className="psh-btn" onClick={goBack} disabled={busy}>
              ← Back
            </button>
          ) : null}
        </div>
        <p className="psh-swz__hint">
          {stepKey === 'identity' && !nameOk
            ? 'Jina la kikundi linahitajika.'
            : `Stage ${step + 1} of 10 · ${stepDef.title}`}
        </p>
        <div className="psh-gw-foot__actions">
          {step < GROUP_CREATION_STAGES.length - 1 ? (
            <button type="button" className="psh-btn psh-btn--ghost" onClick={saveProgress} disabled={busy}>
              Save Progress
            </button>
          ) : null}
          {stepKey === 'review' ? (
            <button
              type="button"
              className="psh-btn psh-btn--primary"
              onClick={submit}
              disabled={busy || !nameOk}
              aria-label="Create Group"
            >
              {busy ? 'Inaunda…' : 'Create Group'}
            </button>
          ) : (
            <button
              type="button"
              className="psh-btn psh-btn--primary"
              onClick={goNext}
              disabled={busy || (stepKey === 'identity' ? !nameOk : false)}
            >
              {stepKey === 'identity' ? 'Continue →' : 'Next →'}
            </button>
          )}
        </div>
      </div>
    </div>
  )
}
