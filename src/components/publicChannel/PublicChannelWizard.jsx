// ══════════════════════════════════════════════════════════════
// PASIHAI — PUBLIC CHANNEL WIZARD (shell: Quick + Advanced 1–7)
//
//   QUICK (primary):  1 Identity → 2 Recommended Settings →
//                     3 Review & Create (Page7)
//   ADVANCED:         Pages 1–7 kamili (disclosure kutoka Quick)
//   State MOJA: publicChannelDraft (flow · step) — Quick na
//   Advanced zishiriki config yote (hakuna parallel store).
//   Stepper = hatua 7 DAIMA (quick: dot1 active · dots2–6 =
//   defaults state (click → advanced) · dot7 = review).
//
// KANUNI:
//   · Hakuna channel inayoUNDWA hapa — Page7 pekee (idempotent).
//   · Continue = validatePageN(draft) + handle available (P1).
//   · createdId → hatua 7 daima (hakuna channel ya pili).
//   · Draft inahifadhiwa kila mabadiliko (resume automatically).
// ══════════════════════════════════════════════════════════════

import { useCallback, useEffect, useRef, useState } from 'react'
import { IconCheck, IconGlobe, IconSliders } from '../icons.jsx'
import { Button } from '../ui.jsx'
import {
  PUB_STEPS,
  loadPublicChannelDraft,
  savePublicChannelDraft,
  validatePage1,
} from './publicChannelDraft.js'
import {
  validatePage2,
  validatePage3,
  validatePage4,
  validatePage5,
  validatePage6,
} from './publicOptions.js'
import PublicPage1 from './PublicPage1.jsx'
import PublicPage2 from './PublicPage2.jsx'
import PublicPage3 from './PublicPage3.jsx'
import PublicPage4 from './PublicPage4.jsx'
import PublicPage5 from './PublicPage5.jsx'
import PublicPage6 from './PublicPage6.jsx'
import QuickSummary from './QuickSummary.jsx'
import PublicPage7 from './PublicPage7.jsx'
import PublicPage8 from './PublicPage8.jsx'

const QUICK_STEPS = [
  { id: 'q-identity', label: 'Channel Identity' },
  { id: 'q-defaults', label: 'Recommended Settings' },
  { id: 'q-review', label: 'Review & Create' },
]

