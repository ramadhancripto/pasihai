// ══════════════════════════════════════════════════════════════
// PASIHAI — PRIVATE CHANNEL · PAGE 7: FINAL REVIEW & CREATE
//
//   · Inasoma DRAFT HALISI kutoka Pages1–6 (si defaults za muundo)
//   · Statuses: Ready · Needs attention · Incomplete · Conflict
//     + Edit haraka kurudi page inayohusika
//   · Confirmation checkbox ×2 (lazima) kabla ya Create
//   · Utengenezaji: spacesService.createSpace (iliyopo) + username
//     uniqueness re-check ya mwisho (honest) + double-submit guard
//   · Mafanikio → saved created channel + hatua8 (Page8)
//
// HAKUNA migration mpya · HAKUNA service-role secrets · HAKUNA
// channel ya kubuni. Backend gaps (privateConfig, join_mode, slug
// vs profiles.username) zinadokumentwa kwenye delivery report.
// ══════════════════════════════════════════════════════════════

import { useState } from 'react'
import { accountService } from '../../services/accountService.js'
import { spacesService } from '../../services/spacesService.js'
import { Button } from '../ui.jsx'
import { IconLock, IconShield } from '../icons.jsx'
import {
  PC_ACCESS_POLICIES,
  PC_APPROVAL_AUTHORITY,
  PC_APPROVAL_POLICY,
  PC_CAPACITY_OPTIONS,
  PC_CONTENT_TYPES,
  PC_DELETE_POLICY,
  PC_EDIT_POLICY,
  PC_INVITE_PERMISSIONS,
  PC_LINK_EXPIRY,
  PC_MEMBER_DIR_VISIBILITY,
  PC_MEMBER_INVITE_PERMS,
  PC_MEMBER_PERMS,
  PC_MEMBER_PROFILE_VISIBILITY,
  PC_MODERATION_AUTHORITY,
  PC_PIN_POLICY,
  PC_PRIVACY_MODES,
  PC_PUBLISH_AUTHORITY,
  PC_TEAM_STRUCTURES,
  effectiveCommentPerms,
  effectiveDirectory,
  effectiveWhoCanInvite,
  validateFullDraft,
} from './pcOptions.js'
import { PcSection, PcStatus } from './PcUi.jsx'
import {
  PC_LANGUAGES,
  PC_PURPOSES,
  loadCreatedChannel,
  saveCreatedChannel,
  validatePage1,
} from './privateChannelDraft.js'

const labelOf = (list, id, fallback = '—') => list.find((o) => o.id === id)?.label || fallback

function Row({ k, v }) {
  return (
    <div className="psh-pcw__revRow">
      <span className="psh-pcw__revKey">{k}</span>
      <span className="psh-pcw__revVal">{v}</span>
    </div>
  )
}

