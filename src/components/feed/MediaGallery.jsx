// ══════════════════════════════════════════════════════════════
// PASIHAI — MEDIA GALLERY (grid / carousel ya media nyingi)
//
// Hutumika pale chapisho linapokuwa na media ZAIDI YA MOJA.
// Data ya sasa ina media moja kwa post; component hii inasoma
// `item.mediaItems` ikiwa ipo (hakuna muundo mpya unaobuniwa) na
// hutoa muonekano unaolingana na idadi HALISI ya media:
//
//   media 1  → frame moja (adaptive kwa ratio yake)
//   media 2  → grid ya safu 2
//   media 3  → grid ya safu 2 + moja chini
//   media 4  → grid 2 × 2
//   media 5+ → carousel (swipe/scroll) yenye dots
//
// Kila kipande kinahifadhi ratio yake; grid inatumia cover ili
// seli zilingane, lakini aspect-ratio ya container inatokana na
// media ya kwanza (si ya kubuni).
// ══════════════════════════════════════════════════════════════

import { useRef, useState } from 'react'
import { MediaFrame } from '../ui.jsx'
import { galleryShape, mediaItemsOf, frameAspect, frameRatio } from '../../utils/mediaLayout.js'
import { IconArrowRight, IconChevronLeft, IconPhoto, IconPlay } from '../icons.jsx'

function Item({ media, fit, index, total, badge }) {
  const isVideo = (media?.mediaType || 'image') === 'video'
  return (
    <MediaFrame
      tone={media?.tone ?? 'green'}
      ratio={frameRatio(media, isVideo ? 'video' : undefined)}
      caption={media?.caption}
      mediaUrl={media?.url}
      mediaType={media?.mediaType || 'image'}
      poster={media?.poster}
      fit={fit}
      rounded={false}
      showCaption={false}
      sizes={{ width: media?.width, height: media?.height }}
      /* Glyph: bila hii, seli za placeholder zinaonekana TUPU kabisa
         (MediaFrame hu-render glyph tu ikiwa `icon` imepitishwa). */
      icon={isVideo ? <IconPlay size={26} /> : <IconPhoto size={26} />}
      overlay={
        badge ? (
          <span className="psh-gallery__count" aria-hidden="true">
            {badge}
          </span>
        ) : isVideo ? (
          <span className="psh-gallery__play" aria-hidden="true">
            <IconPlay size={16} />
          </span>
        ) : null
      }
    />
  )
}

export default function MediaGallery({ item }) {
  const items = mediaItemsOf(item)
  const shape = galleryShape(items.length)
  const scrollerRef = useRef(null)
  const [index, setIndex] = useState(0)

  if (items.length <= 1) {
    const media = items[0]
    return (
      <div className="psh-gallery psh-gallery--single">
        <Item media={media} fit="contain" index={0} total={1} />
      </div>
    )
  }

  if (shape === 'carousel') {
    const scrollTo = (next) => {
      const clamped = Math.max(0, Math.min(items.length - 1, next))
      setIndex(clamped)
      const el = scrollerRef.current
      if (!el) return
      const child = el.children[clamped]
      if (child) el.scrollTo({ left: child.offsetLeft - el.offsetLeft, behavior: 'smooth' })
    }
    return (
      <div className="psh-gallery psh-gallery--carousel">
        <div
          className="psh-gallery__track"
          ref={scrollerRef}
          onScroll={(event) => {
            const el = event.currentTarget
            const child = el.children[0]
            if (!child) return
            const step = child.getBoundingClientRect().width + 8
            setIndex(Math.round(el.scrollLeft / step))
          }}
        >
          {items.map((media, i) => (
            <div className="psh-gallery__slide" key={i}>
              <Item media={media} fit="contain" index={i} total={items.length} />
            </div>
          ))}
        </div>
        <div className="psh-gallery__nav">
          <button
            type="button"
            className="psh-gallery__navbtn"
            onClick={() => scrollTo(index - 1)}
            disabled={index === 0}
            aria-label="Media iliyopita"
          >
            <IconChevronLeft size={16} />
          </button>
          <span className="psh-gallery__dots" aria-hidden="true">
            {items.map((_, i) => (
              <span key={i} className={`psh-gallery__dot ${i === index ? 'is-active' : ''}`} />
            ))}
          </span>
          <button
            type="button"
            className="psh-gallery__navbtn"
            onClick={() => scrollTo(index + 1)}
            disabled={index >= items.length - 1}
            aria-label="Media inayofuata"
          >
            <IconArrowRight size={16} />
          </button>
        </div>
      </div>
    )
  }

  /* Uwiano wa gallery unatokana na media HALISI ya kwanza (si 1.5
     iliyowekwa kwa mkono). Awali ilikuwa thamani mbili tupu (1 au 1.5)
     bila uhusiano na media — gallery ya picha mbili 16:9 ilipata fremu
     ya 1.5:1 na kila seli 0.74:1, ikionekana ndefu na tupu. Sasa
     uwiano ni halisi: picha 16:9 → gallery 16:9. */
  const aspect = frameAspect(items[0], 'image')
  return (
    <div
      className={`psh-gallery psh-gallery--${shape}`}
      style={{ '--psh-gallery-ar-w': Number(aspect.toFixed(4)) }}
    >
      {/* Badge ya idadi inaonekana MARA MOJA tu, kwenye seli ya mwisho
          (reference: "+3"). Awali kila seli ilikuwa na "1/2", "2/2". */}
      {items.map((media, i) => (
        <div className="psh-gallery__cell" key={i}>
          <Item
            media={media}
            fit="cover"
            index={i}
            total={items.length}
            badge={i === items.length - 1 && items.length > 2 ? `+${items.length - 1}` : null}
          />
        </div>
      ))}
    </div>
  )
}
