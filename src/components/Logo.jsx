// PASIHAI — Logo: kiolesura kimoja kwa alama, wordmark na lockup.
//
//   'mark'   → "P" pekee (avatar, favicon, splash)
//   'lockup' → "P" + "PasiHai" (header — kawaida)
//   'full'   → "P" + "PasiHai" + "Jifunze · Shiriki · Endelea"
//
// Kila kitu ni SVG + maandishi (taz. Mark.jsx na Wordmark.jsx).
// PNG za zamani hazitumiki tena; zinaweza kufutwa.
import Mark from './Mark.jsx'
import Wordmark from './Wordmark.jsx'

export default function Logo({ variant = 'lockup', height = 30, width, className = '', title = 'Pasihai' }) {
  if (variant === 'mark') {
    return <Mark size={height} className={className} title={title} />
  }
  if (variant === 'full') {
    return (
      <span className={`psh-logo psh-logo--full ${className}`.trim()}>
        <Wordmark size={height} label="PasiHai" />
        <span className="psh-logo__tagline">Jifunze · Shiriki · Endelea</span>
      </span>
    )
  }
  return <Wordmark size={height} className={`psh-logo psh-logo--lockup ${className}`.trim()} label="PasiHai" title={title} />
}
