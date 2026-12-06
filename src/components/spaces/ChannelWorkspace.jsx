// ══════════════════════════════════════════════════════════════
// PASIHAI — PRIVATE CHANNEL WORKSPACE (Owner & Admin)
// Shell ya workspace moja kwa Owner na Admin (§3 ya workspace brief):
//   Header (back · utambulisho · search · taarifa · zaidi · mipangilio)
//   + Identity area (jalada · nembo · jina · handle · badge · role)
//   + Navigation (SpaceTabs ZILIZO — hakuna nav mpya) kwa RuhUSA
//   + Sections: Overview (halisi) na nyingine = mpangilio wa hatua
//   inayofuata (hakuna data ya kubuni, hakuna moduli tupu hapa).
// ══════════════════════════════════════════════════════════════

import { useCallback, useEffect, useState } from 'react'

import Sheet from '../Sheet.jsx'
import { spacesService } from '../../services/spacesService.js'
import { SpaceTabs } from './SpacesBits.jsx'
import WorkspaceOverview from './WorkspaceOverview.jsx'
import WorkspacePosts from './WorkspacePosts.jsx'
import WorkspaceSettings from './WorkspaceSettings.jsx'
import WorkspaceAudience from './WorkspaceAudience.jsx'
import WorkspaceAnalytics from './WorkspaceAnalytics.jsx'
import {
  IconBell,
  IconChevronLeft,
  IconInfo,
  IconLock,
  IconMoreVertical,
  IconSearchSmall,
  IconSettings,
  IconShield,
} from '../icons.jsx'

