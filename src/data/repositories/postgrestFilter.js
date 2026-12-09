/**
 * Kusafisha maneno ya utafutaji kabla ya kuyaweka ndani ya `.or(...)` ya PostgREST.
 *
 * `.or()` inapokea string ya filters zilizotenganishwa kwa koma; herufi kama
 * `,` `(` `)` zingeruhusu mtumiaji kuongeza filter zake mwenyewe (filter
 * injection), na `%` `*` ni wildcards za ilike. Tunaziondoa ili neno la
 * utafutaji libaki neno tu. RLS bado inalinda data — hii ni kinga ya ziada.
 */
export function sanitizeOrFilterTerm(raw, maxLength = 64) {
  return String(raw ?? '')
    .replace(/[,()%*\\":]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLength)
}