export default function PublicChannelWizard({ onToast, onClose, onOpenChannel }) {
  const [draft, setDraft] = useState(loadPublicChannelDraft)
  const localUrlsRef = useRef(new Set())

  useEffect(() => {
    savePublicChannelDraft(draft)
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

  const quick = draft.flow !== 'advanced'
  const created = Boolean(draft.createdId)
  const step = created ? 7 : draft.step
  const stepDef = (quick && step <= 3 ? QUICK_STEPS : PUB_STEPS)[step - 1] || {
    label: 'Channel Identity',
  }

  /* ── Continue gating kwa hatua ─────────────────────────── */
  const page1Valid = validatePage1(draft).ok
  const canContinue = (() => {
    if (step === 1) return page1Valid && draft.usernameStatus === 'available'
    if (quick) return step === 2 // review (3) ina Create yenyewe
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
    if (quick) setDraftPatch({ step: step === 1 ? 2 : 3 })
    else setDraftPatch({ step: Math.min(step + 1, PUB_STEPS.length) })
  }
  const goBack = () => {
    if (step <= 1 || created) return
    setDraftPatch({ step: step - 1 })
  }
  const goAdvanced = () => {
    /* Quick → Advanced: draft moja; Q1→Page1, Q2→Page2 */
    setDraftPatch({ flow: 'advanced', step: quick && step === 2 ? 2 : 1 })
  }
  /* Dot za defaults (2–6) kwenye quick → advanced moja kwa moja */
  const goAdvancedStep = (n) => setDraftPatch({ flow: 'advanced', step: n })

  const showIntro = step === 1
  const isQuickReview = quick && step === 3

  return (
    <div className="psh-pcw" data-step={step} data-flow={quick ? 'quick' : 'advanced'}>
      {/* ── Kichwa: badge · progress ──────────────────────── */}
      <header className="psh-pcw__head">
        <span className="psh-pcw__badge">
          <IconGlobe size={13} />
          Public Channel
        </span>
        <p className="psh-pcw__stepOf">
          {quick
            ? `Step ${step} of ${QUICK_STEPS.length} — ${stepDef.label}`
            : `Page ${step} of ${PUB_STEPS.length} — ${stepDef.label}`}
          {created ? ' (created)' : ''}
        </p>
        <ol className="psh-pcw__steps" aria-label={`Hatua ${step} kati ya ${PUB_STEPS.length}`}>
          {PUB_STEPS.map((s, i) => {
            const n = i + 1
            const defaultsState = quick && n >= 2 && n <= 6
            const state = defaultsState
              ? 'is-default'
              : step === n || (quick && n === 7 && step === 3)
                ? 'is-active'
                : step > n || (quick && n === 1 && step > 1)
                  ? 'is-done'
                  : ''
            return (
              <li
                key={s.id}
                className={`psh-pcw__stepDot ${state}`}
                aria-current={(step === n || (quick && n === 7 && step === 3)) ? 'step' : undefined}
                title={
                  defaultsState
                    ? `${n}. ${s.label} — recommended default (click to customize)`
                    : `${n}. ${s.label}`
                }
              >
                <span aria-hidden="true">
                  {defaultsState ? (
                    <IconCheck size={12} strokeWidth={2.4} />
                  ) : step > n || (quick && n === 1 && step > 1) ? (
                    <IconCheck size={12} strokeWidth={2.4} />
                  ) : (
                    n
                  )}
                </span>
                <span className="u-sr">{`${n}. ${s.label}`}</span>
                {defaultsState ? (
                  <button
                    type="button"
                    className="psh-pcw__stepHit"
                    aria-label={`Customize ${s.label} (Page ${n})`}
                    onClick={() => goAdvancedStep(n)}
                  />
                ) : null}
              </li>
            )
          })}
        </ol>

        {showIntro ? (
          <div className="psh-pcw__intro">
            {quick ? (
              <>
                <h2 className="psh-pcw__title">Create a Public Channel</h2>
                <p className="psh-pcw__sub">
                  Share updates, media and articles with a public audience. Recommended settings
                  are applied automatically — customize every option whenever you need.
                </p>
                <span className="psh-pcw__recRow">
                  <span className="psh-pcw__rec">Recommended settings applied</span>
                </span>
              </>
            ) : (
              <>
                <h2 className="psh-pcw__title">Create your public channel.</h2>
                <p className="psh-pcw__sub">
                  Establish your channel identity first — name, handle, description and category.
                  Access, publishing and safety settings come in the next pages.
                </p>
              </>
            )}
          </div>
        ) : null}
      </header>

      {/* ── Maudhui ya hatua ─────────────────────────────── */}
      {created ? (
        <PublicPage8 onOpenChannel={onOpenChannel} onToast={onToast} />
      ) : step === 1 ? (
        <PublicPage1 draft={draft} setDraft={setDraftPatch} onToast={onToast} />
      ) : quick && step === 2 ? (
        <QuickSummary draft={draft} />
      ) : quick && step === 3 ? (
        <PublicPage7 draft={draft} setDraft={setDraftPatch} onToast={onToast} />
      ) : step === 2 ? (
        <PublicPage2 draft={draft} setDraft={setDraftPatch} />
      ) : step === 3 ? (
        <PublicPage3 draft={draft} setDraft={setDraftPatch} onToast={onToast} />
      ) : step === 4 ? (
        <PublicPage4 draft={draft} setDraft={setDraftPatch} />
      ) : step === 5 ? (
        <PublicPage5 draft={draft} setDraft={setDraftPatch} />
      ) : step === 6 ? (
        <PublicPage6 draft={draft} setDraft={setDraftPatch} />
      ) : (
        <PublicPage7 draft={draft} setDraft={setDraftPatch} onToast={onToast} />
      )}

      {/* ── Miguu ─────────────────────────────────────────── */}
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
            {isQuickReview || step === 7 ? (
              <span className="psh-pcw__footNote">Review · Create runs once</span>
            ) : step >= 1 && step <= 6 ? (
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
