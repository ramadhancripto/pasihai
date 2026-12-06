// ══════════════════════════════════════════════════════════════
// PASIHAI — PRIVATE CHANNEL · PAGE 5: PUBLISHING
//
//   · Who can publish (4 — missing policy fails closed to Owner only)
//   · Approval (3 — default none) · Content types (7 — kila moja
//     pekee; polls NDOGO default) · Scheduled publishing
//   · Pin / Edit / Delete policies (kila moja independent)
//   · Comments toggle (Page6 inazitumia — restrictive wins)
//   · Preview: Member · Publisher · Admin (heshimu Page4)
//
// Backend: kila kitu huthibitishwa server-side (membership, role,
// permission, content type, approval) — UI si boundary.
// ══════════════════════════════════════════════════════════════

import { IconCheck, IconClose, IconTimer } from '../icons.jsx'
import {
  PC_APPROVAL_POLICY,
  PC_CONTENT_TYPES,
  PC_DELETE_POLICY,
  PC_EDIT_POLICY,
  PC_PIN_POLICY,
  PC_PUBLISH_AUTHORITY,
  adminsActive,
} from './pcOptions.js'
import { PcOptions, PcSection, PcTabs, PcToggle } from './PcUi.jsx'

function effectivePublish(draft) {
  if (draft.teamStructure === 'owner_only') return 'owner_only'
  if (draft.publishAuthority === 'owner_admins' && !adminsActive(draft)) return 'owner_only'
  return draft.publishAuthority
}

const PUB_LABEL = {
  owner_only: 'Owner only',
  owner_admins: 'Owner and Admins',
  owner_admins_mods: 'Owner, Admins and Moderators',
  all_members: 'All approved members',
}

