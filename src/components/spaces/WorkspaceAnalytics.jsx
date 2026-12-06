// ══════════════════════════════════════════════════════════════
// PASIHAI — WORKSPACE ANALYTICS (C4 · Owner na Admin)
// Sehemu 8: Overview · Performance · Content · Discovery · Engagement
//   · Video · Traffic · Reports
// Data yote kutoka `spacesService.getAnalytics` (getStats + listSpacePosts).
// MATUKIO HAYAPO (views/reach/impressions/traffic/watch-time): hali za
//   KWELI + dependency imeripotiwa — hakuna data iliyobuniwa.
// Kipimo cha siku: ageMinutes halisi → vipimo vya siku (si tarehe zilizokaa).
// ══════════════════════════════════════════════════════════════

import { useCallback, useEffect, useState } from 'react'

import { spacesService } from '../../services/spacesService.js'
import { IconInfo } from '../icons.jsx'

const TABS = [
  { id: 'overview', label: 'Overview' },
  { id: 'performance', label: 'Performance' },
  { id: 'content', label: 'Content' },
  { id: 'discovery', label: 'Discovery' },
  { id: 'engagement', label: 'Engagement' },
  { id: 'video', label: 'Video' },
  { id: 'traffic', label: 'Traffic' },
  { id: 'reports', label: 'Reports' },
]

const KIND_LABEL = {
  text: 'Chapisho', image: 'Picha', photo: 'Picha', video: 'Video', reel: 'Reel',
  poll: 'Kura', announcement: 'Tangazo', event: 'Tukio', audio: 'Sauti',
}

function Stat({ label, value, note }) {
  return (
    <article className="psh-wso__stat">
      <span className="psh-wso__statLabel">{label}</span>
      <strong className={`psh-wso__statVal ${value == null ? 'is-na' : ''}`}>
        {value != null ? value : '—'}
      </strong>
      <span className="psh-wso__statNote">{note || (value != null ? 'Kutoka rekodi halisi' : 'Hakuna data katika kikao hiki')}</span>
    </article>
  )
}

function Unavailable({ title, note }) {
  return (
    <div className="psh-wso__emptyBox">
      <IconInfo size={18} aria-hidden="true" />
      <p><b>{title}</b> — haipatikani bado.</p>
      <p className="psh-wso__statNote">{note}</p>
    </div>
  )
}

function Delta({ current, previous, available }) {
  if (!available) return <span className="psh-wso__statNote">Hakuna kipindi kilichotangulia cha kulinganisha.</span>
  const diff = current - previous
  const pct = previous > 0 ? `${diff >= 0 ? '+' : ''}${Math.round((diff / previous) * 100)}%` : null
  return (
    <span className="psh-wso__statNote">
      {diff >= 0 ? '+' : ''}{diff} dhidi ya kipindi kilichotangulia{pct ? ` (${pct})` : ' (asili: 0 → hesabu haiwezi kuwa asilimia)'}
    </span>
  )
}

