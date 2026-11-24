// ══════════════════════════════════════════════════════════════
// PASIHAI — MEDIA LAYOUT (Home feed)
//
// Kazi: kukokotoa jinsi media inavyoonyeshwa kutoka DATA ILIYOPO —
// si kutoka mawazo. Vyanzo vinavyotumika:
//
//   1. media.width / media.height  (Cloudinary media_meta — vimehifadhiwa
//      kwenye posts.media_meta wakati wa upload; angalia
//      supabaseContentRepository.js → cloudinaryMediaMeta)
//   2. media.ratio                 (media_meta.ratio; fallback '4 / 3')
//   3. media.mediaType             ('image' | 'video')
//
// Fallback ni SALAMA: media bila kipimo chochote inapata 4 / 3.
// Hakuna component mpya ya design inayoanzishwa hapa — hizi ni
// hesabu za mpangilio zinazotumiwa na shell ya chapisho (FeedItem),
// MediaFrame na MediaGallery.
// ══════════════════════════════════════════════════════════════

export const FALLBACK_ASPECT = 4 / 3
export const FALLBACK_RATIO = '4 / 3'

export const ORIENT = {
  LANDSCAPE: 'landscape',
  PORTRAIT: 'portrait',
  SQUARE: 'square',
}

/* ── '16 / 9' | '16:9' | 1.777 → namba (w / h) ─────────────── */
export function parseRatio(value) {
  if (value == null) return null
  if (typeof value === 'number') {
    return Number.isFinite(value) && value > 0 ? value : null
  }
  const text = String(value).trim()
  if (!text) return null
  if (text.includes('/') || text.includes(':')) {
    const parts = text.split(/[/:]/).map((part) => Number.parseFloat(part.trim()))
    if (parts.length === 2 && parts.every((p) => Number.isFinite(p) && p > 0)) {
      return parts[0] / parts[1]
    }
    return null
  }
  const single = Number.parseFloat(text)
  return Number.isFinite(single) && single > 0 ? single : null
}

/* ── Kipimo cha media kutoka data halisi ───────────────────── */
export function mediaAspect(media) {
  const width = Number(media?.width)
  const height = Number(media?.height)
  if (Number.isFinite(width) && Number.isFinite(height) && width > 0 && height > 0) {
    return width / height
  }
  return parseRatio(media?.ratio) ?? FALLBACK_ASPECT
}

/* ── Mwelekeo (orientation) kutoka kipimo ─────────────────── */
export function orientationOf(aspect) {
  if (!Number.isFinite(aspect) || aspect <= 0) return ORIENT.SQUARE
  if (aspect > 1.05) return ORIENT.LANDSCAPE
  if (aspect < 0.95) return ORIENT.PORTRAIT
  return ORIENT.SQUARE
}

export function mediaOrientation(media) {
  return orientationOf(mediaAspect(media))
}

/* ── CSS aspect-ratio string kutoka namba (rahisi kusoma) ─── */
export function aspectToCss(aspect) {
  if (!Number.isFinite(aspect) || aspect <= 0) return FALLBACK_RATIO
  // 3:2, 16:9 n.k. — kama namba haitoi uwiano mzuri, tumia decimals 4
  const ratio = aspect
  const rounded = Number(ratio.toFixed(4))
  return `${rounded} / 1`
}

/* ── Media zote za item (1 au zaidi) ───────────────────────────
   Data ya sasa ina media MOJA kwa post (media_url + media_meta).
   mediaItems inasomwa ikiwa ipo tu — hakuna muundo mpya unaobuniwa. */
export function mediaItemsOf(item) {
  const list = Array.isArray(item?.mediaItems) ? item.mediaItems : null
  if (list?.length) return list.filter(Boolean)
  return item?.media ? [item.media] : []
}

/* ── Grid/carousel inayolingana na idadi halisi ya media ──── */
export function galleryShape(count) {
  if (count <= 1) return 'single'
  if (count === 2) return 'duo'
  if (count === 3) return 'trio'
  if (count === 4) return 'quad'
  return 'carousel'
}

/* ── Aina ya chapisho kwa mpangilio (data-attribute) ──────── */
export function postTypeOf(item) {
  const kind = item?.kind
  if (kind === 'image' || kind === 'video') return kind
  if (kind === 'reel') return 'reel'
  if (kind === 'poll' || kind === 'announcement' || kind === 'audio' || kind === 'liveActivity') {
    return kind
  }
  return 'text'
}

/* ── Je, chapisho lina media inayoonekana? ───────────────────
   Reel ni VIDEO — inaonyeshwa kwa ukubwa sawa na video zingine
   (si kadi ndogo), iwe ina faili (media.url) au la. */
export function hasPlayableMedia(item) {
  const media = item?.media
  if (item?.kind === 'reel') return true
  if (!media) return item?.kind === 'image' || item?.kind === 'video'
  if (item.kind === 'audio' || item.kind === 'poll' || item.kind === 'announcement') return false
  if (item.kind === 'liveActivity') return false
  return true
}

/* ── Urefu wa maelezo: mpangilio wa desktop unategemea hii ───
   Maelezo mafupi → media ina nafasi kubwa (safu moja).
   Maelezo marefu  → media na maelezo zinatengana (safu mbili). */
export const CAPTION_LONG_AT = 200

export function captionLengthOf(item) {
  const text = typeof item?.text === 'string' ? item.text.trim() : ''
  return text.length >= CAPTION_LONG_AT ? 'long' : text.length > 0 ? 'short' : 'none'
}

