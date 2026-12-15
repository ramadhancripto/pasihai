// ══════════════════════════════════════════════════════════════
// PASIHAI — HATUA 4: Mafunzo (channel member nav)
// Chanzo halisi: warsha/replays za kategoria Mafunzo/Elimu
// (content layer ile ile — hakuna moduli mpya, hakuna data ya kubuni).
// ══════════════════════════════════════════════════════════════

import useAsyncResult from '../../hooks/useAsyncResult.js'
import { spacesService } from '../../services/spacesService.js'
import { IconInfo } from '../icons.jsx'

const STATE_LABEL = { live: 'Live', upcoming: 'Imepangwa', replay: 'Replay' }

export default function ChannelLearning({ spaceId = null }) {
  /* Channel scope: the live RPC is per-space (community_get_learning). */
  const result = useAsyncResult(() => spacesService.getChannelLearning(spaceId), [spaceId])
  const rows = Array.isArray(result.data) ? result.data : null

  if (result.loading) {
    return (
      <section className="psh-wsp" aria-busy="true" aria-label="Inapakia mafunzo">
        <div className="psh-wsp__skel psh-wsp__skel--h" />
        <div className="psh-wsp__skel" />
      </section>
    )
  }

  if (result.error) {
    return (
      <section className="psh-wsp" aria-label="Mafunzo">
        <div className="psh-wsp__empty" role="alert">
          <span className="psh-ws__stateIc" aria-hidden="true"><IconInfo size={22} /></span>
          <h3 className="psh-wsp__emptyT">Mafunzo hayakupatikana</h3>
          <p className="psh-wsp__emptyX">{result.error?.message || 'Hitilafu ya mtandao. Jaribu tena.'}</p>
          <button type="button" className="psh-btn psh-btn--sm" onClick={result.reload}>Jaribu tena</button>
        </div>
      </section>
    )
  }

  if (!rows) {
    return (
      <section className="psh-wsp" aria-label="Mafunzo">
        <div className="psh-wsp__empty">
          <span className="psh-ws__stateIc" aria-hidden="true"><IconInfo size={22} /></span>
          <h3 className="psh-wsp__emptyT">Hakuna mafunzo bado</h3>
          <p className="psh-wsp__emptyX">Warsha na mafunzo yataonekana hapa yanapopatikana.</p>
        </div>
      </section>
    )
  }

  return (
    <section className="psh-wsp" aria-label="Mafunzo">
      <p className="psh-wsp__count">{rows.length} mafunzo yanayopatikana</p>
      {rows.length ? (
        <ul className="psh-wsp__list">
          {rows.map((r) => (
            <li key={r.id} className="psh-wsp__card" data-type="learning">
              <div className="psh-wsp__meta">
                <span className="psh-wsp__type">{r.category}</span>
                <span className="psh-wsp__status" data-st={r.state === 'live' ? 'scheduled' : 'published'}>
                  {STATE_LABEL[r.state] || r.state}
                </span>
                <span className="psh-wsp__at">{r.since}</span>
              </div>
              <p className="psh-wsp__text">{r.title}</p>
              <p className="psh-wsp__by">
                <b>{r.host}</b> · {r.mode} · {Number(r.viewers || 0).toLocaleString('sw-TZ')} waona
              </p>
            </li>
          ))}
        </ul>
      ) : (
        <div className="psh-wsp__empty">
          <span className="psh-ws__stateIc" aria-hidden="true"><IconInfo size={22} /></span>
          <h3 className="psh-wsp__emptyT">Hakuna mafunzo bado</h3>
          <p className="psh-wsp__emptyX">Warsha na mafunzo yataonekana hapa yanapopatikana.</p>
        </div>
      )}
    </section>
  )
}