export default function Page7Review({ draft, setDraft, onToast }) {
  const [ack1, setAck1] = useState(false)
  const [ack2, setAck2] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const descRequired = draft.flow !== 'quick'
  const page1 = validatePage1(draft, { descRequired })
  const usernameOk = draft.usernameStatus === 'available'
  const sections = validateFullDraft(draft, page1)

  if (!usernameOk && sections.identity.status === 'ready') {
    sections.identity = {
      status: 'incomplete',
      message: 'Verify the channel username (availability must be confirmed).',
    }
  }

  const allReady = Object.values(sections).every((s) => s.status === 'ready')
  const canCreate = allReady && ack1 && ack2 && !busy && !draft.createdId

  /* Edit kutoka quick review → fungua advanced page sahihi (draft moja) */
  const goEdit = (n) => setDraft(n === 1 ? { step: 1 } : { step: n, flow: 'advanced' })

  const sectionCard = (step, title, status, rows, extra = null) => (
    <PcSection title={title}>
      <PcStatus status={status.status} message={status.message} />
      <div className="psh-pcw__revRows">{rows}</div>
      {extra}
      <div className="psh-pcw__revFoot">
        <Button size="sm" variant="ghost" onClick={() => goEdit(step)}>
          Edit
        </Button>
      </div>
    </PcSection>
  )

  const create = async () => {
    if (!canCreate) return
    setBusy(true)
    setError('')
    try {
      /* 1. Ukaguzi wa mwisho wa uniqueness (honest — si cache) */
      const check = await accountService.checkUsernameAvailable(draft.username)
      if (!check.ok || !check.available) {
        setError(
          check.ok
            ? 'This username was taken while you were reviewing. Edit Page 1 and choose another.'
            : 'Could not verify the username. Check your connection and try again.',
        )
        setDraft({ usernameStatus: check.ok ? 'taken' : 'error' })
        return
      }

      /* 2. Utengenezaji kupitia service ILIYOPO (hakuna njia mpya) */
      const created = await spacesService.createSpace({
        type: 'channel',
        name: draft.name.trim(),
        username: draft.username,
        purpose: String(draft.description || '').trim(),
        category: draft.category,
        visibility: draft.privacyMode === 'hidden' ? 'hidden' : 'listed',
        joinMode: draft.accessPolicy === 'request' ? 'request' : 'invite',
        cover: 'green',
        isPrivateChannel: true,
        privateConfig: {
          privacyMode: draft.privacyMode,
          accessPolicy: draft.accessPolicy,
          whoCanInvite: effectiveWhoCanInvite(draft),
          directoryEnabled: effectiveDirectory(draft),
          inviteLinksEnabled: draft.inviteLinksEnabled,
          inviteLinkExpiry: draft.inviteLinkExpiry,
          approvalAuthority: draft.approvalAuthority,
          appQuestionsEnabled: draft.appQuestionsEnabled,
          appQuestion: draft.appQuestionsEnabled ? draft.appQuestion : '',
          capacity: draft.capacity,
          capacityCustom: draft.capacity === 'custom' ? draft.capacityCustom : null,
          memberInvitePerms: draft.memberInvitePerms,
          memberDirVisibility: draft.memberDirVisibility,
          memberProfileVisibility: draft.memberProfileVisibility,
          welcomeEnabled: draft.welcomeEnabled,
          welcomeText: draft.welcomeEnabled ? draft.welcomeText : '',
          membershipDuration: draft.membershipDuration,
          membershipDays: draft.membershipDays || 30,
          teamStructure: draft.teamStructure,
          adminTeamEnabled: draft.adminTeamEnabled,
          adminIds: draft.adminIds,
          modTeamEnabled: draft.modTeamEnabled,
          modIds: draft.modIds,
          permissions: draft.permissions,
          ownerFinalControl: true,
          publishAuthority: draft.publishAuthority,
          approvalPolicy: draft.approvalPolicy,
          contentTypes: draft.contentTypes,
          scheduledPublishing: draft.scheduledPublishing,
          pinPolicy: draft.pinPolicy,
          editPolicy: draft.editPolicy,
          deletePolicy: draft.deletePolicy,
          commentsEnabled: draft.commentsEnabled,
          commentPerms: effectiveCommentPerms(draft),
          reactionPerms: draft.reactionPerms,
          sharePerms: draft.sharePerms,
          moderationAuthority: draft.moderationAuthority,
          contentFiltering: draft.contentFiltering,
          memberReporting: draft.memberReporting,
          memberBlocking: draft.memberBlocking,
          mentionPerms: draft.mentionPerms,
          language: draft.language,
          purpose: draft.purpose,
        },
        profileUrl: draft.profileUrl,
        coverUrl: draft.coverUrl,
      })

      if (!created?.id) {
        setError(
          'Creation failed before a channel was returned. Your configuration is saved — try again.',
        )
        return
      }

      /* 3. Mafanikio: hifadhi + nenda Page8. Hakuna channel ya pili. */
      const record = {
        ...created,
        username: draft.username,
        profileUrl: draft.profileUrl,
        coverUrl: draft.coverUrl,
        description: String(draft.description || '').trim(),
        category: draft.category,
        language: draft.language,
        privacyMode: draft.privacyMode,
        accessPolicy: draft.accessPolicy,
        createdAt: new Date().toISOString(),
        ownerName: draft.name.trim(),
      }
      saveCreatedChannel(record)
      setDraft({ createdId: record.id, step: 8 })
      onToast?.(`Private Channel “${record.name}” imeundwa.`)
    } catch (err) {
      /* Ujumbe salama — hakuna raw DB error/token */
      setError(
        err?.message && String(err.message).length < 220
          ? String(err.message)
          : 'Channel creation failed. Your draft is saved — check your connection and try again.',
      )
    } finally {
      setBusy(false)
    }
  }

  const identityReady = sections.identity.status === 'ready'

  return (
    <div className="psh-pcw__page">
      <p className="psh-pcw__sub">
        Review your Private Channel configuration before creating your channel. Values shown
        are exactly what you selected — Edit takes you back without losing anything.
      </p>

      {/* ── 1. Identity ─────────────────────────────────── */}
      {sectionCard(
        1,
        'Channel Identity',
        sections.identity,
        [
          <Row key="n" k="Name" v={draft.name.trim() || '—'} />,
          <Row key="u" k="Username" v={draft.username ? `@${draft.username}` : '—'} />,
          <Row key="d" k="Description" v={draft.description.trim() || '(empty)'} />,
          <Row key="c" k="Category" v={draft.category} />,
          <Row key="l" k="Language" v={labelOf(PC_LANGUAGES, draft.language)} />,
          <Row key="p" k="Purpose" v={labelOf(PC_PURPOSES, draft.purpose)} />,
          <Row key="i" k="Images" v={`${draft.profileUrl ? 'profile ✓' : 'profile —'} · ${draft.coverUrl ? 'cover ✓' : 'cover —'}`} />,
        ],
        <p className="psh-pcw__hint">
          <IconLock size={11} /> Private channel identity — never distributed to Public Home.
        </p>,
      )}

      {/* ── 2. Privacy & Access ─────────────────────────── */}
      {sectionCard(
        2,
        'Privacy & Access',
        sections.privacy,
        [
          <Row key="m" k="Discoverability" v={labelOf(PC_PRIVACY_MODES, draft.privacyMode)} />,
          <Row key="a" k="Membership access" v={labelOf(PC_ACCESS_POLICIES, draft.accessPolicy)} />,
          <Row key="i" k="Who can invite" v={labelOf(PC_INVITE_PERMISSIONS, effectiveWhoCanInvite(draft))} />,
          <Row key="d" k="Private directory" v={effectiveDirectory(draft) ? 'Shown in directory' : 'Not listed'} />,
          <Row
            key="l"
            k="Invitation links"
            v={
              draft.inviteLinksEnabled && draft.whoCanInvite !== 'disabled'
                ? `Allowed · expiry: ${labelOf(PC_LINK_EXPIRY, draft.inviteLinkExpiry)}`
                : 'Off'
            }
          />,
        ],
        <p className="psh-pcw__privacy">
          <IconShield size={15} />
          <span>
            Private channel content is accessible only to authorized members. Non-members must
            never gain access to private posts, comments, media, or internal channel activity.
          </span>
        </p>,
      )}

      {/* ── 3. Membership ───────────────────────────────── */}
      {sectionCard(
        3,
        'Membership Configuration',
        sections.membership,
        [
          <Row key="a" k="Approval authority" v={labelOf(PC_APPROVAL_AUTHORITY, draft.approvalAuthority)} />,
          <Row
            key="q"
            k="Application questions"
            v={
              draft.appQuestionsEnabled
                ? `Required · “${draft.appQuestion.trim().slice(0, 60)}${draft.appQuestion.trim().length > 60 ? '…' : ''}”`
                : 'Disabled'
            }
          />,
          <Row key="c" k="Capacity" v={labelOf(PC_CAPACITY_OPTIONS, draft.capacity) + (draft.capacity === 'custom' ? ` (${draft.capacityCustom})` : '')} />,
          <Row
            key="i"
            k="Member invitations (effective)"
            v={
              effectiveWhoCanInvite(draft) === 'disabled'
                ? 'Invitations disabled (Page 2)'
                : labelOf(PC_MEMBER_INVITE_PERMS, draft.memberInvitePerms)
            }
          />,
          <Row key="d" k="Member directory" v={labelOf(PC_MEMBER_DIR_VISIBILITY, draft.memberDirVisibility)} />,
          <Row key="p" k="Member profiles" v={labelOf(PC_MEMBER_PROFILE_VISIBILITY, draft.memberProfileVisibility)} />,
          <Row key="w" k="Welcome message" v={draft.welcomeEnabled ? `On · “${draft.welcomeText.trim().slice(0, 48)}…”` : 'Off'} />,
          <Row key="m" k="Duration" v={draft.membershipDuration === 'ongoing' ? 'Ongoing' : `Temporary · ${draft.membershipDays || 30} days`} />,
        ],
      )}

      {/* ── 4. Team ─────────────────────────────────────── */}
      {sectionCard(
        4,
        'Owner & Admin Team',
        sections.team,
        [
          <Row key="o" k="Owner" v="Authenticated creator (locked)" />,
          <Row key="s" k="Team structure" v={labelOf(PC_TEAM_STRUCTURES, draft.teamStructure)} />,
          <Row key="a" k={`Admins (${draft.adminIds.length})`} v={draft.adminIds.length ? draft.adminIds.map((a) => a.name).join(', ') : 'None'} />,
          <Row key="m" k={`Moderators (${draft.modIds.length})`} v={draft.modIds.length ? draft.modIds.map((a) => a.name).join(', ') : draft.teamStructure === 'owner_admins_mods' ? 'None' : 'Not in structure'} />,
          <Row key="c" k="Owner final control" v="Mandatory · on" />,
          <Row key="p" k="Admin permissions" v={`${Object.values(draft.permissions || {}).filter((v) => v === 'owner_admins').length} allow admins · ${Object.values(draft.permissions || {}).filter((v) => v === 'owner_only').length} owner only`} />,
        ],
      )}

      {/* ── 5. Publishing ───────────────────────────────── */}
      {sectionCard(
        5,
        'Publishing',
        sections.publishing,
        [
          <Row key="p" k="Who can publish" v={labelOf(PC_PUBLISH_AUTHORITY, draft.publishAuthority)} />,
          <Row key="a" k="Approval" v={labelOf(PC_APPROVAL_POLICY, draft.approvalPolicy)} />,
          <Row
            key="t"
            k="Content types"
            v={PC_CONTENT_TYPES.filter((c) => draft.contentTypes?.[c.id]).map((c) => c.label).join(' · ') || 'None'}
          />,
          <Row key="s" k="Scheduling" v={draft.scheduledPublishing ? 'Enabled' : 'Off'} />,
          <Row key="pin" k="Pin posts" v={labelOf(PC_PIN_POLICY, draft.pinPolicy)} />,
          <Row key="e" k="Edit posts" v={labelOf(PC_EDIT_POLICY, draft.editPolicy)} />,
          <Row key="del" k="Delete posts" v={labelOf(PC_DELETE_POLICY, draft.deletePolicy)} />,
          <Row key="c" k="Comments" v={draft.commentsEnabled ? 'Enabled' : 'Disabled'} />,
        ],
      )}

      {/* ── 6. Engagement & Safety ──────────────────────── */}
      {sectionCard(
        6,
        'Engagement & Safety',
        sections.engagement,
        [
          <Row key="c" k="Comments" v={labelOf(PC_MEMBER_PERMS, effectiveCommentPerms(draft))} />,
          <Row key="r" k="Reactions" v={labelOf(PC_MEMBER_PERMS, draft.reactionPerms)} />,
          <Row key="s" k="Internal sharing" v={labelOf(PC_MEMBER_PERMS, draft.sharePerms)} />,
          <Row key="m" k="Moderation" v={labelOf(PC_MODERATION_AUTHORITY, draft.moderationAuthority)} />,
          <Row key="f" k="Content filtering" v={draft.contentFiltering ? 'Enabled' : 'Disabled'} />,
          <Row key="rep" k="Reporting" v={draft.memberReporting ? 'Enabled' : 'Disabled'} />,
          <Row key="blk" k="Blocking" v={draft.memberBlocking ? 'Enabled' : 'Disabled'} />,
          <Row key="w" k="Welcome message" v={draft.welcomeEnabled ? 'Enabled' : 'Disabled'} />,
          <Row key="mt" k="Mentions" v={labelOf(PC_MEMBER_PERMS, draft.mentionPerms)} />,
        ],
        <p className="psh-pcw__hint">
          Private content must not be exposed through public sharing, notifications, reports or
          unauthorized access.
        </p>,
      )}

      {/* ── Confirmations + Create ──────────────────────── */}
      <PcSection title="Final confirmation">
        <label className="psh-pcw__checkRow" htmlFor="pcw-ack1">
          <input
            id="pcw-ack1"
            type="checkbox"
            checked={ack1}
            disabled={!allReady || busy}
            onChange={(e) => setAck1(e.target.checked)}
          />
          <span>I have reviewed and confirmed my Private Channel configuration.</span>
        </label>
        <label className="psh-pcw__checkRow" htmlFor="pcw-ack2">
          <input
            id="pcw-ack2"
            type="checkbox"
            checked={ack2}
            disabled={!allReady || busy}
            onChange={(e) => setAck2(e.target.checked)}
          />
          <span>I agree to manage this channel in accordance with PasiHai community rules.</span>
        </label>
        {!allReady ? (
          <p className="psh-pcw__note is-warn">
            Fix the sections marked Incomplete or Conflict above before creating.
          </p>
        ) : null}
        {error ? (
          <p className="psh-pcw__err" role="alert">
            {error}
          </p>
        ) : null}
        <div className="psh-pcw__createRow">
          <Button
            variant="primary"
            onClick={create}
            disabled={!canCreate}
            loading={busy}
            loadingLabel="Creating…"
          >
            Create Private Channel
          </Button>
          <span className="psh-pcw__hint">
            {identityReady ? 'Validated against the existing channel service.' : 'Complete Page 1 first.'}
          </span>
        </div>
        <p className="psh-pcw__hint">
          Creation runs once (double-submit blocked) and initializes your owner membership.
          Existing Public Channel behavior is unchanged.
        </p>
      </PcSection>

      {/* Kinga: tayari imeundwa (re-click haina) */}
      {draft.createdId && loadCreatedChannel()?.id === draft.createdId ? (
        <p className="psh-pcw__note">
          This configuration has already been created — opening the created channel preview.
        </p>
      ) : null}
    </div>
  )
}
