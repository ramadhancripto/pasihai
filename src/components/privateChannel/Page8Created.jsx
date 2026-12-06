// ══════════════════════════════════════════════════════════════
// PASIHAI — PRIVATE CHANNEL · PAGE 8: CREATED CHANNEL PREVIEW
//
//   Inasoma channel HALISI iliyoundwa na Page7 (loadCreatedChannel).
//   · Success header · profile card · Owner/Member view (preview
//     pekee — habadilishi role halisi)
//   · Owner dashboard: takwimu HALISI tu (members=owner · posts=0
//     kwa channel mpya) — hakuna namba za kubuni; metrics zisizo
//     na backend zinaonyesha "unavailable" ya wazi
//   · Open channel → ChannelPage ILIYOPO (sehemu halisi)
//   · Invite/First post/Settings/Safety/Analytics: dependency za
//     backend zinadokumentwa — HAKUNA kitufe kinachoshindwa kimya
//
// Usalama: private content haionyeshwi hapa kwa mtu yeyote si
// mmiliki; hakuna media URL za private zinazotolewa.
// ══════════════════════════════════════════════════════════════

import { useState } from 'react'
import { Button } from '../ui.jsx'
import {
  IconCheck,
  IconGauge,
  IconLock,
  IconPersonAdd,
  IconPeople,
  IconPhoto,
  IconShield,
  IconSliders,
} from '../icons.jsx'
import { PcSection, PcTabs } from './PcUi.jsx'
import { clearPrivateChannelDraft, defaultPrivateChannelDraft, loadCreatedChannel, savePrivateChannelDraft } from './privateChannelDraft.js'
import { applyQuickDefaults } from './pcOptions.js'

function DependencyCard({ title, Icon, why }) {
  return (
    <div className="psh-pcw__actCard is-blocked">
      <span className="psh-pcw__actIcon" aria-hidden="true">
        <Icon size={18} />
      </span>
      <span className="psh-pcw__actText">
        <span className="psh-pcw__actTitle">{title}</span>
        <span className="psh-pcw__actWhy">{why}</span>
      </span>
      <span className="psh-pcw__actChip">Backend dependency</span>
    </div>
  )
}

