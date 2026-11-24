// PASIHAI — Splash: nembo kamili inayoonekana kwa sekunde chache app
// inapofunguliwa, kisha inatoweka kwa fade. Inaheshimu reduced-motion.
//
// IMEREKEBISHWA (2026-11-22): ilikuwa ikitumia `pasihai-full.png`
// (PNG ya zamani yenye mawimbi + mtu, 143 KB). Sasa inatumia `Logo`
// ya `full` — SVG + maandishi, rangi moja, inayofuata theme.
import { useEffect, useState } from 'react'
import Logo from './Logo.jsx'

const SHOW_MS = 1500
const FADE_MS = 400

export default function Splash({ children }) {
  const [phase, setPhase] = useState('show') // show → fade → done

  useEffect(() => {
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    const t1 = setTimeout(() => setPhase('fade'), reduce ? 0 : SHOW_MS)
    const t2 = setTimeout(() => setPhase('done'), (reduce ? 0 : SHOW_MS) + FADE_MS)
    return () => { clearTimeout(t1); clearTimeout(t2) }
  }, [])

  return (
    <>
      {phase !== 'done' ? (
        <div className={`psh-splash ${phase === 'fade' ? 'is-fading' : ''}`} aria-hidden="true">
          <Logo variant="full" height={64} className="psh-splash__logo" />
        </div>
      ) : null}
      {children}
    </>
  )
}