export default function ChannelWorkspace({ id, onBack, onToast, onOpenPanel }) {
  const [phase, setPhase] = useState('loading') // loading | ok | denied | missing | error
  const [ws, setWs] = useState(null)
  const [section, setSection] = useState('overview')
  const [q, setQ] = useState('')
  const [bell, setBell] = useState(false)
  const [menu, setMenu] = useState(false)
  const [version, setVersion] = useState(0)

  const reload = useCallback(() => setVersion((v) => v + 1), [])

  useEffect(() => {
    let alive = true
    setPhase('loading')
    spacesService
      .getWorkspace(id)
      .then((r) => {
        if (!alive) return
        if (r?.state === 'ok') {
          setWs(r)
          setPhase('ok')
        } else {
          setPhase(r?.state === 'missing' ? 'missing' : r?.state === 'denied' ? 'denied' : 'error')
        }
      })
      .catch(() => {
        if (alive) setPhase('error')
      })
    return () => {
      alive = false
    }
  }, [id, version])

  const copyLink = async () => {
    const link = `https://pasihai.app/channel/${id}`
    try {
      await navigator.clipboard?.writeText(link)
      onToast?.('Kiungo cha channel kimenakiliwa')
    } catch {
      onToast?.(link)
    }
  }

  /* ── States: loading · denied · missing · error ──────────── */
  if (phase === 'loading') {
    return (
      <div className="psh-ws" aria-busy="true" aria-label="Inapakia workspace ya channel">
        <div className="psh-ws__head psh-ws__skelhead">
          <span className="psh-ws__skel psh-ws__skel--btn" />
          <span className="psh-ws__skel psh-ws__skel--title" />
          <span className="psh-ws__skel psh-ws__skel--btn" />
        </div>
        <div className="psh-ws__identity psh-ws__skelbox">
          <span className="psh-ws__skel psh-ws__skel--ava" />
          <span className="psh-ws__skel psh-ws__skel--line" />
          <span className="psh-ws__skel psh-ws__skel--line2" />
        </div>
        <div className="psh-ws__statsGrid">
          {[0, 1, 2, 3].map((i) => (
            <span key={i} className="psh-ws__skel psh-ws__skel--stat" />
          ))}
        </div>
      </div>
    )
  }
  if (phase === 'denied') {
    return (
      <div className="psh-ws psh-ws--state">
        <p className="psh-ws__stateIc" aria-hidden="true"><IconShield size={26} /></p>
        <h2 className="psh-ws__stateTitle">Huna ruhusa</h2>
        <p className="psh-ws__stateText">
          Workspace ya channel hii ni kwa Owner na Admin walioandikwa pekee. Uanachama wa kawaida
          haukubali kuingia hapa.
        </p>
        <button type="button" className="psh-btn psh-btn--primary" onClick={onBack}>
          Rudi kwenye channel
        </button>
      </div>
    )
  }
  if (phase === 'missing') {
    return (
      <div className="psh-ws psh-ws--state">
        <p className="psh-ws__stateIc" aria-hidden="true"><IconInfo size={26} /></p>
        <h2 className="psh-ws__stateTitle">Channel haipo</h2>
        <p className="psh-ws__stateText">
          Channel hii imeondolewa au haipo tena katika kikao hiki.
        </p>
        <button type="button" className="psh-btn" onClick={onBack}>
          Rudi kwenye orodha ya Spaces
        </button>
      </div>
    )
  }
  if (phase === 'error' || !ws) {
    return (
      <div className="psh-ws psh-ws--state">
        <p className="psh-ws__stateIc" aria-hidden="true"><IconInfo size={26} /></p>
        <h2 className="psh-ws__stateTitle">Imeshindwa kupata data</h2>
        <p className="psh-ws__stateText">Jaribu tena — hakuna taarifa zilizoharibika.</p>
        <button type="button" className="psh-btn psh-btn--primary" onClick={reload}>
          Jaribu tena
        </button>
      </div>
    )
  }

  const s = ws.summary
  const canSettings = ws.access.perms.includes('manage:settings')
  const canAnalytics = ws.access.perms.includes('view:analytics')
  const currentLabel = ws.access.nav.find((n) => n.id === section)?.label || 'Overview'
  const isOverview = section === 'overview'

  /* C1/C2: fungua MUJIBU composer uliopo (si composer mpya) */
  const openCompose = (kind = 'text', intent = null) => {
    if (!onOpenPanel) return
    onOpenPanel({
      type: 'compose',
      payload: {
        kind,
        spaceId: id,
        spaceName: s.name,
        scheduleIntent: intent === 'schedule',
        onPosted: () => setVersion((v) => v + 1),
      },
    })
  }

  return (
    <div className="psh-ws" data-role={ws.access.role} data-space={id}>
      {/* ── A. Header (compact) ─────────────────────────────── */}
      <header className="psh-ws__head">
        <button type="button" className="psh-ws__back" onClick={onBack} aria-label="Rudi kwenye channel">
          <IconChevronLeft size={20} />
          <span>Channel</span>
        </button>
        <span className="psh-ws__headId">
          <span className="psh-ws__studioTag">Creator Studio</span>
          <span className="psh-ws__headName">{s.name}</span>
          <span className="psh-ws__headSec">· {isOverview ? 'Overview' : currentLabel}</span>
        </span>
        <span className="psh-ws__headActs">
          <label className="psh-ws__search">
            <IconSearchSmall size={15} aria-hidden="true" />
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Tafuta kwenye channel…"
              aria-label="Tafuta kwenye channel"
            />
          </label>
          <button
            type="button"
            className="psh-ws__icobtn"
            onClick={() => setBell(true)}
            aria-label="Taarifa za channel"
          >
            <IconBell size={18} />
          </button>
          {canSettings ? (
            <button
              type="button"
              className="psh-ws__icobtn"
              onClick={() => setSection('settings')}
              aria-label="Mipangilio ya channel"
            >
              <IconSettings size={18} />
            </button>
          ) : null}
          <button
            type="button"
            className="psh-ws__icobtn"
            onClick={() => setMenu(true)}
            aria-label="Vitendo zaidi"
          >
            <IconMoreVertical size={18} />
          </button>
        </span>
      </header>

      {/* ── B. Channel Identity Area ────────────────────────── */}
      <section className="psh-ws__identity" aria-label="Utambulisho wa channel">
        <span className="psh-ws__cover" data-tone={s.tone} aria-hidden="true">
          {s.img ? <img src={s.img} alt="" /> : null}
        </span>
        <span className="psh-ws__ava" data-tone={s.tone} aria-hidden="true">
          {s.img ? <img src={s.img} alt="" /> : null}
        </span>
        <div className="psh-ws__idtext">
          <h1 className="psh-ws__name">
            {s.name}
            {s.isPrivate ? (
              <span className="psh-ws__private">
                <IconLock size={12} /> Channel ya kibinafsi
              </span>
            ) : null}
          </h1>
          <p className="psh-ws__handle">
            {s.handle}
            {s.publicationStatus ? (
              <span className="psh-ws__pub" data-private={s.isPrivate ? '1' : '0'}>
                {s.publicationStatus}
              </span>
            ) : null}
          </p>
          {s.purpose ? <p className="psh-ws__purpose">{s.purpose}</p> : null}
          <p className="psh-ws__facts">
            <span><b>{s.members ?? '—'}</b> wanachama</span>
            <span><b>{s.posts ?? '—'}</b> machapisho</span>
            <span>{s.status}</span>
            <span className="psh-ws__role" data-role={ws.access.role}>
              {ws.access.role === 'Owner' ? 'Wewe ni Owner' : `Wewe ni ${ws.access.role}`}
            </span>
          </p>
        </div>
      </section>

      {/* ── C. Main Navigation (ruhusa × SpaceTabs zilizopo) ── */}
      <SpaceTabs
        tabs={ws.access.nav}
        active={section}
        onChange={setSection}
        label={`Sehemu za workspace — ${s.name}`}
      />

      {/* ── D. Sections ─────────────────────────────────────── */}
      {isOverview ? (
        <WorkspaceOverview
          ws={ws}
          q={q}
          onNavigate={setSection}
          onBack={onBack}
          onShare={copyLink}
          onCompose={openCompose}
        />
      ) : section === 'posts' ? (
        <WorkspacePosts
          id={id}
          q={q}
          onToast={onToast}
          onClearSearch={() => setQ('')}
          engagement={ws.engagement}
          formats={s.formats}
          onCompose={openCompose}
          refreshToken={version}
        />
      ) : section === 'audience' ? (
        <WorkspaceAudience id={id} onToast={onToast} />
      ) : section === 'analytics' ? (
        <WorkspaceAnalytics id={id} onToast={onToast} />
      ) : section === 'settings' ? (
        <WorkspaceSettings ws={ws} onToast={onToast} onChanged={reload} />
      ) : (
        <section className="psh-ws__soon" aria-label={currentLabel}>
          <span className="psh-ws__soonIc" aria-hidden="true"><IconInfo size={24} /></span>
          <h2 className="psh-ws__soonTitle">{currentLabel}</h2>
          <p className="psh-ws__soonText">
            Sehemu hii imetengenezwa kwenye mpangilio wa hatua zinazofuata za Private Channel —
            tutakuleta hapa vipengele kamili vinavyotegemea ruhusa zako.
          </p>
          <button type="button" className="psh-btn psh-btn--ghost" onClick={() => setSection('overview')}>
            Rudi Overview
          </button>
        </section>
      )}

      {/* ── Taarifa (activity iliyopangwa) ──────────────────── */}
      <Sheet open={bell} onClose={() => setBell(false)} title="Taarifa za channel" subtitle={s.name}>
        {ws.activity.length ? (
          <ul className="psh-ws__bellList">
            {ws.activity.map((a) => (
              <li key={a.id}>
                <b>{a.actor}{a.role ? ` · ${a.role}` : ''}</b>
                <span>{a.desc}</span>
                <i>{a.at}</i>
              </li>
            ))}
          </ul>
        ) : (
          <p className="psh-ws__empty">Hakuna taarifa mpya kwenye channel hii bado.</p>
        )}
      </Sheet>

      {/* ── Menyu ya ziada ──────────────────────────────────── */}
      <Sheet open={menu} onClose={() => setMenu(false)} title="Vitendo" subtitle={s.name}>
        <ul className="psh-menu">
          <li>
            <button type="button" className="psh-menu__row" onClick={() => { setMenu(false); onBack() }}>
              <span className="psh-menu__icon"><IconChevronLeft size={18} /></span>
              <span className="psh-menu__text"><span className="psh-menu__label">Rudi kwenye channel</span></span>
            </button>
          </li>
          <li>
            <button type="button" className="psh-menu__row" onClick={() => { setMenu(false); copyLink() }}>
              <span className="psh-menu__icon"><IconInfo size={18} /></span>
              <span className="psh-menu__text">
                <span className="psh-menu__label">Nakili kiungo cha channel</span>
                <span className="psh-menu__hint">Kwa waalikwa pekee</span>
              </span>
            </button>
          </li>
          {canAnalytics ? (
            <li>
              <button type="button" className="psh-menu__row" onClick={() => { setMenu(false); setSection('analytics') }}>
                <span className="psh-menu__icon"><IconShield size={18} /></span>
                <span className="psh-menu__text"><span className="psh-menu__label">Fungua Takwimu</span></span>
              </button>
            </li>
          ) : null}
          {canSettings ? (
            <li>
              <button type="button" className="psh-menu__row" onClick={() => { setMenu(false); setSection('settings') }}>
                <span className="psh-menu__icon"><IconSettings size={18} /></span>
                <span className="psh-menu__text"><span className="psh-menu__label">Mipangilio ya Channel</span></span>
              </button>
            </li>
          ) : null}
        </ul>
      </Sheet>
    </div>
  )
}
