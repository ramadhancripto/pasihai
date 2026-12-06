// ══════════════════════════════════════════════════════════════
// PASIHAI — PRIVATE CHANNEL · PAGE 6: ENGAGEMENT & SAFETY
//
//   · Comments/Reactions/Sharing/Mentions (4 kila moja; default
//     "All approved members") · Comments heshimu Page5 (restrictive)
//   · Moderation authority (3 — Owner + Admins + Moderators default)
//   · Content filtering · Reporting · Blocking (default on)
//   · Welcome message (shared field na Page3)
//   · Preview: Member · Moderator · Admin (heshimu Page4)
//
// Hakuna duplicate moderation/reporting system — hizi ni
// configuration ya mifumo ILIYOPO; backend limits zinadokumentwa.
// ══════════════════════════════════════════════════════════════

import { IconCheck, IconClose, IconShield } from '../icons.jsx'
import {
  PC_MEMBER_PERMS,
  PC_MODERATION_AUTHORITY,
  adminsActive,
  effectiveCommentPerms,
  modsActive,
} from './pcOptions.js'
import { PcOptions, PcSection, PcTabs, PcToggle } from './PcUi.jsx'

const PERM_LABEL = {
  all: 'All approved members',
  mods: 'Owner, Admins and Moderators',
  owner_admins: 'Owner and Admins only',
  disabled: 'Disabled',
}

