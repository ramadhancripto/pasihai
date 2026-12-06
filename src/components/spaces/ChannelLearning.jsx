// ══════════════════════════════════════════════════════════════
// PASIHAI — HATUA 4: Mafunzo (channel member nav)
// Chanzo halisi: warsha/replays za kategoria Mafunzo/Elimu
// (content layer ile ile — hakuna moduli mpya, hakuna data ya kubuni).
// ══════════════════════════════════════════════════════════════

import useAsyncData from '../../hooks/useAsyncData.js'
import { spacesService } from '../../services/spacesService.js'
import { IconInfo } from '../icons.jsx'

const STATE_LABEL = { live: 'Live', upcoming: 'Imepangwa', replay: 'Replay' }

export default function ChannelLearning() {
  const rows = useAsyncData(() => spacesService.getChannelLearning(), [])

  if (rows === null) {
    return (
      <section className="psh-wsp" aria-busy="true" aria-label="Inapakia mafunzo">
        <div className="psh-wsp__skel psh-wsp__skel--h" />
        <div className="psh-wsp__skel" />
      </section>
    )
  }

  return (
    <section className="psh-wsp" aria-label="Mafunzo">
      <p className="psh-wsp__count">{rows.length} mafunzo yanayopatikana kwenye PasiHai</p>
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
