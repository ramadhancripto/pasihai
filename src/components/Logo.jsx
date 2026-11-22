// PASIHAI — Logo (picha halisi za brand, zenye mandharinyuma wazi)
// variant: 'mark'   → P ya mawimbi (icon tu)
//          'lockup' → logo + jina "Pasihai"  (header, kawaida)
//          'full'   → logo + jina + "Stay Connected" (skrini za utangulizi)
//
// KUMBUKA (2026-11-22): lockup na full zinatumia matoleo ya `-alpha`.
// PNG za awali zilikuwa na "counters" (ndani ya a, o, p, q) zilizo pixels
// NYEUPE zisizo na uwazi; kwenye dark mode zilionekana kama madoadoa
// meupe. Matoleo ya -alpha yana counters hizo kama UWAZI, hivyo herufi
// inachukua rangi ya uso wake na nembo inafanya kazi kwenye theme zote.
import lockupSrc from '../assets/logo/pasihai-lockup-alpha.png'
import fullSrc from '../assets/logo/pasihai-full-alpha.png'
import iconSrc from '../assets/logo/pasihai-icon.png'

const SOURCES = { mark: iconSrc, lockup: lockupSrc, full: fullSrc }

export default function Logo({ variant = 'lockup', height, width, className = '', title = 'Pasihai' }) {
  const src = SOURCES[variant] || lockupSrc
  return (
    <img
      className={`psh-logo psh-logo--${variant} ${className}`}
      src={src}
      alt={title}
      height={height}
      width={width}
      style={height ? { height, width: 'auto' } : undefined}
      draggable="false"
    />
  )
}