export default function Page6Engagement({ draft, setDraft }) {
  const set = (patch) => setDraft(patch)
  const previewMode = draft.__p6Preview || 'member'
  const commentsOff = !draft.commentsEnabled
  const effComments = effectiveCommentPerms(draft)
  const modsCanModerate =
    draft.moderationAuthority === 'owner_admins_mods' &&
    draft.teamStructure === 'owner_admins_mods' &&
    Boolean(draft.modTeamEnabled)
  const adminsCanModerate =
    draft.moderationAuthority !== 'owner' && adminsActive(draft)

  const permOptions = (disabled) =>
    PC_MEMBER_PERMS.map((o) =>
      disabled && o.id !== 'disabled' ? { ...o, disabled: true } : o,
    )

  return (
    <div className="psh-pcw__page">
      <PcSection
        title="Comment permissions"
        hint="Only approved, active members may comment. Page 5 controls whether comments exist at all."
      >
        {commentsOff ? (
          <>
            <div className="psh-pcw__opts is-inactive" aria-disabled="true">
              <p className="psh-pcw__note is-warn">
                Comments are <strong>disabled on Page 5</strong> — they cannot be re-enabled here.
                Effective permission: <strong>disabled</strong>.
              </p>
            </div>
            <PcOptions
              name="Comment permissions (inactive)"
              value="disabled"
              onChange={() => {}}
              options={permOptions(true)}
              disabled
            />
          </>
        ) : (
          <PcOptions
            name="Comment permissions"
            value={draft.commentPerms}
            onChange={(id) => set({ commentPerms: id })}
            options={PC_MEMBER_PERMS}
          />
        )}
      </PcSection>

      <PcSection title="Reaction permissions" hint="Prevent unauthorized reaction creation or removal through direct API calls.">
        <PcOptions
          name="Reaction permissions"
          value={draft.reactionPerms}
          onChange={(id) => set({ reactionPerms: id })}
          options={PC_MEMBER_PERMS}
        />
      </PcSection>

      <PcSection
        title="Post sharing permissions"
        hint="Internal sharing ≠ external sharing: a shared private post never becomes visible to non-members, and no public link may bypass membership authorization."
      >
        <PcOptions
          name="Post sharing permissions"
          value={draft.sharePerms}
          onChange={(id) => set({ sharePerms: id })}
          options={PC_MEMBER_PERMS}
        />
        <p className="psh-pcw__note">
          <IconShield size={14} /> If existing sharing cannot safely support private-channel
          sharing, the configuration is kept and the limitation is reported — never a
          publicly accessible link.
        </p>
      </PcSection>

      <PcSection title="Moderation authority" hint="Moderation actions only — Moderators never inherit Admin privileges. Owner retains final authority.">
        <PcOptions
          name="Moderation authority"
          value={draft.moderationAuthority}
          onChange={(id) => set({ moderationAuthority: id })}
          options={PC_MODERATION_AUTHORITY}
        />
        {draft.moderationAuthority === 'owner_admins_mods' &&
        draft.teamStructure !== 'owner_admins_mods' ? (
          <p className="psh-pcw__hint">
            Note: no Moderator team exists in the current Page 4 structure — this authority takes
            effect once moderators are appointed.
          </p>
        ) : null}
      </PcSection>

      <PcSection title="Automatic content filtering">
        <PcToggle
          id="pcw-filtering"
          label="Automatic content filtering: enabled"
          hint="Flags spam, abusive or rule-breaking content for authorized reviewers — flagged ≠ confirmed abuse. Platform-wide safety protections always stay on."
          checked={draft.contentFiltering}
          onChange={(on) => set({ contentFiltering: on })}
        />
        {!draft.contentFiltering ? (
          <p className="psh-pcw__hint">
            Optional channel filtering is off; platform-wide security and safety protections
            still apply.
          </p>
        ) : null}
      </PcSection>

      <PcSection title="Member reporting">
        <PcToggle
          id="pcw-reporting"
          label="Allow members to report: enabled"
          hint="Reports against posts, comments and member behavior — accessible only to authorized reviewers. A non-member can never reach private content through a report."
          checked={draft.memberReporting}
          onChange={(on) => set({ memberReporting: on })}
        />
      </PcSection>

      <PcSection title="Member blocking">
        <PcToggle
          id="pcw-blocking"
          label="Allow blocking: enabled"
          hint="Reuses existing PasiHai blocking. Blocking never grants administrative authority and cannot bypass Owner/Admin authority."
          checked={draft.memberBlocking}
          onChange={(on) => set({ memberBlocking: on })}
        />
      </PcSection>

      <PcSection title="Welcome message" hint="Shared with Page 3 — delivered once on approval, respecting notification preferences.">
        <PcToggle
          id="pcw-welcome-p6"
          label="Send welcome message: enabled"
          checked={draft.welcomeEnabled}
          onChange={(on) => set({ welcomeEnabled: on })}
        />
        {draft.welcomeEnabled ? (
          <div className="psh-pcw__subOpts">
            <label className="psh-pcw__label" htmlFor="pcw-welcome-text-p6">
              Message
            </label>
            <textarea
              id="pcw-welcome-text-p6"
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

      <PcSection title="Member mentions (@)" hint="Prevent mentions from revealing private membership information to non-members; blocked users are not notified.">
        <PcOptions
          name="Member mentions"
          value={draft.mentionPerms}
          onChange={(id) => set({ mentionPerms: id })}
          options={PC_MEMBER_PERMS}
        />
      </PcSection>

      {/* ── Preview: Member · Moderator · Admin ───────────── */}
      <PcSection title="Engagement & safety preview" hint="Illustrative only — no report, block, comment or notification is created.">
        <PcTabs
          label="Preview mode"
          value={previewMode}
          onChange={(id) => set({ __p6Preview: id })}
          options={[
            { id: 'member', label: 'Member' },
            { id: 'moderator', label: 'Moderator' },
            { id: 'admin', label: 'Admin' },
          ]}
        />
        <div className="psh-pcw__pvCard psh-pcw__pvCard--flat">
          <div className="psh-pcw__pvBody">
            {previewMode === 'member' ? (
              <>
                <ul className="psh-pcw__pvList">
                  <li>Comments: {PERM_LABEL[effComments]}</li>
                  <li>Reactions: {PERM_LABEL[draft.reactionPerms]}</li>
                  <li>Internal sharing: {PERM_LABEL[draft.sharePerms]}</li>
                  <li>Reporting: {draft.memberReporting ? 'available' : 'not available'}</li>
                  <li>Mentions: {PERM_LABEL[draft.mentionPerms]}</li>
                </ul>
              </>
            ) : previewMode === 'moderator' ? (
              <>
                <p className={`psh-pcw__pvStatus ${modsCanModerate ? '' : 'is-warn'}`}>
                  {modsCanModerate ? (
                    <>
                      <IconCheck size={13} /> Moderation authorized (within granted permissions)
                    </>
                  ) : (
                    <>
                      <IconClose size={13} /> Moderation not authorized for Moderators
                    </>
                  )}
                </p>
                <ul className="psh-pcw__pvList">
                  <li>Review reports: {modsCanModerate && draft.memberReporting ? 'yes' : 'no'}</li>
                  <li>Automatic filtering: {draft.contentFiltering ? 'enabled' : 'disabled'}</li>
                  <li>
                    Limitations: {adminsActive(draft) ? 'no Admin privileges (Page 4)' : 'Owner-only team (Page 4)'}
                  </li>
                </ul>
              </>
            ) : (
              <>
                <p className={`psh-pcw__pvStatus ${adminsCanModerate ? '' : 'is-warn'}`}>
                  {adminsCanModerate ? (
                    <>
                      <IconCheck size={13} /> Moderation authorized
                    </>
                  ) : (
                    <>
                      <IconClose size={13} /> Moderation reserved for the Owner
                    </>
                  )}
                </p>
                <ul className="psh-pcw__pvList">
                  <li>Review reports: {draft.memberReporting ? 'yes' : 'no'}</li>
                  <li>Blocking: {draft.memberBlocking ? 'available' : 'off'}</li>
                  <li>Filtering: {draft.contentFiltering ? 'enabled' : 'disabled'}</li>
                  <li>Authority: {PERM_LABEL[draft.moderationAuthority] === 'Disabled' ? 'Owner only' : draft.moderationAuthority === 'owner' ? 'Owner only' : draft.moderationAuthority === 'owner_admins' ? 'Owner and Admins' : 'Owner, Admins and Moderators'}</li>
                </ul>
              </>
            )}
          </div>
        </div>
        <p className="psh-pcw__privacy">
          <IconShield size={15} />
          <span>
            Private content must never be exposed through public sharing, notifications, reports
            or unauthorized user access.
          </span>
        </p>
      </PcSection>
    </div>
  )
}
