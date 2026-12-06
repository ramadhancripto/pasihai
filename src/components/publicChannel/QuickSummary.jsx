// ══════════════════════════════════════════════════════════════
// PASIHAI PUBLIC CHANNEL · QUICK SETUP — RECOMMENDED SETTINGS
//
//   Kuonyesha defaults ZINAZOTUMIWA KWELI kutoka draft (shared na
//   Advanced) — si maandishi ya kudumu. Kila thamani ni halisi;
//   mteja anaweza kufungua Advanced (Pages 2–6) wakati wowote.
//   Hakuna selection incognito: defaults zimehifadhiwa kwenye
//   draft na zinaweza kubadilishwa.
// ══════════════════════════════════════════════════════════════

import { IconInfo, IconShield } from '../icons.jsx'
import { PcSection } from '../privateChannel/PcUi.jsx'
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
} from './publicOptions.js'

const labelOf = (list, id, fb = '—') => list.find((o) => o.id === id)?.label || fb

function SummaryRow({ k, v, rec = true }) {
  return (
    <div className="psh-pcw__revRow">
      <span className="psh-pcw__revKey">{k}</span>
      <span className="psh-pcw__revVal">
        {v}
        {rec ? <span className="psh-pcw__rec">Recommended</span> : null}
      </span>
    </div>
  )
}

export default function QuickSummary({ draft }) {
  const enabledFormats = PUB_FORMATS.filter((f) => draft.formats?.[f.id])

  return (
    <div className="psh-pcw__page">
      <div className="psh-pcw__intro">
        <h2 className="psh-pcw__title">Recommended Settings</h2>
        <p className="psh-pcw__sub">
          These recommended defaults are already applied. Review them here — or open Advanced
          Settings to customize every option on Pages 2–6.
        </p>
        <span className="psh-pcw__recRow">
          <span className="psh-pcw__rec">Recommended settings applied</span>
        </span>
      </div>

      <PcSection title="Access & discovery" hint="Who can view — following is never required.">
        <SummaryRow k="Who can view" v={labelOf(PUB_VIEWER_ACCESS, draft.viewerAccess)} />
        <SummaryRow k="Follow policy" v={labelOf(PUB_FOLLOW_POLICY, draft.followPolicy)} />
        <SummaryRow
          k="Discovery"
          v={
            [
              draft.discoverHome && 'Home',
              draft.discoverSearch && 'Search',
              draft.channelPreview && 'Previews',
              draft.externalLinks && 'External links',
            ]
              .filter(Boolean)
              .join(' · ') || 'Not listed'
          }
        />
        <SummaryRow k="Guest access" v={labelOf(PUB_GUEST_ACCESS, draft.guestAccess)} />
      </PcSection>

      <PcSection title="Owner & admins">
        <SummaryRow k="Owner" v="You (authenticated creator) — final control" />
        <SummaryRow
          k="Admin setup"
          v={
            draft.adminSetup === 'now'
              ? `Invite now · preset ${labelOf(PUB_ADMIN_PRESETS, draft.adminPreset)}`
              : 'Add Admins Later'
          }
        />
        <SummaryRow
          k="Pending invitations"
          v={`${(draft.pendingInvites || []).length} pending`}
          rec={false}
        />
      </PcSection>

      <PcSection title="Publishing">
        <SummaryRow k="Who can publish" v={labelOf(PUB_PUBLISHER_POLICY, draft.publisherPolicy)} />
        <SummaryRow
          k="Content formats"
          v={enabledFormats.map((f) => f.label).join(' · ') || 'None'}
        />
        <SummaryRow k="Scheduled publishing" v={draft.scheduledPublishing !== false ? 'Enabled' : 'Off'} />
        <SummaryRow k="Feed presentation" v={labelOf(PUB_FEED_LAYOUT, draft.feedLayout)} />
      </PcSection>

      <PcSection title="Engagement">
        <SummaryRow k="Reactions" v={labelOf(PUB_INTERACTION, draft.reactions)} />
        <SummaryRow k="Comments" v={labelOf(PUB_INTERACTION, draft.comments)} />
        <SummaryRow
          k="Replies"
          v={
            effectiveReplies(draft)
              ? `Enabled · ${labelOf(PUB_COMMENT_DISPLAY, draft.commentDisplay)}`
              : draft.comments === 'disabled'
                ? 'Inactive (comments disabled)'
                : 'Off'
          }
          rec={false}
        />
        <SummaryRow k="Sharing" v={labelOf(PUB_INTERACTION, draft.sharing)} />
        <SummaryRow k="Bookmarks" v={draft.bookmarksEnabled !== false ? 'Enabled (private)' : 'Off'} rec={false} />
        <SummaryRow k="View counts" v={labelOf(PUB_VIEW_COUNTS, draft.viewCounts)} />
      </PcSection>

      <PcSection title="Safety">
        <SummaryRow k="Content filtering" v={draft.contentFiltering ? 'Enabled' : 'Disabled'} />
        <SummaryRow k="Spam protection" v={draft.spamProtection ? 'Enabled' : 'Disabled'} />
        <SummaryRow k="Reporting" v={draft.userReporting ? 'Enabled' : 'Disabled'} />
        <SummaryRow k="Blocking" v={draft.blockingEnabled ? 'Enabled · channel only' : 'Disabled'} />
        <SummaryRow
          k="Publication moderation"
          v={
            draft.publicationModeration === 'approval'
              ? 'Review before publishing'
              : 'Publish immediately · moderate after'
          }
        />
        <SummaryRow
          k="Comments moderation"
          v={
            draft.commentsModeration === 'reports'
              ? 'Reports + moderator actions'
              : 'Automatic + reports + moderators'
          }
        />
      </PcSection>

      <p className="psh-pcw__privacy">
        <IconShield size={15} />
        <span>
          Viewing a public channel never requires following, and platform-wide safety baselines
          stay in force for every surface.
        </span>
      </p>
      <p className="psh-pcw__hint">
        <IconInfo size={12} /> Every value above is stored in the same draft that Advanced
        Settings and Final Review use — nothing is copied into a second system.
      </p>
    </div>
  )
}
