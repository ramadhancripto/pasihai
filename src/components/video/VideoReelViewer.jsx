// ══════════════════════════════════════════════════════════════
// PASIHAI — FULLSCREEN VIEWER (TikTok/IG Reels style)
//
// Full-screen vertical viewer kwa POST ZOTE — si video pekee:
//   · video/reel  → video ya full-bleed (autoplay, mute, progress)
//   · picha       → picha ya full-bleed
//   · nyingine    → kadi safi (Body halisi: text · poll · article…)
//                   juu ya gradient ya brand — mpangilio sawa wa
//                   social media kwa kila aina.
//
// Kila slide ina engagement rail YALE (like · comment · repost ·
// share · save) — icons nyeupe zenye backdrop ziwe wazi juu ya
// mandhari yoyote — pamoja na creator row, caption na comment bar.
//
// - SCROLL PER POST: scroll-snap ya asili (post MOJA kamili kwa
//   kusogeza); kufunga (X / Escape / Back) hurudisha feed.
// - Keyboard: ↓/↑ (au j/k) kunasua post · Space = simamisha/washa
// ══════════════════════════════════════════════════════════════

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import {
  IconHeart,
  IconComment,
  IconShare,
  IconBookmark,
  IconRepost,
  IconCheck,
  IconClose,
} from '../icons.jsx'
import { BODIES } from '../feed/bodies.jsx'
import { mediaItemsOf } from '../../utils/mediaLayout.js'

/* ── SVG Icons ───────────────────────────────────────────── */
function IconVolume({ size = 24 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" />
      <path d="M19.07 4.93a10 10 0 0 1 0 14.14M15.54 8.46a5 5 0 0 1 0 7.07" />
    </svg>
  )
}

function IconVolumeOff({ size = 24 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" />
      <line x1="23" y1="9" x2="17" y2="15" />
      <line x1="17" y1="9" x2="23" y2="15" />
    </svg>
  )
}

function IconPlay({ size = 32 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor">
      <polygon points="6 3 20 12 6 21" />
    </svg>
  )
}

function IconMusic({ size = 18 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor">
      <path d="M9 18V5l12-2v13" />
      <circle cx="6" cy="18" r="3" />
      <circle cx="18" cy="16" r="3" />
    </svg>
  )
}

function IconFullscreen({ size = 18 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M8 3H3v5M16 3h5v5M21 16v5h-5M3 16v5h5" />
    </svg>
  )
}

function IconSmileSmall({ size = 18 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">
      <circle cx="12" cy="12" r="8.4" />
      <path d="M8.6 13.8a4.4 4.4 0 0 0 6.8 0" />
      <path d="M9.2 9.6h.01M14.8 9.6h.01" strokeWidth="2.2" />
    </svg>
  )
}

/* Muda: sekunde → m:ss (0:05 · 1:03) */
function fmtTime(sec) {
  if (!Number.isFinite(sec) || sec < 0) return '0:00'
  const m = Math.floor(sec / 60)
  const s = Math.floor(sec % 60)
  return `${m}:${String(s).padStart(2, '0')}`
}

