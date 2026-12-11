// ══════════════════════════════════════════════════════════════
// PASIHAI — COMMUNITY GROUPS DIRECTORY (Module: Groups)
//
// Groups NI nafasi huru za majadiliano (Group Chat ileile) — Jumuiya
// hutoa tabaka la kugundua/kuunganisha PEKEE. Hakuna engine mpya:
//   · Orodha → spacesService.getCommunityGroups (gunduaRepository)
//   · Kujiunga → gunduaService.join('group') → Chat conversation ileile
//   · Unda → GroupWizard ILIYOSHA (parentContext) kupitia App panel
//   · Featured → presentation pekee (owner), si mamlaka ya kikundi
// Filters: Zote · Vilivyoteuliwa · Mapya · Vyangu (halisi pekee).
// ══════════════════════════════════════════════════════════════

import { useMemo, useState } from 'react'
import useAsyncResult from '../../hooks/useAsyncResult.js'
import { spacesService } from '../../services/spacesService.js'
import { gunduaService } from '../../services/gunduaService.js'
import { SpaceEmpty } from './SpacesBits.jsx'
import { IconCheck, IconGlobe, IconLock, IconPeople, IconPlus, IconStar } from '../icons.jsx'

const FILTERS = [
  { id: 'all', label: 'Zote' },
  { id: 'featured', label: 'Vilivyoteuliwa' },
  { id: 'new', label: 'Mapya' },
  { id: 'mine', label: 'Vyangu' },
]

function GroupCard({ g, busy, onOpen, onFeature, canFeature, onInfo }) {
  const joined = !!g.joined
  return (
    <article className="psh-gcard" aria-label={`Kikundi ${g.name}`}>
      <div className="psh-gcard__top">
        <span className="psh-gcard__logo" data-tone={g.tone || 'green'} aria-hidden="true">
          <IconPeople size={20} />
        </span>
        <div className="psh-gcard__id">
          <h3 className="psh-gcard__name">
            {g.name}
            {g.featured ? (
              <span className="psh-shome__badge" aria-label="Kikundi kilichoteuliwa">
                <IconStar size={11} /> Kilichoteuliwa
              </span>
            ) : null}
          </h3>
          <p className="psh-gcard__meta">
            <span aria-label={g.visibility === 'private' ? 'Kibinafsi' : 'Umma'}>
              {g.visibility === 'private' ? <IconLock size={12} /> : <IconGlobe size={12} />}
              {g.visibility === 'private' ? 'Kibinafsi' : 'Umma'}
            </span>
            <span>· {g.members} wanachama</span>
            {joined ? <span className="psh-gcard__joined">· Umejiunga</span> : null}
          </p>
        </div>
      </div>
      {g.purpose ? <p className="psh-gcard__purpose">{g.purpose}</p> : null}
      <div className="psh-gcard__acts">
        <button type="button" className="psh-btn psh-btn--sm psh-btn--primary" onClick={() => onOpen(g)} disabled={busy}>
          {joined ? 'Fungua Chat' : g.visibility === 'private' ? 'Omba kujiunga' : 'Jiunge'}
        </button>
        <button
          type="button"
          className="psh-btn psh-btn--sm psh-btn--ghost"
          onClick={() => onInfo?.(g)}
          aria-label={`Kuhusu ${g.name}`}
        >
          Kuhusu
        </button>
        {canFeature ? (
          <button
            type="button"
            className="psh-btn psh-btn--sm psh-btn--ghost"
            onClick={() => onFeature(g, !g.featured)}
            disabled={busy}
            aria-label={g.featured ? `Ondoa ${g.name} kwenye vilivyoteuliwa` : `Teua ${g.name}`}
          >
            {g.featured ? 'Ondoa teua' : 'Teua'}
          </button>
        ) : null}
      </div>
    </article>
  )
}

