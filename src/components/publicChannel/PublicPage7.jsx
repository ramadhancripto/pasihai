// ══════════════════════════════════════════════════════════════
// PASIHAI PUBLIC CHANNEL — PAGE 7 · REVIEW & CREATE
//
//   · Sehemu6 (Identity · Access · Team · Publishing ·
//     Engagement · Safety) — thamani HALISI kutoka draft (si
//     preview substitutes) + Edit → kurasa sahihi (draft moja).
//   · Confirmation MOJA isiyocheckbox → Create IMEZUIWA.
//   · Utengenezaji: ukaguzi wa mwisho wa handle + MOJA tu
//     (idempotent: createdId guard + busy guard) kupitia
//     spacesService.createSpace (service ILIYOPO).
//   · Error handling: ujumbe salama, draft haipotei.
//   · Hakuna sample content.
// ══════════════════════════════════════════════════════════════

import { useState } from 'react'
import { IconInfo, IconLock, IconShield } from '../icons.jsx'
import { Button } from '../ui.jsx'
import { PcSection, PcStatus } from '../privateChannel/PcUi.jsx'
import { accountService } from '../../services/accountService.js'
import { spacesService } from '../../services/spacesService.js'
import {
  PUB_ADMIN_PRESETS,
  PUB_COMMENT_DISPLAY,
  PUB_FEED_LAYOUT,
  PUB_FOLLOW_POLICY,
  PUB_FORMATS,
  PUB_GUEST_ACCESS,
  PUB_INTERACTION,
  PUB_PUBLISHER_POLICY,
  PUB_VIEW_COUNTS,
  PUB_VIEWER_ACCESS,
  effectiveReplies,
  validateFullDraft,
} from './publicOptions.js'
import {
  loadCreatedPublicChannel,
  saveCreatedPublicChannel,
  validatePage1,
} from './publicChannelDraft.js'

const labelOf = (list, id, fb = '—') => list.find((o) => o.id === id)?.label || fb

function Row({ k, v }) {
  return (
    <div className="psh-pcw__revRow">
      <span className="psh-pcw__revKey">{k}</span>
      <span className="psh-pcw__revVal">{v}</span>
    </div>
  )
}

