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

/* ── LOGO: "P" MOJA, SI MBILI ─────────────────────────────────────────────
   BUG FIX: `Mark` is itself the letter P (SVG). The label was the full word
   "PasiHai", so the lockup rendered  P + PasiHai  =  "PPasiHai"  — two Ps
   colliding in every header, splash and login screen.

   The wordmark now draws the P ONCE: the Mark supplies the capital P, and the
   text supplies the rest of the word. Because the label must therefore be
   SPLIT around that P, it is expressed as `capital` + `rest`:

     capital = "P"   (drawn by the SVG mark)
     rest    = "asiHai"  (drawn as text, in normal case)

   That yields exactly "PasiHai" — capital P, then lowercase, as asked.
   If `showMark` is false (rare) the full label is drawn as plain text.       */
export default function Wordmark({
  size = 30,
  className = '',
  showMark = true,
  label = 'PasiHai',
}) {
  // Split "PasiHai" -> P | asiHai. If a different label is passed, split on
  // its actual first character so behaviour stays generic.
  const capital = label.slice(0, 1)
  const rest = label.slice(1)

  return (
    <span
      className={`psh-wordmark ${showMark ? 'psh-wordmark--mark' : 'psh-wordmark--text'} ${className}`.trim()}
      style={{ '--wm-size': `${size}px` }}
      aria-label={label}
    >
      {showMark ? (
        /* The mark IS the capital letter. It is sized so its cap height
           matches the text's cap height (see --psh-mark-scale in CSS). */
        <Mark size={size} className="psh-wordmark__mark" title="" />
      ) : (
        <span className="psh-wordmark__cap" aria-hidden="true">{capital}</span>
      )}
      {/* With the mark visible the text starts at the SECOND letter, so the
          word reads once. Without the mark the capital is drawn as text. */}
      <span className="psh-wordmark__text">{showMark ? rest : label}</span>
    </span>
  )
}
