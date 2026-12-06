// ══════════════════════════════════════════════════════════════
// PASIHAI — UNIVERSAL GROUP CREATION: body za hatua 1–9
//
// Vizazi vya stage kutoka GroupWizard (engine MOJA). Kila kazi huchukua
// `ctx` (draft/set/fieldErrors/upload/picker/nz.) — hakuna hooks mpya,
// hakuna engine mpya. Data yote inahifadhiwa kwenye draft ILEILE ya
// GroupWizard → chatService.createGroup (model moja ya settings).
// ══════════════════════════════════════════════════════════════

import {
  GROUP_NAME_MAX,
  GROUP_DESCRIPTION_MAX,
  GROUP_TEXT_MAX,
  GROUP_RULES_MAX,
  GROUP_TYPES,
  GROUP_TYPE_LABELS,
  GROUP_TYPE_HINTS,
  GROUP_LANGUAGES,
  GROUP_LANGUAGE_LABELS,
  GROUP_LOCATION_VISIBILITY,
  GROUP_LOCATION_VISIBILITY_LABELS,
  GROUP_WHO_CAN_ADD,
  GROUP_WHO_CAN_ADD_LABELS,
  GROUP_SLOW_MODE,
  GROUP_SLOW_MODE_LABELS,
  GROUP_ANNOUNCEMENT_SENDERS,
  GROUP_ANNOUNCEMENT_SENDERS_LABELS,
  groupMemberLimit,
} from '../../config/groupLimits.js'
import {
  GROUP_DISCOVERABILITY,
  GROUP_DISCOVERABILITY_LABELS,
  GROUP_DISCOVERABILITY_DESC,
  GROUP_JOIN_RULES,
  GROUP_JOIN_RULE_LABELS,
  GROUP_JOIN_RULE_DESC,
  JOIN_RULE_TO_METHOD,
  APPROVAL_AUTHORITIES,
  APPROVAL_AUTHORITY_LABELS,
  ADMIN_PERMISSION_ROWS,
  ROLE_CONFIG_MODES,
  ROLE_CONFIG_MODE_LABELS,
  CHAT_SEND_OPTIONS,
  CHAT_SEND_LABELS,
  CHAT_SEND_TO_REPLY,
  CHAT_MEDIA_OPTIONS,
  CHAT_MEDIA_LABELS,
  CHAT_EDIT_OPTIONS,
  CHAT_EDIT_LABELS,
  CHAT_HISTORY_OPTIONS,
  CHAT_HISTORY_LABELS,
  CHAT_NOTIF_OPTIONS,
  CHAT_NOTIF_LABELS,
  CHAT_CONFIG_MODES,
  CHAT_CONFIG_MODE_LABELS,
  SAFETY_AUTHORITIES,
  SAFETY_AUTHORITY_LABELS,
  SAFETY_ACTIONS,
  NEW_MEMBER_RESTRICTIONS,
  NEW_MEMBER_RESTRICTION_LABELS,
  RULES_MODES,
  RULES_MODE_LABELS,
  REVIEW_MODES,
  REVIEW_MODE_LABELS,
  NOTIF_NEW_MESSAGE_OPTIONS,
  NOTIF_NEW_MESSAGE_LABELS,
  NOTIF_NEW_MEMBER_OPTIONS,
  NOTIF_NEW_MEMBER_LABELS,
  NOTIF_DELIVERY_OPTIONS,
  NOTIF_DELIVERY_LABELS,
  NOTIF_CONFIG_MODES,
  NOTIF_CONFIG_MODE_LABELS,
  accessSummary,
} from '../../config/groupCreationStages.js'
import { GROUP_PRIVACY_LABELS } from '../../config/groupLimits.js'
import { ChatAvatar } from './ChatBits.jsx'
import { GROUP_TONES, PersonRow } from './ChatPanels.jsx'
import { Chip } from '../ui.jsx'
import {
  IconSearchSmall,
  IconInfo,
  IconClose,
  IconPhoto,
  IconCheck,
  IconGlobe,
  IconLock,
  IconPeople,
  IconShield,
} from '../icons.jsx'

const TYPE_EN = { normal: 'Normal', announcement: 'Announcement', managed: 'Managed' }
const LANG_EN = { sw: 'Kiswahili', en: 'English', fr: 'French', ar: 'Arabic', other: 'Other' }
const TEXT_LIMITS = {
  description: GROUP_DESCRIPTION_MAX,
  purpose: GROUP_TEXT_MAX,
  goals: GROUP_TEXT_MAX,
  procedures: GROUP_TEXT_MAX,
  rules: GROUP_RULES_MAX,
  warnings: GROUP_TEXT_MAX,
  consequences: GROUP_TEXT_MAX,
}

/* ── Vizazi vya pamoja (vilivyotoka kwenye GroupWizard) ──────── */
export function Field({ id, label, hint, error, required, children }) {
  return (
    <label className={`psh-gw-field ${error ? 'is-err' : ''}`} htmlFor={id}>
      <span className="psh-gw-field__label">
        {label}
        {required ? <span className="psh-gw-field__req"> *</span> : <span className="psh-gw-field__opt"> (hiari)</span>}
      </span>
      {hint ? <span className="psh-gw-field__hint">{hint}</span> : null}
      {children}
      {error ? (
        <span className="psh-gw-field__err" role="alert">
          {error}
        </span>
      ) : null}
    </label>
  )
}

export function OptionRow({ label, hint, options, value, onChange, name }) {
  return (
    <div className="psh-gw-field" role="radiogroup" aria-label={label}>
      <span className="psh-gw-field__label">{label}</span>
      {hint ? <span className="psh-gw-field__hint">{hint}</span> : null}
      <div className="psh-gw-opts">
        {options.map((o) => (
          <button
            key={o.id}
            type="button"
            role="radio"
            aria-checked={value === o.id}
            className={`psh-gw-opt ${value === o.id ? 'is-on' : ''}`}
            onClick={() => onChange(o.id)}
            data-name={name}
          >
            <span className="psh-gw-opt__label">{o.label}</span>
            {o.hint ? <span className="psh-gw-opt__hint">{o.hint}</span> : null}
          </button>
        ))}
      </div>
    </div>
  )
}

export function SwitchRow({ label, hint, checked, onChange }) {
  return (
    <div className="psh-swz__switchRow">
      <span className="psh-swz__switchText">
        <span className="psh-swz__switchLabel">{label}</span>
        {hint ? <span className="psh-swz__switchHint">{hint}</span> : null}
      </span>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={label}
        className={`psh-swz__switch ${checked ? 'is-on' : ''}`}
        onClick={() => onChange(!checked)}
      >
        <span className="psh-swz__switchKnob" aria-hidden="true" />
      </button>
    </div>
  )
}

function Head({ title, sub }) {
  return (
    <div className="psh-swz__headText">
      <h3 className="psh-swz__title">{title}</h3>
      <p className="psh-swz__sub">{sub}</p>
    </div>
  )
}

/* Bendi ya maelekezo ya "optional later" (spec §4 helper text) */
function SkipHint({ text = 'Optional details can be added or updated later in Group Settings.' }) {
  return (
    <p className="psh-swz__hint" data-testid="skip-hint">
      <IconInfo size={13} aria-hidden="true" /> {text}
    </p>
  )
}

const sc = (draft) => draft.stageConfig || {}
const setSc = (draft, patch) => ({
  ...draft,
  stageConfig: {
    ...(draft.stageConfig || {}),
    ...patch,
  },
})

/* ══════════════════════════════════════════════════════════════
   STAGE 1 — GROUP IDENTITY (spec §2–4)
   ══════════════════════════════════════════════════════════════ */
