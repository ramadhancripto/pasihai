// ══════════════════════════════════════════════════════════════
// PASIHAI — PRIVATE CHANNEL · PAGE 3: MEMBERSHIP CONFIGURATION
//
//   · Approval authority (3) · Application questions toggle+text
//   · Capacity (none/100/500/1000/custom) · Member invite perms
//     (effective-consistent na Page2) · Directory/profile visibility
//   · Welcome message (shared field na Page6) · Duration
//     (temporary: haijaandaliwa backend — imezuiwa, si ya kubuni)
//   · Preview: Applicant / Approved member (UI only)
// ══════════════════════════════════════════════════════════════

import { useEffect, useState } from 'react'
import { IconCheck, IconLock, IconTimer } from '../icons.jsx'
import {
  PC_APPROVAL_AUTHORITY,
  PC_CAPACITY_OPTIONS,
  PC_MEMBER_DIR_VISIBILITY,
  PC_MEMBER_INVITE_PERMS,
  PC_MEMBER_PROFILE_VISIBILITY,
} from './pcOptions.js'
import { PcOptions, PcSection, PcTabs, PcToggle } from './PcUi.jsx'

export default function Page3Membership({ draft, setDraft }) {
  const set = (patch) => setDraft(patch)
  const previewMode = draft.__p3Preview || 'applicant'
  const [submitPreview, setSubmitPreview] = useState(false)

  useEffect(() => {
    setSubmitPreview(false)
  }, [previewMode])

  const invitationsOff = draft.whoCanInvite === 'disabled'
  const accessLabel =
    draft.accessPolicy === 'request'
      ? 'Request to Join — approval required'
      : draft.accessPolicy === 'invitation'
        ? 'Invitation only'
        : 'Private invitation link'

  return (
    <div className="psh-pcw__page">
      <PcSection
        title="Membership approval authority"
        hint="Enforced server-side. Moderators receive only explicitly granted permissions — no automatic elevation."
      >
        <PcOptions
          name="Membership approval authority"
          value={draft.approvalAuthority}
          onChange={(id) => set({ approvalAuthority: id })}
          options={PC_APPROVAL_AUTHORITY}
        />
      </PcSection>

      <PcSection title="Application questions">
        <PcToggle
          id="pcw-app-questions"
          label="Require applicants to answer questions"
          hint="Responses are stored with the membership request and shown only to authorized reviewers."
          checked={draft.appQuestionsEnabled}
          onChange={(on) => set({ appQuestionsEnabled: on })}
        />
        {draft.appQuestionsEnabled ? (
          <div className="psh-pcw__subOpts">
            <label className="psh-pcw__label" htmlFor="pcw-app-question">
              Question shown to applicants
            </label>
            <textarea
              id="pcw-app-question"
              className="psh-pcw__input psh-pcw__input--area"
              rows={2}
              maxLength={300}
              value={draft.appQuestion}
              onChange={(e) => set({ appQuestion: e.target.value })}
            />
            <span className="psh-pcw__counter">{draft.appQuestion.trim().length}/300</span>
          </div>
        ) : null}
      </PcSection>

      <PcSection
        title="Maximum member capacity"
        hint="Capacity is checked and enforced on approval — concurrent approvals cannot exceed the limit."
      >
        <PcOptions
          name="Maximum member capacity"
          value={draft.capacity}
          onChange={(id) => set({ capacity: id })}
          options={PC_CAPACITY_OPTIONS}
        />
        {draft.capacity === 'custom' ? (
          <div className="psh-pcw__subOpts">
            <label className="psh-pcw__label" htmlFor="pcw-capacity">
              Custom limit (1–100000)
            </label>
            <input
              id="pcw-capacity"
              className="psh-pcw__input"
              type="number"
              min={1}
              max={100000}
              value={draft.capacityCustom}
              onChange={(e) => set({ capacityCustom: e.target.value === '' ? '' : Number(e.target.value) })}
            />
          </div>
        ) : null}
      </PcSection>

      <PcSection
        title="Member invitation permissions"
        hint="Cannot bypass Page 2 — if invitations are disabled there, no invitation permission takes effect."
      >
        <PcOptions
          name="Member invitation permissions"
          value={draft.memberInvitePerms}
          onChange={(id) => set({ memberInvitePerms: id })}
          options={PC_MEMBER_INVITE_PERMS}
        />
        {invitationsOff ? (
          <p className="psh-pcw__note is-warn">
            Effective state: <strong>invitations disabled (Page 2)</strong> — this selection has
            no effect until invitations are re-enabled on Page 2.
          </p>
        ) : null}
      </PcSection>

      <PcSection title="Member directory visibility">
        <PcOptions
          name="Member directory visibility"
          value={draft.memberDirVisibility}
          onChange={(id) => set({ memberDirVisibility: id })}
          options={PC_MEMBER_DIR_VISIBILITY}
        />
        <span className="psh-pcw__hint">
          Enforced in backend queries — unauthorized users must not enumerate members.
        </span>
      </PcSection>

      <PcSection title="Member profile visibility">
        <PcOptions
          name="Member profile visibility"
          value={draft.memberProfileVisibility}
          onChange={(id) => set({ memberProfileVisibility: id })}
          options={PC_MEMBER_PROFILE_VISIBILITY}
        />
        <span className="psh-pcw__hint">
          Separate from directory visibility; existing PasiHai profile privacy rules still apply.
        </span>
      </PcSection>

      <PcSection
        title="Welcome message"
        hint="Sent once when an applicant becomes an approved member — never to pending applicants, never repeated."
      >
        <PcToggle
          id="pcw-welcome-p3"
          label="Show welcome message"
          checked={draft.welcomeEnabled}
          onChange={(on) => set({ welcomeEnabled: on })}
        />
        {draft.welcomeEnabled ? (
          <div className="psh-pcw__subOpts">
            <label className="psh-pcw__label" htmlFor="pcw-welcome-text-p3">
              Welcome text
            </label>
            <textarea
              id="pcw-welcome-text-p3"
              className="psh-pcw__input psh-pcw__input--area"
              rows={3}
              maxLength={500}
              value={draft.welcomeText}
              onChange={(e) => set({ welcomeText: e.target.value })}
            />
            <span className="psh-pcw__counter">{draft.welcomeText.trim().length}/500</span>
          </div>
        ) : null}
      </PcSection>

      <PcSection title="Membership duration">
        <PcOptions
          name="Membership duration"
          value={draft.membershipDuration}
          onChange={(id) => set({ membershipDuration: id })}
          options={[
            { id: 'ongoing', label: 'Ongoing membership', hint: 'Continues until the member leaves or is removed by authorized management.' },
            {
              id: 'temporary',
              label: 'Temporary membership',
              hint: 'Active membership ends after the number of days below. Expiry is checked on every action, not by a browser timer.',
            },
          ]}
        />
        {draft.membershipDuration === 'temporary' ? (
          <label className="psh-pcw__field">
            <span>Days until expiry</span>
            <input
              className="psh-pcw__input"
              type="number"
              min={1}
              max={365}
              value={draft.membershipDays || 30}
              onChange={(e) => set({ membershipDays: Number(e.target.value) })}
            />
          </label>
        ) : (
          <p className="psh-pcw__note">
            <IconTimer size={14} /> Ongoing membership has no automatic expiry.
          </p>
        )}
      </PcSection>

      {/* ── Preview: Applicant / Approved member ─────────────── */}
      <PcSection title="Membership experience preview" hint="Illustrative only — no real request is created.">
        <PcTabs
          label="Preview mode"
          value={previewMode}
          onChange={(id) => set({ __p3Preview: id })}
          options={[
            { id: 'applicant', label: 'Applicant view' },
            { id: 'member', label: 'Approved member view' },
          ]}
        />
        <div className="psh-pcw__pvCard psh-pcw__pvCard--flat">
          <div className="psh-pcw__pvBody">
            <span className="psh-pcw__pvPrivate">
              <IconLock size={11} /> Private
            </span>
            <h3 className="psh-pcw__pvName">{draft.name.trim() || 'Your channel name'}</h3>
            <p className="psh-pcw__pvHandle">{draft.username ? `@${draft.username}` : '@username'}</p>

            {previewMode === 'applicant' ? (
              <>
                <p className="psh-pcw__pvNotice">{accessLabel}</p>
                {draft.appQuestionsEnabled ? (
                  <div className="psh-pcw__pvQa">
                    <p className="psh-pcw__pvPostLabel">{draft.appQuestion.trim()}</p>
                    <span className="psh-pcw__input psh-pcw__input--area is-fake" aria-hidden="true">
                      Applicant response…
                    </span>
                  </div>
                ) : null}
                <p className="psh-pcw__pvDesc">
                  {draft.accessPolicy === 'request'
                    ? 'Your request will be reviewed by the channel owner. Pending requests do not grant access.'
                    : 'Access is granted only through the configured authorized process.'}
                </p>
                <span className="psh-pcw__pvAction">
                  {draft.accessPolicy === 'request' ? 'Submit Membership Request (preview)' : 'Continue (preview)'}
                </span>
                <p className="psh-pcw__pvHint">Preview only — nothing is submitted.</p>
              </>
            ) : (
              <>
                <p className="psh-pcw__pvStatus">
                  <IconCheck size={13} /> Approved member · active access
                </p>
                {draft.welcomeEnabled ? (
                  <div className="psh-pcw__pvWelcome">
                    <p className="psh-pcw__pvPostLabel">Welcome message</p>
                    <p className="psh-pcw__pvPostText">{draft.welcomeText.trim()}</p>
                  </div>
                ) : null}
                <p className="psh-pcw__pvDesc">
                  Member directory:{' '}
                  {draft.memberDirVisibility === 'all'
                    ? 'visible to all approved members'
                    : draft.memberDirVisibility === 'owner_admins'
                      ? 'owner and authorized admins only'
                      : 'hidden'}
                  .
                </p>
                <p className="psh-pcw__pvMembers">
                  <IconLock size={12} /> Private access confirmed for approved members only
                </p>
              </>
            )}
          </div>
        </div>
        <span className="u-sr" aria-live="polite">
          {submitPreview ? 'Preview submitted' : ''}
        </span>
      </PcSection>
    </div>
  )
}