export default function Page8Created({ draft, setDraft, onOpenChannel, onToast }) {
  const [view, setView] = useState('owner')
  const channel = loadCreatedChannel() || (draft.createdId ? { id: draft.createdId } : null)

  if (!channel?.id) {
    return (
      <div className="psh-pcw__page">
        <PcSection title="No created channel found">
          <p className="psh-pcw__err" role="alert">
            The created channel could not be loaded. Nothing new was created — your draft is
            still safe.
          </p>
          <div className="psh-pcw__createRow">
            <Button size="sm" variant="primary" onClick={() => setDraft({ step: 7 })}>
              Back to Review & Create
            </Button>
          </div>
        </PcSection>
      </div>
    )
  }

  const memberCount = Math.max(1, Number(channel.members) || 1)
  const name = channel.name || draft.name || 'Private Channel'
  const username = channel.username || draft.username || ''
  const description = channel.description || draft.description || ''
  const createdTime = channel.createdAt
    ? new Date(channel.createdAt).toLocaleString()
    : '—'

  const startAnother = () => {
    clearPrivateChannelDraft()
    /* Sawia na initDraft ya wizard: wizard hairemounti hapa, kwa hivyo
       initDraft haitaamka tena — bila applyQuickDefaults, review ingekwama
       kwenye team (owner_admins + adminTeamEnabled bila admins). */
    let fresh = defaultPrivateChannelDraft()
    if (fresh.flow === 'quick' && !fresh.quickDefaultsApplied) {
      fresh = applyQuickDefaults(fresh)
    }
    setDraft(fresh)
    onToast?.('Draft mpya — tayari kwa channel nyingine.')
  }

  return (
    <div className="psh-pcw__page">
      {/* ── Success header ─────────────────────────────── */}
      <header className="psh-pcw__success">
        <span className="psh-pcw__successIcon" aria-hidden="true">
          <IconCheck size={20} strokeWidth={2.6} />
        </span>
        <div>
          <h2 className="psh-pcw__title">Your channel is ready!</h2>
          <p className="psh-pcw__sub">
            Your PasiHai Private Channel has been created successfully.
          </p>
        </div>
      </header>

      {/* ── Channel profile card (data halisi) ──────────── */}
      <div className="psh-pcw__pvCard">
        <div className="psh-pcw__pvCover">
          {channel.coverUrl || draft.coverUrl ? (
            <img src={channel.coverUrl || draft.coverUrl} alt="" />
          ) : (
            <span className="psh-pcw__pvPh" aria-hidden="true">
              <IconLock size={16} />
            </span>
          )}
        </div>
        <div className="psh-pcw__pvBody">
          <span className="psh-pcw__pvAvatar">
            {channel.profileUrl || draft.profileUrl ? (
              <img src={channel.profileUrl || draft.profileUrl} alt="" />
            ) : (
              <IconLock size={18} />
            )}
          </span>
          <span className="psh-pcw__pvPrivate">
            <IconLock size={11} /> Private
          </span>
          <h3 className="psh-pcw__pvName">{name}</h3>
          <p className="psh-pcw__pvHandle">{username ? `@${username}` : ''}</p>
          {description ? <p className="psh-pcw__pvDesc">{description}</p> : null}
          <div className="psh-pcw__pvMeta">
            {channel.category ? <span className="psh-pcw__pvTag">{channel.category}</span> : null}
            <span className="psh-pcw__pvTag">{memberCount} member{memberCount === 1 ? '' : 's'}</span>
            <span className="psh-pcw__pvTag is-owner">
              <IconLock size={10} /> You are the Owner
            </span>
          </div>
        </div>
      </div>

      {/* ── Owner / Member view ─────────────────────────── */}
      <PcSection
        title="Channel view"
        hint="Switching views is a UI preview only — it never changes your real role or permissions."
      >
        <PcTabs
          label="Channel view"
          value={view}
          onChange={setView}
          options={[
            { id: 'owner', label: 'Owner view' },
            { id: 'member', label: 'Member view' },
          ]}
        />

        {view === 'owner' ? (
          <div className="psh-pcw__ownerStack">
            {/* Dashboard — takwimu halisi pekee */}
            <div className="psh-pcw__dashGrid">
              <div className="psh-pcw__dashCard">
                <span className="psh-pcw__dashVal">{memberCount}</span>
                <span className="psh-pcw__dashKey">Active members</span>
              </div>
              <div className="psh-pcw__dashCard">
                <span className="psh-pcw__dashVal">0</span>
                <span className="psh-pcw__dashKey">Posts</span>
              </div>
              <div className="psh-pcw__dashCard">
                <span className="psh-pcw__dashVal">0</span>
                <span className="psh-pcw__dashKey">Pending approvals</span>
                <span className="psh-pcw__dashNote">no requests yet</span>
              </div>
              <div className="psh-pcw__dashCard">
                <span className="psh-pcw__dashVal is-date">{createdTime}</span>
                <span className="psh-pcw__dashKey">Created</span>
              </div>
            </div>

            {/* Available actions */}
            <div className="psh-pcw__actGrid">
              <button
                type="button"
                className="psh-pcw__actCard is-go"
                onClick={() => onOpenChannel?.({ type: 'channel', id: channel.id, name })}
              >
                <span className="psh-pcw__actIcon" aria-hidden="true">
                  <IconPeople size={18} />
                </span>
                <span className="psh-pcw__actText">
                  <span className="psh-pcw__actTitle">Open channel & members</span>
                  <span className="psh-pcw__actWhy">
                    Uses the existing ChannelPage (tabs · Watu · media).
                  </span>
                </span>
              </button>
            </div>

            {/* Backend dependencies — HAKUNA vitufe visivyofanya kazi */}
            <DependencyCard
              title="Invite members"
              Icon={IconPersonAdd}
              why={`Not available yet — invitation tokens/expiry are not supported by the current backend (Page 2 policy: ${draft.accessPolicy === 'request' ? 'Request to Join' : 'Invitation'}).`}
            />
            <DependencyCard
              title="Create your first post"
              Icon={IconPhoto}
              why="Not available yet — the existing composer publishes to Public Home; a channel-scoped composer is required so private posts never leak to public feeds."
            />
            <DependencyCard
              title="Channel settings"
              Icon={IconSliders}
              why="Not available yet — post-creation settings UI must reuse Pages 1–6 through the existing settings services."
            />
            <DependencyCard
              title="Safety & moderation"
              Icon={IconShield}
              why="Not available yet — report/moderation queues must reuse the existing safety services with channel-scoped authorization."
            />
            <DependencyCard
              title="Channel analytics"
              Icon={IconGauge}
              why="Not available yet — no analytics service exists in the current architecture (honest unavailable state)."
            />
          </div>
        ) : (
          <div className="psh-pcw__pvCard psh-pcw__pvCard--flat">
            <div className="psh-pcw__pvBody">
              <span className="psh-pcw__pvPrivate">
                <IconLock size={11} /> Private
              </span>
              <h3 className="psh-pcw__pvName">{name}</h3>
              <p className="psh-pcw__pvHandle">{username ? `@${username}` : ''}</p>
              <div className="psh-pcw__emptyState">
                <p className="psh-pcw__pvPostLabel">Member view (preview)</p>
                <p className="psh-pcw__pvDesc">
                  Approved members see the channel identity, internal posts, reactions, comments
                  and internal sharing here. This is a UI preview — it does not grant membership.
                </p>
                <p className="psh-pcw__hint">No posts yet — the channel was just created.</p>
              </div>
            </div>
          </div>
        )}
      </PcSection>

      <div className="psh-pcw__createRow">
        <Button variant="ghost" size="sm" onClick={startAnother}>
          Create another private channel
        </Button>
      </div>
    </div>
  )
}
