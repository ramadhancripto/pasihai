// ══════════════════════════════════════════════════════════════
// PASIHAI — PRIVATE CHANNEL WIZARD (shell: Quick + Advanced 1–8)
//
//   QUICK (primary):  1 Identity → 2 Privacy & Basic → 3 Review
//                     (Page7Review) → 8 Created (Page8)
//   ADVANCED:         1–8 kamili (Pages2–6 config + Page7 + Page8)
//   State MOJA: privateChannelDraft (flow · step) — Quick na
//   Advanced zishiriki config yote (hakuna parallel store).
//
// KANUNI:
//   · Hakuna channel inayoUNDWA hapa — Page7 pekee.
//   · Continue = validatePageN(draft) + username available (P1).
//   · createdId → hatua8 daima (hakuna channel ya pili kwa bahati).
//   · Uploads (File + blob URL) zinapita step nav; revoke unmount.
// ══════════════════════════════════════════════════════════════

import { useCallback, useEffect, useRef, useState } from 'react'
import { IconCheck, IconLock, IconSliders } from '../icons.jsx'
import { Button } from '../ui.jsx'
import {
  PC_STEPS,
  loadPrivateChannelDraft,
  savePrivateChannelDraft,
  validatePage1,
} from './privateChannelDraft.js'
import {
  applyQuickDefaults,
  validatePage2,
  validatePage3,
  validatePage4,
  validatePage5,
  validatePage6,
} from './pcOptions.js'
import Page1Identity from './Page1Identity.jsx'
import Page2Privacy from './Page2Privacy.jsx'
import Page3Membership from './Page3Membership.jsx'
import Page4Team from './Page4Team.jsx'
import Page5Publishing from './Page5Publishing.jsx'
import Page6Engagement from './Page6Engagement.jsx'
import Page7Review from './Page7Review.jsx'
import Page8Created from './Page8Created.jsx'
import QuickBasic from './QuickBasic.jsx'

const QUICK_STEPS = [
  { id: 'q-identity', label: 'Channel Identity' },
  { id: 'q-basic', label: 'Privacy & Basic Settings' },
  { id: 'q-review', label: 'Review & Create' },
]

function initDraft() {
  let d = loadPrivateChannelDraft()
  if (d.flow === 'quick' && !d.quickDefaultsApplied) {
    d = applyQuickDefaults(d)
    savePrivateChannelDraft(d)
  }
  return d
}

