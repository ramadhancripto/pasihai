// ══════════════════════════════════════════════════════════════
// PASIHAI — CHANNEL PAGE (tawi la KUCHAPISHA)
//
// Tofauti na Jumuiya: Channel ni creator → content → hadhira.
// Kwa hivyo muundo ni tofauti (§30/§31):
//   Header → Tabs → [Vilivyoteuliwa · Mapya · Media · Kuhusu]
//   + sehemu ya msimamizi (creator view) kwa channel zangu.
//
// Uwasilishaji wa content ni kwa AINA (video · makala · kura ·
// tangazo · sauti) — hutoka kwenye bodies.jsx ileile ya feed.
// Muonekano wa Channel: nembo · jalada · maelezo · kategoria ·
// kipengele PEKEE — hakuna fonts/themes/wallpaper (§35).
// ══════════════════════════════════════════════════════════════

import { useCallback, useState } from 'react'

import FeedList from '../feed/FeedList.jsx'
import ChannelWorkspace from './ChannelWorkspace.jsx'
import SpaceListing from './SpaceListing.jsx'
import ChannelLearning from './ChannelLearning.jsx'
import useAsyncResult from '../../hooks/useAsyncResult.js'
import { spacesService } from '../../services/spacesService.js'
import { downloadStoredResource } from '../../utils/downloadStoredResource.js'
import {
  MembersBlock,
  MiniRow,
  ResourceRow,
  SpaceEmpty,
  SpaceHeader,
  SpaceTabs,
  StatGrid,
} from './SpacesBits.jsx'
import {
  IconComment,
  IconEye,
  IconGauge,
  IconGrid,
  IconGroup,
  IconInfo,
  IconPeople,
  IconPlus,
  IconShield,
  IconSliders,
  IconVideo,
} from '../icons.jsx'

