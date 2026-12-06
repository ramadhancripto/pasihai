// ══════════════════════════════════════════════════════════════
// PASIHAI — PRIVATE CHANNEL · PAGE 2: PRIVACY & ACCESS
//
//   · Hidden / Discoverable (visibility ILIYOPO ya PasiHai)
//   · Membership access: Request · Invitation · Link
//   · Who can invite (3) · Directory toggle (discoverable pekee)
//   · Invitation links + expiry (backend: tokens hazijaandaliwa —
//     dokumented kama gap; UI haifichi "secure" isiyo ya kweli)
//   · Preview: Non-member / Member (UI only — hakuna content halisi)
//
// HAKUNA channel inayoundwa hapa. Draft = pcOptions validator.
// ══════════════════════════════════════════════════════════════

import { IconLock, IconShield } from '../icons.jsx'
import {
  PC_ACCESS_POLICIES,
  PC_INVITE_PERMISSIONS,
  PC_LINK_EXPIRY,
  PC_PRIVACY_MODES,
} from './pcOptions.js'
import { PcOptions, PcSection, PcToggle, PcTabs } from './PcUi.jsx'

export default function Page2Privacy({ draft, setDraft }) {
  const set = (patch) => setDraft(patch)

  const onPrivacyMode = (id) => {
    const patch = { privacyMode: id }
    if (id === 'hidden') patch.directoryEnabled = false // auto-disable
    set(patch)
  }

  const onWhoCanInvite = (id) => {
    const patch = { whoCanInvite: id }
    if (id === 'disabled') {
      patch.inviteLinksEnabled = false // hakuna links bila ruhusa ya mwitikio
    }
    set(patch)
  }

  const previewMode = draft.__p2Preview || 'nonmember'
  const accessActionLabel =
    draft.accessPolicy === 'request'
      ? 'Request to Join'
      : draft.accessPolicy === 'invitation'
        ? 'Invitation required'
        : 'Private link required'

  return (
    <div className="psh-pcw__page">
      <PcSection
        title="Channel discoverability"
        hint="Controls whether the channel identity is visible to non-members. Internal content stays hidden in both modes."
      >
        <PcOptions
          name="Channel discoverability"
          value={draft.privacyMode}
          onChange={onPrivacyMode}
          options={PC_PRIVACY_MODES}
        />
      </PcSection>

      <PcSection
        title="Membership access policy"
        hint="How prospective members obtain access. Pending, rejected or invalid attempts never receive member permissions."
      >
        <PcOptions
          name="Membership access policy"
          value={draft.accessPolicy}
          onChange={(id) => set({ accessPolicy: id })}
          options={PC_ACCESS_POLICIES}
        />
      </PcSection>

      <PcSection
        title="Who can invite new members?"
        hint="Enforced on the backend — hiding frontend buttons is not the security mechanism."
      >
        <PcOptions
          name="Who can invite new members"
          value={draft.whoCanInvite}
          onChange={onWhoCanInvite}
          options={PC_INVITE_PERMISSIONS}
        />
      </PcSection>

      <PcSection title="Private channel directory">
        <PcToggle
          id="pcw-directory"
          label="Show in private channel directory"
          hint={
            draft.privacyMode === 'hidden'
              ? 'Unavailable while the channel is Hidden — hidden channels never appear in search, directories or recommendations.'
              : 'Directory results contain identity information only — never posts, comments or member lists.'
          }
          checked={draft.directoryEnabled && draft.privacyMode === 'discoverable'}
          disabled={draft.privacyMode === 'hidden'}
          onChange={(on) => set({ directoryEnabled: on })}
        />
      </PcSection>

      <PcSection
        title="Invitation links"
        hint="If the existing backend does not support token expiry or revocation, that limitation is reported at review — the UI never pretends a link is protected."
      >
        <PcToggle
          id="pcw-invite-links"
          label="Allow private invitation links"
          hint={
            draft.whoCanInvite === 'disabled'
              ? 'Unavailable — invitations are disabled above.'
              : 'Tokens must be generated and validated server-side on every use.'
          }
          checked={draft.inviteLinksEnabled}
          disabled={draft.whoCanInvite === 'disabled'}
          onChange={(on) => set({ inviteLinksEnabled: on })}
        />
        {draft.inviteLinksEnabled && draft.whoCanInvite !== 'disabled' ? (
          <div className="psh-pcw__subOpts">
            <span className="psh-pcw__label">Link expiry</span>
            <PcOptions
              name="Invitation link expiry"
              value={draft.inviteLinkExpiry}
              onChange={(id) => set({ inviteLinkExpiry: id })}
              options={PC_LINK_EXPIRY}
            />
          </div>
        ) : null}
      </PcSection>

      {/* ── Preview: Non-member / Member ─────────────────────── */}
      <PcSection
        title="Access experience preview"
        hint="Illustrative only — no permissions are granted and no private content is exposed."
      >
        <PcTabs
          label="Preview mode"
          value={previewMode}
          onChange={(id) => set({ __p2Preview: id })}
          options={[
            { id: 'nonmember', label: 'Non-member view' },
            { id: 'member', label: 'Member view' },
          ]}
        />

        <div className="psh-pcw__pvCard psh-pcw__pvCard--flat">
          <div className="psh-pcw__pvCover">
            {draft.coverUrl ? (
              <img src={draft.coverUrl} alt="" />
            ) : (
              <span className="psh-pcw__pvPh" aria-hidden="true">
                <IconLock size={16} />
              </span>
            )}
          </div>
          <div className="psh-pcw__pvBody">
            <span className="psh-pcw__pvAvatar">
              {draft.profileUrl ? <img src={draft.profileUrl} alt="" /> : <IconLock size={18} />}
            </span>
            <span className="psh-pcw__pvPrivate">
              <IconLock size={11} /> Private
            </span>
            <h3 className="psh-pcw__pvName">{draft.name.trim() || 'Your channel name'}</h3>
            <p className="psh-pcw__pvHandle">{draft.username ? `@${draft.username}` : '@username'}</p>

            {previewMode === 'nonmember' ? (
              <>
                <p className="psh-pcw__pvDesc">
                  {draft.description.trim() || 'Description visible to non-members (identity only).'}
                </p>
                <div className="psh-pcw__pvMeta">
                  <span className="psh-pcw__pvTag">{draft.category}</span>
                  <span className="psh-pcw__pvTag">
                    {draft.privacyMode === 'hidden' ? 'Hidden channel' : 'In private directory'}
                  </span>
                </div>
                <p className="psh-pcw__pvNotice">
                  Posts, photos, videos and discussions are only visible to approved members.
                </p>
                <span className="psh-pcw__pvAction">{accessActionLabel}</span>
              </>
            ) : (
              <>
                <p className="psh-pcw__pvPostLabel">Sample member content (preview only)</p>
                <div className="psh-pcw__pvPost">
                  <p className="psh-pcw__pvPostText">
                    {draft.welcomeText?.trim() ||
                      'Authorized members see and interact with internal channel posts here.'}
                  </p>
                  <div className="psh-pcw__pvPostBar" aria-hidden="true">
                    <span>♡</span>
                    <span>💬</span>
                    <span>↗</span>
                  </div>
                </div>
                <p className="psh-pcw__pvMembers">
                  <IconShield size={12} /> Private content is accessible to approved members only
                </p>
              </>
            )}
          </div>
        </div>
      </PcSection>

      <p className="psh-pcw__privacy">
        <IconShield size={15} />
        <span>
          Private channel content is accessible only to authorized members. Non-members must
          never gain access to private posts, comments, media, or internal channel activity.
        </span>
      </p>
    </div>
  )
}