export default function Page5Publishing({ draft, setDraft }) {
  const set = (patch) => setDraft(patch)
  const previewMode = draft.__p5Preview || 'member'

  const toggleType = (id) =>
    set({ contentTypes: { ...draft.contentTypes, [id]: !draft.contentTypes[id] } })

  const enabledTypes = PC_CONTENT_TYPES.filter((c) => draft.contentTypes?.[c.id]).map((c) => c.label)
  const effPub = effectivePublish(draft)
  const approvalText =
    draft.approvalPolicy === 'none'
      ? 'posts are visible immediately'
      : draft.approvalPolicy === 'members'
        ? 'member posts require approval'
        : 'all posts require approval'
  const canPublishNow =
    effPub === 'all_members' ||
    effPub === 'owner_admins_mods' ||
    (effPub === 'owner_admins' && adminsActive(draft))

  return (
    <div className="psh-pcw__page">
      <PcSection
        title="Who can publish posts?"
        hint="Pending, rejected, removed, banned or expired users can never publish. Enforced server-side."
      >
        <PcOptions
          name="Who can publish posts"
          value={draft.publishAuthority}
          onChange={(id) => set({ publishAuthority: id })}
          options={PC_PUBLISH_AUTHORITY}
        />
        {draft.teamStructure === 'owner_only' ? (
          <p className="psh-pcw__note is-warn">
            Effective state: <strong>Owner only</strong> — Page 4 Owner Only structure overrides
            publishing authority.
          </p>
        ) : null}
      </PcSection>

      <PcSection
        title="Post approval"
        hint="Author, submission time, approval status and reviewer are preserved. Unauthorized users cannot view pending content."
      >
        <PcOptions
          name="Post approval policy"
          value={draft.approvalPolicy}
          onChange={(id) => set({ approvalPolicy: id })}
          options={PC_APPROVAL_POLICY}
        />
      </PcSection>

      <PcSection
        title="Allowed content types"
        hint="Each type toggles independently. Disabling one never disables another — the server validates MIME, size and type."
      >
        <div className="psh-pcw__typeGrid">
          {PC_CONTENT_TYPES.map((c) => (
            <PcToggle
              key={c.id}
              id={`pcw-type-${c.id}`}
              label={c.label}
              checked={Boolean(draft.contentTypes?.[c.id])}
              onChange={() => toggleType(c.id)}
            />
          ))}
        </div>
        <span className="psh-pcw__hint">
          {enabledTypes.length > 0 ? `Enabled: ${enabledTypes.join(' · ')}` : 'No content types enabled.'}
        </span>
      </PcSection>

      <PcSection title="Scheduled publishing">
        <PcToggle
          id="pcw-scheduled"
          label="Scheduled publishing: enabled"
          hint="Authorized publishers may schedule posts for a future time (channel timezone). Scheduled posts stay hidden until publication time."
          checked={draft.scheduledPublishing}
          onChange={(on) => set({ scheduledPublishing: on })}
        />
        {!draft.scheduledPublishing ? (
          <p className="psh-pcw__hint">Scheduling is off — all authorized posts publish immediately.</p>
        ) : null}
      </PcSection>

      <PcSection title="Who can pin posts?" hint="Ordinary members and Moderators cannot pin unless separately authorized elsewhere.">
        <PcOptions
          name="Who can pin posts"
          value={draft.pinPolicy}
          onChange={(id) => set({ pinPolicy: id })}
          options={PC_PIN_POLICY}
        />
      </PcSection>

      <PcSection title="Who can edit posts?" hint="Existing ownership information is never silently overwritten.">
        <PcOptions
          name="Who can edit posts"
          value={draft.editPolicy}
          onChange={(id) => set({ editPolicy: id })}
          options={PC_EDIT_POLICY}
        />
      </PcSection>

      <PcSection title="Who can delete posts?" hint="Deletion authority is checked server-side; audit behavior is preserved where it exists.">
        <PcOptions
          name="Who can delete posts"
          value={draft.deletePolicy}
          onChange={(id) => set({ deletePolicy: id })}
          options={PC_DELETE_POLICY}
        />
      </PcSection>

      <PcSection title="Comments">
        <PcToggle
          id="pcw-comments-p5"
          label="Allow comments: enabled"
          hint="When disabled, new comments are rejected server-side. Page 6 engagement settings build on this — they cannot re-enable comments."
          checked={draft.commentsEnabled}
          onChange={(on) => set({ commentsEnabled: on })}
        />
      </PcSection>

      {/* ── Preview: Member · Publisher · Admin ───────────── */}
      <PcSection title="Publishing experience preview" hint="Illustrative only — no post is created and no permission is granted.">
        <PcTabs
          label="Preview mode"
          value={previewMode}
          onChange={(id) => set({ __p5Preview: id })}
          options={[
            { id: 'member', label: 'Member' },
            { id: 'publisher', label: 'Publisher' },
            { id: 'admin', label: 'Admin' },
          ]}
        />
        <div className="psh-pcw__pvCard psh-pcw__pvCard--flat">
          <div className="psh-pcw__pvBody">
            {previewMode === 'member' ? (
              <>
                <p className="psh-pcw__pvStatus">
                  {canPublishNow ? (
                    <>
                      <IconCheck size={13} /> You can create posts in this channel
                    </>
                  ) : (
                    <>
                      <IconClose size={13} /> Only {PUB_LABEL[effPub].toLowerCase()} can publish
                      here
                    </>
                  )}
                </p>
                <p className="psh-pcw__pvDesc">
                  Comments: {draft.commentsEnabled ? 'enabled for eligible members' : 'disabled'}.
                </p>
              </>
            ) : previewMode === 'publisher' ? (
              <>
                <p className="psh-pcw__pvPostLabel">Content types available to you</p>
                <div className="psh-pcw__pvMeta">
                  {enabledTypes.length ? (
                    enabledTypes.map((t) => (
                      <span key={t} className="psh-pcw__pvTag">
                        {t}
                      </span>
                    ))
                  ) : (
                    <span className="psh-pcw__pvTag is-warn">None enabled</span>
                  )}
                </div>
                <p className="psh-pcw__pvDesc">
                  Publishing: {approvalText}.
                  {draft.scheduledPublishing ? ' Scheduling is available.' : ''}
                </p>
              </>
            ) : (
              <>
                {draft.teamStructure === 'owner_only' || !adminsActive(draft) ? (
                  <p className="psh-pcw__pvStatus is-warn">
                    <IconClose size={13} /> No Admin team configured (Page 4) — only the Owner has
                    these controls
                  </p>
                ) : (
                  <p className="psh-pcw__pvStatus">
                    <IconCheck size={13} /> Admin controls (within Page 4 permissions)
                  </p>
                )}
                <p className="psh-pcw__pvDesc">
                  Pin: {draft.pinPolicy === 'owner_admins' ? 'Owner and Admins' : 'Owner only'} ·
                  Edit: {draft.editPolicy === 'author' ? 'Author only' : draft.editPolicy === 'owner_admins' ? 'Owner and Admins' : 'Author, Owner and Admins'}{' '}
                  · Delete: {draft.deletePolicy === 'owner_only' ? 'Owner only' : draft.deletePolicy === 'owner_admins' ? 'Owner and Admins' : 'Author, Owner and Admins'}
                </p>
                <p className="psh-pcw__pvHint">
                  {draft.approvalPolicy === 'none'
                    ? 'No approval queue for authorized posts.'
                    : 'Approval queue active — pending posts stay hidden from ordinary members.'}
                </p>
              </>
            )}
          </div>
        </div>
        {draft.scheduledPublishing ? (
          <p className="psh-pcw__hint">
            <IconTimer size={12} /> Scheduling uses the existing scheduling service when
            available; otherwise the configuration is kept and the backend dependency is
            reported.
          </p>
        ) : null}
      </PcSection>
    </div>
  )
}
