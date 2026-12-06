// ══════════════════════════════════════════════════════════════
// PASIHAI — WORKSPACE AUDIENCE (C3 · Owner na Admin)
// Data yote kutoka `spacesService.getAudience` (aggregation halisi):
//   muhtasari · wafuatiliaji (utafutaji/upangaji/ukurasa = SERVER-side)
//   · ukuaji (historia inapatikana? la — hali ya kweli) · uchanganuzi
//   · vizuizi vya channel (kuthibitisha; HAKUNA auto-unfollow)
// Hakuna namba za kubuni · hakuna demografia · hakuna PII ya faragha.
// ══════════════════════════════════════════════════════════════

import { useCallback, useEffect, useState } from 'react'

import { spacesService } from '../../services/spacesService.js'
import { IconInfo, IconSearchSmall } from '../icons.jsx'

const TABS = [
  { id: 'overview', label: 'Muhtasari' },
  { id: 'followers', label: 'Wafuatiliaji' },
  { id: 'growth', label: 'Ukuaji' },
  { id: 'insights', label: 'Uchanganuzi' },
  { id: 'blocked', label: 'Vizuizi' },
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

export default function WorkspaceAudience({ id, onToast }) {
  const [tab, setTab] = useState('overview')
  const [data, setData] = useState(null)
  const [phase, setPhase] = useState('loading') // loading | ok | denied | error
  const [q, setQ] = useState('')
  const [sort, setSort] = useState('newest')
  const [page, setPage] = useState(1)
  const [version, setVersion] = useState(0)
  const [confirmBlock, setConfirmBlock] = useState(null) // { id, name }
  const [confirmUnblock, setConfirmUnblock] = useState(null)

  const load = useCallback(() => {
    setPhase('loading')
    spacesService
      .getAudience(id, null, { q, sort, page, pageSize: 8 })
      .then((r) => {
        if (r?.state === 'ok') {
          setData(r)
          setPhase('ok')
        } else {
          setPhase(r?.state === 'missing' ? 'denied' : r?.state === 'denied' ? 'denied' : 'error')
        }
      })
      .catch(() => setPhase('error'))
  }, [id, q, sort, page])

  useEffect(() => {
    load()
  }, [load, version])

  useEffect(() => {
    setPage(1)
  }, [q, sort])

  const retry = () => setVersion((v) => v + 1)

  const doBlock = async () => {
    const target = confirmBlock
    setConfirmBlock(null)
    if (!target) return
    try {
      const res = await spacesService.blockChannelUser(id, target)
      if (res?.changed) {
        onToast?.('Mwanachama amezuiwa kwenye channel hii')
        setVersion((v) => v + 1)
      } else {
        onToast?.(res?.reason === 'denied' ? 'Huna ruhusa ya kuzuia' : 'Haikuweza kufanyika')
      }
    } catch {
      onToast?.('Imeshindwa kupata data — jaribu tena')
    }
  }

  const doUnblock = async () => {
    const target = confirmUnblock
    setConfirmUnblock(null)
    if (!target) return
    try {
      const res = await spacesService.unblockChannelUser(id, target.id)
      if (res?.changed) {
        onToast?.('Kizuizi kimeondolewa — HAKUNAUTOFOLLOW: hali yake ya ufuatiaji inabaki alivyo')
        setVersion((v) => v + 1)
      } else {
        onToast?.(res?.reason === 'denied' ? 'Huna ruhusa' : 'Haikuweza kufanyika')
      }
    } catch {
      onToast?.('Imeshindwa kupata data — jaribu tena')
    }
  }

  if (phase === 'loading') {
    return (
      <section className="psh-wso" aria-busy="true" aria-label="Inapakia audience">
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
        <h2 className="psh-ws__stateTitle">Huna ruhusa ya kuona Audience</h2>
        <p className="psh-ws__stateText">Sehemu hii inahitaji ruhusa ya kuona wanachama (view:members) kwenye channel hii.</p>
      </section>
    )
  }
  if (phase === 'error' || !data) {
    return (
      <section className="psh-wso" aria-label="Hitilafu">
        <span className="psh-ws__stateIc" aria-hidden="true"><IconInfo size={22} /></span>
        <h2 className="psh-ws__stateTitle">Imeshindwa kupata data ya audience</h2>
        <p className="psh-ws__stateText">Hakuna data katika kikao hiki. Jaribu tena.</p>
        <button type="button" className="psh-btn psh-btn--ghost" onClick={retry}>Jaribu tena</button>
      </section>
    )
  }

  const st = data.stats
  const maxEng = Math.max(1, ...data.insights.map((k) => k.reactions + k.comments + k.shares))

  return (
    <section className="psh-wso psh-wso--audience" aria-label="Audience">
      <nav className="psh-wsp__tabbar" aria-label="Sehemu za Audience">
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

      {/* ── Muhtasari ──────────────────────────────────────── */}
      {tab === 'overview' ? (
        <>
          <div className="psh-wso__stats">
            <Stat label="Wafuatiliaji (kumbukumbu)" value={st.followers} />
            <Stat label="Wanachama" value={st.members} />
            <Stat label="Machapisho Yaliyochapishwa" value={st.posts} />
            <Stat label="Hisia (jumla)" value={st.reactions} note="Jumla — si unique" />
            <Stat label="Maoni (jumla)" value={st.comments} note="Jumla — si unique" />
            <Stat label="Majirikisho (jumla)" value={st.shares} note="Jumla — si unique" />
            <Stat label="Matazamaji" value={st.views} note={st.viewsNote} />
          </div>
          <p className="psh-note psh-wso__privacyNote">
            <IconInfo size={15} aria-hidden="true" />
            {data.engagement.note} Hakuna demografia wala utambuzi wa watu bila idhini.
          </p>
        </>
      ) : null}

      {/* ── Wafuatiliaji ───────────────────────────────────── */}
      {tab === 'followers' ? (
        <>
          <div className="psh-wsp__bar" role="group" aria-label="Vichujio vya wafuatiliaji">
            <label className="psh-wsp__search">
              <IconSearchSmall size={15} aria-hidden="true" />
              <input
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder="Tafuta jina au handle…"
                aria-label="Tafuta mfuatiliaji"
              />
            </label>
            <div className="psh-wsp__sorts" role="group" aria-label="Upangaji">
              {[
                { id: 'newest', label: 'Mpya kabisa' },
                { id: 'name', label: 'Jina' },
              ].map((o) => (
                <button
                  key={o.id}
                  type="button"
                  className={`psh-wsp__sort ${sort === o.id ? 'is-active' : ''}`}
                  aria-pressed={sort === o.id}
                  onClick={() => setSort(o.id)}
                >
                  {o.label}
                </button>
              ))}
            </div>
          </div>

          <p className="psh-wsp__count">
            {data.followers.shown} kati ya {data.followers.total} wafuatiliaji
            {q ? ` · utafutaji: “${q}”` : ''}
          </p>

          {data.followers.items.length ? (
            <ul className="psh-wso__feed psh-wso__followerList">
              {data.followers.items.map((f) => (
                <li key={f.id}>
                  <div>
                    <p className="psh-wso__feedDesc"><b>{f.name}</b> {f.handle ? <span className="psh-wso__feedMeta">{f.handle}</span> : null}</p>
                    <p className="psh-wso__feedMeta">Imefuatiliwa {f.at ? new Date(f.at).toLocaleString('sw-TZ') : '—'}</p>
                  </div>
                  {data.canManage ? (
                    <button
                      type="button"
                      className={`psh-btn psh-btn--sm ${confirmBlock?.id === f.id ? 'psh-btn--danger' : 'psh-btn--ghost'}`}
                      onClick={() => (confirmBlock?.id === f.id ? doBlock() : setConfirmBlock(f))}
                    >
                      {confirmBlock?.id === f.id ? 'Thibitisha zuia…' : 'Zuia'}
                    </button>
                  ) : null}
                </li>
              ))}
            </ul>
          ) : (
            <div className="psh-wso__emptyBox">
              <IconInfo size={18} aria-hidden="true" />
              <p>
                {data.followers.filtered
                  ? 'Hakuna mfuatiliaji anayelingana na utafutaji wako.'
                  : 'Hakuna rekodi za wafuatiliaji katika kikao hiki bado.'}
              </p>
              <p className="psh-wso__statNote">{data.followers.note}</p>
            </div>
          )}

          {data.followers.pages > 1 ? (
            <nav className="psh-wsp__pager" aria-label="Kurasa za wafuatiliaji">
              <button
                type="button"
                className="psh-btn psh-btn--sm psh-btn--ghost"
                disabled={data.followers.page <= 1}
                onClick={() => setPage((n) => Math.max(1, n - 1))}
              >
                Nyuma
              </button>
              <span className="psh-wsp__pageN">Ukurasa {data.followers.page} kati ya {data.followers.pages}</span>
              <button
                type="button"
                className="psh-btn psh-btn--sm psh-btn--ghost"
                disabled={data.followers.page >= data.followers.pages}
                onClick={() => setPage((n) => n + 1)}
              >
                Mbele
              </button>
            </nav>
          ) : null}
        </>
      ) : null}

      {/* ── Ukuaji ─────────────────────────────────────────── */}
      {tab === 'growth' ? (
        <>
          <div className="psh-wso__stats">
            <Stat label="Wafuatiliaji wa sasa" value={data.growth.current} />
            <Stat label="Wafuatiliaji wapya" value={data.growth.newFollowers} note="Hakuna historia — haipatikani" />
            <Stat label="Waliokoma kufuata" value={data.growth.unfollows} note="Hakuna historia — haipatikani" />
            <Stat label="Ukuaji wa Net" value={data.growth.net} note="Net = Wapya − Waliokoma (haipatikani bila historia)" />
          </div>
          <div className="psh-wso__emptyBox">
            <IconInfo size={18} aria-hidden="true" />
            <p>{data.growth.note}</p>
            <p className="psh-wso__statNote">{data.growth.formula}</p>
          </div>
        </>
      ) : null}

      {/* ── Uchanganuzi ────────────────────────────────────── */}
      {tab === 'insights' ? (
        data.insights.length ? (
          <>
            <table className="psh-wso__table">
              <caption className="u-sr">Uhusiano kwa aina ya maudhui (jumla)</caption>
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
                {data.insights.map((k) => (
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
            <div className="psh-wso__bars" aria-hidden="true">
              {data.insights.slice(0, 6).map((k) => {
                const eng = k.reactions + k.comments + k.shares
                return (
                  <div key={k.kind} className="psh-wso__barRow">
                    <span className="psh-wso__barLbl">{KIND_LABEL[k.kind] || k.kind}</span>
                    <span className="psh-wso__barTrack">
                      <span className="psh-wso__barFill" style={{ width: `${Math.round((eng / maxEng) * 100)}%` }} />
                    </span>
                    <span className="psh-wso__barVal">{eng}</span>
                  </div>
                )
              })}
            </div>
            <p className="psh-note psh-wso__privacyNote">
              <IconInfo size={15} aria-hidden="true" />
              Takwimu ni jumla za mwingiliano kutoka rekodi halisi — SI unique, hakuna demografia,
              hakuna utambuzi wa watu bila idhini.
            </p>
          </>
        ) : (
          <div className="psh-wso__emptyBox">
            <IconInfo size={18} aria-hidden="true" />
            <p>Hakuna maudhui yaliyorekodiwa bado — hakuna cha kuchanganua.</p>
          </div>
        )
      ) : null}

      {/* ── Vizuizi ────────────────────────────────────────── */}
      {tab === 'blocked' ? (
        <>
          <p className="psh-note">
            <IconInfo size={15} aria-hidden="true" />
            Vizuizi vya channel: mtu huzuiwa kwenye channel HII pekee (si chat). Kumuondoa
            kizuizi HAKUMRUDISHI kwenye ufuatiaji — anabaki alivyo.
          </p>
          {data.blocked.items.length ? (
            <ul className="psh-wso__feed psh-wso__followerList">
              {data.blocked.items.map((b) => (
                <li key={b.id}>
                  <div>
                    <p className="psh-wso__feedDesc"><b>{b.name}</b> {b.handle ? <span className="psh-wso__feedMeta">{b.handle}</span> : null}</p>
                    <p className="psh-wso__feedMeta">Imezuiwa {b.at ? new Date(b.at).toLocaleString('sw-TZ') : '—'}</p>
                  </div>
                  {data.canManage ? (
                    <button
                      type="button"
                      className={`psh-btn psh-btn--sm ${confirmUnblock?.id === b.id ? 'psh-btn--danger' : 'psh-btn--ghost'}`}
                      onClick={() => (confirmUnblock?.id === b.id ? doUnblock() : setConfirmUnblock(b))}
                    >
                      {confirmUnblock?.id === b.id ? 'Thibitisha ondoa…' : 'Ondoa kizuizi'}
                    </button>
                  ) : null}
                </li>
              ))}
            </ul>
          ) : (
            <div className="psh-wso__emptyBox">
              <IconInfo size={18} aria-hidden="true" />
              <p>Hakuna mwanachama aliyezuiwa kwenye channel hii bado.</p>
            </div>
          )}
          <p className="psh-wso__statNote">
            {data.exportAvailable ? '' : `Kuhamisha orodha: ${data.exportNote}`}
          </p>
        </>
      ) : null}
    </section>
  )
}
