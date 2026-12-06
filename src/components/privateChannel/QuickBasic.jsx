// ══════════════════════════════════════════════════════════════
// PASIHAI — PRIVATE CHANNEL · QUICK SETUP · STEP 2:
// PRIVACY & BASIC SETTINGS
//
//   Kuonyesha "recommended defaults" ZINAZOTUMIKA KWELI kutoka
//   draft (shared na Advanced) — si maandishi ya kudumu. Mteja
//   anaweza kuona kila thamani halisi na kufungua Advanced
//   (Customize Settings) wakati wowote → advanced Page2+.
//
// Hakuna selection incognito: defaults zilikuwa tayari zimehifadhiwa
// kwenye draft (applyQuickDefaults) na zinaweza kubadilishwa.
// ══════════════════════════════════════════════════════════════

import { IconInfo, IconLock, IconShield } from '../icons.jsx'
import {
  PC_ACCESS_POLICIES,
  PC_APPROVAL_AUTHORITY,
  PC_APPROVAL_POLICY,
  PC_CAPACITY_OPTIONS,
  PC_PUBLISH_AUTHORITY,
  effectiveCommentPerms,
  effectiveDirectory,
} from './pcOptions.js'
import { PcSection } from './PcUi.jsx'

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

export default function QuickBasic({ draft }) {
  const enabled = (id) => Boolean(draft.contentTypes?.[id])

  return (
    <div className="psh-pcw__page">
      <div className="psh-pcw__intro">
        <h2 className="psh-pcw__title">Privacy & Basic Settings</h2>
        <p className="psh-pcw__sub">
          Recommended settings are already applied. Review them here — or open Advanced
          Settings to customize every option from Pages 2–6.
        </p>
      </div>

      <PcSection title="Privacy" hint="Safe defaults — private content never reaches Public Home.">
        <SummaryRow k="Visibility" v={labelOf(
          [
            { id: 'hidden', label: 'Hidden Private Channel' },
            { id: 'discoverable', label: 'Discoverable Private Channel' },
          ],
          draft.privacyMode,
        )} />
        <SummaryRow k="Membership access" v={labelOf(PC_ACCESS_POLICIES, draft.accessPolicy)} />
        <SummaryRow k="Join approval" v={labelOf(PC_APPROVAL_AUTHORITY, draft.approvalAuthority)} />
        <SummaryRow k="Public content visibility" v="Disabled (never in Public Home)" />
        <SummaryRow k="Private content access" v="Authorized members only" />
        <SummaryRow
          k="Private directory"
          v={effectiveDirectory(draft) ? 'Listed' : 'Not listed'}
          rec={false}
        />
      </PcSection>

      <PcSection title="Ownership and team">
        <SummaryRow k="Owner" v="You (authenticated creator) — final control" />
        <SummaryRow k="Administrators" v={draft.adminIds.length ? `${draft.adminIds.length} selected` : 'None assigned'} />
        <SummaryRow k="Moderators" v={draft.modIds.length ? `${draft.modIds.length} selected` : 'None assigned'} />
      </PcSection>

      <PcSection title="Publishing">
        <SummaryRow k="Who can publish" v={labelOf(PC_PUBLISH_AUTHORITY, draft.publishAuthority)} />
        <SummaryRow k="Text posts" v={enabled('text') ? 'Enabled' : 'Disabled'} />
        <SummaryRow k="Image posts" v={enabled('images') ? 'Enabled' : 'Disabled'} />
        <SummaryRow
          k="Other content types"
          v={
            ['videos', 'audio', 'documents', 'links', 'polls'].some(enabled)
              ? 'Some enabled — customize to change'
              : 'Disabled until you enable them'
          }
        />
        <SummaryRow k="Post approval" v={labelOf(PC_APPROVAL_POLICY, draft.approvalPolicy)} />
        <SummaryRow
          k="Comments"
          v={draft.commentsEnabled ? `Enabled · ${labelOf(
            [
              { id: 'all', label: 'all approved members' },
              { id: 'mods', label: 'owner, admins, moderators' },
              { id: 'owner_admins', label: 'owner and admins' },
              { id: 'disabled', label: 'disabled' },
            ],
            effectiveCommentPerms(draft),
          )}` : 'Disabled'}
          rec={false}
        />
      </PcSection>

      <PcSection title="Membership">
        <SummaryRow k="Duration" v="Ongoing" />
        <SummaryRow k="Application questions" v={draft.appQuestionsEnabled ? 'Enabled' : 'Disabled'} />
        <SummaryRow k="Capacity" v={labelOf(PC_CAPACITY_OPTIONS, draft.capacity)} />
        <SummaryRow k="Invitation links" v={draft.inviteLinksEnabled ? 'Allowed' : 'Off'} rec={false} />
      </PcSection>

      <PcSection title="Engagement and safety">
        <SummaryRow k="Reporting" v={draft.memberReporting ? 'Enabled' : 'Disabled'} />
        <SummaryRow k="Blocking" v={draft.memberBlocking ? 'Enabled' : 'Disabled'} />
        <SummaryRow k="Content filtering" v={draft.contentFiltering ? 'Enabled' : 'Disabled'} />
        <SummaryRow k="Welcome message" v={draft.welcomeEnabled ? 'Enabled' : 'Disabled'} />
        <SummaryRow k="Public sharing of private content" v="Never allowed" />
        <SummaryRow k="Baseline protections" v="Platform-wide safety & moderation stay on" />
      </PcSection>

      <p className="psh-pcw__privacy">
        <IconShield size={15} />
        <span>
          <IconLock size={12} /> Private content stays restricted to authorized members, and
          private channels never appear as public content on PasiHai Public Home.
        </span>
      </p>
      <p className="psh-pcw__hint">
        <IconInfo size={12} /> Every value above is stored in the same draft that Advanced
        Settings and Final Review use — nothing is copied into a second system.
      </p>
    </div>
  )
}