export default function PublicPage7({ draft, setDraft, onToast }) {
  const [ack, setAck] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const page1 = validatePage1(draft)
  const usernameOk = draft.usernameStatus === 'available'
  const sections = validateFullDraft(draft, page1)

  if (!usernameOk && sections.identity.status === 'ready') {
    sections.identity = {
      status: 'incomplete',
      message: 'Verify the channel handle (availability must be confirmed).',
    }
  }

  const allReady = Object.values(sections).every((s) => s.status === 'ready')
  const canCreate = allReady && ack && !busy && !draft.createdId

  /* Edit kutoka review → fungua ukurasa sahihi (draft moja) */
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
      const check = await accountService.checkChannelHandleAvailable(draft.username)
      if (!check.ok || !check.available) {
        setError(
          check.ok
            ? 'This handle was taken while you were reviewing. Edit Page 1 and choose another.'
            : 'Could not verify the handle. Check your connection and try again.',
        )
        setDraft({ usernameStatus: check.ok ? 'taken' : 'error' })
        return
      }

      /* 2. Utengenezaji kupitia service ILIYOPO — MOJA tu (idempotent) */
      const created = await spacesService.createSpace({
        type: 'channel',
        name: draft.name.trim(),
        username: draft.username,
        purpose: String(draft.description || '').trim(),
        category: draft.category,
        visibility: draft.viewerAccess === 'everyone' ? 'public' : 'listed',
        joinMode: 'follow',
        cover: 'green',
        isPublicChannel: true,
        publicConfig: {
          viewerAccess: draft.viewerAccess,
          followPolicy: draft.followPolicy,
          discovery: {
            home: draft.discoverHome,
            search: draft.discoverSearch,
            preview: draft.channelPreview,
            externalLinks: draft.externalLinks,
          },
          guestAccess: draft.guestAccess,
          ownerIdentity: draft.ownerIdentity,
          adminSetup: draft.adminSetup,
          adminPreset: draft.adminPreset,
          pendingInvites: (draft.pendingInvites || []).map((i) => ({
            identifier: i.identifier,
            userId: i.userId,
            name: i.name || '',
            preset: i.preset,
            status: i.status, // daima 'pending' — inapokelewa sevuni
            at: i.at,
          })),
          publisherPolicy: draft.publisherPolicy,
          formats: { ...draft.formats },
          scheduledPublishing: draft.scheduledPublishing !== false,
          feedLayout: draft.feedLayout,
          reactions: draft.reactions,
          comments: draft.comments,
          repliesEnabled: draft.repliesEnabled !== false,
          commentDisplay: draft.commentDisplay,
          sharing: draft.sharing,
          bookmarksEnabled: draft.bookmarksEnabled !== false,
          viewCounts: draft.viewCounts,
          contentFiltering: draft.contentFiltering,
          spamProtection: draft.spamProtection,
          userReporting: draft.userReporting,
          blockingEnabled: draft.blockingEnabled,
          blockingScope: 'channel',
          publicationModeration: draft.publicationModeration,
          commentsModeration: draft.commentsModeration,
          moderationAccess: 'owner_admins',
          createdAt: new Date().toISOString(),
        },
        profileUrl: draft.profileUrl,
      })

      if (!created?.id) {
        setError(
          'Creation failed before a channel was returned. Your configuration is saved — try again.',
        )
        return
      }

      /* 3. Mafanikio: hifadhi + nenda ukurasa wa mafanikio. Hakuna channel ya pili. */
      const record = {
        ...created,
        username: draft.username,
        profileUrl: draft.profileUrl,
        description: String(draft.description || '').trim(),
        category: draft.category,
        viewerAccess: draft.viewerAccess,
        followPolicy: draft.followPolicy,
        createdAt: new Date().toISOString(),
        ownerName: draft.name.trim(),
      }
      saveCreatedPublicChannel(record)
      setDraft({ createdId: record.id, step: 7 })
      onToast?.(`Public Channel “${record.name}” imeundwa.`)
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
  const enabledFmtLabels = PUB_FORMATS.filter((f) => draft.formats?.[f.id]).map((f) => f.label)

  return (
    <div className="psh-pcw__page">
      <p className="psh-pcw__sub">
        Review your Public Channel configuration before creating your channel. Values shown are
        exactly what you selected — Edit takes you back without losing anything.
      </p>

      {/* ── 1. Identity ─────────────────────────────────── */}
      {sectionCard(
        1,
        'Channel Identity',
        sections.identity,
        [
          <Row key="n" k="Name" v={draft.name.trim() || '—'} />,
          <Row key="u" k="Handle" v={draft.username ? `@${draft.username}` : '—'} />,
          <Row key="d" k="Description" v={draft.description.trim() || '—'} />,
          <Row key="c" k="Category" v={draft.category || '—'} />,
          <Row key="i" k="Profile image" v={draft.profileUrl ? 'Uploaded ✓' : '— (optional)'} />,
          <Row key="url" k="Public URL" v={draft.username ? `pasihai.app/@${draft.username}` : '—'} />,
        ],
        <p className="psh-pcw__hint">
          <IconLock size={11} /> Handle uniqueness is verified against people and channels right
          before creation.
        </p>,
      )}

      {/* ── 2. Access & Discovery ───────────────────────── */}
      {sectionCard(
        2,
        'Privacy & Access',
        sections.access,
        [
          <Row key="v" k="Who can view" v={labelOf(PUB_VIEWER_ACCESS, draft.viewerAccess)} />,
          <Row key="f" k="Follow policy" v={labelOf(PUB_FOLLOW_POLICY, draft.followPolicy)} />,
          <Row
            key="d"
            k="Discovery"
            v={
              [
                draft.discoverHome && 'Home',
                draft.discoverSearch && 'Search',
                draft.channelPreview && 'Preview cards',
                draft.externalLinks && 'External links',
              ]
                .filter(Boolean)
                .join(' · ') || 'Not listed'
            }
          />,
          <Row key="g" k="Guest access" v={labelOf(PUB_GUEST_ACCESS, draft.guestAccess)} />,
        ],
        <p className="psh-pcw__hint">
          <IconShield size={12} /> Viewing never requires following.
        </p>,
      )}

      {/* ── 3. Owner & Admin Team ───────────────────────── */}
      {sectionCard(
        3,
        'Owner & Admin Team',
        sections.team,
        [
          <Row key="o" k="Owner" v="You (authenticated creator) — locked" />,
          <Row
            key="oi"
            k="Owner display"
            v={
              draft.ownerIdentity === 'hidden'
                ? 'Hidden (ownership stays on the backend)'
                : labelOf(
                    [
                      { id: 'channel', label: 'Channel Identity' },
                      { id: 'personal', label: 'Personal Identity' },
                      { id: 'hidden', label: 'Hidden Identity' },
                    ],
                    draft.ownerIdentity,
                  )
            }
          />,
          <Row
            key="a"
            k="Admin setup"
            v={
              draft.adminSetup === 'now'
                ? `Now · preset ${labelOf(PUB_ADMIN_PRESETS, draft.adminPreset)}`
                : 'Add Admins Later'
            }
          />,
          <Row
            key="p"
            k={`Pending invitations (${(draft.pendingInvites || []).length})`}
            v={
              (draft.pendingInvites || []).length
                ? (draft.pendingInvites || [])
                    .map((i) => `${i.name || i.identifier} (pending)`)
                    .join(' · ')
                : 'None'
            }
          />,
        ],
      )}

      {/* ── 4. Publishing ───────────────────────────────── */}
      {sectionCard(
        4,
        'Publishing & Content',
        sections.publishing,
        [
          <Row key="p" k="Who can publish" v={labelOf(PUB_PUBLISHER_POLICY, draft.publisherPolicy)} />,
          <Row key="f" k="Formats" v={enabledFmtLabels.join(' · ') || 'None'} />,
          <Row key="s" k="Scheduled publishing" v={draft.scheduledPublishing !== false ? 'Enabled (server-timed)' : 'Off'} />,
          <Row key="l" k="Feed presentation" v={labelOf(PUB_FEED_LAYOUT, draft.feedLayout)} />,
        ],
        <p className="psh-pcw__hint">
          <IconInfo size={12} /> Disabled formats are enforced by the backend; existing content
          is preserved.
        </p>,
      )}

      {/* ── 5. Engagement ───────────────────────────────── */}
      {sectionCard(
        5,
        'Engagement',
        sections.engagement,
        [
          <Row key="r" k="Reactions" v={labelOf(PUB_INTERACTION, draft.reactions)} />,
          <Row key="c" k="Comments" v={labelOf(PUB_INTERACTION, draft.comments)} />,
          <Row
            key="rp"
            k="Replies"
            v={
              effectiveReplies(draft)
                ? `Enabled · ${labelOf(PUB_COMMENT_DISPLAY, draft.commentDisplay)}`
                : 'Inactive (comments disabled)'
            }
          />,
          <Row key="sh" k="Sharing" v={labelOf(PUB_INTERACTION, draft.sharing)} />,
          <Row key="b" k="Bookmarks" v={draft.bookmarksEnabled !== false ? 'Enabled (private)' : 'Off'} />,
          <Row key="v" k="View counts" v={labelOf(PUB_VIEW_COUNTS, draft.viewCounts)} />,
        ],
      )}

      {/* ── 6. Safety ───────────────────────────────────── */}
      {sectionCard(
        6,
        'Safety & Moderation',
        sections.safety,
        [
          <Row key="m" k="Moderators" v="Owner and authorized Admins" />,
          <Row key="f" k="Filtering · Spam · Reporting" v={`${draft.contentFiltering ? 'On' : 'Off'} · ${draft.spamProtection ? 'On' : 'Off'} · ${draft.userReporting ? 'On' : 'Off'}`} />,
          <Row key="b" k="Blocking" v={draft.blockingEnabled ? 'On · channel only' : 'Off'} />,
          <Row
            key="pm"
            k="Publication moderation"
            v={
              draft.publicationModeration === 'approval'
                ? 'Review before publishing'
                : 'Publish immediately · moderate after'
            }
          />,
          <Row
            key="cm"
            k="Comments moderation"
            v={
              draft.commentsModeration === 'reports'
                ? 'Reports + moderator actions'
                : 'Automatic + reports + moderators'
            }
          />,
        ],
      )}

      {/* ── Confirmation + Create ───────────────────────── */}
      <PcSection title="Final confirmation">
        <label className="psh-pcw__checkRow" htmlFor="pub-ack">
          <input
            id="pub-ack"
            type="checkbox"
            checked={ack}
            disabled={!allReady || busy}
            onChange={(e) => setAck(e.target.checked)}
          />
          <span>I have reviewed and confirmed my Public Channel configuration.</span>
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
            Create Public Channel
          </Button>
          <span className="psh-pcw__hint">
            {identityReady
              ? 'Validated against the existing channel service.'
              : 'Complete Page 1 first.'}
          </span>
        </div>
        <p className="psh-pcw__hint">
          Creation runs once (double-submit blocked) and initializes your owner membership. No
          sample content is created.
        </p>
      </PcSection>

      {/* Kinga: tayari imeundwa (re-click haina) */}
      {draft.createdId && loadCreatedPublicChannel()?.id === draft.createdId ? (
        <p className="psh-pcw__note">
          This configuration has already been created — opening the created channel preview.
        </p>
      ) : null}
    </div>
  )
}
