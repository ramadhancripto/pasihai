// ══════════════════════════════════════════════════════════════
// PASIHAI — COMMUNITY CREATION · STAGES 2–9 (hatua za nje ya identity)
//
//   Stage 2 Access & Privacy · 3 Discoverability · 4 Membership
//   Stage 5 Publishing (sehemu — chaguzi ndani ya SpaceWizard)
//   Stage 6 Features · 7 Groups · 8 Global Media · 9 Moderation
//
// REUSE: option cards/tabs/switches za SpaceWizard (psh-swz__*),
// visibility model ya mock (public/listed), requestJoin/join infra,
// setPublishing/setGlobalMedia (Stage 5/8), reports (015) kwa
// reporting. Hakuna jedwali jipya · hakuna engine mpya — kila
// setting huhifadhiwa kwenye community creation DRAFT na kupelekwa
// kwenye createSpace (mock) / schema proposal (hosted — ripoti).
// Scope: wizard UI + draft + preview + validation TU (Stage 10 ndiyo
// itaunda). Hakuna Group creation · hakuna auto-distribution.
// ══════════════════════════════════════════════════════════════

import { useState } from 'react'
import {
  IconCalendarAdd,
  IconCheck,
  IconChevronDown,
  IconClose,
  IconComment,
  IconGlobe,
  IconHeart,
  IconImage,
  IconInfo,
  IconLink,
  IconLock,
  IconMegaphone,
  IconPeople,
  IconPin,
  IconPlus,
  IconPoll,
  IconSearchSmall,
  IconShare,
  IconShield,
  IconSpark,
  IconText,
} from '../icons.jsx'

/* ── Labels za pamoja (Stage 10 review pia zinazitumia) ─────── */

export function joinPolicyLabel(policy, vis) {
  if (policy === 'open') return vis === 'private' ? 'Private · open approval' : 'Open to everyone'
  if (policy === 'request') return 'Open · join request needed'
  if (policy === 'approval') return 'Approval required'
  return 'Invitation only'
}

export function requirementLabel(req) {
  if (req === 'profile') return 'Complete profile'
  if (req === 'additional') return 'Additional requirements (limited)'
  return 'Everyone'
}

export function groupChoiceLabel(choice) {
  return choice === 'none' ? "I Don't Need Groups Right Now" : 'Add Groups Later'
}

/* ── Vipengele vidogo vya pamoja (umuundo wa SpaceWizard) ────── */

export function OptCard({ on, title, desc, onClick, disabled = false, Icon = null }) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={on}
      disabled={disabled}
      className={`psh-swz__card ${on ? 'is-on' : ''}`}
      onClick={onClick}
    >
      <span className="psh-swz__cardBody">
        <span className="psh-swz__cardHead">
          {Icon ? <Icon size={16} aria-hidden="true" /> : null}
          <span className="psh-swz__cardTitle">{title}</span>
        </span>
        {desc ? <span className="psh-swz__cardDesc">{desc}</span> : null}
      </span>
      <span className={`psh-swz__cardTick ${on ? 'is-on' : ''}`} aria-hidden="true">
        {on ? <IconCheck size={15} strokeWidth={2.6} /> : null}
      </span>
    </button>
  )
}

export function Toggle({ label, hint, checked, onChange, disabled = false }) {
  return (
    <label className={`psh-stg__toggle ${disabled ? 'is-disabled' : ''}`}>
      <span className="psh-stg__toggleText">
        <span className="psh-stg__toggleLabel">{label}</span>
        {hint ? <span className="psh-stg__toggleHint">{hint}</span> : null}
      </span>
      <input
        type="checkbox"
        checked={checked}
        disabled={disabled}
        onChange={(e) => onChange(e.target.checked)}
      />
    </label>
  )
}

export function MiniTabs({ options, value, onChange, ariaLabel }) {
  return (
    <div className="psh-stg__tabs" role="tablist" aria-label={ariaLabel}>
      {options.map((o) => (
        <button
          key={o.id}
          type="button"
          role="tab"
          aria-selected={value === o.id}
          className={`psh-spth__tab ${value === o.id ? 'is-active' : ''}`}
          onClick={() => onChange(o.id)}
        >
          {o.label}
        </button>
      ))}
    </div>
  )
}

function StageNote({ children }) {
  return (
    <p className="psh-stg__note">
      <IconInfo size={15} aria-hidden="true" /> {children}
    </p>
  )
}

/* ════════════════════════════════════════════════════════════
   STAGE 2 — ACCESS & PRIVACY
   ════════════════════════════════════════════════════════════ */

const ACCESS_ACTION = {
  open: { label: 'Join Community', kind: 'join' },
  request: { label: 'Request to Join', kind: 'request' },
  approval: { label: 'Request to Join', kind: 'request' },
  invite: { label: 'Invitation Required', kind: 'invite' },
}

