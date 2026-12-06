// ══════════════════════════════════════════════════════════════
// PASIHAI — FEED ACTIONS (post-card, sehemu moja ya engagement)
//
// Muundo (compact — kama reference ya design):
//
//   ─────────────────────────────────────────────────────────
//   [♡]  [💬]  [↻]  [↗]  [🔖]          ← ICONS pekee, safu 5
//   Jina: maandishi ya maoni ya mwisho…        Ona maoni (620)
//
// (Muhtasari wa reaction UMEONDOLEWA kwa maombi ya mtumiaji — reaction
//  zinaonyeshwa FLOATING juu ya media kwenye `psh-media__react`,
//  Insta-style. Hapa chini kubaki: vitufe vya ICON: Penda · Maoni ·
//  Shirikisha · Tuma · Hifadhi — safu5 + 44px touch target (WCAG
//  2.5.5); aria-label + title. Chini yao: comment preview (maoni ya
//  mwisho YALIYOPAKIWA + "Ona maoni (N)") — data halisi kutoka
//  feedService, hakuna maoni yaliyobuniwa.)
//
// Hali zote zinahifadhiwa kwa feedService → contentRepository.
// Hakuna rangi mpya; kila kitu kinatumia tokens za PASIHAI.
// ══════════════════════════════════════════════════════════════

import { useEffect, useState } from 'react'
import {
  IconHeart,
  IconComment,
  IconRepost,
  IconSend,
  IconBookmark,
} from '../icons.jsx'
import { formatCount } from '../../utils/format.js'
import { feedService } from '../../services/feedService.js'