export default function CommunityGroupsTab({ space, onToast, onOpenChat, onRefresh, onCreateGroup, onOpenPanel }) {
  const [filter, setFilter] = useState('all')
  const [busy, setBusy] = useState(false)
  const spaceId = space?.id
  const groupsResult = useAsyncResult(
    () => (spaceId ? spacesService.getCommunityGroups(spaceId) : Promise.resolve(null)),
    [spaceId],
  )
  const data = groupsResult.data
  const owned = !!space?.membership?.owned
  const teamRole = (space?.team || []).find((t) => t.userId === 'me')?.role
  const canManage = owned || teamRole === 'Owner' || teamRole === 'Admin'
  const canCreate = data?.canCreate ?? canManage

  const items = data?.items || []
  const visible = useMemo(() => {
    if (filter === 'featured') return items.filter((g) => g.featured)
    if (filter === 'mine') return items.filter((g) => g.joined)
    if (filter === 'new') return [...items].sort((a, b) => (b.members ?? 0) - (a.members ?? 0)).slice(0, 5)
    return items
  }, [items, filter])

  const act = async (fn) => {
    if (busy) return
    setBusy(true)
    try {
      await fn()
    } finally {
      setBusy(false)
    }
  }

  const openGroup = (g) =>
    act(async () => {
      if (!g.joined) {
        const res = await gunduaService.join('group', g.id)
        onRefresh?.()
        if (!res?.joined) return onToast?.(res?.chatNote || res?.note || `Ombi la “${g.name}” halikukubaliwa bado.`)
        onToast?.(res?.chatNote || res?.note || `Umejiunga na “${g.name}”`)
      }
      onOpenChat?.()
    })

  const feature = (g, on) =>
    act(async () => {
      const res = await spacesService.setFeaturedGroup(spaceId, g.id, on)
      if (res?.changed) {
        onToast?.(on ? `“${g.name}” kimeongezwa kwenye vilivyoteuliwa` : `“${g.name}” kimeondolewa`)
        onRefresh?.()
      } else {
        onToast?.(res?.reason === 'owner-only' ? 'Kuteua ni kwa Mmiliki pekee' : 'Haikuweza kubadilishwa')
      }
    })

  const createGroup = () => {
    /* GroupWizard ILIYOSHA — parentContext hutoka nafasi hii */
    onCreateGroup?.({
      type: 'community',
      label: space.name,
      spaceId: space.id,
      visibility: space.visibility,
    })
  }

  return (
    <div className="psh-sp__pane" data-community-groups={spaceId}>
      <div className="psh-sp__bar">
        <p className="psh-sp__barlabel">Vikundi vya {space.name} — {items.length}</p>
        {canCreate ? (
          <button type="button" className="psh-btn psh-btn--sm psh-btn--primary" onClick={createGroup} aria-label="Tengeneza Kikundi">
            <IconPlus size={15} /> Kikundi kipya
          </button>
        ) : null}
      </div>

      <div className="psh-shome__filters" role="tablist" aria-label="Vichujio vya vikundi">
        {FILTERS.map((f) => (
          <button
            key={f.id}
            type="button"
            role="tab"
            aria-selected={filter === f.id}
            className={`psh-spth__tab ${filter === f.id ? 'is-active' : ''}`}
            onClick={() => setFilter(f.id)}
          >
            {f.label}
          </button>
        ))}
      </div>

      {groupsResult.loading && !data ? (
        <p className="psh-sp__loading" role="status" aria-busy="true">Inapakia vikundi…</p>
      ) : groupsResult.error && !data ? (
        <p className="psh-sp__error" role="alert">{groupsResult.error.message} <button type="button" onClick={groupsResult.reload}>Jaribu tena</button></p>
      ) : data && data.state === 'unavailable' ? (
        <p className="psh-sp__error" role="alert">{data.reason || 'Orodha ya vikundi haipatikani kwenye seva.'}</p>
      ) : visible.length ? (
        <div className="psh-gcards">
          {visible.map((g) => (
            <GroupCard
              key={g.id}
              g={g}
              busy={busy}
              canFeature={canManage}
              onOpen={openGroup}
              onFeature={feature}
              onInfo={(gg) =>
                onOpenPanel?.({ type: 'group-info', payload: { groupId: gg.id, name: gg.name } })
              }
            />
          ))}
        </div>
      ) : filter === 'all' ? (
        <SpaceEmpty
          title="Hakuna vikundi bado"
          text={
            canCreate
              ? 'Tengeneza kikundi kipya — kitachengeneza Chat yake huru na kuunganishwa na Jumuiya hii.'
              : 'Vikundi vitakapotengenezwa vitakionekana hapa.'
          }
          onAction={canCreate ? createGroup : undefined}
          actionLabel="Tengeneza Kikundi"
        />
      ) : (
        <SpaceEmpty title="Hakuna kikundi kwenye kichujio hiki" text="Jaribu kichujio chengine." />
      )}
    </div>
  )
}
