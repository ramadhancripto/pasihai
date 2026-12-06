// ══════════════════════════════════════════════════════════════
// PASIHAI — FEED ITEM (shell ya chapisho)
//
// Muundo mmoja kwa aina ZOTE za content:
//
//   [avatar] Jina ✓ [ROLE]  [Fuata/Omba Urafiki/Jiunge/Ujumbe]
//            Rafiki · dakika 12
//
//   [chip ya label]
//   [body ya aina husika]
//
//   ♡ 24   💬 5   ↗ Repost   [hifadhi]   ⋯
//
// Separation ni ya hila (mstari mmoja), si giant card.
// ══════════════════════════════════════════════════════════════

import { useState } from 'react'
import { Identity, Chip, EntityPill } from '../ui.jsx'
import { BODIES } from './bodies.jsx'
import FeedActions from './FeedActions.jsx'
import { formatAge } from '../../utils/time.js'
import { layoutFor } from '../../utils/mediaLayout.js'
import {
  IconPersonAdd,
  IconFollow,
  IconCheck,
  IconGroup,
  IconConnect,
  IconMoreVertical,
} from '../icons.jsx'

export default function FeedItem({
  item,
  onOpenProfile,
  onToast,
  onToggleLike,
  onToggleSave,
  onOpenComments,
  onOpenShare,
  onOpenRepost,
  onReposted,
  onOpenMenu,
  onVote,
  onOpenLive,
  onCta,
  onOpenVideo,
  onFollow,
  onFriendRequest,
  onMessage,
  socialState = {},
  hideActions = [],
}) {
  const Body = BODIES[item.kind]
  if (!Body || !item.entity) return null

  const showTime = item.kind !== 'liveActivity' || item.live?.state === 'imepangwa'

  /* Social buttons: ona tu kwa mtu/channel/hub ambaye si wewe mwenyewe */
  const rel = item.relationship || item.entity?.relationship || 'none'
  const isSelf = item.entity?.type === 'you'
  const isFriend = rel === 'Rafiki' || rel === 'saved' || rel === 'friend'
  const isChannel = item.entity?.type === 'channel'
  const isCommunity = item.entity?.type === 'community'
  const isGroup = item.entity?.type === 'group'
  const showSocial = !isSelf && !isFriend

  const entitySocialState = socialState[item.entity?.id] || {}

  /* ── Social action buttons (JUU, karibu na jina) ────────── */
  const socialAction = showSocial ? (
    <SocialButtons
      entity={item.entity}
      isChannel={isChannel}
      isCommunity={isCommunity}
      isGroup={isGroup}
      state={entitySocialState}
      onFollow={() => onFollow?.(item.entity)}
      onFriendRequest={() => onFriendRequest?.(item.entity)}
      onMessage={() => onMessage?.(item.entity)}
      onToast={onToast}
    />
  ) : null

  // ── Adaptive: mpangilio unatokana na DATA ya media (ratio/width/height) ──
  const layout = layoutFor(item)
  const isVideoLike = item.kind === 'video' || item.kind === 'reel'

  return (
    <article
      className={`psh-feeditem ${layout.hasMedia ? 'psh-feeditem--media' : 'psh-feeditem--textual'}`}
      data-kind={item.kind}
      data-id={item.id}
      data-post-type={layout.postType}
      data-source-kind={item.sourceKind || item.kind}
      data-orient={layout.orientation}
      data-has-media={layout.hasMedia ? 'true' : 'false'}
      data-media-count={layout.mediaCount}
      data-caption={layout.captionLength}
      aria-label={`Chapisho kutoka ${item.entity.name}`}
      onClick={(event) => {
        /* FULLSCREEN KWA POST ZOTE (maombi ya mtumiaji): bonyeza popote
           kwenye post (si vitufe/vihifadhi) → fullscreen view yenye
           engagement rail. Video/reel: tappable yenyewe ndiyo inafungua
           (hapa tunaacha isipate wito wa pili). */
        if (event.target?.closest?.('.psh-feeditem__video-tappable')) return
        const hit = event.target?.closest?.(
          'button, a, input, select, textarea, [role="button"], [role="link"], video',
        )
        if (hit) return
        onOpenVideo?.(item)
      }}
    >
      <header className="psh-feeditem__head">
        <Identity
          user={item.entity}
          relationship={item.relationship}
          pill={
            item.role ? <EntityPill type={item.entity.type} label={item.role} /> : null
          }
          action={socialAction}
          time={showTime && item.ageMinutes != null ? formatAge(item.ageMinutes) : undefined}
          showHandle
          onOpen={() => onOpenProfile?.(item.entity.id)}
        />
        {/* Menyu pekee kwenye kichwa (kama reference): Hifadhi imehamia
            kwenye bar ya engagement chini — Penda · Maoni · Shiriki ·
            Hifadhi katika mstari mmoja (maombi ya mtumiaji). */}
        <div className="psh-feeditem__tools">
          <button
            type="button"
            className="psh-icobtn psh-icobtn--sm"
            aria-label="Vitendo zaidi vya chapisho"
            onClick={() => onOpenMenu?.(item)}
          >
            <IconMoreVertical size={18} />
          </button>
        </div>
      </header>

      <div className="psh-feeditem__body">
        {item.label ? (
          <p className="psh-feeditem__label">
            <Chip tone={item.kind === 'announcement' ? 'green' : 'soft'}>{item.label}</Chip>
          </p>
        ) : null}

        {isVideoLike ? (
          <div
            className="psh-feeditem__video-tappable"
            onClick={(event) => {
              /* Vidhibiti vya ndani (sauti · play · viungo) havifungui viewer.
                 BUG (2026-11-24): `role="button"` iko kwenye tappable MWEWEKE
                 — `closest('[role="button"]')` ilirudi tappable na kujizuia
                 yenyewe, hivyo reel haikuwahi kufunguka kwa bonyezi hata moja.
                 Sasa: kama element iliyobonyeza NI tappable yenyewe
                 (currentTarget), haizuiliwi; vitu vya ndani bado vinazuiliwa. */
              const hit = event.target?.closest?.(
                'video, button, a, input, select, textarea, [role="button"], [role="link"]',
              )
              if (hit && hit !== event.currentTarget) return
              onOpenVideo?.(item)
            }}
            role="button"
            aria-label="Fungua video"
          >
            <Body
              item={item}
              onToast={onToast}
              onVote={onVote}
              onOpenLive={onOpenLive}
              onCta={onCta}
            />
          </div>
        ) : (
          <Body
            item={item}
            onToast={onToast}
            onVote={onVote}
            onOpenLive={onOpenLive}
            onCta={onCta}
          />
        )}
      </div>

      <FeedActions
        item={item}
        hide={hideActions}
        liked={item.liked}
        saved={item.saved}
        stats={item.stats}
        onToggleLike={() => onToggleLike?.(item)}
        onToggleSave={() => onToggleSave?.(item)}
        onOpenComments={() => onOpenComments?.(item)}
        onOpenShare={() => onOpenShare?.(item)}
        onOpenRepost={(it) => onOpenRepost?.(it)}
        onReposted={(res) => onReposted?.(item, res)}
        onOpenMenu={() => onOpenMenu?.(item)}
      />
    </article>
  )
}

