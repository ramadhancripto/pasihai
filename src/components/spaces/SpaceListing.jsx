// ══════════════════════════════════════════════════════════════
// PASIHAI — HATUA 4: Unified listing template (member view)
// Listing MOJA ya machapisho ya channel (yaliyotapishwa pekee):
//   vichujio cha aina · upangaji · utafutaji · kadi za psh-wsp
//   (template ile ile inayotumiwa na workspace staff listing).
// Haki = yeyote anayefungua channel (hakuna timu inayohitajika).
// ══════════════════════════════════════════════════════════════

import { useCallback, useEffect, useState } from 'react'

import { spacesService } from '../../services/spacesService.js'
import { IconInfo, IconSearchSmall } from '../icons.jsx'

export default function SpaceListing({ id, seed = null }) {
  const [phase, setPhase] = useState(seed ? 'ok' : 'loading')
  const [data, setData] = useState(seed)
  const [type, setType] = useState('all')
  const [sort, setSort] = useState('newest')
  const [q, setQ] = useState('')
  const [version, setVersion] = useState(0)

  const load = useCallback(() => {
    setPhase('loading')
    spacesService
      .getChannelListing(id, { type, sort, q })
      .then((r) => {
        if (r?.state === 'ok') {
          setData(r)
          setPhase('ok')
        } else setPhase('error')
      })
      .catch(() => setPhase('error'))
  }, [id, type, sort, q])

  useEffect(() => {
    if (seed) return
    load()
  }, [seed, load, version])

  if (phase === 'loading' && !seed) {
    return (
      <section className="psh-wsp" aria-busy="true" aria-label="Inapakia machapisho">
        <div className="psh-wsp__skel psh-wsp__skel--h" />
        <div className="psh-wsp__skel" />
        <div className="psh-wsp__skel" />
      </section>
    )
  }
  if (phase === 'error') {
    return (
      <section className="psh-wsp" aria-label="Hitilafu">
        <span className="psh-ws__stateIc" aria-hidden="true"><IconInfo size={22} /></span>
        <h2 className="psh-ws__stateTitle">Imeshindwa kupata machapisho</h2>
        <p className="psh-ws__stateText">Jaribu tena.</p>
        <button type="button" className="psh-btn psh-btn--ghost" onClick={() => setVersion((v) => v + 1)}>
          Jaribu tena
        </button>
      </section>
    )
  }

  const items = data?.items || []
  const noMatch = data?.total > 0 && items.length === 0
  const eng = data?.engagement

  return (
    <section className="psh-wsp" aria-label="Orodha ya machapisho">
      <div className="psh-wsp__bar" role="group" aria-label="Vichujio">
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
        <label className="psh-wsp__search">
          <IconSearchSmall size={15} aria-hidden="true" />
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Tafuta machapisho…"
            aria-label="Tafuta machapisho"
          />
        </label>
      </div>

      <p className="psh-wsp__count">
        {data?.shown ?? 0} kati ya {data?.total ?? 0} machapisho
        {q ? ` · utafutaji: “${q}”` : ''}
      </p>

      {items.length === 0 && !noMatch ? (
        <div className="psh-wsp__empty">
          <span className="psh-ws__stateIc" aria-hidden="true"><IconInfo size={22} /></span>
          <h3 className="psh-wsp__emptyT">Hakuna machapisho bado</h3>
          <p className="psh-wsp__emptyX">Machapisho ya channel hii yataonekana hapa.</p>
        </div>
      ) : null}

      {noMatch ? (
        <div className="psh-wsp__empty">
          <span className="psh-ws__stateIc" aria-hidden="true"><IconInfo size={22} /></span>
          <h3 className="psh-wsp__emptyT">Hakuna yanayolingana</h3>
          <p className="psh-wsp__emptyX">Jaribu aina au maneno mengine.</p>
          <button
            type="button"
            className="psh-btn psh-btn--ghost psh-btn--sm"
            onClick={() => {
              setType('all')
              setQ('')
              setSort('newest')
            }}
          >
            Ondoa vichujio
          </button>
        </div>
      ) : null}

      <ul className="psh-wsp__list">
        {items.map((p) => (
          <li key={p.id} className="psh-wsp__card" data-type={p.type}>
            <div className="psh-wsp__meta">
              <span className="psh-wsp__type">{p.typeLabel}</span>
              <span className="psh-wsp__at">{p.at}</span>
            </div>
            <p className="psh-wsp__text">{p.text}</p>
            <p className="psh-wsp__by">
              <b>{p.author}</b>
              {p.authorRole ? ` · ${p.authorRole}` : ''}
              {eng?.reactions !== false ? ` · ${p.reactions} hisia` : ''}
              {eng?.comments !== false ? ` · ${p.comments} maoni` : ''}
            </p>
          </li>
        ))}
      </ul>
    </section>
  )
}