export default function WorkspaceAnalytics({ id, onToast }) {
  const [tab, setTab] = useState('overview')
  const [range, setRange] = useState('30')
  const [data, setData] = useState(null)
  const [phase, setPhase] = useState('loading') // loading | ok | denied | error
  const [version, setVersion] = useState(0)

  const load = useCallback(() => {
    setPhase('loading')
    spacesService
      .getAnalytics(id, null, { range })
      .then((r) => {
        if (r?.state === 'ok') {
          setData(r)
          setPhase('ok')
        } else {
          setPhase(r?.state === 'missing' ? 'denied' : r?.state === 'denied' ? 'denied' : 'error')
        }
      })
      .catch(() => setPhase('error'))
  }, [id, range])

  useEffect(() => {
    load()
  }, [load, version])

  const retry = () => setVersion((v) => v + 1)

  if (phase === 'loading') {
    return (
      <section className="psh-wso" aria-busy="true" aria-label="Inapakia analytics">
        <div className="psh-wso__stats" aria-hidden="true">
          {[0, 1, 2, 3].map((i) => (
            <span key={i} className="psh-wso__stat psh-wso__skel" />
          ))}
        </div>
      </section>
    )
  }
  if (phase === 'denied') {
    return (
      <section className="psh-wso" aria-label="Hakuna ruhusa">
        <span className="psh-ws__stateIc" aria-hidden="true"><IconInfo size={22} /></span>
        <h2 className="psh-ws__stateTitle">Huna ruhusa ya kuona Takwimu</h2>
        <p className="psh-ws__stateText">Sehemu hii inahitaji ruhusa ya view:analytics. Owners wanaiwa daima; Admins hupewa na Owner.</p>
      </section>
    )
  }
  if (phase === 'error' || !data) {
    return (
      <section className="psh-wso" aria-label="Hitilafu">
        <span className="psh-ws__stateIc" aria-hidden="true"><IconInfo size={22} /></span>
        <h2 className="psh-ws__stateTitle">Imeshindwa kupata takwimu</h2>
        <p className="psh-ws__stateText">Hakuna data katika kikao hiki. Jaribu tena.</p>
        <button type="button" className="psh-btn psh-btn--ghost" onClick={retry}>Jaribu tena</button>
      </section>
    )
  }

  const maxDaily = Math.max(1, ...data.daily.map((d) => d.engagement))

  return (
    <section className="psh-wso psh-wso--analytics" aria-label="Takwimu za channel">
      <nav className="psh-wsp__tabbar" aria-label="Sehemu za analytics">
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            className={`psh-spth__tab ${tab === t.id ? 'is-active' : ''}`}
            aria-pressed={tab === t.id}
            onClick={() => setTab(t.id)}
          >
            {t.label}
          </button>
        ))}
      </nav>

      <div className="psh-wsp__sorts psh-wso__ranges" role="group" aria-label="Kipindi cha tarehe">
        {data.ranges.map((r) => (
          <button
            key={r.id}
            type="button"
            className={`psh-wsp__sort ${range === r.id ? 'is-active' : ''}`}
            aria-pressed={range === r.id}
            onClick={() => setRange(r.id)}
          >
            {r.label}
          </button>
        ))}
      </div>

      {/* ── Overview ───────────────────────────────────────── */}
      {tab === 'overview' ? (
        <>
          <div className="psh-wso__stats">
            <Stat label="Machapisho (kipindi)" value={data.current.published} note={<Delta current={data.current.published} previous={data.previous.published} available={data.previousAvailable} />} />
            <Stat label="Hisia (kipindi)" value={data.current.reactions} note={<Delta current={data.current.reactions} previous={data.previous.reactions} available={data.previousAvailable} />} />
            <Stat label="Maoni (kipindi)" value={data.current.comments} note={<Delta current={data.current.comments} previous={data.previous.comments} available={data.previousAvailable} />} />
            <Stat label="Majirikisho (kipindi)" value={data.current.shares} note={<Delta current={data.current.shares} previous={data.previous.shares} available={data.previousAvailable} />} />
            <Stat label="Wafuatiliaji (sasa)" value={data.totals.followers} />
            <Stat label="Wanachama" value={data.totals.members} />
            <Stat label="Matazamaji" value={null} note={data.unavailable.note} />
            <Stat label="Reach / Impressions" value={null} note="Hakuna event system — haipatikani" />
          </div>
          {data.daily.length ? (
            <div className="psh-wso__bars" aria-label="Mwenendo wa mwingiliano kwa siku">
              <p className="psh-wso__h">Mwenendo (mwingiliano kwa siku — kutoka ageMinutes halisi)</p>
              {data.daily.slice(-14).map((d) => (
                <div key={d.day} className="psh-wso__barRow">
                  <span className="psh-wso__barLbl">{d.day === 0 ? 'Leo' : `Siku ${d.day} zilizopita`}</span>
                  <span className="psh-wso__barTrack">
                    <span className="psh-wso__barFill" style={{ width: `${Math.round((d.engagement / maxDaily) * 100)}%` }} />
                  </span>
                  <span className="psh-wso__barVal">{d.engagement}</span>
                </div>
              ))}
            </div>
          ) : (
            <Unavailable title="Mwenendo wa kipindi hiki" note="Hakuna machapisho ndani ya kipindi ulichochagua." />
          )}
          {data.previousNote ? <p className="psh-wso__statNote">{data.previousNote}</p> : null}
        </>
      ) : null}

      {/* ── Performance ────────────────────────────────────── */}
      {tab === 'performance' ? (
        data.top.length ? (
          <ul className="psh-wso__feed">
            {data.top.map((t) => (
              <li key={t.id}>
                <span className="psh-wso__feedDot" data-kind={t.type} aria-hidden="true" />
                <div>
                  <p className="psh-wso__feedDesc">{t.text || '(bila maandishi)'}</p>
                  <p className="psh-wso__feedMeta">
                    <b>{t.typeLabel}</b> · {t.engagement} mwingiliano ({t.reactions} hisia · {t.comments} maoni · {t.shares} majirikisho) · {t.at}
                  </p>
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <Unavailable title="Machapisho bora" note="Hakuna machapisho ndani ya kipindi hiki." />
        )
      ) : null}

      {/* ── Content ────────────────────────────────────────── */}
      {tab === 'content' ? (
        data.byKind.length ? (
          <table className="psh-wso__table">
            <caption className="u-sr">Maudhui kwa aina (kipindi)</caption>
            <thead>
              <tr>
                <th scope="col">Aina</th>
                <th scope="col">Machapisho</th>
                <th scope="col">Hisia</th>
                <th scope="col">Maoni</th>
                <th scope="col">Majirikisho</th>
              </tr>
            </thead>
            <tbody>
              {data.byKind.map((k) => (
                <tr key={k.kind}>
                  <td>{KIND_LABEL[k.kind] || k.kind}</td>
                  <td>{k.posts}</td>
                  <td>{k.reactions}</td>
                  <td>{k.comments}</td>
                  <td>{k.shares}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <Unavailable title="Maudhui ya kipindi" note="Hakuna machapisho ndani ya kipindi hiki." />
        )
      ) : null}

      {/* ── Discovery ──────────────────────────────────────── */}
      {tab === 'discovery' ? (
        data.bySource.length ? (
          <>
            <table className="psh-wso__table">
              <caption className="u-sr">Vyanzo vya maudhui</caption>
              <thead>
                <tr>
                  <th scope="col">Chanzo</th>
                  <th scope="col">Machapisho</th>
                </tr>
              </thead>
              <tbody>
                {data.bySource.map((s) => (
                  <tr key={s.source}>
                    <td>{s.source}</td>
                    <td>{s.posts}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="psh-note">
              <IconInfo size={15} aria-hidden="true" />
              Discovery hapa ni CHANZO cha maudhui (post/…) kutoka rekodi halisi. Vyanzo vya
              trafiki (search/referrer/…) havipatikani — hakuna event system bado.
            </p>
          </>
        ) : (
          <Unavailable title="Discovery" note="Hakuna maudhui ndani ya kipindi hiki." />
        )
      ) : null}

      {/* ── Engagement ─────────────────────────────────────── */}
      {tab === 'engagement' ? (
        <>
          <div className="psh-wso__stats">
            <Stat label="Hisia (jumla ya kipindi)" value={data.current.reactions} />
            <Stat label="Maoni (jumla ya kipindi)" value={data.current.comments} />
            <Stat label="Majirikisho (jumla ya kipindi)" value={data.current.shares} />
            <Stat label="Watumiaji unique" value={null} note="Hakuna dedup ya mtazamaji — haipatikani" />
          </div>
          <div className="psh-wso__emptyBox">
            <IconInfo size={18} aria-hidden="true" />
            <p><b>Engagement Rate = Eligible ÷ Reach × 100</b></p>
            <p className="psh-wso__statNote">
              Reach haipatikani (hakuna event system) — kwa hiyo kiwango HAKIHESABIWI (hakuna
              zero-division, hakuna makadirio). Jumla za mwingiliano zinaonyeshwa juu.
            </p>
          </div>
        </>
      ) : null}

      {/* ── Video ──────────────────────────────────────────── */}
      {tab === 'video' ? (
        <>
          <div className="psh-wso__stats">
            <Stat label="Video/Reel (kipindi)" value={data.video.posts} />
            <Stat label="Matazamaji ya video" value={data.video.views} note={data.video.note} />
            <Stat label="Muda wa kuangalia" value={data.video.watchTime} note="Hakuna event ya muda — haipatikani" />
          </div>
          <Unavailable title="Video retention/watch-time" note={data.unavailable.note} />
        </>
      ) : null}

      {/* ── Traffic ────────────────────────────────────────── */}
      {tab === 'traffic' ? (
        <Unavailable
          title="Vyanzo vya trafiki (search · social · referral · direct)"
          note={`${data.unavailable.note} Mapendekezo: ongeza event za referrer/pageview kwenye mpangilio wa backend (imewekwa ripotini kama dependency).`}
        />
      ) : null}

      {/* ── Reports ────────────────────────────────────────── */}
      {tab === 'reports' ? (
        <Unavailable
          title="Kuhamisha ripoti (CSV/PDF)"
          note={`${data.exportNote} Kinachoweza kuhamishwa baadaye: jumla za kipindi, orodha ya machapisho, na mwenendo wa siku — kwa ruhusa ya view:analytics pekee.`}
        />
      ) : null}

      <p className="psh-note psh-wso__privacyNote">
        <IconInfo size={15} aria-hidden="true" />
        {data.note || 'Takwimu ni za kikao hiki cha prototype — ni content na mwingiliano uliopo pekee.'}
        {' '}Hakuna utambuzi wa watu bila idhini, hakuna demografia, hakuna identity za anonymous.
      </p>
      <div className="psh-wso__emptyBox">
        <IconInfo size={18} aria-hidden="true" />
        <p className="psh-wso__statNote">
          <b>Dependency zilizoripotiwa (hakuna data iliyobuniwa):</b> event tracking (views · reach ·
          impressions · unique · traffic · watch-time), kuhamisha CSV/PDF, na kulinganisha kipindi
          bila historia ya kutosha.
        </p>
      </div>
    </section>
  )
}
