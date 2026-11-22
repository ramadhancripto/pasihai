// PASIHAI — Wordmark: alama ya "P" + jina "PasiHai"
//
// HADI 2026-11-22: wordmark ilikuwa PNG iliyochomwa rangi (900×291 px,
// 138 KB) ikiwa na "counters" nyeupe zisizo na uwazi — kwenye dark mode
// zilionekana kama madoadoa meuha. Pia ilikuwa na mawimbi na mtu
// ndani ya herufi, ikifanya isisomeke kwa ukubwa mdogo.
//
// SASA: alama ni SVG (`Mark`) inayochukua `currentColor`, na jina ni
// MAANDISHI ya font ya brand (Inter Tight 700). Faida:
//   · inafuata theme (hakuna faili mbili, hakuna filter)
//   · inasomeka kwa ukubwa wowote — 20px hadi 60px
//   · ~1 KB badala ya 138 KB
//   · jina linatafsiriwa/kunakiliwa kama maandishi
//
// Nafasi: `gap` inalingana na urefu wa herufi (0.22em) ili "P" na "asiHai"
// visikaribiane au kutengana kwa ukubwa tofauti.
import Mark from './Mark.jsx'

export default function Wordmark({ size = 30, className = '', showMark = true, label = 'PasiHai' }) {
  return (
    <span
      className={`psh-wordmark ${className}`.trim()}
      style={{ '--wm-size': `${size}px` }}
    >
      {/* Alama: urefu unafuata `size` (canvas ya SVG). Upana unatokana na
          viewBox (440:556 = 0.791). Bila kuipitisha hapa, SVG ilishikamana
          na 24px ya default hata pale `--wm-size` ilipokuwa 120px. */}
      {showMark ? <Mark size={size} className="psh-wordmark__mark" /> : null}
      <span className="psh-wordmark__text">{label}</span>
    </span>
  )
}