export default function FeedActions({
  item,
  liked = false,
  saved = false,
  stats = {},
  onToggleLike,
  onOpenComments,
  onOpenShare,
  onOpenRepost,
  onReposted,
  onToggleSave,
  onOpenMenu,
  /* Hatua 4: vifungo vya engagement vinavyofichwa (ON-OFF za channel) */
  hide = [],
}) {
  const [busy, setBusy] = useState(false)
  const [count, setCount] = useState(stats.comments ?? 0)
  const [reposted, setReposted] = useState(Boolean(item.reposted))
  /* Comment preview: maoni ya mwisho YALIYOPAKIWA (session/mock — data
     halisi, si iliyobuniwa). Idadi inatoka stats.comments (backend). */
  const [lastComment, setLastComment] = useState(null)

  useEffect(() => {
    setCount(stats.comments ?? 0)
  }, [stats.comments, item.id])

  useEffect(() => {
    let alive = true
    if ((stats.comments ?? 0) <= 0) {
      setLastComment(null)
      return undefined
    }
    feedService
      .listComments(item.id)
      .then((list) => {
        if (alive) setLastComment(list?.length ? list[list.length - 1] : null)
      })
      .catch(() => {})
    return () => {
      alive = false
    }
  }, [item.id, stats.comments])

  const click = async (fn) => {
    if (busy) return
    setBusy(true)
    try {
      await fn?.()
    } finally {
      setBusy(false)
    }
  }

  /* KUSHIRIKISHA UPYA (repost) ≠ KUTUMA (tuma kwa mtu)
     ─────────────────────────────────────────────────────────
     Awali vitufe vyote viwili viliita `onOpenShare` — yaani "Shiriki"
     na "Tuma" zilifungua panel ILE ILE. Mtumiaji hakukuwa na njia ya
     kushirikisha chapisho kwenye ukurasa wake bila kutumia njia ya
     ujumbe.

     Sasa:
       · Shiriki → repost: chapisho linakuja kwenye ukurasa wako
                   (feedService.repost → posts + media_meta.repost_of)
       · Tuma    → kutuma kiungo kwa mtu/wengine kupitia Chat
     Hali ya repost inaonekana kwenye kitufe (rangi + aria-pressed).  */
  const doRepost = async () => {
    const res = await onOpenRepost?.(item)
    if (res?.reposted) setReposted(true)
    else if (res && res.reposted === false) setReposted(false)
    onReposted?.(res)
  }

  return (
    <div className="psh-feedactions">
      {/* (Muhtasari wa reaction umeondolewa — reaction zinaonekana
          FLOATING juu ya media: `.psh-media__react` kwenye bodies.jsx) */}

      {/* ICONS TUNGE: maneno yameondolewa — kila kitufe ni ICON MOJA +
          aria-label/title. Grid ya safu 5 (Penda · Maoni · Shirikisha ·
          Tuma · Hifadhi) = sauti 44px+ kwa kidole (WCAG 2.5.5),
          rangi/aria-pressed zinonyesha hali. */}
      <div className="psh-feedactions__bar">
        {!hide.includes('reactions') ? (
        <button
          type="button"
          className={`psh-feedaction ${liked ? 'is-liked' : ''}`}
          aria-pressed={liked}
          disabled={busy}
          onClick={() => click(onToggleLike)}
          aria-label={liked ? 'Ondoa kupenda' : 'Penda'}
          title={liked ? 'Ondoa kupenda' : 'Penda'}
        >
          <IconHeart size={19} filled={liked} />
        </button>
        ) : null}

        {!hide.includes('comments') ? (
        <button
          type="button"
          className="psh-feedaction"
          disabled={busy}
          onClick={() => click(onOpenComments)}
          aria-label={`Maoni${count > 0 ? ` (${count})` : ''}`}
          title="Maoni"
        >
          <IconComment size={19} />
        </button>
        ) : null}

        {/* SHIRIKI = kushirikisha upya (repost). Rangi na aria-pressed
            zinaonyesha hali; ni kitendo tofauti na Tuma. */}
        {!hide.includes('sharing') ? (
        <>
        <button
          type="button"
          className={`psh-feedaction ${reposted ? 'is-reposted' : ''}`}
          aria-pressed={reposted}
          disabled={busy}
          onClick={() => click(doRepost)}
          aria-label={reposted ? 'Ondoa kushirikisha upya' : 'Shirikisha upya kwenye ukurasa wangu'}
          title={reposted ? 'Umeshirikisha upya' : 'Shirikisha upya (repost)'}
        >
          <IconRepost size={19} />
        </button>

        {/* TUMA = kutuma kiungo kwa mtu kupitia Chat */}
        <button
          type="button"
          className="psh-feedaction"
          disabled={busy}
          onClick={() => click(onOpenShare)}
          aria-label="Tuma chapisho kwa mtu"
          title="Tuma kwa mtu"
        >
          <IconSend size={19} />
        </button>
        </>
        ) : null}

        {/* HIFADHI = ilikuwa juu kwenye kichwa; sasa iko kwenye row
            moja ya engagement (Penda · Maoni · Shiriki · Hifadhi). */}
        <button
          type="button"
          className={`psh-feedaction ${saved ? 'is-saved' : ''}`}
          aria-pressed={saved}
          disabled={busy}
          onClick={() => click(onToggleSave)}
          aria-label={saved ? 'Ondoa kwenye zilizohifadhiwa' : 'Hifadhi'}
          title={saved ? 'Ondoa kwenye zilizohifadhiwa' : 'Hifadhi'}
        >
          <IconBookmark size={19} filled={saved} />
        </button>
      </div>

      {/* COMMENT PREVIEW — karibu na vitufe vya engagement (mstari mmoja):
          maoni ya mwisho yaliyopakiwa + "Ona maoni (N)" — hubonyeza
          hufungua panel ya maoni iliyopo (utendaji uliopo haubadiliki). */}
      {count > 0 ? (
        <button
          type="button"
          className="psh-feedactions__cpreview"
          onClick={() => click(onOpenComments)}
          aria-label={`Ona maoni ${count}`}
        >
          {lastComment ? (
            <span className="psh-feedactions__cpreview-line">
              <span className="psh-feedactions__cpreview-name">{lastComment.author}</span>
              <span className="psh-feedactions__cpreview-text">{lastComment.text}</span>
            </span>
          ) : null}
          <span className="psh-feedactions__cpreview-more">
            Ona maoni ({formatCount(count)})
          </span>
        </button>
      ) : null}
    </div>
  )
}