export function CommunityAccessStep({ draft, set, vis, setVis }) {
  const effVis = vis || 'public'
  const policy = draft.joinPolicy || 'open'
  const [previewTab, setPreviewTab] = useState('overview')

  const setAccess = (v) => {
    setVis(v)
    /* Prevent invalid membership configurations */
    if (v === 'public' && !['open', 'request'].includes(draft.joinPolicy)) set({ joinPolicy: 'open' })
    if (v === 'private' && !['approval', 'invite'].includes(draft.joinPolicy)) set({ joinPolicy: 'approval' })
  }

  const policyOptions =
    effVis === 'public'
      ? [
          { id: 'open', title: 'Open Joining', desc: 'Anyone can join immediately — no approval needed. Existing membership limits and abuse controls still apply.', Icon: IconGlobe },
          { id: 'request', title: 'Request to Join', desc: 'People submit a request; the Owner or Admin reviews it. Pending, approved, rejected and cancelled states apply.', Icon: IconCheck },
        ]
      : [
          { id: 'approval', title: 'Approval Required', desc: 'People request membership; Owner/Admin approves or rejects. Only approved members get internal access.', Icon: IconCheck },
          { id: 'invite', title: 'Invitation Only', desc: 'People join through valid invitations from authorized members. Expired or revoked invitations never grant access.', Icon: IconLock },
        ]

  const action = ACCESS_ACTION[policy] || ACCESS_ACTION.open
  const name = draft.name?.trim() || 'Your Community'
  const handle = draft.username ? `@${draft.username}` : '@handle'

  return (
    <div className="psh-swz__pane">
      <div className="psh-stg__block">
        <p className="psh-swz__label psh-swz__label--plain">Community Access</p>
        <div role="radiogroup" aria-label="Community Access" className="psh-stg__grid">
          <OptCard
            on={effVis === 'public'}
            title="Public"
            desc="Anyone can access the Community's public-facing information and content. Public posts and announcements are visible to non-members."
            Icon={IconGlobe}
            onClick={() => setAccess('public')}
          />
          <OptCard
            on={effVis === 'private'}
            title="Private"
            desc="Community content and internal activities are restricted to authorized members. Non-members see only permitted basic information."
            Icon={IconLock}
            onClick={() => setAccess('private')}
          />
        </div>
      </div>

      <div className="psh-stg__block">
        <p className="psh-swz__label psh-swz__label--plain">Membership Access</p>
        <div role="radiogroup" aria-label="Membership Access" className="psh-stg__grid">
          {policyOptions.map((o) => (
            <OptCard key={o.id} on={policy === o.id} title={o.title} desc={o.desc} Icon={o.Icon} onClick={() => set({ joinPolicy: o.id })} />
          ))}
        </div>
      </div>

      <div className="psh-stg__block">
        <p className="psh-swz__label psh-swz__label--plain">What visitors can see</p>
        <ul className="psh-stg__rules">
          {effVis === 'public' ? (
            <>
              <li>Community name and public profile: visible</li>
              <li>Public posts and announcements: visible</li>
              <li>Member-only content: restricted</li>
              <li>Member directory: governed by member privacy settings</li>
              <li>Private member information: never exposed</li>
            </>
          ) : (
            <>
              <li>Basic Community information: visible only where permitted</li>
              <li>Internal posts, announcements and media: members only</li>
              <li>Internal discussions and member activities: members only</li>
              <li>Member directory: restricted to authorized members</li>
            </>
          )}
        </ul>
        <StageNote>
          Access is enforced by backend authorization and database security policies — not by the
          frontend alone.
        </StageNote>
      </div>

      {/* Visitor preview — hali halisi ya mpangilio uliochaguliwa */}
      <div className="psh-stg__preview" aria-label="Visitor preview">
        <div className="psh-stg__previewHead">
          <span className="psh-swz__label psh-swz__label--plain">Visitor Preview</span>
          <MiniTabs
            ariaLabel="Visitor preview mode"
            value={previewTab}
            onChange={setPreviewTab}
            options={[
              { id: 'overview', label: 'Community Overview' },
              { id: 'posts', label: 'Community Posts' },
            ]}
          />
        </div>
        <div className="psh-stg__previewBody">
          <div className="psh-stg__vCard">
            <span className="psh-stg__vAv" data-tone={draft.cover || 'green'} aria-hidden="true" />
            <span>
              <strong>{name}</strong>
              <span className="psh-stg__vHandle">{handle}</span>
            </span>
            <span className="psh-swz__badge" data-vis={effVis === 'private' ? 'private' : 'public'}>
              {effVis === 'private' ? <IconLock size={12} /> : <IconGlobe size={12} />}
              {effVis === 'private' ? 'Private' : 'Public'}
            </span>
          </div>
          {previewTab === 'overview' ? (
            <p className="psh-stg__vLine">
              {draft.purpose?.trim() || 'Community description appears here.'}
              {effVis === 'private' ? ' (basic information only for visitors)' : ''}
            </p>
          ) : effVis === 'public' ? (
            <div className="psh-stg__vPost">
              <span className="psh-stg__vPostAv" aria-hidden="true" />
              <span className="psh-stg__vPostLine" />
              <span className="psh-stg__vPostLine psh-stg__vPostLine--short" />
              <span className="psh-stg__vPostTag">Public post</span>
            </div>
          ) : (
            <div className="psh-stg__vMembers">
              <IconLock size={18} aria-hidden="true" />
              <strong>Members Only</strong>
              <span>Internal posts are visible to approved members.</span>
            </div>
          )}
          <button
            type="button"
            className={`psh-stg__vAction ${action.kind === 'invite' ? 'is-ghost' : ''}`}
            disabled={action.kind === 'invite'}
            aria-label={`Visitor action: ${action.label}`}
          >
            {action.label}
          </button>
        </div>
      </div>
    </div>
  )
}

