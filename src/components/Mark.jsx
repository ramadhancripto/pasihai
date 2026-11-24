// PASIHAI — Alama ya brand (SVG, inachukua rangi ya muktadha)
//
// Umbo: "P" yenye BUBBLE ya mazungumzo ndani yake — ishara ya mazungumzo
// (PasiHai = "kushiriki habari").
//
// Faida za SVG badala ya PNG:
//   · `currentColor` — inafuata theme bila kubadilisha faili
//   · haipotezi ubora kwa ukubwa wowote (16px hadi 512px)
//   · ~340 bytes badala ya 211 KB
//   · hakuna "counters" nyeupe zinazong'aa kwenye dark mode
export default function Mark({ size = 24, className = '', title = 'Pasihai', style }) {
  return (
    <svg
      className={'psh-mark ' + className}
      viewBox="0 0 440 556"
      width={Math.round(size * 0.791)}
      height={size}
      style={{ flex: '0 0 auto', ...style }}
      role={title === '' ? undefined : 'img'}
      aria-label={title || undefined}
      aria-hidden={title === '' ? 'true' : undefined}
      focusable="false"
      style={style}
    >
      <path fill="currentColor" fillRule="evenodd" d="M 6,150 C 6,74 44,24 130,24 C 288,24 388,86 388,178 C 388,266 328,318 248,326 C 206,332 168,338 138,352 C 110,366 96,388 96,424 L 96,472 C 96,504 76,524 48,524 C 24,524 6,504 6,474 L 6,150 Z M 154,180 C 154,128 192,94 240,94 C 290,94 326,130 326,182 C 326,234 290,270 240,270 C 216,270 194,262 178,250 L 156,268 C 152,240 150,206 152,188 Z" />
    </svg>
  )
}