export function stageIdentity(x) {
  const { draft, set, fieldErrors, dp, cover, pickImage, clearImage, onToast } = x
  const nameOk = draft.name.trim().length > 0 && draft.name.trim().length <= GROUP_NAME_MAX
  return (
    <div className="psh-swz__pane" data-stage-body="identity">
      <Head title="Create a Group" sub="Set up your Group identity. Stage 1 of 10 · Group Identity" />

      {draft.parentContext ? (
        <div className="psh-swz__block">
          <Chip tone="soft">
            <IconPeople size={13} aria-hidden="true" /> {draft.parentContext.label} ·{' '}
            {draft.parentContext.visibility}
          </Chip>
        </div>
      ) : null}

      <div className="psh-gw-ident">
        <div className="psh-gw-ident__form">
          <label className="psh-swz__field">
            <span className="psh-swz__label">
              Group Name<sup aria-hidden="true">*</sup>
            </span>
            <input
              className="psh-swz__input"
              id="gw-name"
              value={draft.name}
              onChange={(e) => {
                set({ name: e.target.value })
                if (fieldErrors.name) x.clearErr('name')
              }}
              maxLength={GROUP_NAME_MAX + 20}
              placeholder="Enter your Group name"
              autoComplete="off"
              aria-label="Group Name"
            />
            <span className="psh-swz__counter">
              {draft.name.trim().length}/{GROUP_NAME_MAX}
            </span>
          </label>
          {fieldErrors.name ? (
            <span className="psh-gw-field__err" role="alert">
              {fieldErrors.name}
            </span>
          ) : null}

          <label className="psh-swz__field">
            <span className="psh-swz__label">Group Description</span>
            <textarea
              className="psh-swz__input psh-swz__area"
              rows={3}
              value={draft.description}
              onChange={(e) => set({ description: e.target.value })}
              maxLength={TEXT_LIMITS.description}
              placeholder="What is this Group about?"
              aria-label="Group Description"
            />
            <span className="psh-swz__counter">
              {draft.description.length}/{GROUP_DESCRIPTION_MAX}
            </span>
          </label>

          {/* Logo (hiari) */}
          <div className="psh-swz__field">
            <span className="psh-swz__label">Group Logo (hiari)</span>
            <div className="psh-swz__chips">
              <label className="psh-swz__coverBtn psh-gw-upload">
                <input
                  type="file"
                  accept={'.jpg,.jpeg,.png,.webp,.gif'}
                  className="u-sr"
                  onChange={pickImage('dp')}
                  aria-label="Pakia DP ya kikundi"
                />
                <IconPhoto size={15} aria-hidden="true" /> {dp ? 'Badilisha logo' : 'Pakia logo'}
              </label>
              {dp ? (
                <button
                  type="button"
                  className="psh-swz__chip"
                  onClick={() => clearImage('dp')}
                  aria-label="Ondoa DP ya kikundi"
                >
                  <IconClose size={13} aria-hidden="true" /> Ondoa
                </button>
              ) : null}
            </div>
            {fieldErrors.dp ? (
              <span className="psh-gw-field__err" role="alert">
                {fieldErrors.dp}
              </span>
            ) : null}
          </div>

          {/* Cover (hiari) */}
          <div className="psh-swz__field">
            <span className="psh-swz__label">Group Cover (hiari)</span>
            <div className="psh-swz__chips">
              <label className="psh-swz__coverBtn psh-gw-upload">
                <input
                  type="file"
                  accept={'.jpg,.jpeg,.png,.webp,.gif'}
                  className="u-sr"
                  onChange={pickImage('cover')}
                  aria-label="Pakia cover ya kikundi"
                />
                <IconPhoto size={15} aria-hidden="true" /> {cover ? 'Badilisha cover' : 'Pakia cover'}
              </label>
              {cover ? (
                <button
                  type="button"
                  className="psh-swz__chip"
                  onClick={() => clearImage('cover')}
                  aria-label="Ondoa cover ya kikundi"
                >
                  <IconClose size={13} aria-hidden="true" /> Ondoa cover
                </button>
              ) : null}
            </div>
            {fieldErrors.cover ? (
              <span className="psh-gw-field__err" role="alert">
                {fieldErrors.cover}
              </span>
            ) : null}
          </div>

          <div className="psh-swz__field">
            <span className="psh-swz__label">Cover tone (bila picha)</span>
            <div className="psh-swz__chips">
              {GROUP_TONES.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  className={`psh-swz__chip psh-swz__chip--${t.id} ${draft.tone === t.id ? 'is-active' : ''}`}
                  aria-pressed={draft.tone === t.id}
                  aria-label={`Mandhari ya kikundi: ${t.label}`}
                  onClick={() => set({ tone: t.id })}
                >
                  {t.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* LIVE PREVIEW — thamani halisi zilizoingizwa (si sample) */}
        <div className="psh-gw-ident__preview" aria-label="Onyesho la utambulisho">
          <span className="psh-gw-ident__previewLabel">Preview</span>
          <div className="psh-swz__reviewCover" data-tone={draft.tone} aria-hidden="true">
            {cover?.url ? (
              <img className="psh-gw-coverimg" src={cover.url} alt="" />
            ) : (
              <IconPeople size={30} />
            )}
          </div>
          <div className="psh-swz__reviewId">
            <ChatAvatar
              tone={draft.tone}
              name={(draft.name || 'G').slice(0, 2).toUpperCase()}
              size={50}
              src={dp?.url || null}
            />
            <span className="psh-swz__reviewMeta">
              <span className="psh-swz__reviewName">{draft.name.trim() || 'Jina la kikundi'}</span>
              <span
                className="psh-swz__badge"
                data-vis={draft.privacy === 'private' ? 'private' : 'public'}
              >
                {draft.privacy === 'private' ? <IconLock size={12} /> : <IconGlobe size={12} />}
                {draft.privacy === 'private' ? 'Private' : 'Public'}
              </span>
            </span>
          </div>
          {draft.description.trim() ? (
            <p className="psh-gw-ident__previewDesc">{draft.description}</p>
          ) : null}
        </div>
      </div>

      <SkipHint />
      {nameOk ? null : (
        <p className="psh-swz__hint">Jina la kikundi linahitajika ili kuendelea.</p>
      )}
      {onToast ? null : null}
    </div>
  )
}

/* ══════════════════════════════════════════════════════════════
   STAGE 2 — PURPOSE & CATEGORY
   ══════════════════════════════════════════════════════════════ */
export function stagePurpose(x) {
  const { draft, set, spacesView } = x
  return (
    <div className="psh-swz__pane" data-stage-body="purpose">
      <Head
        title="Purpose & Category"
        sub="What is this Group for? Stage 2 of 10 · Purpose & Category"
      />

      <label className="psh-swz__field">
        <span className="psh-swz__label">
          Group Category<sup aria-hidden="true">*</sup>
        </span>
        <span className="psh-swz__selectWrap">
          <select
            className="psh-swz__input psh-swz__select"
            value={draft.type}
            onChange={(e) => set({ type: e.target.value })}
            aria-label="Group Category"
          >
            {GROUP_TYPES.map((t) => (
              <option key={t} value={t}>
                {TYPE_EN[t] || GROUP_TYPE_LABELS[t]}
              </option>
            ))}
          </select>
          <span aria-hidden="true">▾</span>
        </span>
        <span className="psh-swz__hintText">{GROUP_TYPE_HINTS[draft.type]}</span>
      </label>

      <label className="psh-swz__field">
        <span className="psh-swz__label">Purpose (hiari)</span>
        <textarea
          className="psh-swz__input psh-swz__area"
          rows={3}
          value={draft.purpose}
          onChange={(e) => set({ purpose: e.target.value })}
          maxLength={TEXT_LIMITS.purpose}
          placeholder="Kwa nini kikundi hiki kinaundwa?"
          aria-label="Purpose"
        />
      </label>

      <label className="psh-swz__field">
        <span className="psh-swz__label">Goals (hiari)</span>
        <textarea
          className="psh-swz__input psh-swz__area"
          rows={2}
          value={draft.goals}
          onChange={(e) => set({ goals: e.target.value })}
          maxLength={TEXT_LIMITS.goals}
          placeholder="Malengo makuu…"
          aria-label="Goals"
        />
      </label>

      <label className="psh-swz__field psh-swz__field--inline">
        <span className="psh-swz__label">Group language</span>
        <span className="psh-swz__selectWrap">
          <select
            className="psh-swz__input psh-swz__select"
            value={draft.language}
            onChange={(e) => set({ language: e.target.value })}
            aria-label="Group language"
          >
            {GROUP_LANGUAGES.map((l) => (
              <option key={l} value={l}>
                {LANG_EN[l] || GROUP_LANGUAGE_LABELS[l]}
              </option>
            ))}
          </select>
          <span aria-hidden="true">▾</span>
        </span>
      </label>

      {/* Parent Community (existing feature — kutoka standalone au kudhibitiwa) */}
      <label className="psh-swz__field">
        <span className="psh-swz__label">Parent Community (optional)</span>
        <span className="psh-swz__selectWrap">
          <select
            className="psh-swz__input psh-swz__select"
            value={draft.parentContext?.spaceId || ''}
            onChange={(e) => {
              const id = e.target.value
              if (!id) {
                set({ parentContext: null })
                return
              }
              const row = (spacesView?.places || []).find((c) => c.id === id)
              if (!row) return
              set({
                parentContext: {
                  type: 'community',
                  label: row.name,
                  spaceId: row.id,
                  visibility: row.visibility,
                },
              })
            }}
            aria-label="Parent Community"
          >
            <option value="">Hakuna (kikundi huru)</option>
            {(spacesView?.places || []).map((c) => (
              <option key={c.id} value={c.id}>
                {c.name} — {c.visibility}
              </option>
            ))}
          </select>
          <span aria-hidden="true">▾</span>
        </span>
        {draft.parentContext ? (
          <span className="psh-swz__hint">
            Parent: {draft.parentContext.label} · ufikivu {draft.parentContext.visibility} —
            context hii inahifadhiwa katika hatua zote; faragha ya kikundi bado huchaguliwa
            huru (Stage 3).
          </span>
        ) : null}
      </label>

      <details className="psh-gw-adv">
        <summary>Advanced · mahali na taratibu (hiari)</summary>
        <Field id="gw-loc" label="Mahali ilipoundwa">
          <input
            id="gw-loc"
            className="psh-gw-input"
            value={draft.foundingLocation}
            onChange={(e) => set({ foundingLocation: e.target.value })}
            maxLength={120}
            placeholder="Mfano: Dar es Salaam"
          />
        </Field>
        <OptionRow
          label="Uonekano wa mahali"
          value={draft.locationVisibility}
          onChange={(locationVisibility) => set({ locationVisibility })}
          name="locationVisibility"
          options={GROUP_LOCATION_VISIBILITY.map((v) => ({
            id: v,
            label: GROUP_LOCATION_VISIBILITY_LABELS[v],
          }))}
        />
        <Field id="gw-proc" label="Taratibu za kila siku">
          <textarea
            id="gw-proc"
            className="psh-gw-input"
            rows={3}
            value={draft.procedures}
            onChange={(e) => set({ procedures: e.target.value })}
            maxLength={TEXT_LIMITS.procedures}
          />
        </Field>
        <Field id="gw-warn" label="Maonyo">
          <textarea
            id="gw-warn"
            className="psh-gw-input"
            rows={2}
            value={draft.warnings}
            onChange={(e) => set({ warnings: e.target.value })}
            maxLength={TEXT_LIMITS.warnings}
          />
        </Field>
        <Field id="gw-cons" label="Matokeo ya ukiukaji">
          <textarea
            id="gw-cons"
            className="psh-gw-input"
            rows={2}
            value={draft.consequences}
            onChange={(e) => set({ consequences: e.target.value })}
            maxLength={TEXT_LIMITS.consequences}
          />
        </Field>
      </details>

      <SkipHint />
    </div>
  )
}

/* ══════════════════════════════════════════════════════════════
   STAGE 3 — PRIVACY & ACCESS (spec §3–6, §12 Access Summary)
   ══════════════════════════════════════════════════════════════ */
export function stagePrivacy(x) {
  const { draft, set, fieldErrors, clearErr } = x
  const summary = accessSummary({
    privacy: draft.privacy,
    discoverability: draft.discoverability,
    joinRule: draft.joinRule,
  })
  return (
    <div className="psh-swz__pane" data-stage-body="privacy">
      <Head title="Privacy & Access" sub="Stage 3 of 10 · Privacy & Access" />

      <p className="psh-swz__label psh-swz__label--plain">Who can access your Group?</p>
      <div role="radiogroup" aria-label="Group Privacy">
        {[
          {
            id: 'public',
            title: 'Public Group',
            desc: 'People can find and view the Group according to its visibility settings. Anyone may join according to the joining rules.',
            Icon: IconGlobe,
          },
          {
            id: 'private',
            title: 'Private Group',
            desc: "Access is restricted to approved members and people invited under the Group's access rules.",
            Icon: IconLock,
          },
        ].map((v) => {
          const on = draft.privacy === v.id
          const Icon = v.Icon
          return (
            <button
              key={v.id}
              type="button"
              role="radio"
              aria-checked={on}
              aria-label={v.title}
              className={`psh-swz__visRow ${on ? 'is-on' : ''}`}
              onClick={() => {
                set({ privacy: v.id })
                clearErr('privacy')
              }}
            >
              <span className="psh-swz__visIc" aria-hidden="true">
                <Icon size={18} />
              </span>
              <span className="psh-swz__visText">
                <span className="psh-swz__visTitle">{v.title}</span>
                <span className="psh-swz__visDesc">{v.desc}</span>
              </span>
              <span className={`psh-swz__visRadio ${on ? 'is-on' : ''}`} aria-hidden="true" />
            </button>
          )
        })}
      </div>
      {fieldErrors.privacy ? (
        <span className="psh-gw-field__err" role="alert">
          {fieldErrors.privacy}
        </span>
      ) : null}
      {draft.parentContext ? (
        <p className="psh-swz__hint">
          Parent {draft.parentContext.label} ({draft.parentContext.visibility}) — faragha ya
          kikundi hii HAIITHIRIWI na ya parent; chagua kile kinachofaa kikundi hiki.
        </p>
      ) : null}

      <p className="psh-swz__label psh-swz__label--plain">How can people find your Group?</p>
      <div role="radiogroup" aria-label="Discoverability">
        {GROUP_DISCOVERABILITY.map((d) => {
          const on = draft.discoverability === d
          const Icon = d === 'discoverable' ? IconSearchSmall : IconShield
          return (
            <button
              key={d}
              type="button"
              role="radio"
              aria-checked={on}
              aria-label={GROUP_DISCOVERABILITY_LABELS[d]}
              className={`psh-swz__visRow ${on ? 'is-on' : ''}`}
              onClick={() => {
                set({ discoverability: d })
                clearErr('discoverability')
              }}
            >
              <span className="psh-swz__visIc" aria-hidden="true">
                <Icon size={18} />
              </span>
              <span className="psh-swz__visText">
                <span className="psh-swz__visTitle">{GROUP_DISCOVERABILITY_LABELS[d]}</span>
                <span className="psh-swz__visDesc">{GROUP_DISCOVERABILITY_DESC[d]}</span>
              </span>
              <span className={`psh-swz__visRadio ${on ? 'is-on' : ''}`} aria-hidden="true" />
            </button>
          )
        })}
      </div>

      <p className="psh-swz__label psh-swz__label--plain">Who can join your Group?</p>
      <div role="radiogroup" aria-label="Joining Rules">
        {GROUP_JOIN_RULES.map((r) => {
          const on = draft.joinRule === r
          return (
            <button
              key={r}
              type="button"
              role="radio"
              aria-checked={on}
              aria-label={GROUP_JOIN_RULE_LABELS[r]}
              className={`psh-swz__visRow ${on ? 'is-on' : ''}`}
              onClick={() => {
                set({ joinRule: r, joinMethod: JOIN_RULE_TO_METHOD[r] })
                clearErr('joinRule')
              }}
            >
              <span className="psh-swz__visIc" aria-hidden="true">
                <IconPeople size={18} />
              </span>
              <span className="psh-swz__visText">
                <span className="psh-swz__visTitle">{GROUP_JOIN_RULE_LABELS[r]}</span>
                <span className="psh-swz__visDesc">{GROUP_JOIN_RULE_DESC[r]}</span>
              </span>
              <span className={`psh-swz__visRadio ${on ? 'is-on' : ''}`} aria-hidden="true" />
            </button>
          )
        })}
      </div>
      {fieldErrors.joinRule ? (
        <span className="psh-gw-field__err" role="alert">
          {fieldErrors.joinRule}
        </span>
      ) : null}

      {/* ACCESS SUMMARY (spec §12) — tabia halisi, sio enums tupu */}
      <div className="psh-gw-summary" aria-label="Access Summary" data-testid="access-summary">
        <p className="psh-swz__blockTitle">
          <IconShield size={15} aria-hidden="true" /> Access Summary
        </p>
        <ul className="psh-gw-summary__list">
          <li>
            <strong>Privacy:</strong> {summary.privacy}
          </li>
          <li>
            <strong>Discoverability:</strong> {summary.discoverability}
          </li>
          <li>
            <strong>Joining:</strong> {summary.joining}
          </li>
          {summary.lines.map((l, i) => (
            <li key={i} className="psh-gw-summary__line">
              {l}
            </li>
          ))}
        </ul>
      </div>

      <SkipHint text="You can review and update supported access settings later in Group Settings." />
    </div>
  )
}

/* ══════════════════════════════════════════════════════════════
   STAGE 4 — MEMBERSHIP SETTINGS
   ══════════════════════════════════════════════════════════════ */
export function stageMembership(x) {
  const { draft, set, fieldErrors, clearErr } = x
  const membership = sc(draft).membership || {}
  const limit = groupMemberLimit(draft.type)
  const setMembership = (patch) => {
    const out = setSc(draft, { membership: { ...(membership || {}), ...patch } })
    /* memberLimit ni safu halisi ya settings (033) — sync moja kwa moja */
    if (patch.memberLimit !== undefined) out.memberLimit = patch.memberLimit
    set(out)
  }
  const questions = membership.joinQuestions || []
  return (
    <div className="psh-swz__pane" data-stage-body="membership">
      <Head title="Membership Settings" sub="Stage 4 of 10 · Membership Settings" />

      <OptionRow
        label="Membership approval authority"
        hint="Nani anapitia maombi ya kujiunga (Request to Join)."
        value={membership.approvalAuthority || 'owner_admins'}
        onChange={(approvalAuthority) => setMembership({ approvalAuthority })}
        name="approvalAuthority"
        options={APPROVAL_AUTHORITIES.map((a) => ({
          id: a,
          label: APPROVAL_AUTHORITY_LABELS[a],
        }))}
      />

      <label className="psh-swz__field">
        <span className="psh-swz__label">Member capacity</span>
        <input
          className="psh-swz__input"
          type="number"
          min={1}
          max={limit}
          value={membership.memberLimit || limit}
          onChange={(e) => {
            const v = Number(e.target.value)
            setMembership({ memberLimit: Number.isFinite(v) ? v : limit })
          }}
          aria-label="Member capacity"
        />
        <span className="psh-swz__hintText">
          Kikomo cha aina hii ni {limit.toLocaleString('en-US')} — weka chini ya kikomo hiki
          kwa uanachama maalum.
        </span>
      </label>

      <div className="psh-swz__block">
        <SwitchRow
          label="Join questions"
          hint="Uliza maswali machache wakati wa kuomba kujiunga."
          checked={!!membership.joinQuestionsEnabled}
          onChange={(v) => {
            setMembership({
              joinQuestionsEnabled: v,
              joinQuestions: v && questions.length === 0 ? [''] : questions,
            })
            if (!v) clearErr('joinQuestions')
          }}
        />
        {membership.joinQuestionsEnabled ? (
          <div className="psh-gw-questions">
            {questions.map((q, i) => (
              <label key={i} className="psh-swz__field">
                <span className="psh-swz__label">Swali {i + 1}</span>
                <input
                  className="psh-swz__input"
                  value={q}
                  maxLength={200}
                  placeholder="Mfano: Una nini cha kuchangia kwenye kikundi hiki?"
                  onChange={(e) => {
                    const next = [...questions]
                    next[i] = e.target.value
                    setMembership({ joinQuestions: next })
                  }}
                  aria-label={`Join question ${i + 1}`}
                />
              </label>
            ))}
            <div className="psh-swz__chips">
              {questions.length < 3 ? (
                <button
                  type="button"
                  className="psh-swz__chip"
                  onClick={() => setMembership({ joinQuestions: [...questions, ''] })}
                >
                  + Ongeza swali
                </button>
              ) : null}
              {questions.length > 1 ? (
                <button
                  type="button"
                  className="psh-swz__chip"
                  onClick={() =>
                    setMembership({ joinQuestions: questions.slice(0, -1) })
                  }
                >
                  <IconClose size={13} aria-hidden="true" /> Ondoa la mwisho
                </button>
              ) : null}
            </div>
            {fieldErrors.joinQuestions ? (
              <span className="psh-gw-field__err" role="alert">
                {fieldErrors.joinQuestions}
              </span>
            ) : null}
          </div>
        ) : null}
      </div>

      <OptionRow
        label="Invitation permissions"
        hint="Nani anaweza kuongeza/kualika wanachama wapya."
        value={draft.whoCanAdd}
        onChange={(whoCanAdd) => set({ whoCanAdd })}
        name="whoCanAdd"
        options={GROUP_WHO_CAN_ADD.map((v) => ({ id: v, label: GROUP_WHO_CAN_ADD_LABELS[v] }))}
      />

      <label className="psh-swz__field">
        <span className="psh-swz__label">Welcome message (hiari)</span>
        <textarea
          className="psh-swz__input psh-swz__area"
          rows={2}
          value={membership.welcomeMessage || ''}
          onChange={(e) => setMembership({ welcomeMessage: e.target.value })}
          maxLength={500}
          placeholder="Ujumbe wa karibu kwa wanachama wapya…"
          aria-label="Welcome message"
        />
      </label>

      <p className="psh-swz__hint">
        <IconInfo size={13} aria-hidden="true" /> Uanachama wa Jumuiya HAUWEZI kuwa uanachama
        wa kikundi hiki kiotomatiki — kila mtu huingia kwa sera ya Stage 3.
      </p>
      <SkipHint />
    </div>
  )
}

/* ══════════════════════════════════════════════════════════════
   STAGE 5 — GROUP ROLES & PERMISSIONS (spec §3–6)
   ══════════════════════════════════════════════════════════════ */
export function stageRoles(x) {
  const { draft, set, fieldErrors, clearErr } = x
  const roles = sc(draft).roles || { mode: 'recommended', admin: [], moderator: [] }
  const mode = roles.mode || 'recommended'
  const adminOn = Object.fromEntries((roles.admin || []).map((k) => [k, true]))
  const setRoles = (patch) =>
    set(
      setSc(draft, {
        roles: { ...(roles || {}), ...patch },
      }),
    )
  const togglePerm = (key) => {
    const next = { ...Object.fromEntries(ADMIN_PERMISSION_ROWS.map((r) => [r.key, !!adminOn[r.key]])) }
    next[key] = !next[key]
    setRoles({ admin: ADMIN_PERMISSION_ROWS.filter((r) => next[r.key]).map((r) => r.key) })
    clearErr('roles')
  }
  return (
    <div className="psh-swz__pane" data-stage-body="roles">
      <Head title="Group Roles & Permissions" sub="Stage 5 of 10 · Group Roles & Permissions" />

      {/* Role hierarchy */}
      <div className="psh-gw-roles" aria-label="Role hierarchy">
        {[
          { id: 'owner', title: 'Owner', desc: 'Ultimate authority: full administration, roles, ownership transfer, deletion.' },
          { id: 'admin', title: 'Admin', desc: 'Assigned responsibilities — configurable permissions, never Owner authority.' },
          { id: 'moderator', title: 'Moderator', desc: 'Safety & moderation duties only — no roles, settings or ownership.' },
          { id: 'member', title: 'Member', desc: 'Ordinary participation according to privacy and membership rules.' },
        ].map((r) => (
          <div key={r.id} className="psh-gw-roles__row" data-role={r.id}>
            <span className="psh-gw-roles__badge" aria-hidden="true">
              {r.id === 'owner' ? <IconShield size={14} /> : <IconPeople size={14} />}
            </span>
            <span>
              <strong>{r.title}</strong>
              <span className="psh-gw-roles__desc">{r.desc}</span>
            </span>
          </div>
        ))}
      </div>
      <p className="psh-swz__hint">
        Wewe (muundaji) unakuwa Owner wa kikundi hiki. Admin/Moderator hawateuliwi kwenye
        uundaji — hubadilishwa baada ya kuunda kwenye Group admin.
      </p>

      <OptionRow
        label="Admin permission configuration"
        value={mode}
        onChange={(m) => {
          setRoles({ mode: m })
          if (m === 'recommended') {
            setRoles({
              mode: m,
              admin: ADMIN_PERMISSION_ROWS.filter((r) => r.defaultOn).map((r) => r.key),
            })
          }
          clearErr('roles')
        }}
        name="roleConfigMode"
        options={ROLE_CONFIG_MODES.map((m) => ({ id: m, label: ROLE_CONFIG_MODE_LABELS[m] }))}
      />

      {mode === 'customize' ? (
        <div className="psh-gw-perms" aria-label="Admin permissions">
          {ADMIN_PERMISSION_ROWS.map((r) => {
            const on = !!adminOn[r.key]
            return (
              <div key={r.key} className="psh-gw-perms__row">
                <span className="psh-gw-perms__text">
                  <span className="psh-gw-perms__label">
                    {r.label}
                    <span
                      className={`psh-gw-perms__tag ${r.defaultOn ? 'is-rec' : ''}`}
                      aria-hidden="true"
                    >
                      {r.defaultOn ? 'Recommended' : 'Optional'}
                    </span>
                  </span>
                  <span className="psh-gw-perms__hint">{r.hint}</span>
                </span>
                <button
                  type="button"
                  role="switch"
                  aria-checked={on}
                  aria-label={r.label}
                  className={`psh-swz__switch ${on ? 'is-on' : ''}`}
                  onClick={() => togglePerm(r.key)}
                >
                  <span className="psh-swz__switchKnob" aria-hidden="true" />
                </button>
              </div>
            )
          })}
        </div>
      ) : (
        <div className="psh-gw-perms" aria-label="Recommended admin permissions">
          {ADMIN_PERMISSION_ROWS.filter((r) => r.defaultOn).map((r) => (
            <div key={r.key} className="psh-gw-perms__row">
              <span className="psh-gw-perms__text">
                <span className="psh-gw-perms__label">{r.label}</span>
                <span className="psh-gw-perms__hint">{r.hint}</span>
              </span>
              <span className="psh-gw-perms__on" aria-label={`${r.label}: enabled`}>
                <IconCheck size={14} strokeWidth={2.6} />
              </span>
            </div>
          ))}
          <p className="psh-swz__hintText">
            Zimezimwa kwa msingi: Manage Group settings · Manage roles and permissions.
          </p>
        </div>
      )}
      {fieldErrors.roles ? (
        <span className="psh-gw-field__err" role="alert">
          {fieldErrors.roles}
        </span>
      ) : null}

      <div className="psh-swz__block">
        <p className="psh-swz__blockTitle">Moderator defaults</p>
        <p className="psh-swz__hintText">
          Review reported content · Moderate assigned discussions · Enforce Group rules.
          Members/Invites/Settings/Roles zimezimwa isipokuwa Owner ametoa.
        </p>
      </div>

      <SkipHint />
    </div>
  )
}

/* ══════════════════════════════════════════════════════════════
   STAGE 6 — GROUP CHAT SETTINGS (spec §3–12)
   ══════════════════════════════════════════════════════════════ */
export function stageChat(x) {
  const { draft, set } = x
  const chat = sc(draft).chat || {}
  const setChat = (patch) => {
    const next = { ...(chat || {}), ...patch }
    const out = setSc(draft, { chat: next })
    /* Sync na safu halisi: whoCanSend → who_can_reply (033/043),
       reactions → who_can_react — model MOJA, si fields mbili. */
    if (patch.whoCanSend) out.whoCanReply = CHAT_SEND_TO_REPLY[patch.whoCanSend]
    if (patch.reactions) out.whoCanReact = patch.reactions
    set(out)
  }
  const mode = chat.mode || 'recommended'
  const enabled = chat.chatEnabled !== false
  return (
    <div className="psh-swz__pane" data-stage-body="chat">
      <Head title="Group Chat Settings" sub="Stage 6 of 10 · Group Chat Settings" />

      <div className="psh-swz__block">
        <p className="psh-swz__blockTitle">Group Chat Availability</p>
        <SwitchRow
          label="Group Chat"
          hint="Wanachama wanaofikia wanaweza kutumia Chat ya kikundi."
          checked={enabled}
          onChange={(v) => setChat({ chatEnabled: v })}
        />
        {enabled ? null : (
          <p className="psh-swz__hintText">
            Chat imezimwa — ujumbe wa kale haufutwi na unarudi ikiwa Owner itawasha tena.
          </p>
        )}
      </div>

      {enabled ? (
        <>
          <OptionRow
            label="Who can send messages?"
            value={chat.whoCanSend || 'all'}
            onChange={(whoCanSend) => setChat({ whoCanSend })}
            name="whoCanSend"
            options={CHAT_SEND_OPTIONS.map((s) => ({ id: s, label: CHAT_SEND_LABELS[s] }))}
          />

          <OptionRow
            label="Media and file sharing"
            value={chat.mediaPolicy || 'all'}
            onChange={(mediaPolicy) => setChat({ mediaPolicy })}
            name="mediaPolicy"
            options={CHAT_MEDIA_OPTIONS.map((m) => ({ id: m, label: CHAT_MEDIA_LABELS[m] }))}
          />

          <div className="psh-swz__block">
            <p className="psh-swz__blockTitle">Message and Discussion Controls</p>
            <SwitchRow
              label="Message replies"
              hint="Wanachama wanaweza kujibu ujumbe."
              checked={chat.repliesEnabled !== false}
              onChange={(v) => setChat({ repliesEnabled: v })}
            />
            <SwitchRow
              label="Message reactions"
              hint={
                chat.reactions === 'none'
                  ? 'Reactions zimezimwa.'
                  : 'Wanachama wanaweza kutumia reactions.'
              }
              checked={(chat.reactions || 'all') !== 'none'}
              onChange={(v) => setChat({ reactions: v ? 'all' : 'none' })}
            />
            {(chat.reactions || 'all') !== 'none' ? (
              <OptionRow
                label="Nani anaweza kutumia reactions"
                value={chat.reactions || 'all'}
                onChange={(reactions) => setChat({ reactions })}
                name="reactions"
                options={[
                  { id: 'all', label: 'All active members' },
                  { id: 'admins', label: 'Admins only' },
                ]}
              />
            ) : null}
            <OptionRow
              label="Message editing"
              value={chat.editPolicy || 'author'}
              onChange={(editPolicy) => setChat({ editPolicy })}
              name="editPolicy"
              options={CHAT_EDIT_OPTIONS.map((e) => ({ id: e, label: CHAT_EDIT_LABELS[e] }))}
            />
            <OptionRow
              label="Slow mode"
              value={draft.slowModeSeconds}
              onChange={(slowModeSeconds) => set({ slowModeSeconds })}
              name="slowModeSeconds"
              options={GROUP_SLOW_MODE.map((v) => ({
                id: v,
                label: GROUP_SLOW_MODE_LABELS[v] || String(v),
              }))}
            />
            {draft.type === 'announcement' ? (
              <OptionRow
                label="Nani anatuma matangazo"
                value={draft.announcementSenders}
                onChange={(announcementSenders) => set({ announcementSenders })}
                name="announcementSenders"
                options={GROUP_ANNOUNCEMENT_SENDERS.map((v) => ({
                  id: v,
                  label: GROUP_ANNOUNCEMENT_SENDERS_LABELS[v],
                }))}
              />
            ) : null}
          </div>

          <OptionRow
            label="Chat history for new members"
            value={chat.historyPolicy || 'all'}
            onChange={(historyPolicy) => setChat({ historyPolicy })}
            name="historyPolicy"
            options={CHAT_HISTORY_OPTIONS.map((h) => ({ id: h, label: CHAT_HISTORY_LABELS[h] }))}
          />

          <OptionRow
            label="Chat notifications (group default)"
            hint="Kigezo cha kikundi — mapendeleo binafsi ya kila mwanachama hubaki yake."
            value={chat.notifDefault || 'all'}
            onChange={(notifDefault) => setChat({ notifDefault })}
            name="notifDefault"
            options={CHAT_NOTIF_OPTIONS.map((n) => ({ id: n, label: CHAT_NOTIF_LABELS[n] }))}
          />

          <OptionRow
            label="Configuration approach"
            value={mode}
            onChange={(m) => {
              if (m === 'recommended') {
                setChat({
                  mode: m,
                  whoCanSend: 'all',
                  mediaPolicy: 'all',
                  repliesEnabled: true,
                  reactions: 'all',
                  editPolicy: 'author',
                  historyPolicy: 'all',
                  notifDefault: 'all',
                })
              } else setChat({ mode: m })
            }}
            name="chatConfigMode"
            options={CHAT_CONFIG_MODES.map((m) => ({ id: m, label: CHAT_CONFIG_MODE_LABELS[m] }))}
          />
        </>
      ) : null}

      <SkipHint text="You can review and update supported Chat settings later in Group Settings." />
    </div>
  )
}

/* ══════════════════════════════════════════════════════════════
   STAGE 7 — SAFETY & MODERATION (spec §3–10)
   ══════════════════════════════════════════════════════════════ */
export function stageSafety(x) {
  const { draft, set, fieldErrors, clearErr } = x
  const safety = sc(draft).safety || {}
  const setSafety = (patch) =>
    set(
      setSc(draft, {
        safety: { ...(safety || {}), ...patch },
      }),
    )
  const actions = safety.actions || {}
  return (
    <div className="psh-swz__pane" data-stage-body="safety">
      <Head title="Safety & Moderation" sub="Stage 7 of 10 · Safety & Moderation" />

      <div className="psh-swz__block">
        <p className="psh-swz__blockTitle">Member protections</p>
        <SwitchRow
          label="Allow members to report"
          hint="Ripoti hutumia mfumo uliopo wa PasiHai — wasifu wa mtoaji unalingana na sera."
          checked={safety.allowReports !== false}
          onChange={(allowReports) => setSafety({ allowReports })}
        />
        <SwitchRow
          label="Member blocking"
          hint="Kuzuia kunatumia mfumo wa kuzuia wa PasiHai uliopo."
          checked={safety.allowMemberBlock !== false}
          onChange={(allowMemberBlock) => setSafety({ allowMemberBlock })}
        />
        <SwitchRow
          label="Spam protection"
          hint="Kinga za kiwango cha jukwaa (rate-limit, spam flagging) hazizimwi."
          checked={safety.spamProtection !== false}
          onChange={(spamProtection) => setSafety({ spamProtection })}
        />
      </div>

      <OptionRow
        label="Moderation authority"
        hint="Haki zinapimwa na Stage 5 permissions — hii haina kubadilisha mamlaka ya mtu bila ruhusa."
        value={safety.moderationAuthority || 'all_roles'}
        onChange={(moderationAuthority) => setSafety({ moderationAuthority })}
        name="moderationAuthority"
        options={SAFETY_AUTHORITIES.map((a) => ({
          id: a,
          label: SAFETY_AUTHORITY_LABELS[a],
        }))}
      />

      <div className="psh-swz__block">
        <p className="psh-swz__blockTitle">Moderation actions (zilizoruhusiwa)</p>
        {SAFETY_ACTIONS.map((a) => {
          const on = actions[a.key] !== false
          return (
            <div key={a.key} className="psh-gw-perms__row">
              <span className="psh-gw-perms__text">
                <span className="psh-gw-perms__label">{a.label}</span>
              </span>
              <button
                type="button"
                role="switch"
                aria-checked={on}
                aria-label={a.label}
                className={`psh-swz__switch ${on ? 'is-on' : ''}`}
                onClick={() =>
                  setSafety({ actions: { ...actions, [a.key]: !on } })
                }
              >
                <span className="psh-swz__switchKnob" aria-hidden="true" />
              </button>
            </div>
          )
        })}
        <p className="psh-swz__hintText">
          Kuzima kitendo hakimpa ruhusa mtu yeyote — mtu lazima awe na ruhusa SAHIHI ya Stage 5
          pamoja na ruhusa ya kikundi.
        </p>
      </div>

      <OptionRow
        label="New-member restrictions"
        value={safety.newMemberRestrictions || 'none'}
        onChange={(newMemberRestrictions) => setSafety({ newMemberRestrictions })}
        name="newMemberRestrictions"
        options={NEW_MEMBER_RESTRICTIONS.map((r) => ({
          id: r,
          label: NEW_MEMBER_RESTRICTION_LABELS[r],
        }))}
      />
      {(safety.newMemberRestrictions || 'none') === 'temporary' ? (
        <p className="psh-swz__hintText">
          Wanachama wapya wanapata kikomo cha muda (kuchapisha/kualika) — muda huanzia
          `joined_at` ya server na huisha kiotomatiki.
        </p>
      ) : null}

      <OptionRow
        label="Group rules"
        value={safety.rulesMode || 'recommended'}
        onChange={(rulesMode) => {
          setSafety({ rulesMode })
          clearErr('customRules')
        }}
        name="rulesMode"
        options={RULES_MODES.map((r) => ({ id: r, label: RULES_MODE_LABELS[r] }))}
      />
      {(safety.rulesMode || 'recommended') === 'custom' ? (
        <label className="psh-swz__field">
          <span className="psh-swz__label">
            Custom Group Rules<sup aria-hidden="true">*</sup>
          </span>
          <textarea
            className="psh-swz__input psh-swz__area"
            rows={4}
            value={draft.rules}
            onChange={(e) => {
              set({ rules: e.target.value })
              if (fieldErrors.customRules) clearErr('customRules')
            }}
            maxLength={TEXT_LIMITS.rules}
            placeholder={"1. Heshima kwa wote\n2. Hakuna spam…"}
            aria-label="Custom Group Rules"
          />
          <span className="psh-swz__counter">
            {draft.rules.length}/{GROUP_RULES_MAX}
          </span>
        </label>
      ) : null}
      {fieldErrors.customRules ? (
        <span className="psh-gw-field__err" role="alert">
          {fieldErrors.customRules}
        </span>
      ) : null}

      <OptionRow
        label="Moderation review mode"
        value={safety.reviewMode || 'manual'}
        onChange={(reviewMode) => setSafety({ reviewMode })}
        name="reviewMode"
        options={REVIEW_MODES.map((r) => ({ id: r, label: REVIEW_MODE_LABELS[r] }))}
      />
      {(safety.reviewMode || 'manual') === 'assisted' ? (
        <p className="psh-swz__hintText">
          Msaada wa kiotomatiki (spam/duplicate flagging) huonyesha mapendekezo kwa mwamuzi wa
          mwanadamu — SI uthibitisho wa uhalifu, wala adha ya kiotomatiki.
        </p>
      ) : null}

      <p className="psh-swz__hintText">
        Appeals: PasiHai haijafunga mfumo wa rufaa kwa maamuzi ya modarasta — maombi
        yanafuata njia ya platformi iliyopo (hakuna appeal engine mpya hapa).
      </p>
      <SkipHint />
    </div>
  )
}

/* ══════════════════════════════════════════════════════════════
   STAGE 8 — NOTIFICATIONS & PREFERENCES (spec §3–10)
   ══════════════════════════════════════════════════════════════ */
export function stageNotifications(x) {
  const { draft, set } = x
  const notif = sc(draft).notifications || {}
  const setNotif = (patch) =>
    set(
      setSc(draft, {
        notifications: { ...(notif || {}), ...patch },
      }),
    )
  const mode = notif.mode || 'recommended'
  return (
    <div className="psh-swz__pane" data-stage-body="notifications">
      <Head title="Notifications & Preferences" sub="Stage 8 of 10 · Notifications & Preferences" />

      <p className="psh-swz__hint">
        <IconInfo size={13} aria-hidden="true" /> Makundi huru: <strong>defaults za kikundi</strong>{' '}
        (hapa) vs <strong>mapendeleo binafsi</strong> ya kila mwanachama (hauwezi kubadilishwa
        na Owner).
      </p>

      <OptionRow
        label="New Group messages"
        value={notif.newMessages || 'all'}
        onChange={(newMessages) => setNotif({ newMessages })}
        name="notifNewMessages"
        options={NOTIF_NEW_MESSAGE_OPTIONS.map((o) => ({
          id: o,
          label: NOTIF_NEW_MESSAGE_LABELS[o],
        }))}
      />

      <div className="psh-swz__block">
        <p className="psh-swz__blockTitle">Group notification categories</p>
        <SwitchRow
          label="Member mentions"
          hint="Arifa za kutajwa kwa mwanachama."
          checked={notif.mentions !== false}
          onChange={(mentions) => setNotif({ mentions })}
        />
        <SwitchRow
          label="Group announcements"
          hint="Matangazo muhimu kutoka kwa watu wenye ruhusa."
          checked={notif.announcements !== false}
          onChange={(announcements) => setNotif({ announcements })}
        />
        <SwitchRow
          label="Membership activity"
          hint="Mwanachama mpya · mwaliko uliokubaliwa · ombi limeamuliwa."
          checked={notif.membershipActivity !== false}
          onChange={(membershipActivity) => setNotif({ membershipActivity })}
        />
        <SwitchRow
          label="Moderation and safety updates"
          hint="Arifa salama zinazolenga mhusika pekee (onyo, kuzuia, kufukuzwa)."
          checked={notif.moderationSafety !== false}
          onChange={(moderationSafety) => setNotif({ moderationSafety })}
        />
      </div>

      <OptionRow
        label="Default preferences for new members"
        hint="Inatumika MARA MOJA wanachama wapya wakiingia — haitapangiwa tena wala kubadilisha aliyekuwa naye."
        value={notif.newMemberDefault || 'all'}
        onChange={(newMemberDefault) => setNotif({ newMemberDefault })}
        name="notifNewMember"
        options={NOTIF_NEW_MEMBER_OPTIONS.map((o) => ({
          id: o,
          label: NOTIF_NEW_MEMBER_LABELS[o],
        }))}
      />

      <OptionRow
        label="Notification delivery"
        value={notif.delivery || 'member_prefs'}
        onChange={(delivery) => setNotif({ delivery })}
        name="notifDelivery"
        options={NOTIF_DELIVERY_OPTIONS.map((o) => ({
          id: o,
          label: NOTIF_DELIVERY_LABELS[o],
        }))}
      />

      <div className="psh-swz__block">
        <p className="psh-swz__blockTitle">Quiet hours (mapendekezo)</p>
        <SwitchRow
          label="Recommend quiet hours to members"
          hint="Mapendekezo tu — kila mwanachama ana schedule yake binafsi (time zone yake)."
          checked={notif.quietHoursRecommend !== false}
          onChange={(quietHoursRecommend) => setNotif({ quietHoursRecommend })}
        />
      </div>

      <OptionRow
        label="Configuration approach"
        value={mode}
        onChange={(m) => {
          if (m === 'recommended') {
            setNotif({
              mode: m,
              newMessages: 'all',
              mentions: true,
              announcements: true,
              membershipActivity: true,
              moderationSafety: true,
              newMemberDefault: 'all',
              delivery: 'member_prefs',
              quietHoursRecommend: true,
            })
          } else setNotif({ mode: m })
        }}
        name="notifConfigMode"
        options={NOTIF_CONFIG_MODES.map((m) => ({ id: m, label: NOTIF_CONFIG_MODE_LABELS[m] }))}
      />

      <SkipHint text="Optional details can be added or updated later in Group Settings." />
    </div>
  )
}

/* ══════════════════════════════════════════════════════════════
   STAGE 9 — REVIEW & CREATE (spec §3–4)
   Kila sehemu ina Edit → kurudi hatua ile ile (draft inabaki).
   ══════════════════════════════════════════════════════════════ */
function ReviewSection({ title, stageIndex, onEdit, children }) {
  return (
    <div className="psh-gw-review__sec" data-review-section={title}>
      <div className="psh-swz__reviewTop">
        <span className="psh-swz__label psh-swz__label--plain">{title}</span>
        <button
          type="button"
          className="psh-swz__editBtn"
          onClick={() => onEdit(stageIndex)}
          aria-label={`Edit ${title}`}
        >
          Edit
        </button>
      </div>
      {children}
    </div>
  )
}

function KV({ k, v }) {
  return (
    <div className="psh-swz__row">
      <dt>{k}</dt>
      <dd>{v}</dd>
    </div>
  )
}

export function stageReview(x) {
  const {
    draft,
    set,
    fieldErrors,
    picked,
    toggle,
    q,
    setQ,
    list,
    all,
    limit,
    atLimit,
    onEdit,
    busy,
    onSubmit,
    nameOk,
  } = x
  const roles = sc(draft).roles || {}
  const chat = sc(draft).chat || {}
  const safety = sc(draft).safety || {}
  const notif = sc(draft).notifications || {}
  const membership = sc(draft).membership || {}
  const summary = accessSummary({
    privacy: draft.privacy,
    discoverability: draft.discoverability,
    joinRule: draft.joinRule,
  })
  const chatOn = chat.chatEnabled !== false
  return (
    <div className="psh-swz__pane" data-stage-body="review">
      <Head title="Review & Create" sub="Stage 9 of 10 · kagua taarifa zote kabla ya kuunda." />

      {draft.parentContext ? (
        <div className="psh-swz__block">
          <p className="psh-swz__blockTitle">Parent community</p>
          <div className="psh-panelstack__actions">
            <Chip tone="soft">
              {draft.parentContext.label} · {draft.parentContext.visibility}
            </Chip>
          </div>
        </div>
      ) : null}

      {/* Identity */}
      <ReviewSection title="Identity" stageIndex={0} onEdit={onEdit}>
        <div className="psh-swz__reviewCard">
          <div className="psh-swz__reviewCover" data-tone={draft.tone} aria-hidden="true">
            {x.cover?.url ? (
              <img className="psh-gw-coverimg" src={x.cover.url} alt="" />
            ) : (
              <IconPeople size={30} />
            )}
          </div>
          <div className="psh-swz__reviewId">
            <ChatAvatar
              tone={draft.tone}
              name={(draft.name || 'G').slice(0, 2).toUpperCase()}
              size={50}
              src={x.dp?.url || null}
            />
            <span className="psh-swz__reviewMeta">
              <span className="psh-swz__reviewName">{draft.name || '—'}</span>
              <span className="psh-swz__badge" data-vis={draft.privacy === 'private' ? 'private' : 'public'}>
                {draft.privacy === 'private' ? <IconLock size={12} /> : <IconGlobe size={12} />}
                {draft.privacy === 'private' ? 'Private' : 'Public'}
              </span>
            </span>
          </div>
          <dl className="psh-swz__rows">
            <KV k="Description" v={draft.description || 'Not specified'} />
          </dl>
        </div>
      </ReviewSection>

      {/* Purpose */}
      <ReviewSection title="Purpose & Category" stageIndex={1} onEdit={onEdit}>
        <dl className="psh-swz__rows">
          <KV k="Category" v={TYPE_EN[draft.type] || GROUP_TYPE_LABELS[draft.type]} />
          <KV k="Purpose" v={draft.purpose || 'Not specified'} />
          <KV k="Goals" v={draft.goals || 'Not specified'} />
          <KV k="Language" v={LANG_EN[draft.language] || GROUP_LANGUAGE_LABELS[draft.language]} />
        </dl>
      </ReviewSection>

      {/* Privacy */}
      <ReviewSection title="Privacy & Access" stageIndex={2} onEdit={onEdit}>
        <dl className="psh-swz__rows">
          <KV k="Privacy" v={summary.privacy} />
          <KV k="Discoverability" v={summary.discoverability} />
          <KV k="Joining" v={summary.joining} />
        </dl>
        <p className="psh-swz__hintText">{summary.lines.join(' ')}</p>
      </ReviewSection>

      {/* Membership */}
      <ReviewSection title="Membership" stageIndex={3} onEdit={onEdit}>
        <dl className="psh-swz__rows">
          <KV
            k="Approval authority"
            v={APPROVAL_AUTHORITY_LABELS[membership.approvalAuthority || 'owner_admins']}
          />
          <KV
            k="Member capacity"
            v={`${(membership.memberLimit || limit).toLocaleString('en-US')} wanachama`}
          />
          <KV
            k="Join questions"
            v={
              membership.joinQuestionsEnabled
                ? `${(membership.joinQuestions || []).filter((q2) => q2.trim()).length} maswali`
                : 'Hakuna'
            }
          />
          <KV k="Invitations" v={GROUP_WHO_CAN_ADD_LABELS[draft.whoCanAdd] || draft.whoCanAdd} />
          <KV k="Welcome message" v={membership.welcomeMessage || 'Not specified'} />
        </dl>
      </ReviewSection>

      {/* Roles */}
      <ReviewSection title="Roles" stageIndex={4} onEdit={onEdit}>
        <dl className="psh-swz__rows">
          <KV k="Owner" v="Wewe (muundaji) — Owner wa kikundi" />
          <KV
            k="Admin template"
            v={
              roles.mode === 'customize'
                ? `Customized (${(roles.admin || []).length} ruhusa)`
                : ROLE_CONFIG_MODE_LABELS[roles.mode || 'recommended']
            }
          />
          <KV k="Moderator defaults" v="Moderation pekee (review · moderate · enforce rules)" />
          <KV k="Member baseline" v="Ushiriki wa kawaida kulingana na faragha na uanachama" />
        </dl>
      </ReviewSection>

      {/* Chat */}
      <ReviewSection title="Group Chat" stageIndex={5} onEdit={onEdit}>
        <dl className="psh-swz__rows">
          <KV k="Group Chat" v={chatOn ? 'Enabled' : 'Disabled'} />
          {chatOn ? (
            <>
              <KV k="Who can send" v={CHAT_SEND_LABELS[chat.whoCanSend || 'all']} />
              <KV k="Media" v={CHAT_MEDIA_LABELS[chat.mediaPolicy || 'all']} />
              <KV k="Replies" v={chat.repliesEnabled !== false ? 'Enabled' : 'Disabled'} />
              <KV
                k="Reactions"
                v={
                  (chat.reactions || 'all') === 'none'
                    ? 'Disabled'
                    : chat.reactions === 'admins'
                      ? 'Admins only'
                      : 'All members'
                }
              />
              <KV k="Editing" v={CHAT_EDIT_LABELS[chat.editPolicy || 'author']} />
              <KV k="History" v={CHAT_HISTORY_LABELS[chat.historyPolicy || 'all']} />
              <KV k="Notifications" v={CHAT_NOTIF_LABELS[chat.notifDefault || 'all']} />
            </>
          ) : null}
        </dl>
      </ReviewSection>

      {/* Safety */}
      <ReviewSection title="Safety & Moderation" stageIndex={6} onEdit={onEdit}>
        <dl className="psh-swz__rows">
          <KV k="Reporting" v={safety.allowReports !== false ? 'Members can report' : 'Platform reporting only'} />
          <KV k="Blocking" v={safety.allowMemberBlock !== false ? 'Enabled' : 'Platform defaults'} />
          <KV k="Spam protection" v={safety.spamProtection !== false ? 'Enabled' : 'Platform only'} />
          <KV
            k="Moderation authority"
            v={SAFETY_AUTHORITY_LABELS[safety.moderationAuthority || 'all_roles']}
          />
          <KV
            k="Actions"
            v={
              SAFETY_ACTIONS.filter((a) => (safety.actions || {})[a.key] !== false)
                .map((a) => a.label)
                .join(' · ') || 'Hakuna'
            }
          />
          <KV
            k="New-member restrictions"
            v={NEW_MEMBER_RESTRICTION_LABELS[safety.newMemberRestrictions || 'none']}
          />
          <KV k="Rules" v={RULES_MODE_LABELS[safety.rulesMode || 'recommended']} />
          {safety.rulesMode === 'custom' && draft.rules ? (
            <div className="psh-swz__row psh-swz__row--stack">
              <dt>Custom rules</dt>
              <dd className="psh-gw-review__rules">{draft.rules}</dd>
            </div>
          ) : null}
          <KV k="Review mode" v={REVIEW_MODE_LABELS[safety.reviewMode || 'manual']} />
        </dl>
      </ReviewSection>

      {/* Notifications */}
      <ReviewSection title="Notifications" stageIndex={7} onEdit={onEdit}>
        <dl className="psh-swz__rows">
          <KV
            k="New messages"
            v={NOTIF_NEW_MESSAGE_LABELS[notif.newMessages || 'all']}
          />
          <KV k="Mentions" v={notif.mentions !== false ? 'On' : 'Off'} />
          <KV k="Announcements" v={notif.announcements !== false ? 'On' : 'Off'} />
          <KV k="Membership activity" v={notif.membershipActivity !== false ? 'On' : 'Off'} />
          <KV k="Moderation & safety" v={notif.moderationSafety !== false ? 'On' : 'Off'} />
          <KV
            k="New-member defaults"
            v={NOTIF_NEW_MEMBER_LABELS[notif.newMemberDefault || 'all']}
          />
          <KV
            k="Delivery"
            v={NOTIF_DELIVERY_LABELS[notif.delivery || 'member_prefs']}
          />
          <KV
            k="Quiet hours"
            v={notif.quietHoursRecommend !== false ? 'Recommended to members' : 'Not set'}
          />
        </dl>
        <p className="psh-swz__hintText">
          Mapendeleo binafsi ya kila mwanachama hayoonyeshwi wala hayabadilishwi hapa.
        </p>
      </ReviewSection>

      {/* Wanachama — lazima ≥1 (validateGroupDraft §2) */}
      <div className="psh-swz__block">
        <p className="psh-swz__blockTitle">
          <IconPeople size={16} aria-hidden="true" />
          Invite members <sup aria-hidden="true">*</sup>
        </p>
        <div className="psh-panelstack__actions">
          <Chip tone={atLimit ? 'gold' : 'soft'}>
            Members {picked.length + 1} / {limit}
          </Chip>
        </div>
        {fieldErrors.members ? (
          <span className="psh-gw-field__err" role="alert">
            {fieldErrors.members}
          </span>
        ) : null}
        <label className="psh-chat__search" style={{ cursor: 'text' }}>
          <IconSearchSmall size={17} />
          <input
            className="psh-chat-lookup__input"
            style={{ border: 0, background: 'transparent', minHeight: 0, padding: 0 }}
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Tafuta wanachama…"
            aria-label="Tafuta wanachama"
          />
        </label>
        <ul>
          {list.map((c) => {
            const on = picked.includes(c.id)
            const full = !on && atLimit
            return (
              <PersonRow
                key={c.id}
                name={c.name}
                meta={c.saved ? 'Saved Friend' : c.friend ? 'PASIHAI Friend' : 'Akaunti ya PASIHAI'}
                tone={c.tone}
                action={on ? '✓ Amechaguliwa' : full ? 'Kikomo kimefika' : 'Ongeza'}
                onSelect={() => toggle(c.id)}
                onAction={() => toggle(c.id)}
                selected={on}
              />
            )
          })}
        </ul>
        {list.length === 0 ? (
          <p className="psh-note">
            <IconInfo size={16} /> Hakuna contact anayelingana na "{q}".
          </p>
        ) : null}
      </div>

      <p className="psh-swz__notice">
        <IconShield size={16} aria-hidden="true" />
        Kikundi kinaundwa sasa — utakuwa Owner. Faragha, uanachama, roles, Chat, usalama na
        arifa zilizochaguliwa zitaanza kufanya kazi mara moja. Unaweza kurekebisha zifuatazo
        kwenye Group Settings.
      </p>
      <p className="psh-note">
        <IconInfo size={16} /> DP/cover zikishindwa kupakiwa, kikundi kinaundwa na onyo —
        hitilafu ya picha HAIKUZUII kuendelea.
      </p>

      {onSubmit ? null : null}
    </div>
  )
}
