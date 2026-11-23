// ══════════════════════════════════════════════════════════════
// PASIHAI — WORDMARK
//
//   [P]asiHai        ← "P" ya alama NDIO herufi ya kwanza
//
// MUHIMU: awali nilikuwa nikiweka alama ("P") pamoja na neno KAMILI
// "PasiHai" — matokeo yalikuwa "P PasiHai" (P mbili). Hilo lilikuwa
// kosa la muundo, sio la mtindo.
//
// Sasa: markup ni alama + "asiHai". Kwa msomaji wa skrini, `aria-label`
// inasema "PasiHai" ili jina lisomeke mara moja, sio "P asiHai".
//
// NAFASI: `gap` ni negative kidogo. Herufi "P" ya alama ina upande
// wake wa kulia tupu (bowl haigusi ncha), hivyo nafasi ya kawaida
// ingeonekana kubwa. -0.06em inaunganisha herufi kama kwenye reference.
//
// RANGI: MOJA. Alama na maandishi vyote ni `currentColor` — hakuna
// kijani cha pili. Hii ilikuwa kasoro ya awali (--c-green vs
// --c-green-700 zikionekana pamoja).
// ══════════════════════════════════════════════════════════════
import Mark from './Mark.jsx'

export default function Wordmark({
  size = 30,
  className = '',
  showMark = true,
  label = 'PasiHai',
  title,
}) {
  // Neno linaonyeshwa bila "P" ya kwanza — alama ndiyo inaipa.
  const rest = label.replace(/^P/i, '')
  return (
    <span
      className={`psh-wordmark ${className}`.trim()}
      style={{ '--wm-size': `${size}px` }}
      role="img"
      aria-label={title || label}
    >
      {showMark ? <Mark size={size} className="psh-wordmark__mark" title="" /> : null}
      <span className="psh-wordmark__text" aria-hidden="true">{rest}</span>
    </span>
  )
}
