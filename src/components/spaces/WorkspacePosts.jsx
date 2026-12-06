// ══════════════════════════════════════════════════════════════
// PASIHAI — HATUA 2: Posts & Publishing listing (Private Channel)
// Orodha halisi ya machapisho ya channel ndani ya Workspace Shell:
//   · vichujio: aina (text/announcement/event/…) na hali (published/scheduled/draft)
//   · utafutaji (utafutaji wa shell) + upangaji (mpya/zamani/pendwa)
//   · kadi + vitendo vya Ruhusa: Fungua (halisi) · Hariri (kiungo cha
//     hatua inayofuata — bila editor hapa) · Futa (manage:posts, session)
//   · Tengeneza Chapisho = kiungo cha mpangilio wa editor (si editor hapa)
// HAKUNA data ya kubuni: kila kadi ni rekodi halisi kutoka content layer.
// ══════════════════════════════════════════════════════════════

import { useCallback, useEffect, useState } from 'react'

import { spacesService } from '../../services/spacesService.js'
import { IconInfo, IconPlus } from '../icons.jsx'

export default function WorkspacePosts({ id, q, onToast, onClearSearch, seed = null, engagement = null, formats = null, onCompose, refreshToken = 0 }) {
  const [phase, setPhase] = useState(seed ? 'ok' : 'loading') // loading | ok | denied | error
  const [data, setData] = useState(seed)
  const [type, setType] = useState('all')
  const [status, setStatus] = useState('all')
  const [sort, setSort] = useState('newest')
  const [version, setVersion] = useState(0)
  const [confirmId, setConfirmId] = useState(null)
  const [confirmAct, setConfirmAct] = useState(null) // { id, act } — ukaguzi wa hatua
  const [openId, setOpenId] = useState(null)
  /* C2: tarehe (kutoka ageMinutes halisi) + ukurasa + ratiba */
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [page, setPage] = useState(1)
  const [scheduleId, setScheduleId] = useState(null)
  const [scheduleAt, setScheduleAt] = useState('')

  const load = useCallback(() => {
    setPhase('loading')
    spacesService
      .getWorkspacePosts(id, null, { type, status, sort, q, from, to, page, pageSize: 10 })
      .then((r) => {
        if (r?.state === 'ok') {
          setData(r)
          setPhase('ok')
        } else {
          setPhase(r?.state === 'missing' ? 'denied' : r?.state === 'denied' ? 'denied' : 'error')
        }
      })
      .catch(() => setPhase('error'))
  }, [id, type, status, sort, q, from, to, page])

  useEffect(() => {
    if (seed) return
    load()
  }, [seed, load, version, refreshToken])

  /* Kurudi ukurasa 1 ubadilishaji kichujio/utafutaji */
  useEffect(() => {
    setPage(1)
  }, [type, status, sort, q, from, to])

  const retry = () => setVersion((v) => v + 1)
  const resetAll = () => {
    setType('all')
    setStatus('all')
    setSort('newest')
    setFrom('')
    setTo('')
    setPage(1)
    onClearSearch?.()
    setVersion((v) => v + 1)
  }

  /* ── C2: vitendo vya usimamizi (ruhusa + ukaguzi) ─────────── */
  const openCompose = (kind = 'text', intent = null) => {
    if (onCompose) onCompose(kind, intent)
    else onToast?.('Mhariri wa chapisho hakupo bado kwenye moduli hii')
  }

  const doStatus = async (item, next) => {
    const key = `${item.id}:${next}`
    if (confirmId !== key) {
      setConfirmId(key)
      setConfirmAct({ id: item.id, act: next })
      return
    }
    setConfirmId(null)
    setConfirmAct(null)
    try {
      const res = await spacesService.setWorkspacePostStatus(id, item.id, next)
      if (res?.changed) onToast?.(`Chapisho: ${res.label}`)
      else onToast?.(res?.reason === 'denied' ? 'Huna ruhusa ya kubadilisha hali' : 'Haikuweza kubadilishwa')
      setVersion((v) => v + 1)
    } catch {
      onToast?.('Imeshindwa kupata data — jaribu tena')
    }
  }

  const doDuplicate = async (item) => {
    try {
      const res = await spacesService.duplicateWorkspacePost(id, item.id)
      if (res?.changed) onToast?.('Nakili limehifadhiwa kama Rasimu mpya')
      else onToast?.(res?.reason === 'denied' ? 'Huna ruhusa ya kunakili' : 'Haikuweza kunakiliwa')
      setVersion((v) => v + 1)
    } catch {
      onToast?.('Imeshindwa kupata data — jaribu tena')
    }
  }

  const doSchedule = async (item) => {
    if (!scheduleAt) {
      onToast?.('Chagua tarehe/saa kwanza')
      return
    }
    try {
      const res = await spacesService.scheduleWorkspacePost(id, item.id, scheduleAt)
      if (res?.changed) onToast?.(`Kimepangwa: ${res.scheduledFor}`)
      else onToast?.(res?.reason === 'denied' ? 'Huna ruhusa ya kupanga' : 'Haikuweza kupangwa')
      setScheduleId(null)
      setScheduleAt('')
      setVersion((v) => v + 1)
    } catch {
      onToast?.('Imeshindwa kupata data — jaribu tena')
    }
  }

  const doReview = async (item, decision) => {
    try {
      const res = await spacesService.reviewSpacePost(id, item.id, decision)
      if (res?.changed) {
        onToast?.(`Chapisho: ${res.label} — ${decision === 'published' ? 'limeonekana kwenye jumuiya' : 'limekataliwa'}`)
        setVersion((v) => v + 1)
      } else {
        onToast?.(res?.reason === 'denied' ? 'Huna ruhusa ya kukagua' : 'Haikuweza kubadilishwa')
      }
    } catch {
      onToast?.('Imeshindwa kupata data — jaribu tena')
    }
  }

  const doDelete = async (item) => {
    if (confirmId !== item.id) {
      setConfirmId(item.id)
      return
    }
    try {
      const res = await spacesService.deleteWorkspacePost(id, item.id)
      setConfirmId(null)
      if (res?.deleted) {
        onToast?.('Chapisho limefutwa kwenye kikao hiki cha session')
        setVersion((v) => v + 1)
      } else {
        onToast?.('Haikuweza kufutwa — hakuna ruhusa')
      }
    } catch {
      onToast?.('Imeshindwa kupata data — jaribu tena')
    }
  }

  /* ── States ─────────────────────────────────────────────── */
  if (phase === 'loading' && !seed) {
    return (
      <section className="psh-wsp" aria-busy="true" aria-label="Inapakia machapisho">
        <div className="psh-wsp__skel psh-wsp__skel--h" />
        <div className="psh-wsp__skel" />
        <div className="psh-wsp__skel" />
        <div className="psh-wsp__skel psh-wsp__skel--short" />
      </section>
    )
  }
  if (phase === 'denied') {
    return (
      <section className="psh-wsp" aria-label="Hakuna ruhusa">
        <span className="psh-ws__stateIc" aria-hidden="true"><IconInfo size={22} /></span>
        <h2 className="psh-ws__stateTitle">Huna ruhusa ya kuona machapisho</h2>
        <p className="psh-ws__stateText">Sehemu hii inahitaji ruhusa ya kuona machapisho kwenye channel hii.</p>
      </section>
    )
  }
  if (phase === 'error') {
    return (
      <section className="psh-wsp" aria-label="Hitilafu">
        <span className="psh-ws__stateIc" aria-hidden="true"><IconInfo size={22} /></span>
        <h2 className="psh-ws__stateTitle">Imeshindwa kupata machapisho</h2>
        <p className="psh-ws__stateText">Hakuna data katika kikao hiki. Jaribu tena.</p>
        <button type="button" className="psh-btn psh-btn--ghost" onClick={retry}>Jaribu tena</button>
      </section>
    )
  }

  const items = data?.items || []
  const noMatch = phase === 'ok' && data?.total > 0 && items.length === 0

  return (
    <section className="psh-wsp" aria-label="Machapisho na uchapishaji">
      <div className="psh-wsp__head">
        <h2 className="psh-wsp__h">Machapisho na Uchapishaji</h2>
        {data?.canCreate ? (
          <button
            type="button"
            className="psh-btn psh-btn--primary psh-btn--sm"
            onClick={() => openCompose('text')}
          >
            <IconPlus size={15} aria-hidden="true" /> Tengeneza Chapisho
          </button>
        ) : null}
      </div>

      {/* Vichujio: aina · hali · upangaji */}
      <div className="psh-wsp__bar" role="group" aria-label="Vichujio vya machapisho">
        <div className="psh-wsp__chips" role="group" aria-label="Aina">
          {(data?.types || []).map((t) => (
            <button
              key={t.id}
              type="button"
              className={`psh-spth__tab ${type === t.id ? 'is-active' : ''}`}
              aria-pressed={type === t.id}
              onClick={() => setType(t.id)}
            >
              {t.label} <span className="psh-wsp__chipN">{t.count}</span>
            </button>
          ))}
        </div>
        <div className="psh-wsp__chips" role="group" aria-label="Hali">
          {(data?.statuses || []).map((s) => (
            <button
              key={s.id}
              type="button"
              className={`psh-spth__tab ${status === s.id ? 'is-active' : ''}`}
              aria-pressed={status === s.id}
              onClick={() => setStatus(s.id)}
            >
              {s.label} <span className="psh-wsp__chipN">{s.count}</span>
            </button>
          ))}
        </div>
        <div className="psh-wsp__sorts" role="group" aria-label="Upangaji">
          {(data?.sorts || []).map((s) => (
            <button
              key={s.id}
              type="button"
              className={`psh-wsp__sort ${sort === s.id ? 'is-active' : ''}`}
              aria-pressed={sort === s.id}
              onClick={() => setSort(s.id)}
            >
              {s.label}
            </button>
          ))}
        </div>
        <div className="psh-wsp__dates" role="group" aria-label="Kichujio cha tarehe">
          <label className="psh-wsp__dateLbl">
            Kutoka
            <input
              type="date"
              className="psh-field__input psh-wsp__dateIn"
              value={from}
              max={to || undefined}
              onChange={(e) => setFrom(e.target.value)}
              aria-label="Tarehe ya kuanzia"
            />
          </label>
          <label className="psh-wsp__dateLbl">
            Hadi
            <input
              type="date"
              className="psh-field__input psh-wsp__dateIn"
              value={to}
              min={from || undefined}
              onChange={(e) => setTo(e.target.value)}
              aria-label="Tarehe ya mwisho"
            />
          </label>
        </div>
      </div>

      <p className="psh-wsp__count">
        {data?.shown ?? 0} kati ya {data?.filtered ? (data?.matched ?? data?.total ?? 0) : (data?.total ?? 0)} machapisho
        {q ? ` · utafutaji: “${q}”` : ''}
        {data?.filtered && (data?.from || data?.to) ? ' · kichujio cha tarehe' : ''}
      </p>

      {items.length === 0 && !noMatch ? (
        <div className="psh-wsp__empty">
          <span className="psh-ws__stateIc" aria-hidden="true"><IconInfo size={22} /></span>
          <h3 className="psh-wsp__emptyT">Hakuna machapisho bado</h3>
          <p className="psh-wsp__emptyX">
            {data?.canCreate
              ? 'Channel hii hajaposti yoyote — anza na chapisho la kwanza.'
              : 'Hakuna machapisho yaliyorekodiwa kwenye channel hii.'}
          </p>
          {data?.canCreate ? (
            <button
              type="button"
              className="psh-btn psh-btn--primary psh-btn--sm"
              onClick={() => openCompose('text')}
            >
              <IconPlus size={15} aria-hidden="true" /> Tengeneza Chapisho
            </button>
          ) : null}
        </div>
      ) : null}

      {noMatch ? (
        <div className="psh-wsp__empty">
          <span className="psh-ws__stateIc" aria-hidden="true"><IconInfo size={22} /></span>
          <h3 className="psh-wsp__emptyT">Hakuna yanayolingana</h3>
          <p className="psh-wsp__emptyX">Hakuna chapisho linalolingana na vichujio au utafutaji wako.</p>
          <button type="button" className="psh-btn psh-btn--ghost psh-btn--sm" onClick={resetAll}>
            Ondoa vichujio vyote
          </button>
        </div>
      ) : null}

      <ul className="psh-wsp__list">
        {items.map((p) => {
          const open = openId === p.id
          const long = p.text.length > 160
          return (
            <li key={p.id} className="psh-wsp__card" data-status={p.status} data-type={p.type}>
              <div className="psh-wsp__meta">
                <span className="psh-wsp__type">{p.typeLabel}</span>
                <span className="psh-wsp__status" data-st={p.status}>
                  {p.statusLabel}
                  {p.status === 'scheduled' && p.scheduledFor ? ` · ${p.scheduledFor}` : ''}
                </span>
                <span className="psh-wsp__at">{p.at}</span>
              </div>
              <p className="psh-wsp__text">{open || !long ? p.text : `${p.text.slice(0, 160)}…`}</p>
              <p className="psh-wsp__by">
                <b>{p.author}</b>
                {p.authorRole ? ` · ${p.authorRole}` : ''}
                {engagement?.reactions !== false ? ` · ${p.reactions} hisia` : ''}
                {engagement?.comments !== false ? ` · ${p.comments} maoni` : ''}
              </p>
              <div className="psh-wsp__acts">
                {long ? (
                  <button
                    type="button"
                    className="psh-btn psh-btn--ghost psh-btn--sm"
                    onClick={() => setOpenId(open ? null : p.id)}
                  >
                    {open ? 'Funga' : 'Fungua'}
                  </button>
                ) : null}
                {p.canReview ? (
                  <>
                    <button
                      type="button"
                      className="psh-btn psh-btn--sm psh-btn--primary"
                      onClick={() => doReview(p, 'published')}
                    >
                      Kubali
                    </button>
                    <button
                      type="button"
                      className="psh-btn psh-btn--sm psh-btn--ghost"
                      onClick={() => doReview(p, 'rejected')}
                    >
                      Kataa
                    </button>
                  </>
                ) : null}
                {p.canEdit && p.status !== 'scheduled' ? (
                  <button
                    type="button"
                    className="psh-btn psh-btn--ghost psh-btn--sm"
                    onClick={() => {
                      setScheduleId(scheduleId === p.id ? null : p.id)
                      setScheduleAt('')
                    }}
                    aria-expanded={scheduleId === p.id}
                  >
                    Panga
                  </button>
                ) : null}
                {p.canEdit ? (
                  <button
                    type="button"
                    className="psh-btn psh-btn--ghost psh-btn--sm"
                    onClick={() => onToast?.('Kihariri cha chapisho hakijajengwa bado — kwenye mpangilio wa hatua zijazo')}
                  >
                    Hariri
                  </button>
                ) : null}
                {p.canEdit ? (
                  <button
                    type="button"
                    className="psh-btn psh-btn--ghost psh-btn--sm"
                    onClick={() => doDuplicate(p)}
                  >
                    Nakili
                  </button>
                ) : null}
                {p.canDelete && p.status === 'published' ? (
                  <button
                    type="button"
                    className={`psh-btn psh-btn--sm ${confirmId === `${p.id}:draft` ? 'psh-btn--danger' : 'psh-btn--ghost'}`}
                    onClick={() => doStatus(p, 'draft')}
                  >
                    {confirmId === `${p.id}:draft` ? 'Thibitisha…' : 'Rudisha Rasimu'}
                  </button>
                ) : null}
                {p.canDelete && p.status !== 'archived' ? (
                  <button
                    type="button"
                    className={`psh-btn psh-btn--sm ${confirmId === `${p.id}:archived` ? 'psh-btn--danger' : 'psh-btn--ghost'}`}
                    onClick={() => doStatus(p, 'archived')}
                  >
                    {confirmId === `${p.id}:archived` ? 'Thibitisha…' : 'Hifadhi'}
                  </button>
                ) : null}
                {p.canEdit && (p.status === 'draft' || p.status === 'archived') ? (
                  <button
                    type="button"
                    className="psh-btn psh-btn--sm psh-btn--primary"
                    onClick={() => doStatus(p, 'published')}
                  >
                    Chapisha
                  </button>
                ) : null}
                {p.canDelete ? (
                  <button
                    type="button"
                    className={`psh-btn psh-btn--sm ${confirmId === p.id ? 'psh-btn--danger' : 'psh-btn--ghost'}`}
                    onClick={() => doDelete(p)}
                  >
                    {confirmId === p.id ? 'Thibitisha futa…' : 'Futa'}
                  </button>
                ) : null}
              </div>
              {scheduleId === p.id ? (
                <div className="psh-wsp__schedRow" role="group" aria-label={`Ratiba ya chapisho ${p.id}`}>
                  <input
                    type="datetime-local"
                    className="psh-field__input psh-wsp__schedIn"
                    value={scheduleAt}
                    onChange={(e) => setScheduleAt(e.target.value)}
                    aria-label="Tarehe na saa za uchapishaji"
                  />
                  <button type="button" className="psh-btn psh-btn--sm psh-btn--primary" onClick={() => doSchedule(p)}>
                    Hifadhi Ratiba
                  </button>
                  <button type="button" className="psh-btn psh-btn--sm psh-btn--ghost" onClick={() => setScheduleId(null)}>
                    Ghairi
                  </button>
                  <p className="psh-wsp__schedNote">
                    Ratiba ni rekodi (scheduledFor) — hakuna kipima muda cha kivinjari kinachotumika.
                  </p>
                </div>
              ) : null}
            </li>
          )
        })}
      </ul>

      {/* C2: kurasa (server-side page/pageSize) */}
      {data?.pages > 1 ? (
        <nav className="psh-wsp__pager" aria-label="Kurasa za machapisho">
          <button
            type="button"
            className="psh-btn psh-btn--sm psh-btn--ghost"
            disabled={(data?.page || 1) <= 1}
            onClick={() => setPage((n) => Math.max(1, n - 1))}
          >
            Nyuma
          </button>
          <span className="psh-wsp__pageN">
            Ukurasa {data?.page || 1} kati ya {data?.pages}
          </span>
          <button
            type="button"
            className="psh-btn psh-btn--sm psh-btn--ghost"
            disabled={(data?.page || 1) >= (data?.pages || 1)}
            onClick={() => setPage((n) => n + 1)}
          >
            Mbele
          </button>
        </nav>
      ) : null}
      {formats ? (
        <p className="psh-wsp__formatsNote">
          Aina zilizoruhusiwa kwa channel hii: {formats.join(', ')}
        </p>
      ) : null}
    </section>
  )
}