/* ── Social Buttons: Fuata / Omba Urafiki / Jiunge / Ujumbe ──
   Ziko JUU karibu na jina la akaunti, si chini.
   Kila aina ya entity ina vitendo vyake:
     Person  → [Omba Urafiki] [Ujumbe]
     Channel → [Fuata]
     Jumuiya → [Jiunge]
     Group   → [Jiunge]
   ─────────────────────────────────────────────────────────── */
function SocialButtons({
  entity,
  isChannel,
  isCommunity,
  isGroup,
  state = {},
  onFollow,
  onFriendRequest,
  onMessage,
  onToast,
}) {
  const [busy, setBusy] = useState(null)

  const act = async (key, fn, successMsg) => {
    if (busy || state[key]) return
    setBusy(key)
    try {
      await fn?.()
      onToast?.(successMsg)
    } catch {
      onToast?.('Imeshindikana')
    } finally {
      setBusy(null)
    }
  }

  if (isChannel) {
    return (
      <div className="psh-feed-social psh-feed-social--inline">
        <button
          type="button"
          className={`psh-feed-social__btn psh-feed-social__btn--follow ${state.following ? 'is-active' : ''}`}
          disabled={!!busy}
          onClick={(e) => { e.stopPropagation(); act('following', onFollow) }}
        >
          {state.following ? <><IconCheck size={13} /> Unamfuata</> : <><IconFollow size={13} /> Fuata</>}
        </button>
      </div>
    )
  }

  if (isCommunity) {
    return (
      <div className="psh-feed-social psh-feed-social--inline">
        <button
          type="button"
          className={`psh-feed-social__btn psh-feed-social__btn--join ${state.joined ? 'is-active' : ''}`}
          disabled={!!busy}
          onClick={(e) => { e.stopPropagation(); act('joined', onFollow) }}
        >
          {state.joined ? <><IconCheck size={13} /> Umejiunga</> : <><IconGroup size={13} /> Jiunge</>}
        </button>
      </div>
    )
  }

  if (isGroup) {
    return (
      <div className="psh-feed-social psh-feed-social--inline">
        <button
          type="button"
          className={`psh-feed-social__btn psh-feed-social__btn--join ${state.joined ? 'is-active' : ''}`}
          disabled={!!busy}
          onClick={(e) => { e.stopPropagation(); act('joined', onFollow) }}
        >
          {state.joined ? <><IconCheck size={13} /> Umejiunga</> : <><IconConnect size={13} /> Jiunge</>}
        </button>
      </div>
    )
  }

  /* Default: Person
     KITENDO KIMOJA tu kwenye kichwa cha chapisho.
     TATIZO (2026-11-22): vitufe viwili ("Omba Urafiki" 108px +
     "Ujumbe" 79px = 191px) havitoshi kando ya jina + pill kwenye
     390px (nafasi iliyopo: 212px) — vilishuka mstari wa pili,
     vichwa vikawa na mistari 3, na kadi zikaonekana "zimekaa
     vibaya". Kwenye reference (FB/IG) kichwa cha chapisho hakina
     vitufe kabisa; kinachofaa ni KITENDO KIMOJA cha msingi.
     "Ujumbe" inabaki kupatikana kwenye wasifu na kwenye Chat —
     haiondolewi kwenye bidhaa, inaondolewa kwenye kichwa hiki
     chenye nafasi ndogo. */
  return (
    <div className="psh-feed-social psh-feed-social--inline">
      <button
        type="button"
        className={`psh-feed-social__btn psh-feed-social__btn--friend ${state.friendRequested ? 'is-active' : ''}`}
        disabled={!!busy}
        aria-label={state.friendRequested ? 'Ombi limetumwa' : 'Omba Urafiki'}
        onClick={(e) => { e.stopPropagation(); act('friendRequested', onFriendRequest) }}
      >
        {state.friendRequested ? (
          <>
            <IconCheck size={13} />
            <span className="psh-feed-social__label">Limetumwa</span>
          </>
        ) : (
          <>
            <IconPersonAdd size={13} />
            <span className="psh-feed-social__label">Omba Urafiki</span>
          </>
        )}
      </button>
    </div>
  )
}