export default function ChannelPage({
  id,
  onBack,
  onToast,
  onOpenPanel,
  onOpenProfile,
  onOpenChat,
  onRefreshFeed,
  feedVersion = 0,
}) {
  const [tab, setTab] = useState(null) /* default = nav[0] (private=home · public=featured) */
  const [version, setVersion] = useState(0)
  const [busy, setBusy] = useState(false)
  const [manage, setManage] = useState(false)
  const channelResult = useAsyncResult(() => spacesService.getChannel(id), [id, version])
  const channel = channelResult.data
  const reload = useCallback(() => setVersion((v) => v + 1), [])

  const act = async (fn) => {
    if (busy) return
    setBusy(true)
    try {
      await fn()
    } catch (error) {
      onToast?.(error?.message || 'Kitendo hakikufanikiwa. Jaribu tena.')
    } finally {
      setBusy(false)
    }
  }

  const follow = () =>
    act(async () => {
      const res = await spacesService.join('channel', id)
      onToast?.(res?.note || 'Umefuata channel')
      reload()
    })

  const unfollow = () =>
    act(async () => {
      const res = await spacesService.leave('channel', id)
      onToast?.(res?.note || 'Umekoma kufuata')
      reload()
    })

  const saveResource = (r) =>
    act(async () => {
      await spacesService.saveResource(r)
      onToast?.(`${r.label} — faili limepakuliwa na kuhifadhiwa kwenye kifaa hiki.`)
      reload()
    })
  const removeOfflineResource = (r) =>
    act(async () => {
      await spacesService.removeOfflineResource(r.id)
      onToast?.(`${r.label} limeondolewa kwenye kifaa hiki.`)
      reload()
    })
  const retrieveOfflineResource = (r) =>
    act(async () => {
      const stored = await spacesService.getOfflineResource(r.id)
      if (!stored) throw new Error('Faili halipo tena kwenye kifaa hiki.')
      downloadStoredResource(stored)
      onToast?.(`${r.label} limetolewa kutoka hifadhi ya kifaa.`)
    })

  /* Hatua 3: member nav (private) vs tabs zilizopo (public) */
  const nav = channel?.tabs?.length ? channel.tabs : []
  const cur = tab && nav.some((t) => t.id === tab) ? tab : nav[0]?.id
  const goPosts = () => setTab(channel.privateChannel ? 'posts' : 'mapya')
  const goAbout = () => setTab(channel.privateChannel ? 'about' : 'kuhusu')

  if (!channel && channelResult.error) {
    return (
      <div className="psh-sp" role="alert">
        <p className="psh-sp__loading">{channelResult.error.message || 'Channel haikuweza kupakiwa.'}</p>
        <button type="button" className="psh-btn psh-btn--sm" onClick={channelResult.reload}>Jaribu tena</button>
        <button type="button" className="psh-btn psh-btn--sm psh-btn--ghost" onClick={onBack}>Rudi</button>
      </div>
    )
  }

  if (channel?.missing) {
    return (
      <div className="psh-sp">
        <p className="psh-sp__loading">
          Channel haipo kwenye kikao hiki — inaweza kuwa imeondolewa au haipo tena.
        </p>
        <button type="button" className="psh-btn" onClick={onBack}>
          Rudi kwenye orodha ya Spaces
        </button>
      </div>
    )
  }

  if (!channel) {
    return (
      <div className="psh-sp">
        <p className="psh-sp__loading" aria-busy="true">
          Inapakia channel…
        </p>
      </div>
    )
  }

  /* ── Owner/Admin Workspace (private channel pekee) ───────── */
  if (manage) {
    return <ChannelWorkspace id={id} onBack={() => { setManage(false); reload() }} onToast={onToast} onOpenPanel={onOpenPanel} />
  }

  const compose = () =>
    onOpenPanel?.({ type: 'compose', payload: { kind: 'text', spaceId: id, spaceName: channel.name } })

  const feedProps = {
    spaceId: id,
    spaceLabel: channel.name,
    engagement: channel.engagement,
    onOpenProfile,
    onToast,
    onOpenPanel,
    onRefreshFeed: () => {
      reload()
      onRefreshFeed?.()
    },
    onOpenChat,
    feedVersion: feedVersion + version,
  }

  return (
    <div className="psh-sp psh-sp--channel psh-sp--detail" data-space={id} data-type="channel">
      <SpaceHeader
        s={channel}
        onBack={onBack}
        onJoin={follow}
        onLeave={unfollow}
        onManage={channel.manageEntry ? () => setManage(true) : undefined}
        busy={busy}
      />

      <SpaceTabs tabs={channel.tabs} active={cur} onChange={setTab} label={`Sehemu za ${channel.name}`} />

      {/* ── Vilivyoteuliwa ────────────────────────────────── */}
      {cur === 'home' || cur === 'vilivyoteuliwa' ? (
        <div className="psh-sp__pane">
          <div className="psh-sp__bar">
            <p className="psh-sp__barlabel">Vilivyoteuliwa na msimamizi</p>
            <button type="button" className="psh-btn psh-btn--sm psh-btn--ghost" onClick={compose}>
              <IconPlus size={15} />
              Chapisha
            </button>
          </div>
          {channel.sections.featured.length ? (
            <FeedList {...feedProps} filter="all" />
          ) : (
            <SpaceEmpty
              title="Hakuna kilichoteuliwa bado"
              text="Kipengele ni chapisho moja linalowekwa juu kwa hadhira ya channel hii."
              onAction={channel.canManage ? compose : undefined}
              actionLabel="Chapisha"
            />
          )}
        </div>
      ) : null}

      {/* ── Machapisho/Mapya — private: unified listing (Hatua 4);
             public: feed ile ile (haibadiliki) ───────────────── */}
      {cur === 'posts' || cur === 'mapya' ? (
        <div className="psh-sp__pane">
          <div className="psh-sp__bar">
            <p className="psh-sp__barlabel">
              Machapisho {channel.stats?.posts ?? 0} · hadhira {channel.membersLabel}
            </p>
          </div>
          {channel.privateChannel ? <SpaceListing id={id} /> : <FeedList {...feedProps} filter="all" />}
        </div>
      ) : null}

      {/* ── Media (uwasilishaji kwa aina) ─────────────────── */}
      {cur === 'media' ? (
        <div className="psh-sp__pane">
          <div className="psh-sp__bar">
            <p className="psh-sp__barlabel">Media {channel.sections.media.length}</p>
          </div>
          {channel.sections.media.length ? (
            <FeedList {...feedProps} filter="all" />
          ) : (
            <SpaceEmpty
              title="Hakuna media bado"
              text="Video, picha na sauti za channel hii zitaonekana hapa — kwa muundo wa aina yao."
            />
          )}
        </div>
      ) : null}

      {/* ── Mafunzo (Hatua 3 — hakuna rekodi → hali halisi) ── */}
      {cur === 'learning' ? (
        <div className="psh-sp__pane">
          <div className="psh-sp__bar">
            <p className="psh-sp__barlabel">Mafunzo</p>
          </div>
          <ChannelLearning spaceId={id} />
        </div>
      ) : null}

      {/* ── Rasilimali (Save Offline ileile — halisi) ─────── */}
      {cur === 'resources' ? (
        <div className="psh-sp__pane">
          <div className="psh-sp__bar">
            <p className="psh-sp__barlabel">Rasilimali {channel.sections.about.resources.length}</p>
          </div>
          {channel.sections.about.resources.length ? (
            channel.sections.about.resources.map((r) => (
              <ResourceRow key={r.id} r={r} onSave={saveResource} onRemove={removeOfflineResource} onRetrieve={retrieveOfflineResource} busy={busy} />
            ))
          ) : channel.sections.about.resourcesState === 'unavailable' ? (
            <p className="psh-sp__text" role="status">Orodha ya rasilimali haipatikani kwenye seva kwa sasa.</p>
          ) : (
            <SpaceEmpty
              title="Hakuna rasilimali bado"
              text="Rasilimali ni hati, video au sauti ambazo zinaweza kuhifadhiwa bila mtandao."
            />
          )}
        </div>
      ) : null}

      {/* ── Wanachama (timu halisi + faragha ya hidden) ──── */}
      {cur === 'members' ? (
        <div className="psh-sp__pane">
          <div className="psh-sp__bar">
            <p className="psh-sp__barlabel">
              Wanachama {channel.stats?.members ?? '—'} · orodha hapa {(channel.people?.members || []).filter((m) => !m.isTeam).length}
            </p>
          </div>
          <MembersBlock
            team={channel.people?.team || []}
            members={(channel.people?.members || []).filter((m) => !m.isTeam)}
            lead={channel.people?.lead || null}
            onOpenProfile={onOpenProfile}
            title={`Wanachama wa ${channel.name}`}
          />
          {(channel.people?.members || []).filter((m) => !m.isTeam).length === 0 &&
          (channel.stats?.members ?? 0) > 0 ? (
            <p className="psh-sp__text">
              Orodha ya wanachama wa kawaida ni faragha kwenye channel hii (muonekano {channel.visibilityLabel}) —
              timu inaonyeshwa hapo juu. Jumla: {channel.stats?.members ?? '—'} wanachama.
            </p>
          ) : null}
        </div>
      ) : null}

      {/* ── Kuhusu (+ msimamizi) ──────────────────────────── */}
      {cur === 'about' || cur === 'kuhusu' ? (
        <div className="psh-sp__pane">
          <section className="psh-sp__card" aria-label="Kuhusu channel">
            <h2 className="psh-sp__h">Kuhusu</h2>
            <dl className="psh-sp__dl">
              <div>
                <dt>Kategoria</dt>
                <dd>{channel.sections.about.category || '—'}</dd>
              </div>
              <div>
                <dt>Kuanzishwa</dt>
                <dd>{channel.sections.about.founded}</dd>
              </div>
              <div>
                <dt>Ufikivu</dt>
                <dd>{channel.sections.about.visibilityLabel}</dd>
              </div>
              <div>
                <dt>Uhusiano wangu</dt>
                <dd>{channel.membership.relation}</dd>
              </div>
            </dl>
          </section>

          {channel.canManage ? (
            <section className="psh-sp__card psh-sp__card--owner" aria-label="Msimamizi">
              <h2 className="psh-sp__h">Msimamizi</h2>
              <p className="psh-sp__text">
                Sehemu za usimamizi: Yaliyomo · Hadhira · Maoni · Muonekano · Timu · Faragha · Takwimu.
              </p>
              <ul className="psh-sp__manage">
                <li>
                  <button type="button" className="psh-sp__manageRow" onClick={compose}>
                    <span className="psh-sp__mgicon" aria-hidden="true"><IconGrid size={18} /></span>
                    <span>Yaliyomo — chapisha au teua kipengele</span>
                  </button>
                </li>
                <li>
                  <button type="button" className="psh-sp__manageRow" onClick={goPosts}>
                    <span className="psh-sp__mgicon" aria-hidden="true"><IconPeople size={18} /></span>
                    <span>Hadhira — machapisho na mwingiliano</span>
                  </button>
                </li>
                <li>
                  <button
                    type="button"
                    className="psh-sp__manageRow"
                    onClick={() => onToast?.('Maoni yanadhibitiwa kwenye kila chapisho — hakuna mfumo wa pili')}
                  >
                    <span className="psh-sp__mgicon" aria-hidden="true"><IconComment size={18} /></span>
                    <span>Maoni — dhibiti kwenye chapisho husika</span>
                  </button>
                </li>
                <li>
                  <button
                    type="button"
                    className="psh-sp__manageRow"
                    onClick={() =>
                      onToast?.(
                        channel.appearance.allowed.join(' · ') + ' — hakuna fonts/themes/wallpaper',
                      )
                    }
                  >
                    <span className="psh-sp__mgicon" aria-hidden="true"><IconSliders size={18} /></span>
                    <span>Muonekano — {channel.appearance.allowed.length} vipengele vinavyoruhusiwa</span>
                  </button>
                </li>
                <li>
                  <button
                    type="button"
                    className="psh-sp__manageRow"
                    onClick={() =>
                      onToast?.(
                        channel.team.length
                          ? `Timu: ${channel.team.map((t) => `${t.name} (${t.role})`).join(' · ')}`
                          : 'Timu: wewe pekee — unaweza kuongeza Editor au Moderator',
                      )
                    }
                  >
                    <span className="psh-sp__mgicon" aria-hidden="true"><IconGroup size={18} /></span>
                    <span>Timu — roles 4 (Owner · Admin · Editor · Moderator)</span>
                  </button>
                </li>
                <li>
                  <button
                    type="button"
                    className="psh-sp__manageRow"
                    onClick={() => onToast?.(`Ufikivu: ${channel.visibilityLabel} — unaweza kubadilisha`)}
                  >
                    <span className="psh-sp__mgicon" aria-hidden="true"><IconShield size={18} /></span>
                    <span>Faragha — {channel.visibilityLabel}</span>
                  </button>
                </li>
                <li>
                  <button type="button" className="psh-sp__manageRow" onClick={goAbout}>
                    <span className="psh-sp__mgicon" aria-hidden="true"><IconGauge size={18} /></span>
                    <span>Takwimu — zinazoonekana hapa chini</span>
                  </button>
                </li>
              </ul>
            </section>
          ) : null}

          <StatGrid stats={channel.stats} type="channel" />

          <MembersBlock
            team={channel.team}
            members={[]}
            onOpenProfile={onOpenProfile}
            title={`Timu ya ${channel.name}`}
          />

          {channel.sections.about.resources?.length ? (
            <>
              <h3 className="psh-sp__h">Rasilimali</h3>
              {channel.sections.about.resources.map((r) => (
                <ResourceRow key={r.id} r={r} onSave={saveResource} onRemove={removeOfflineResource} onRetrieve={retrieveOfflineResource} busy={busy} />
              ))}
            </>
          ) : null}

          {channel.sections.about.events?.length ? (
            <MiniRow
              icon="event"
              title={channel.sections.about.events[0].media?.caption || 'Tukio'}
              text={channel.sections.about.events[0].text}
              actionLabel="Mapya"
              onAction={goPosts}
            />
          ) : null}

        </div>
      ) : null}
    </div>
  )
}