/* Caption: #hashtag rangi tofauti (kama reference) */
function captionWithTags(text) {
  return String(text).split(/(#[\p{L}\p{N}_]+)/u).map((part, i) =>
    part.startsWith('#') ? (
      <span className="psh-reel-slide__tag" key={i}>{part}</span>
    ) : (
      <span key={i}>{part}</span>
    ),
  )
}

/* ── Single Reel ─────────────────────────────────────────── */
function ReelSlide({
  item,
  index,
  isActive,
  liked,
  saved,
  onLike,
  onComment,
  onShare,
  onRepost,
  onSave,
  onFollow,
  onFriendRequest,
  onClose,
  friendState,
  onVote,
  onCta,
  onToast,
  onOpenLive,
  hide = [],
}) {
  const videoRef = useRef(null)
  const [muted, setMuted] = useState(true)
  const [playing, setPlaying] = useState(false)
  const [expanded, setExpanded] = useState(false)
  const [showMuteBadge, setShowMuteBadge] = useState(false)
  const [progress, setProgress] = useState(0)
  const [times, setTimes] = useState({ cur: 0, dur: 0 })
  const entity = item.entity || {}

  /* Aina ya slide: video · picha · kadi (post nyingine zote) */
  const firstMedia = mediaItemsOf(item)[0] || {}
  const isVideoKind = item.kind === 'video' || item.kind === 'reel'
  const coverUrl = !isVideoKind && firstMedia.url ? String(firstMedia.url) : null
  const isCover = isVideoKind || Boolean(coverUrl)
  /* Caption (juu ya media) — kwa kadi, Body ndio maudhui (text hujazwa
     ndani ya kadi) — kuiongeza hapa kulinganisha ingeleta marudio. */
  const showCaption = isCover
  const Body = BODIES[item.kind]
  const media = firstMedia

  // Auto-play/pause based on visibility
  useEffect(() => {
    const video = videoRef.current
    if (!video) return

    if (isActive) {
      video.muted = muted
      video.playsInline = true
      const p = video.play()
      if (p) p.then(() => setPlaying(true)).catch(() => {})
    } else {
      video.pause()
      video.currentTime = 0
      setPlaying(false)
      setProgress(0)
      setTimes({ cur: 0, dur: 0 })
    }
  }, [isActive, muted])

  // Progress + muda tracking
  useEffect(() => {
    const video = videoRef.current
    if (!video || !isActive) return

    const update = () => {
      if (video.duration) {
        setProgress((video.currentTime / video.duration) * 100)
        setTimes({ cur: video.currentTime, dur: video.duration })
      }
    }

    video.addEventListener('timeupdate', update)
    return () => video.removeEventListener('timeupdate', update)
  }, [isActive])

  const togglePlay = () => {
    const video = videoRef.current
    if (!video) return
    if (video.paused) {
      video.play().then(() => setPlaying(true)).catch(() => {})
    } else {
      video.pause()
      setPlaying(false)
    }
  }

  const toggleMute = (e) => {
    e.stopPropagation()
    const video = videoRef.current
    if (!video) return
    video.muted = !video.muted
    setMuted(video.muted)
    setShowMuteBadge(true)
    setTimeout(() => setShowMuteBadge(false), 800)
  }

  const toggleFullscreen = (e) => {
    e.stopPropagation()
    const root = e.currentTarget.closest('.psh-reel-viewer')
    if (!root) return
    if (document.fullscreenElement) {
      document.exitFullscreen?.().catch(() => {})
    } else {
      root.requestFullscreen?.().catch(() => {})
    }
  }

  const caption = item.text || ''
  const showTruncate = caption.length > 100 && !expanded
  const shownCaption = showTruncate ? caption.slice(0, 100) : caption
  const stats = item.stats || {}

  return (
    <div className="psh-reel-slide" data-reel-slide data-index={index} data-active={isActive || undefined}>
      {/* ── Stage: video · picha · kadi (post nyingine zote) ──── */}
      {isVideoKind ? (
        <div className="psh-reel-slide__video" onClick={togglePlay}>
          <video
            ref={videoRef}
            className="psh-reel-slide__vid"
            src={media.url}
            playsInline
            muted
            loop
            preload="metadata"
            poster={media.poster}
          />

          {/* Play icon when paused */}
          {!playing && isActive && (
            <div className="psh-reel-slide__play-icon">
              <IconPlay size={30} />
            </div>
          )}

          {/* Mute badge */}
          {showMuteBadge && (
            <div className="psh-reel-slide__mute-badge">
              {muted ? <IconVolumeOff size={24} /> : <IconVolume size={24} />}
            </div>
          )}

          {/* Top bar: rudi (kurudi UI ya kawaida) · sauti */}
          <div className="psh-reel-slide__topbar">
            <button
              type="button"
              className="psh-reel-icon-btn"
              onClick={(e) => { e.stopPropagation(); onClose() }}
              aria-label="Rudi kwenye mkondo"
            >
              <IconClose size={22} />
            </button>
            <button
              type="button"
              className="psh-reel-icon-btn"
              onClick={toggleMute}
              aria-label={muted ? 'Washa sauti' : 'Zima sauti'}
            >
              {muted ? <IconVolumeOff size={18} /> : <IconVolume size={18} />}
            </button>
          </div>

          {/* Progress: mstari · 0:15 / 0:30 · skrini nzima */}
          <div className="psh-reel-slide__progress">
            <div className="psh-reel-slide__progress-track">
              <div className="psh-reel-slide__progress-bar" style={{ width: `${progress}%` }} />
            </div>
            <span className="psh-reel-slide__time">
              {fmtTime(times.cur)} / {fmtTime(times.dur)}
            </span>
            <button
              type="button"
              className="psh-reel-slide__fs"
              onClick={toggleFullscreen}
              aria-label="Skrini nzima"
            >
              <IconFullscreen size={16} />
            </button>
          </div>
        </div>
      ) : (
        <div className="psh-reel-slide__stage">
          {/* Mandhari: gradienti ya brand — si nyeupe tupu wala nyeusi */}
          <div className="psh-reel-slide__bg" aria-hidden="true" />
          {coverUrl ? (
            <img className="psh-reel-slide__img" src={coverUrl} alt="" />
          ) : (
            /* Kadi safi: Body HALISI ya post (text · poll · article ·
               announcement…) — mpangilio sawa wa social media. */
            <div className="psh-reel-slide__cardwrap">
              <div className="psh-reel-slide__card">
                {item.label ? (
                  <span className="psh-reel-slide__label">{item.label}</span>
                ) : null}
                {Body ? (
                  <Body
                    item={item}
                    onToast={onToast}
                    onVote={onVote}
                    onOpenLive={onOpenLive}
                    onCta={onCta}
                  />
                ) : null}
              </div>
            </div>
          )}
          {/* Top bar: rudi · skrini nzima */}
          <div className="psh-reel-slide__topbar">
            <button
              type="button"
              className="psh-reel-icon-btn"
              onClick={(e) => { e.stopPropagation(); onClose() }}
              aria-label="Rudi kwenye mkondo"
            >
              <IconClose size={22} />
            </button>
            <button
              type="button"
              className="psh-reel-icon-btn"
              onClick={toggleFullscreen}
              aria-label="Skrini nzima"
            >
              <IconFullscreen size={18} />
            </button>
          </div>
        </div>
      )}

      {/* Bottom: creator info + caption (media tu — kadi imejikita kwenye Body) */}
      <div className="psh-reel-slide__bottom">
        <div className="psh-reel-slide__creator">
          <span className="psh-reel-slide__avatar">
            {entity.avatar ? <img src={entity.avatar} alt="" /> : (entity.name?.[0]?.toUpperCase() || '?')}
          </span>
          <span className="psh-reel-slide__name">{entity.name || 'Mtumiaji'}</span>
          {friendState === 'not_friend' && (
            /* Mtu binafsi → Omba urafiki · Channel → Fuata (uamuzi wa bidhaa). */
            entity.type === 'channel' || !onFriendRequest ? (
              <button
                type="button"
                className="psh-reel-slide__follow-btn"
                onClick={() => onFollow?.(entity)}
              >
                Fuata
              </button>
            ) : (
              <button
                type="button"
                className="psh-reel-slide__follow-btn"
                onClick={() => onFriendRequest?.(entity)}
              >
                Omba urafiki
              </button>
            )
          )}
          {friendState === 'friend' && (
            <span className="psh-reel-slide__friend-tag">
              <IconCheck size={12} /> Rafiki
            </span>
          )}
        </div>
        {showCaption && caption && (
          <div className="psh-reel-slide__caption">
            <p className={showTruncate ? 'psh-reel-slide__caption-text--truncate' : ''}>
              {captionWithTags(shownCaption)}
            </p>
            {showTruncate && (
              <button type="button" className="psh-reel-slide__more" onClick={() => setExpanded(true)}>
                ...Zaidi
              </button>
            )}
          </div>
        )}
        {isVideoKind ? (
          <div className="psh-reel-slide__music">
            <IconMusic size={14} />
            <span>Original Sound · {entity.name || 'Mtumiaji'}</span>
          </div>
        ) : null}
      </div>

      {/* Right sidebar: actions */}
      <div className="psh-reel-slide__actions">
        {/* Profile avatar */}
        <button type="button" className="psh-reel-action" onClick={() => onFollow?.(entity)}>
          <div className="psh-reel-action__profile">
            {entity.avatar ? <img src={entity.avatar} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover', borderRadius: '50%' }} /> : (entity.name?.[0]?.toUpperCase() || '?')}
            {friendState === 'not_friend' && <span className="psh-reel-action__profile-add">+</span>}
          </div>
        </button>

        {/* Like */}
        {!hide.includes('reactions') ? (
        <button type="button" className={`psh-reel-action ${liked ? 'is-liked' : ''}`} onClick={() => onLike?.(item)}>
          <div className="psh-reel-action__icon">
            <IconHeart size={28} filled={liked} />
          </div>
          <span className="psh-reel-action__count">{formatCount(stats.reactions)}</span>
        </button>
        ) : null}

        {/* Comment */}
        {!hide.includes('comments') ? (
        <button type="button" className="psh-reel-action" onClick={() => onComment?.(item)}>
          <div className="psh-reel-action__icon">
            <IconComment size={28} />
          </div>
          <span className="psh-reel-action__count">{formatCount(stats.comments)}</span>
        </button>
        ) : null}

        {/* Repost */}
        {!hide.includes('sharing') ? (
        <button type="button" className="psh-reel-action" onClick={() => onRepost?.(item)}>
          <div className="psh-reel-action__icon">
            <IconRepost size={28} />
          </div>
          <span className="psh-reel-action__count">{formatCount(stats.shares)}</span>
        </button>
        ) : null}

        {/* Share */}
        {!hide.includes('sharing') ? (
        <button type="button" className="psh-reel-action" onClick={() => onShare?.(item)}>
          <div className="psh-reel-action__icon">
            <IconShare size={28} />
          </div>
        </button>
        ) : null}

        {/* Save */}
        <button type="button" className={`psh-reel-action ${saved ? 'is-saved' : ''}`} onClick={() => onSave?.(item)}>
          <div className="psh-reel-action__icon">
            <IconBookmark size={28} filled={saved} />
          </div>
        </button>

        {/* Music disc */}
        <div className="psh-reel-slide__disc">
          <div className="psh-reel-slide__disc-inner" />
        </div>
      </div>

      {/* Comment bar ya chini (kama reference) — hufungua panel ya maoni */}
      {!hide.includes('comments') ? (
      <button
        type="button"
        className="psh-reel-slide__cbar"
        onClick={(e) => { e.stopPropagation(); onComment?.(item) }}
      >
        <span className="psh-reel-slide__cbar-ico" aria-hidden="true">
          <IconComment size={17} />
        </span>
        <span className="psh-reel-slide__cbar-text">Ongeza maoni…</span>
        <span className="psh-reel-slide__cbar-emo" aria-hidden="true">
          <IconSmileSmall size={18} />
        </span>
      </button>
      ) : null}
    </div>
  )
}

/* ── Helpers ─────────────────────────────────────────────── */
function formatCount(n) {
  if (!n || n === 0) return '0'
  if (n >= 1000000) return (n / 1000000).toFixed(1) + 'M'
  if (n >= 1000) return (n / 1000).toFixed(1) + 'K'
  return String(n)
}

/* ── Video Reel Viewer (container) ───────────────────────── */
export default function VideoReelViewer({
  items = [],
  startIndex = 0,
  onClose,
  onLike,
  onComment,
  onShare,
  onRepost,
  onSave,
  onFollow,
  onFriendRequest,
  friendStates = {},
  onVote,
  onCta,
  onToast,
  onOpenLive,
  /* Hatua 4: vifungo vya engagement vinavyofichwa (ON-OFF za channel) */
  hide = [],
}) {
  const [index, setIndex] = useState(startIndex)
  const indexRef = useRef(startIndex)
  const scrollRef = useRef(null)

  /* onClose kwa ref: FeedList hupita fn mpya kila render — bila hii,
     history effect ingesukuma entry mpya kila render (bug ya zamani). */
  const closeRef = useRef(onClose)
  useEffect(() => { closeRef.current = onClose })

  const goTo = useCallback((next) => {
    const el = scrollRef.current
    if (!el) return
    const n = Math.max(0, Math.min(next, items.length - 1))
    if (n === indexRef.current) return
    indexRef.current = n
    setIndex(n)
    el.scrollTo({ top: n * el.clientHeight, behavior: 'smooth' })
  }, [items.length])

  /* Anza kwenye post iliyofunguliwa (bila smooth scroll) */
  useLayoutEffect(() => {
    const el = scrollRef.current
    if (el) el.scrollTop = startIndex * el.clientHeight
  }, [startIndex])

  /* Keyboard: ↓/↑ (au j/k) = post moja kwa hatua · Escape = rudi
     — LAKINI pale sheet/panel (maoni n.k.) iko juu: Escape ya kwanza
     ifunge sheet tu, na mienendo (mishale) isisukume viewer nyuma
     wala kuzuia caret kwenye textarea ya maoni. */
  useEffect(() => {
    const handler = (e) => {
      /* Sheet/panel iko juu na focus ndani yake → viewer haigusi keyboard
         (mishale isizuie caret; Escape inashughuliwa na Sheet mwenyewe). */
      if (e.target?.closest?.('.psh-sheet')) return
      if (e.key === 'ArrowDown' || e.key === 'j') {
        e.preventDefault()
        goTo(indexRef.current + 1)
      } else if (e.key === 'ArrowUp' || e.key === 'k') {
        e.preventDefault()
        goTo(indexRef.current - 1)
      } else if (e.key === 'Escape') {
        closeRef.current?.()
      } else if (e.key === ' ') {
        const t = e.target
        if (t && t !== document.body && t.closest?.('input, textarea, button, a')) return
        e.preventDefault()
        const v = scrollRef.current?.querySelector('[data-active] video')
        if (!v) return
        if (v.paused) v.play().catch(() => {})
        else v.pause()
      }
    }
    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  }, [goTo])

  /* Scroll ya asili + scroll-snap: posti inayoonekana zaidi (≥60%)
     ndiyo active — kila kusogeza = post MOJA kamili. */
  useEffect(() => {
    const root = scrollRef.current
    if (!root) return
    const io = new IntersectionObserver(
      (entries) => {
        let best = null
        for (const e of entries) {
          if (e.isIntersecting && (!best || e.intersectionRatio > best.intersectionRatio)) best = e
        }
        if (!best) return
        const i = Number(best.target.getAttribute('data-index'))
        if (Number.isFinite(i) && i !== indexRef.current) {
          indexRef.current = i
          setIndex(i)
        }
      },
      { root, threshold: 0.6 },
    )
    root.querySelectorAll('[data-reel-slide]').forEach((el) => io.observe(el))
    return () => io.disconnect()
  }, [items.length])

  /* Back button support (entry MOJA tu — closeRef haibadiliki) */
  useEffect(() => {
    window.history.pushState({ ...window.history.state, reel: true }, '')
    const handler = () => closeRef.current?.()
    window.addEventListener('popstate', handler)
    return () => window.removeEventListener('popstate', handler)
  }, [])

  // Lock body scroll
  useEffect(() => {
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => { document.body.style.overflow = prev }
  }, [])

  if (!items.length) return null

  return (
    <div className="psh-reel-viewer" role="dialog" aria-label="Chapisho kwenye skrini nzima" aria-modal="true">
      {/* Scroll container: scroll-snap ya kila post (mtiririko mmoja = post moja) */}
      <div className="psh-reel-viewer__scroll" ref={scrollRef}>
        {items.map((item, i) => (
          <ReelSlide
            key={item.id}
            item={item}
            index={i}
            isActive={i === index}
            liked={item.liked}
            saved={item.saved}
            hide={hide}
            onLike={onLike}
            onComment={onComment}
            onShare={onShare}
            onRepost={onRepost}
            onSave={onSave}
            onFollow={onFollow}
            onFriendRequest={onFriendRequest}
            onClose={onClose}
            friendState={friendStates[item.entity?.id] || 'none'}
            onVote={onVote}
            onCta={onCta}
            onToast={onToast}
            onOpenLive={onOpenLive}
          />
        ))}
      </div>

      {/* Counter + hint: NJE ya scroll container ili zisiscroll */}
      <div className="psh-reel-viewer__counter">
        {index + 1} / {items.length}
      </div>
      {index === 0 && items.length > 1 && (
        <div className="psh-reel-slide__swipe-hint">
          Swipe ↑
        </div>
      )}
    </div>
  )
}