/* ════════════════════════════════════════════════════════════
   STAGE 3 — DISCOVERABILITY
   ════════════════════════════════════════════════════════════ */

export function CommunityDiscoverStep({ draft, set }) {
  const hidden = draft.discoverStatus === 'hidden'
  const [tab, setTab] = useState('gundua')
  const name = draft.name?.trim() || 'Your Community'
  const handle = draft.username ? `@${draft.username}` : '@handle'

  const setChannel = (key) => (v) => set({ [key]: v })

  const appearGundua = !hidden && draft.discGundua
  const appearSearch = !hidden && draft.discSearch
  const appearRecs = !hidden && draft.discRecs

  return (
    <div className="psh-swz__pane">
      <div className="psh-stg__block">
        <p className="psh-swz__label psh-swz__label--plain">Discovery Status</p>
        <div role="radiogroup" aria-label="Discovery Status" className="psh-stg__grid">
          <OptCard
            on={!hidden}
            title="Discoverable"
            desc="Appear in eligible discovery surfaces. Owner can configure discovery channels. Access still follows Stage 2 rules."
            Icon={IconGlobe}
            onClick={() => set({ discoverStatus: 'discoverable' })}
          />
          <OptCard
            on={hidden}
            title="Hidden from Discovery"
            desc="Excluded from Gundua listings, general search and recommendations. Direct link access may remain if enabled."
            Icon={IconLock}
            onClick={() => set({ discoverStatus: 'hidden' })}
          />
        </div>
      </div>

      <div className="psh-stg__block">
        <p className="psh-swz__label psh-swz__label--plain">Discovery Channels</p>
        <div className="psh-stg__toggles">
          <Toggle label="Gundua" hint="Appear in the Communities discovery section. Private communities never expose internal posts." checked={!hidden && draft.discGundua} disabled={hidden} onChange={setChannel('discGundua')} />
          <Toggle label="Search Results" hint="Appear in eligible PasiHai search results. Hidden communities are excluded from general search." checked={!hidden && draft.discSearch} disabled={hidden} onChange={setChannel('discSearch')} />
          <Toggle label="Recommendations" hint="Appear in relevant community recommendations using category context — no invented popularity metrics." checked={!hidden && draft.discRecs} disabled={hidden} onChange={setChannel('discRecs')} />
          <Toggle label="Direct Link Sharing" hint="Allow sharing the community link. A shared link never bypasses Stage 2 access rules." checked={draft.discLink} onChange={setChannel('discLink')} />
        </div>
        {hidden ? <StageNote>Hidden communities are excluded from all general discovery channels regardless of other settings. Link sharing stays independently configurable.</StageNote> : null}
      </div>

      <div className="psh-stg__block">
        <label className="psh-swz__field">
          <span className="psh-swz__label">
            Discovery Audience <span className="psh-swz__opt">Optional</span>
          </span>
          <span className="psh-swz__selectWrap">
            <select
              className="psh-swz__input psh-swz__select"
              value={draft.discAudience}
              onChange={(e) => set({ discAudience: e.target.value })}
            >
              <option value="everyone">Everyone</option>
              <option value="locations" disabled>
                Relevant locations — not available yet
              </option>
            </select>
            <IconChevronDown size={16} aria-hidden="true" />
          </span>
          <span className="psh-swz__hintText">
            Affects recommendation targeting only — it never restricts ordinary access. Location-based
            recommendations stay unavailable until existing infrastructure supports them.
          </span>
        </label>
      </div>

      <div className="psh-stg__preview" aria-label="Live discovery preview">
        <div className="psh-stg__previewHead">
          <span className="psh-swz__label psh-swz__label--plain">Discovery Preview</span>
          <MiniTabs
            ariaLabel="Discovery preview view"
            value={tab}
            onChange={setTab}
            options={[
              { id: 'gundua', label: 'Gundua' },
              { id: 'search', label: 'Search Results' },
              { id: 'link', label: 'Shared Link' },
            ]}
          />
        </div>
        <div className="psh-stg__previewBody">
          {tab === 'gundua' ? (
            appearGundua ? (
              <div className="psh-stg__dCard">
                <span className="psh-stg__dAv" data-tone={draft.cover || 'green'} aria-hidden="true" />
                <span>
                  <strong>{name}</strong>
                  <span className="psh-stg__vHandle">{handle}</span>
                  <span className="psh-stg__dMeta">Listed in Communities · {draft.category || 'General'}</span>
                </span>
              </div>
            ) : (
              <p className="psh-stg__vLine">This community does not appear in Gundua.</p>
            )
          ) : tab === 'search' ? (
            appearSearch ? (
              <div className="psh-stg__dSearch">
                <IconSearchSmall size={16} aria-hidden="true" />
                <span>{name}</span>
                <span className="psh-stg__dMeta">{handle}</span>
              </div>
            ) : (
              <p className="psh-stg__vLine">This community does not appear in general search results.</p>
            )
          ) : (
            <div className="psh-stg__dLink">
              <IconLink size={16} aria-hidden="true" />
              <code>{handle}</code>
              <p className="psh-stg__vLine">
                {draft.discLink
                  ? 'Link sharing is enabled. Opening the link still enforces Stage 2 access and membership rules.'
                  : 'Link sharing is disabled — the direct link will not be shared from PasiHai.'}
              </p>
              <p className="psh-stg__vLine">
                Recommendations: {appearRecs ? 'enabled (category context)' : 'off'}
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}

/* ════════════════════════════════════════════════════════════
   STAGE 4 — MEMBERSHIP SETTINGS
   ════════════════════════════════════════════════════════════ */

const SUGGESTED_QUESTION = 'Why would you like to join this Community?'

export function CommunityMembershipStep({ draft, set, vis }) {
  const effVis = vis || 'public'
  const policy = draft.joinPolicy || 'open'
  const questions = Array.isArray(draft.joinQuestions) ? draft.joinQuestions : []
  const action = ACCESS_ACTION[policy] || ACCESS_ACTION.open

  const setQuestions = (list) => set({ joinQuestions: list })

  const addQuestion = () => {
    setQuestions([...questions, { id: `q${Date.now()}`, text: '', required: false }])
  }
  const editQuestion = (id, patch) => setQuestions(questions.map((q) => (q.id === id ? { ...q, ...patch } : q)))
  const removeQuestion = (id) => setQuestions(questions.filter((q) => q.id !== id))
  const moveQuestion = (i, dir) => {
    const j = i + dir
    if (j < 0 || j >= questions.length) return
    const next = [...questions]
    ;[next[i], next[j]] = [next[j], next[i]]
    setQuestions(next)
  }

  const toggleJoinQuestions = (on) => {
    set({ joinQEnabled: on, joinQuestions: on && questions.length === 0 ? [{ id: 'q1', text: SUGGESTED_QUESTION, required: true }] : questions })
  }

  const limitOk =
    !draft.limitEnabled ||
    (/^\d+$/.test(String(draft.limitValue || '')) && Number(draft.limitValue) >= 1)

  return (
    <div className="psh-swz__pane">
      <div className="psh-stg__block">
        <p className="psh-swz__label psh-swz__label--plain">Membership Requirements</p>
        <div role="radiogroup" aria-label="Membership Requirements" className="psh-stg__grid">
          <OptCard on={draft.memRequirement === 'everyone'} title="Everyone" desc="No additional eligibility requirements — people join or apply per the Stage 2 policy." Icon={IconPeople} onClick={() => set({ memRequirement: 'everyone' })} />
          <OptCard on={draft.memRequirement === 'profile'} title="Complete Profile Required" desc="Members need the necessary existing profile information first (display name and bio). Missing information is clearly identified." Icon={IconCheck} onClick={() => set({ memRequirement: 'profile' })} />
          <OptCard on={draft.memRequirement === 'additional'} title="Additional Requirements" desc="Configure extra eligibility checks using existing verification infrastructure only — no invented identity checks." Icon={IconShield} onClick={() => set({ memRequirement: 'additional' })} />
        </div>
        {draft.memRequirement === 'additional' ? (
          <StageNote>Supported additional checks are listed here once existing verification infrastructure is confirmed — no parallel system is created during creation.</StageNote>
        ) : null}
      </div>

      <div className="psh-stg__block">
        <Toggle
          label="Membership application questions"
          hint="Optional. Answers stay with the membership request and are visible only to authorized reviewers."
          checked={!!draft.joinQEnabled}
          onChange={toggleJoinQuestions}
        />
        {draft.joinQEnabled ? (
          <div className="psh-stg__questions">
            {questions.map((q, i) => (
              <div key={q.id} className="psh-stg__qRow">
                <input
                  className="psh-swz__input"
                  value={q.text}
                  maxLength={200}
                  placeholder="Ask applicants something useful…"
                  aria-label={`Join question ${i + 1}`}
                  onChange={(e) => editQuestion(q.id, { text: e.target.value })}
                />
                <label className="psh-stg__qReq">
                  <input type="checkbox" checked={!!q.required} onChange={(e) => editQuestion(q.id, { required: e.target.checked })} />
                  Required
                </label>
                <span className="psh-stg__qBtns">
                  <button type="button" className="psh-stg__qBtn" aria-label={`Move question ${i + 1} up`} disabled={i === 0} onClick={() => moveQuestion(i, -1)}>↑</button>
                  <button type="button" className="psh-stg__qBtn" aria-label={`Move question ${i + 1} down`} disabled={i === questions.length - 1} onClick={() => moveQuestion(i, 1)}>↓</button>
                  <button type="button" className="psh-stg__qBtn" aria-label={`Remove question ${i + 1}`} onClick={() => removeQuestion(q.id)}>
                    <IconClose size={13} />
                  </button>
                </span>
              </div>
            ))}
            <button type="button" className="psh-swz__upBtn" onClick={addQuestion}>
              <IconPlus size={14} aria-hidden="true" /> Add question
            </button>
            {policy === 'invite' ? (
              <StageNote>Invitation-only communities are never forced through a public application workflow.</StageNote>
            ) : null}
          </div>
        ) : null}
      </div>

      <div className="psh-stg__block">
        <p className="psh-swz__label psh-swz__label--plain">Who can invite members</p>
        <div role="radiogroup" aria-label="Invitation permission" className="psh-stg__grid">
          <OptCard on={draft.invitePerm === 'owner'} title="Owner Only" desc="Only the Community Owner can invite new people." onClick={() => set({ invitePerm: 'owner' })} />
          <OptCard on={draft.invitePerm === 'admins'} title="Owner and Authorized Admins" desc="Owner and Admins with the invitation permission can invite. Recommended default." onClick={() => set({ invitePerm: 'admins' })} />
          <OptCard on={draft.invitePerm === 'members'} title="All Members" desc="Every existing member can invite, with existing rate limits and abuse protection. Invitations still follow Stage 2 rules." onClick={() => set({ invitePerm: 'members' })} />
        </div>
      </div>

      <div className="psh-stg__block">
        <p className="psh-swz__label psh-swz__label--plain">Membership Capacity</p>
        <div role="radiogroup" aria-label="Membership capacity" className="psh-stg__grid">
          <OptCard on={!draft.limitEnabled} title="Unlimited" desc="No additional member limit. Recommended default." onClick={() => set({ limitEnabled: false })} />
          <OptCard on={!!draft.limitEnabled} title="Limited Capacity" desc="Set a maximum number of active members. Pending requests and invitations never count as active members." onClick={() => set({ limitEnabled: true, limitValue: draft.limitValue || '100' })} />
        </div>
        {draft.limitEnabled ? (
          <label className="psh-swz__field">
            <span className="psh-swz__label">Maximum members</span>
            <input
              className="psh-swz__input"
              inputMode="numeric"
              value={draft.limitValue}
              aria-invalid={limitOk ? undefined : 'true'}
              onChange={(e) => set({ limitValue: e.target.value.replace(/[^\d]/g, '') })}
            />
            <span className={limitOk ? 'psh-swz__hintText' : 'psh-swz__fieldErr'}>
              {limitOk ? 'Positive whole number — joining pauses at capacity.' : 'Enter a positive whole number (1 or more).'}
            </span>
          </label>
        ) : null}
      </div>

      <div className="psh-stg__block">
        <Toggle label="Welcome message" hint="Shown once to newly approved or joined members at the appropriate point in the membership lifecycle." checked={!!draft.welcomeEnabled} onChange={(v) => set({ welcomeEnabled: v })} />
        {draft.welcomeEnabled ? (
          <label className="psh-swz__field">
            <span className="psh-swz__label">Welcome message</span>
            <textarea
              className="psh-swz__input psh-swz__area"
              rows={3}
              maxLength={500}
              value={draft.welcomeText}
              onChange={(e) => set({ welcomeText: e.target.value })}
            />
            <span className="psh-swz__counter">{(draft.welcomeText || '').length}/500</span>
          </label>
        ) : null}
      </div>

      <div className="psh-stg__block">
        <Toggle
          label="Require Community Guidelines acknowledgement"
          hint="Members explicitly accept the guidelines before membership is finalized. Version-aware acknowledgement is recorded once guidelines infrastructure supports it."
          checked={!!draft.guidelinesAck}
          onChange={(v) => set({ guidelinesAck: v })}
        />
        {!draft.guidelinesAck ? <StageNote>Guidelines acknowledgement is optional — membership is not blocked on a checkbox.</StageNote> : null}
      </div>

      {/* Membership preview — hakuna ombi halisi */}
      <div className="psh-stg__preview" aria-label="Membership preview">
        <div className="psh-stg__previewHead">
          <span className="psh-swz__label psh-swz__label--plain">Applicant Experience Preview</span>
        </div>
        <div className="psh-stg__previewBody">
          <p className="psh-stg__vLine">
            {draft.memRequirement === 'everyone'
              ? 'No additional eligibility requirements.'
              : draft.memRequirement === 'profile'
                ? 'Applicants need a complete profile (display name and bio).'
                : 'Additional requirements apply once supported checks are configured.'}
          </p>
          {draft.joinQEnabled && questions.length ? (
            <ul className="psh-stg__rules">
              {questions.map((q) => (
                <li key={q.id}>{q.text || 'Untitled question'}{q.required ? ' *' : ''}</li>
              ))}
            </ul>
          ) : null}
          {draft.guidelinesAck ? <p className="psh-stg__vLine">Applicants accept the Community Guidelines before joining.</p> : null}
          <button type="button" className="psh-stg__vAction" disabled aria-label={`Visitor action: ${action.label}`}>
            {action.label}
          </button>
          <StageNote>Preview only — no membership request is created.</StageNote>
        </div>
      </div>
    </div>
  )
}

/* ════════════════════════════════════════════════════════════
   STAGE 5 — PUBLISHING (sehemu ya ziada; A/B/C + media tayari
   zipo kwenye hatua ya chaguzi ya SpaceWizard)
   ════════════════════════════════════════════════════════════ */

const FORMAT_OPTIONS = [
  { key: 'text', label: 'Text Posts', Icon: IconText },
  { key: 'photos', label: 'Photos', Icon: IconImage },
  { key: 'videos', label: 'Videos', Icon: IconSpark },
  { key: 'articles', label: 'Articles', Icon: IconComment },
  { key: 'polls', label: 'Polls', Icon: IconPoll },
]

export function CommunityPublishingExtra({ draft, set }) {
  const formats = draft.formats || {}
  const setFormat = (k, v) => set({ formats: { ...formats, [k]: v } })
  return (
    <>
      <div className="psh-stg__block">
        <p className="psh-swz__label psh-swz__label--plain">Allowed Publishing Formats</p>
        <div className="psh-stg__toggles">
          {FORMAT_OPTIONS.map((f) => (
            <Toggle
              key={f.key}
              label={f.label}
              hint={formats[f.key] === false ? 'Disabled — hidden from the composer.' : 'Available in the community composer.'}
              checked={formats[f.key] !== false}
              onChange={(v) => setFormat(f.key, v)}
            />
          ))}
        </div>
        <StageNote>Disabling a format never deletes existing published content. Unsupported formats are not shown.</StageNote>
      </div>

      <div className="psh-stg__block">
        <p className="psh-swz__label psh-swz__label--plain">Comments</p>
        <div role="radiogroup" aria-label="Comment permission" className="psh-stg__grid">
          <OptCard on={(draft.commentsPerm || 'all') === 'all'} title="All Members" desc="Approved members can comment on eligible posts." onClick={() => set({ commentsPerm: 'all' })} />
          <OptCard on={draft.commentsPerm === 'admins'} title="Admins Only" desc="Only authorized Admins can comment." onClick={() => set({ commentsPerm: 'admins' })} />
          <OptCard on={draft.commentsPerm === 'off'} title="Comments Disabled" desc="No new comments on community posts. Existing comments are preserved. Group chat is unaffected." onClick={() => set({ commentsPerm: 'off' })} />
        </div>
      </div>

      <div className="psh-stg__toggles">
        <Toggle label="Allow Reactions" hint="Members can react to eligible posts using existing reaction types. Historical reactions are preserved when disabled." checked={draft.reactionsOn !== false} onChange={(v) => set({ reactionsOn: v })} />
        <Toggle label="Allow Post Sharing" hint="Sharing keeps original author attribution and source community. Private content never becomes public through a share." checked={draft.sharingOn !== false} onChange={(v) => set({ sharingOn: v })} />
        <Toggle label="Enable Member Reporting" hint="Members can report inappropriate posts using the existing moderation and reporting infrastructure." checked={draft.reportingOn !== false} onChange={(v) => set({ reportingOn: v })} />
      </div>

      <div className="psh-stg__block">
        <p className="psh-swz__label psh-swz__label--plain">Editing & Deletion</p>
        <div role="radiogroup" aria-label="Post edit permission" className="psh-stg__grid">
          <OptCard on={(draft.editPerm || 'author') === 'author'} title="Post Author and Authorized Admins" desc="Authors edit or delete their own posts; Admins moderate per assigned permissions. Owner retains ultimate control." onClick={() => set({ editPerm: 'author' })} />
          <OptCard on={draft.editPerm === 'admins'} title="Admins Only" desc="Only authorized Admins and the Owner can edit or delete published posts." onClick={() => set({ editPerm: 'admins' })} />
        </div>
        <StageNote>Ownership and role checks are enforced on the backend — moderation stays separate from ordinary editing.</StageNote>
      </div>

      <div className="psh-stg__block">
        <label className="psh-swz__field psh-swz__field--inline">
          <span className="psh-swz__label">Community language</span>
          <span className="psh-swz__selectWrap">
            <select className="psh-swz__input psh-swz__select" value={draft.lang || 'English'} onChange={(e) => set({ lang: e.target.value })}>
              <option value="English">English</option>
              <option value="Kiswahili">Kiswahili</option>
            </select>
            <IconChevronDown size={16} aria-hidden="true" />
          </span>
        </label>
      </div>
    </>
  )
}

/* ════════════════════════════════════════════════════════════
   STAGE 6 — COMMUNITY FEATURES
   ════════════════════════════════════════════════════════════ */

export const FEATURE_LIST = [
  { key: 'featEvents', label: 'Events', hint: 'Community Events section — create and manage events with existing event functionality.', Icon: IconCalendarAdd, nav: 'Events' },
  { key: 'featMedia', label: 'Media Library', hint: 'Photos and videos published in the community, respecting each post’s privacy.', Icon: IconImage, nav: 'Media' },
  { key: 'featMembers', label: 'Member Directory', hint: 'Member listing and search using existing membership data and profile privacy.', Icon: IconPeople, nav: 'Members' },
  { key: 'featPinned', label: 'Pinned Posts', hint: 'Authorized users pin important posts for easy reference — reuses post records.', Icon: IconPin },
  { key: 'featAnnouncements', label: 'Announcements', hint: 'Owner and authorized Admins publish official announcements — same feed, distinct presentation.', Icon: IconMegaphone },
  { key: 'featPolls', label: 'Polls', hint: 'Polls as a publishing format — respects Stage 5 formats and voting rules.', Icon: IconPoll },
  { key: 'featSearch', label: 'Community Search', hint: 'Search inside the community using existing search infrastructure, respecting visibility.', Icon: IconSearchSmall },
  { key: 'featFeatured', label: 'Featured Content', hint: 'Authorized users highlight selected content — distinct from Pinned Posts, same post records.', Icon: IconSpark },
]

export function CommunityFeaturesStep({ draft, set }) {
  const on = (k) => draft[k] !== false
  const homeSections = [
    { key: 'featFeatured', label: 'Featured Content' },
    { key: 'featAnnouncements', label: 'Announcements' },
    { key: 'featPinned', label: 'Pinned Posts' },
    { key: null, label: 'Recent Community Posts' },
    { key: 'featEvents', label: 'Upcoming Events' },
    { key: 'featMedia', label: 'Recent Media' },
    { key: null, label: 'Groups preview' },
    { key: null, label: 'Community activity summary' },
  ]
  const navTabs = [
    { label: 'Home' },
    { label: 'Posts' },
    { label: 'Groups' },
    { label: 'About' },
    { label: 'Members', key: 'featMembers' },
    { label: 'Media', key: 'featMedia' },
    { label: 'Events', key: 'featEvents' },
  ]

  return (
    <div className="psh-swz__pane">
      <div className="psh-stg__block">
        <p className="psh-swz__label psh-swz__label--plain">Community Features</p>
        <div className="psh-stg__toggles">
          {FEATURE_LIST.map((f) => (
            <Toggle key={f.key} label={f.label} hint={f.hint} checked={on(f.key)} onChange={(v) => set({ [f.key]: v })} />
          ))}
        </div>
        <StageNote>
          Pinned Posts keep important items easy to find; Featured Content highlights selected items for
          extra visibility. Both reference the same post records — never duplicate publications.
        </StageNote>
      </div>

      <div className="psh-stg__preview" aria-label="Navigation and home preview">
        <div className="psh-stg__previewHead">
          <span className="psh-swz__label psh-swz__label--plain">Navigation & Home Preview</span>
        </div>
        <div className="psh-stg__previewBody">
          <div className="psh-stg__navRow" aria-label="Community navigation">
            {navTabs
              .filter((t) => !t.key || on(t.key))
              .map((t) => (
                <span key={t.label} className="psh-stg__navTab">
                  {t.label}
                </span>
              ))}
          </div>
          <p className="psh-stg__vLine">Home sections:</p>
          <ul className="psh-stg__rules">
            {homeSections
              .filter((s) => !s.key || on(s.key))
              .map((s) => (
                <li key={s.label}>{s.label}</li>
              ))}
          </ul>
          <StageNote>Sections appear only when the feature is enabled and eligible content exists — no empty or broken sections.</StageNote>
        </div>
      </div>
    </div>
  )
}

/* ════════════════════════════════════════════════════════════
   STAGE 7 — OPTIONAL GROUP SETUP (default: Add Groups Later)
   ════════════════════════════════════════════════════════════ */

export function CommunityGroupsStep({ draft, set }) {
  return (
    <div className="psh-swz__pane">
      <div className="psh-stg__block">
        <p className="psh-swz__title psh-stg__stageTitle">Groups in Your Community</p>
        <p className="psh-swz__sub">Groups are optional. You can create and manage Groups anytime after your Community has been created.</p>
        <div role="radiogroup" aria-label="Group setup choice" className="psh-stg__grid">
          <OptCard
            on={(draft.groupsChoice || 'later') === 'later'}
            title="Add Groups Later"
            desc="Skip Group setup during Community creation. Continue directly — Group creation stays available any time afterwards."
            Icon={IconCheck}
            onClick={() => set({ groupsChoice: 'later' })}
          />
          <OptCard
            on={draft.groupsChoice === 'none'}
            title="I Don't Need Groups Right Now"
            desc="Continue without Groups. This never disables the ability to create Groups later."
            Icon={IconPeople}
            onClick={() => set({ groupsChoice: 'none' })}
          />
        </div>
        <StageNote>
          No Group is created inside this wizard. Groups created later from inside the community use the
          existing Group creation workflow and stay independently functional (identity, members, privacy,
          chat). Standalone groups are unaffected.
        </StageNote>
      </div>
    </div>
  )
}

/* ════════════════════════════════════════════════════════════
   STAGE 8 — GLOBAL MEDIA INTEGRATION (default OFF)
   ════════════════════════════════════════════════════════════ */

export function CommunityMediaStep({ draft, set }) {
  const on = !!draft.globalMedia
  return (
    <div className="psh-swz__pane">
      <div className="psh-stg__block">
        <p className="psh-swz__title psh-stg__stageTitle">Global Media Integration</p>
        <p className="psh-swz__sub">
          Connect your Community to Global Media and allow selected content to reach a wider audience.
        </p>
        <p className="psh-swz__blockTitle">Media ya umma (hiari)</p>
        <div role="radiogroup" aria-label="Enable Global Media" className="psh-stg__grid">
          <OptCard
            on={!on}
            title="Disabled (default)"
            desc="No community content is eligible for Global Media distribution. Community creation proceeds normally. Recommended."
            Icon={IconShield}
            onClick={() => set({ globalMedia: false })}
          />
          <OptCard
            on={on}
            title="Enable Global Media"
            desc="Permission to use the feature — not blanket consent. Sharing always requires an explicit action by an authorized Owner or Admin on an eligible public post."
            Icon={IconSpark}
            onClick={() => set({ globalMedia: true })}
          />
        </div>
        <ul className="psh-stg__rules">
          <li>Only eligible public posts may ever be considered — private content is never distributed.</li>
          <li>Original author attribution, source community and the original post reference are preserved.</li>
          <li>Moderation status, visibility and deletion rules are always respected; ineligible posts stop being distributed.</li>
          <li>You can change this later in Community Settings without recreating the Community.</li>
        </ul>
        <StageNote>Skipping this step is fine — Global Media never blocks Community creation.</StageNote>
      </div>
    </div>
  )
}

/* ════════════════════════════════════════════════════════════
   STAGE 9 — MODERATION & COMMUNITY SAFETY
   ════════════════════════════════════════════════════════════ */

export function CommunityModerationStep({ draft, set }) {
  const [advOpen, setAdvOpen] = useState(false)
  return (
    <div className="psh-swz__pane">
      <div className="psh-stg__block">
        <p className="psh-swz__label psh-swz__label--plain">Safe Defaults</p>
        <div className="psh-stg__toggles">
          <Toggle label="Member Reporting — ON" hint="Members report eligible posts and comments with appropriate reasons. Reports are stored securely and visible only to authorized reviewers." checked={draft.modReporting !== false} onChange={(v) => set({ modReporting: v })} />
          <Toggle label="Spam Protection — ON" hint="Reuses existing PasiHai rate limits and abuse controls. No duplicate spam-detection service and no silent deletion of legitimate content." checked={draft.modSpam !== false} onChange={(v) => set({ modSpam: v })} />
          <Toggle label="Admin Moderation — ON" hint="Authorized Admins review reports within their assigned permissions. The Owner retains ultimate moderation authority." checked={draft.modAdmin !== false} onChange={(v) => set({ modAdmin: v })} />
        </div>
      </div>

      <div className="psh-stg__block">
        <label className="psh-swz__field">
          <span className="psh-swz__label">
            Community Guidelines <span className="psh-swz__opt">Optional</span>
          </span>
          <textarea
            className="psh-swz__input psh-swz__area"
            rows={4}
            maxLength={2000}
            placeholder="Add guidelines for your community (optional — you can do this after creation too)."
            value={draft.guidelinesText || ''}
            onChange={(e) => set({ guidelinesText: e.target.value })}
          />
          <span className="psh-swz__counter">{(draft.guidelinesText || '').length}/2000</span>
          <span className="psh-swz__hintText">
            Custom guidelines are never required to create the community. Acknowledgement is configured in
            Stage 4.
          </span>
        </label>
      </div>

      <div className="psh-swz__adv">
        <button type="button" className="psh-swz__advToggle" aria-expanded={advOpen} onClick={() => setAdvOpen((v) => !v)}>
          Advanced Moderation Settings (optional)
          <IconChevronDown size={15} aria-hidden="true" />
        </button>
        {advOpen ? (
          <div className="psh-swz__advBody">
            <label className="psh-swz__field">
              <span className="psh-swz__label">Restricted words and phrases</span>
              <textarea
                className="psh-swz__input psh-swz__area"
                rows={3}
                placeholder="One phrase per line (optional)"
                value={draft.restrictedWords || ''}
                onChange={(e) => set({ restrictedWords: e.target.value })}
              />
              <span className="psh-swz__hintText">Applied by the moderation pipeline once configured after creation.</span>
            </label>
            <Toggle
              label="New-member posting restrictions"
              hint="Hold posts from brand-new members for review using the existing approval workflow."
              checked={!!draft.newMemberPosts}
              onChange={(v) => set({ newMemberPosts: v })}
            />
            <StageNote>
              Member warnings, temporary restrictions and suspension capabilities are reported as gaps —
              they appear here only once existing architecture supports them. No parallel moderation system
              is created.
            </StageNote>
          </div>
        ) : null}
      </div>

      <StageNote>
        Reports are handled through the existing reporting and moderation workspace; reporter identity is
        never exposed to unauthorized users.
      </StageNote>
    </div>
  )
}