export default function PrivateChannelWizard({ onToast, onClose, onOpenChannel }) {
  const [draft, setDraft] = useState(initDraft)
  const [uploads, setUploads] = useState({})
  const localUrlsRef = useRef(new Set())

  useEffect(() => {
    savePrivateChannelDraft(draft)
  }, [draft])

  useEffect(() => {
    const registry = localUrlsRef.current
    return () => {
      for (const url of registry) URL.revokeObjectURL(url)
      registry.clear()
    }
  }, [])

  const setDraftPatch = useCallback((patch) => {
    setDraft((d) => ({ ...d, ...patch }))
  }, [])

  const registerLocal = useCallback((url) => {
    if (url) localUrlsRef.current.add(url)
  }, [])

  const revokeLocal = useCallback((url) => {
    if (!url) return
    URL.revokeObjectURL(url)
    localUrlsRef.current.delete(url)
  }, [])

  const quick = draft.flow !== 'advanced'
  const created = Boolean(draft.createdId)
  const step = created ? 8 : draft.step
  const stepDefs = quick && step <= 3 ? QUICK_STEPS : PC_STEPS
  const stepIndex = quick && step <= 3 ? step : step
  const stepDef = (quick && step <= 3 ? QUICK_STEPS : PC_STEPS)[
    (quick && step <= 3 ? step : step) - 1
  ] || { label: 'Channel Identity' }

  /* ── Continue gating kwa hatua ─────────────────────────── */
  const descRequired = !quick
  const uploadsInFlight = Boolean(uploads.profile?.uploading || uploads.cover?.uploading)
  const page1Valid = validatePage1(draft, { descRequired }).ok
  const canContinue = (() => {
    if (step === 1) return page1Valid && draft.usernameStatus === 'available' && !uploadsInFlight
    if (quick) return step === 2 // review ina Create yenyewe
    switch (step) {
      case 2:
        return validatePage2(draft).ok
      case 3:
        return validatePage3(draft).ok
      case 4:
        return validatePage4(draft).ok
      case 5:
        return validatePage5(draft).ok
      case 6:
        return validatePage6(draft).ok
      default:
        return false
    }
  })()

  const goNext = () => {
    if (!canContinue) return
    setDraftPatch({ step: Math.min(step + 1, PC_STEPS.length) })
  }
  const goBack = () => {
    if (step <= 1 || created) return
    setDraftPatch({ step: step - 1 })
  }
  const goAdvanced = () => {
    // Quick → Advanced: draft moja; Q1→Page1, Q2→Page2 (haraka sahihi)
    setDraftPatch({ flow: 'advanced', step: step === 2 ? 2 : 1 })
  }

  const showIntro = step === 1
  const showQuickIntro = quick && step === 2

  return (
    <div className="psh-pcw" data-step={step} data-flow={quick ? 'quick' : 'advanced'}>
      {/* ── Kichwa: badge · progress ──────────────────────── */}
      <header className="psh-pcw__head">
        <span className="psh-pcw__badge">
          <IconLock size={13} />
          Private Channel
        </span>
        <p className="psh-pcw__stepOf">
          {quick && step <= 3
            ? `Step ${step} of ${QUICK_STEPS.length} — ${stepDef.label}`
            : `Page ${step} of ${PC_STEPS.length} — ${stepDef.label}`}
          {created ? ' (created)' : ''}
        </p>
        <ol
          className="psh-pcw__steps"
          aria-label={
            quick && step <= 3
              ? `Hatua ${step} kati ya ${QUICK_STEPS.length}`
              : `Hatua ${step} kati ya ${PC_STEPS.length}`
          }
        >
          {(quick && step <= 3 ? QUICK_STEPS : PC_STEPS).map((s, i) => {
            const n = i + 1
            const total = quick && step <= 3 ? QUICK_STEPS.length : PC_STEPS.length
            const at = quick && step <= 3 ? step : step
            const state = at === n ? 'is-active' : at > n || created ? 'is-done' : ''
            return (
              <li
                key={s.id}
                className={`psh-pcw__stepDot ${state}`}
                aria-current={at === n ? 'step' : undefined}
                title={`${n}. ${s.label}`}
              >
                <span aria-hidden="true">
                  {at > n || (created && n < 8) ? <IconCheck size={12} strokeWidth={2.4} /> : n}
                </span>
                <span className="u-sr">{`${n}. ${s.label}`}</span>
              </li>
            )
          })}
        </ol>

        {showIntro ? (
          <div className="psh-pcw__intro">
            {quick ? (
              <>
                <h2 className="psh-pcw__title">Create a Private Channel</h2>
                <p className="psh-pcw__sub">
                  Create your private community in a few simple steps. Recommended settings are
                  applied automatically, and you can customize more options whenever you need.
                </p>
                <span className="psh-pcw__recRow">
                  <span className="psh-pcw__rec">Recommended settings applied</span>
                </span>
              </>
            ) : (
              <>
                <h2 className="psh-pcw__title">Create your private community.</h2>
                <p className="psh-pcw__sub">
                  Establish your channel identity first — name, handle, description and look.
                  Privacy and membership settings come in the next steps.
                </p>
              </>
            )}
          </div>
        ) : null}
        {showQuickIntro ? (
          <p className="u-sr">
            Quick setup step two — review the recommended privacy and basic settings.
          </p>
        ) : null}
      </header>

      {/* ── Maudhui ya hatua ───────────────────────────────── */}
      {created ? (
        <Page8Created
          draft={draft}
          setDraft={setDraftPatch}
          onOpenChannel={onOpenChannel}
          onToast={onToast}
        />
      ) : step === 1 ? (
        <Page1Identity
          draft={draft}
          setDraft={setDraftPatch}
          uploads={uploads}
          setUploads={setUploads}
          registerLocal={registerLocal}
          revokeLocal={revokeLocal}
          onToast={onToast}
          descRequired={descRequired}
        />
      ) : quick && step === 2 ? (
        <QuickBasic draft={draft} setDraft={setDraftPatch} />
      ) : quick && step === 3 ? (
        <Page7Review draft={draft} setDraft={setDraftPatch} onToast={onToast} />
      ) : step === 2 ? (
        <Page2Privacy draft={draft} setDraft={setDraftPatch} />
      ) : step === 3 ? (
        <Page3Membership draft={draft} setDraft={setDraftPatch} />
      ) : step === 4 ? (
        <Page4Team draft={draft} setDraft={setDraftPatch} />
      ) : step === 5 ? (
        <Page5Publishing draft={draft} setDraft={setDraftPatch} />
      ) : step === 6 ? (
        <Page6Engagement draft={draft} setDraft={setDraftPatch} />
      ) : (
        <Page7Review draft={draft} setDraft={setDraftPatch} onToast={onToast} />
      )}

      {/* ── Miguu (hatua8 = Page8 ina aktions zake) ───────── */}
      {!created ? (
        <div className="psh-pcw__foot">
          {step === 1 ? (
            <Button variant="ghost" size="sm" onClick={() => onClose?.()}>
              Cancel
            </Button>
          ) : (
            <Button variant="ghost" size="sm" onClick={goBack}>
              Back
            </Button>
          )}
          <div className="psh-pcw__footRight">
            {quick && step <= 2 ? (
              <Button variant="ghost" size="sm" onClick={goAdvanced} icon={<IconSliders size={14} />}>
                Advanced settings
              </Button>
            ) : null}
            {step === 7 || (quick && step === 3) ? (
              <span className="psh-pcw__footNote">Review · Create runs once</span>
            ) : step === 1 ? (
              <Button size="sm" variant="primary" onClick={goNext} disabled={!canContinue}>
                Continue
              </Button>
            ) : quick && step === 2 ? (
              <Button size="sm" variant="primary" onClick={goNext}>
                Continue
              </Button>
            ) : !quick && step >= 2 && step <= 6 ? (
              <Button size="sm" variant="primary" onClick={goNext} disabled={!canContinue}>
                Continue
              </Button>
            ) : null}
          </div>
        </div>
      ) : null}
    </div>
  )
}
