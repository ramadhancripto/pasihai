// ══════════════════════════════════════════════════════════════
// PASIHAI — FEED ACTIONS (post-card, tabaka mbili)
//
// Muundo (kama reference ya design):
//
//   👍❤️😂  8.5K                    620 maoni · 1.2K hashiriki
//   ─────────────────────────────────────────────────────────
//   [♡ Penda]  [💬 Maoni]  [↻ Shiriki]  [↗ Tuma]
//
// Tabaka 1 = muhtasari wa jamii (reactions + hesabu za maoni/share).
// Tabaka 2 = vitendo 4 vyenye lebo, kila kimoja 44px kwa ajili ya
//             touch target (WCAG 2.5.5).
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
  IconLaugh,
  IconClap,
} from '../icons.jsx'
import { formatCount } from '../../utils/format.js'

/* Aina za reaction zinazojitokeza kwenye muhtasari.
   Data ya sasa hailipi reaction kwa aina, kwa hiyo tunaonyesha rundo
   linalowakilisha "jamii ilipenda" — hesabu halisi inabaki `reactions`.

   Tunatumia ICONS za SVG, si emoji: emoji hutegemea font ya mfumo na
   inaonekana kama boksi kwenye vifaa visivyo na font ya emoji (na
   kwenye screenshots za CI). Icons zina rangi za brand na ni thabiti
   kwenye theme zote mbili.                                          */
const REACTION_STACK = [
  { Icon: IconClap, tone: 'clap' },
  { Icon: IconHeart, tone: 'heart' },
  { Icon: IconLaugh, tone: 'laugh' },
]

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
}) {
  const [busy, setBusy] = useState(false)
  const [count, setCount] = useState(stats.comments ?? 0)
  const [reposted, setReposted] = useState(Boolean(item.reposted))

  useEffect(() => {
    setCount(stats.comments ?? 0)
  }, [stats.comments, item.id])

  const reactions = (stats.reactions ?? 0) + (liked ? 1 : 0)
  const shares = stats.shares ?? 0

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

  /* Muhtasari hauna maana kama reactions, maoni na shares zote ni 0 */
  const hasSummary = reactions > 0 || count > 0 || shares > 0

  return (
    <div className="psh-feedactions">
      {hasSummary ? (
        <div className="psh-feedactions__summary">
          <span className="psh-feedactions__reactions">
            {reactions > 0 ? (
              <>
                <span className="psh-reactionstack" aria-hidden="true">
                  {REACTION_STACK.map(({ Icon, tone }) => (
                    <span
                      className={`psh-reactionstack__item psh-reactionstack__item--${tone}`}
                      key={tone}
                    >
                      <Icon size={13} />
                    </span>
                  ))}
                </span>
                <span className="psh-feedactions__count">
                  {formatCount(reactions)}
                  <span className="u-sr"> reactions</span>
                </span>
              </>
            ) : null}
          </span>

          <span className="psh-feedactions__meta">
            {count > 0 ? `${formatCount(count)} maoni` : null}
            {count > 0 && shares > 0 ? ' · ' : null}
            {shares > 0 ? `${formatCount(shares)} hashiriki` : null}
          </span>
        </div>
      ) : null}

      <div className="psh-feedactions__bar">
        <button
          type="button"
          className={`psh-feedaction ${liked ? 'is-liked' : ''}`}
          aria-pressed={liked}
          disabled={busy}
          onClick={() => click(onToggleLike)}
          aria-label={liked ? 'Ondoa kupenda' : 'Penda'}
        >
          <IconHeart size={18} filled={liked} />
          <span>Penda</span>
        </button>

        <button
          type="button"
          className="psh-feedaction"
          disabled={busy}
          onClick={() => click(onOpenComments)}
          aria-label={`Maoni${count > 0 ? ` (${count})` : ''}`}
        >
          <IconComment size={18} />
          <span>Maoni</span>
        </button>

        {/* SHIRIKI = kushirikisha upya (repost). Rangi na aria-pressed
            zinaonyesha hali; ni kitendo tofauti na Tuma. */}
        <button
          type="button"
          className={`psh-feedaction ${reposted ? 'is-reposted' : ''}`}
          aria-pressed={reposted}
          disabled={busy}
          onClick={() => click(doRepost)}
          aria-label={reposted ? 'Ondoa kushirikisha upya' : 'Shirikisha upya kwenye ukurasa wangu'}
          title={reposted ? 'Umeshirikisha upya' : 'Shirikisha upya (repost)'}
        >
          <IconRepost size={18} />
          <span>{reposted ? 'Umeshiriki' : 'Shiriki'}</span>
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
          <IconSend size={18} />
          <span>Tuma</span>
        </button>
      </div>
    </div>
  )
}