/* ══════════════════════════════════════════════════════════════
   FRAME YA MEDIA — uwiano unatoka kwa FAILI, si kwa kubuni
   ──────────────────────────────────────────────────────────────
   TATIZO (2026-11-22): video zilizoonyeshwa vibaya baada ya
   kurekebisha zile za awali.

   Chanzo halisi: `media.ratio` na `media.width/height` si vyanzo
   viwili vya ukweli sawa.
     · `mapReel()` huweka `ratio: '4 / 5'` kwa REEL ZOTE — hata
       zile zenye video ya 16:9. `mediaAspect()` inapendelea
       width/height (sahihi) KWA ORIENTATION, lakini MediaFrame
       inaweka `aspect-ratio: ratio` kwenye CSS — kwa hiyo frame
       ilikuwa 4:5 wakati video ni 16:9 → `object-fit: contain`
       ikaacha mapengo meusi juu/chini (au kando) na kadi
       ikaonekana "imesimama" na nafasi tupu.
     · Video bila metadata yoyote ilipata fallback 4 / 3 — 9:16
       ikawa mraba, tena na mapengo.

   SULUHISHO: uwiano mmoja tu unaotumika kwenye frame.
     1. width/height halisi (media_meta ya upload) — wa kuaminiwa zaidi
     2. `media.ratio` ikiwa ni sahihi kwa mwelekeo WAKE (k.m. '4 / 5'
        kwa portrait, '16 / 9' kwa landscape)
     3. Video: hakuna kipimo → 16 / 9 (kawaida ya video, si 4 / 3)
        Picha: hakuna kipimo → 4 / 3
     4. Kwa hayo yote, kama `ratio` inapingana na width/height kwa
        zaidi ya 12%, width/height inashinda (data halisi ya faili).
   ══════════════════════════════════════════════════════════════ */

export const FALLBACK_RATIO_VIDEO = '16 / 9'
export const FALLBACK_RATIO_IMAGE = '4 / 3'

function isVideoMedia(media, kind) {
  return media?.mediaType === 'video' || kind === 'video' || kind === 'reel'
}

/* ── Uwiano mmoja sahihi kwa media (string 'w / h') ────────── */
export function frameRatio(media, kind) {
  const isVideo = isVideoMedia(media, kind)
  const fallback = isVideo ? FALLBACK_RATIO_VIDEO : FALLBACK_RATIO_IMAGE

  const width = Number(media?.width)
  const height = Number(media?.height)
  const hasPixels = Number.isFinite(width) && Number.isFinite(height) && width > 0 && height > 0
  const declared = parseRatio(media?.ratio)

  if (!hasPixels) {
    // Hakuna kipimo halisi: tumia ratio iliyowekwa kama ni ya maana,
    // vinginevyo fallback ya aina ya media.
    if (declared && declared > 0.2 && declared < 5) return formatRatio(declared)
    return fallback
  }

  const actual = width / height
  if (!declared) return formatRatio(actual)

  // Tumia ratio iliyowekwa pale tu inapokubaliana na faili (10%).
  const drift = Math.abs(declared - actual) / actual
  return drift <= 0.12 ? formatRatio(declared) : formatRatio(actual)
}

function formatRatio(n) {
  if (!Number.isFinite(n) || n <= 0) return FALLBACK_RATIO_IMAGE
  // Ratios za kawaida: tumia namba safi zinazosomeka
  const common = [
    [16 / 9, '16 / 9'],
    [9 / 16, '9 / 16'],
    [4 / 3, '4 / 3'],
    [3 / 4, '3 / 4'],
    [1, '1 / 1'],
    [4 / 5, '4 / 5'],
    [5 / 4, '5 / 4'],
    [3 / 2, '3 / 2'],
    [2 / 3, '2 / 3'],
    [1.91, '1.91 / 1'],
  ]
  for (const [value, label] of common) {
    if (Math.abs(n - value) / value < 0.02) return label
  }
  return `${Number(n.toFixed(4))} / 1`
}

/* ── Uwiano wa FRAME kama namba ────────────────────────────────
   Ni ile ile inayotumika kwenye `<MediaFrame>`, ili `data-orient`
   ya kadi isipingane na fremu inayoonekana. Kadi yenye placeholder
   (hakuna faili) inaonekana kwa 16:9 — kwa hiyo mwelekeo wake ni
   landscape, si portrait ya metadata ya kubuni. */
export function frameAspect(media, kind) {
  if (!media?.url) return 16 / 9 // placeholder (angalia MediaFrame)
  return mediaAspect(media)
}

/* ── Muhtasari mmoja wa mpangilio wa item (unatumiwa na UI) ── */
export function layoutFor(item) {
  const items = mediaItemsOf(item)
  const media = items[0] || null
  const aspect = frameAspect(media, item?.kind)
  // Uwiano unaotumika kwenye frame: mmoja tu, kutoka frameRatio().
  const ratio = frameRatio(media, item?.kind)
  return {
    postType: postTypeOf(item),
    orientation: orientationOf(aspect),
    aspect,
    aspectCss: ratio,
    aspectNumber: Number(aspect.toFixed(4)),
    mediaCount: items.length,
    galleryShape: galleryShape(items.length),
    hasMedia: hasPlayableMedia(item),
    mediaType: media?.mediaType || (item?.kind === 'video' || item?.kind === 'reel' ? 'video' : 'image'),
    captionLength: captionLengthOf(item),
  }
}

export default layoutFor
