// ══════════════════════════════════════════════════════════════
// PASIHAI — FEED LIST
//
// Huchukua feed kutoka kwa feedService na ku-render items.
// Inaonyesha idadi pale kichujio kinapotumika (hesabu halisi, si ya kubuni).
// Hali tupu inasema ukweli: hakuna content ya aina hiyo kwenye tab hii.
//
// `filterLabel` inatolewa na Home (ambayo inapata vocabulary kwa service) —
// FeedList haisomi vocabulary yenyewe.
//
// Sehemu za tab (Stitch integration):
//   · Tab ya Live: pills Inaendelea · Zilizopangwa · Zilizopita (kichujio cha
//     hali NDANI ya tab — si safu ya pili ya Home).
//   · Tab ya Channels: "Channels zinazopendekezwa" (discovery).
//   · Mwisho wa mkondo: hali ya "Umesoma yote kwa leo!".
// ══════════════════════════════════════════════════════════════

import { useState, useRef, useCallback, useEffect } from 'react'
import { feedService } from '../../services/feedService.js'
import { chatService } from '../../services/chatService.js'
import useAsyncData from '../../hooks/useAsyncData.js'
import FeedItem from './FeedItem.jsx'
import VideoReelViewer from '../video/VideoReelViewer.jsx'
import { Avatar, EntityAction } from '../ui.jsx'
import { IconInfo, IconSpark, IconArrowRight, IconCheck } from '../icons.jsx'
import { followOutcome } from '../../utils/followResult.js'

/* Hali za vikao vya Live (zile zile za feedService: live · upcoming · replay) */
const LIVE_SEGMENTS = [
  { id: 'live', label: 'Inaendelea', state: 'live' },
  { id: 'upcoming', label: 'Zilizopangwa', state: 'upcoming' },
  { id: 'replay', label: 'Zilizopita', state: 'replay' },
]

export default function FeedList({
  tab,
  filter,
  /* spaceId: mkondo wa NDANI ya Space (activity) — njia ileile (§7) */
  spaceId = null,
  spaceLabel = '',
  filterLabel,
  tabMeaning,
  onOpenProfile,
  onToast,
  onOpenPanel,
  onRefreshFeed,
  onOpenChat,
  feedVersion = 0,
  feedMode = 'large-post-feed',
  /* Hatua 4: engagement za channel (ON-OFF) — ndani ya Space pekee */
  engagement = null,
}) {
  const [retry, setRetry] = useState(0)
  useEffect(() => {
    const update = () => setRetry((n) => n + 1)
    window.addEventListener('online', update)
    window.addEventListener('offline', update)
    return () => {
      window.removeEventListener('online', update)
      window.removeEventListener('offline', update)
    }
  }, [])
  const response = useAsyncData(async () => {
    try {
      const feed = spaceId ? await feedService.getSpaceFeed({ spaceId, filter }) : await feedService.getFeed({ tab, filter })
      return { feed }
    } catch (error) {
      return { error: error?.message || 'Mkondo haukupakiwa.' }
    }
  }, [tab, filter, spaceId, feedVersion, retry])
  const feed = response?.feed
  const suggestions = useAsyncData(() => feedService.getChannelSuggestions(), [])
  const vocab = useAsyncData(() => feedService.getEntityVocabulary(), [])
  const [segment, setSegment] = useState('live')
  const [followBusy, setFollowBusy] = useState(null)
  const [reelIndex, setReelIndex] = useState(null) // index of video item to open in reel viewer

  /* ── Vitendo vya chapisho (halisi — hali ya kikao) ──────── */
  const [busy, setBusy] = useState(false)
  const act = async (fn) => {
    if (busy) return undefined
    setBusy(true)
    try {
      // RUDISHA thamani ya fn: vitendo vingine (repost) vinahitaji
      // kujua matokeo ili kubadilisha hali ya kitufe. Bila `return`,
      // vitufe vilikuwa vikibonyezwa bila kubadilika kabisa.
      return await fn()
    } finally {
      setBusy(false)
    }
  }
  const toggleLike = (item) =>
    act(async () => {
      try {
        const res = await feedService.toggleLike(item.id, { spaceId: item.spaceId, desired: !item.liked })
        if (res?.queued) onToast?.(res.liked ? 'Like imehifadhiwa kwenye foleni ya kifaa.' : 'Kuondoa like kumehifadhiwa kwenye foleni ya kifaa.')
        else onToast?.(res?.liked ? 'Umependa chapisho' : 'Umeondoa kupenda')
      } catch (error) {
        onToast?.(error?.message || 'Huwezi kupenda chapisho hili')
      }
      refresh()
    })
  const toggleSave = (item) =>
    act(async () => {
      try {
        const res = await feedService.toggleSaved(item, { desired: !item.saved })
        if (res?.queued) onToast?.(res.saved ? 'Bookmark imehifadhiwa kwenye foleni ya kifaa.' : 'Kuondoa bookmark kumehifadhiwa kwenye foleni ya kifaa.')
        else onToast?.(res?.saved ? 'Kimehifadhiwa — kinaonekana kwenye Zilizohifadhiwa' : 'Kimeondolewa kwenye zilizohifadhiwa')
        refresh()
      } catch (error) {
        onToast?.(error?.message || 'Bookmark haikuhifadhiwa. Jaribu tena.')
      }
    })
  /* SHIRIKI (repost) — tofauti na TUMA.
     Repost huunda chapisho JIPYA kinachorejea kwenye asilia
     (`media_meta.repost_of`); Tuma hutuma kiungo kwenye Chat.
     Hapa tunashughulikia repost pekee; Tuma inafungua panel ya
     kushiriki kama ilivyokuwa.                                        */
  const repost = (item) =>
    act(async () => {
      try {
        const res = await feedService.repost(item.id)
        if (res && res.ok === false) throw new Error(res.error || 'Kushirikisha upya kumeshindikana.')
        onToast?.(res?.kind === 'share_record'
          ? 'Ushirikishaji umerekodiwa kwenye chapisho hili'
          : item.visibility === 'private' || item.spaceId
            ? 'Imeshirikiwa ndani ya channel. Hii haifanyi chapisho kuwa la umma.'
            : 'Umeshirikisha upya kwenye ukurasa wako')
        // Rejesha { reposted: true } ili kitufe kionyeshe hali
        return { reposted: true, ...res }
      } catch (error) {
        const message = error?.message || 'Kushirikisha upya kumeshindikana.'
        onToast?.(message)
        return { reposted: false, error: message }
      }
    })

  const vote = (itemId, optionId) =>
    act(async () => {
      try {
        const saved = await feedService.votePoll(itemId, optionId)
        if (!saved) throw new Error('Kura haikuhifadhiwa. Jaribu tena.')
        onToast?.('Kura yako imesajiliwa')
        refresh()
        return saved
      } catch (error) {
        onToast?.(error?.message || 'Kura haikuhifadhiwa. Jaribu tena.')
        return false
      }
    })
  const refresh = () => onRefreshFeed?.()

  /* ── Social actions (omoba urafiki, kufuata, unganika, ujumbe) ── */
  const [socialState, setSocialState] = useState({})

  const handleFollow = async (entity) => {
    try {
      const { followUser } = await import('../../services/socialService.js')
      const result = await followUser(entity.id)
      const out = followOutcome(result, entity.name)
      setSocialState((s) => ({ ...s, [entity.id]: { ...s[entity.id], following: out.following, requested: out.requested } }))
      onToast?.(out.message)
      refresh()
    } catch (e) {
      onToast?.(e?.message || 'Imeshindikana kufuata')
    }
  }

  const handleFriendRequest = async (entity) => {
    try {
      const { sendFriendRequest } = await import('../../services/socialService.js')
      const result = await sendFriendRequest(entity.id)
      if (!result?.sent) throw new Error('Ombi la urafiki halikuthibitishwa.')
      setSocialState((s) => ({ ...s, [entity.id]: { ...s[entity.id], friendRequested: true } }))
      onToast?.(result.notification?.success === false
        ? 'Ombi limetumwa, lakini taarifa kwa mpokeaji haikuthibitishwa.'
        : 'Ombi la urafiki limetumwa')
    } catch (e) {
      onToast?.(e?.message || 'Imeshindikana kutuma ombi')
    }
  }

  const handleMessage = async (entity) => {
    try {
      const res = await chatService.startDirect(entity.id)
      if (!res?.conversation) {
        onToast?.('Mazungumzo halikuweza kuanzishwa')
        return
      }
      onToast?.(`Mazungumzo na ${res.conversation.title || entity.name || 'mtumiaji'} yamefunguliwa`)
      onOpenChat?.()
    } catch (e) {
      onToast?.('Imeshindikana kuanzisha mazungumzo')
    }
  }

  /* CTA ya chapisho: kila kimoja kinafanya kitu halisi.
     · Biashara (wasiliana) → mazungumzo ya Chat yanafunguliwa
     · Nyingine (makala · warsha) → chapisho linafunguliwa na maoni yake */
  const openCta = (item, cta) => {
    const authorId = item.author?.id || item.userId
    const isBusiness = (item.author?.type || item.entityType) === 'business'
    if (isBusiness && authorId) {
      return chatService.startDirect(authorId).then(() => {
        onToast?.(`Mazungumzo na ${item.author?.name || 'muuzaji'} yamefunguliwa kwenye Chat`)
        onOpenChat?.()
      })
    }
    onToast?.('Chapisho limefunguliwa — kinachofuata ni maelezo na maoni')
    return onOpenPanel?.({ type: 'comments', payload: item })
  }

  if (response?.error) {
    return (
      <section className="psh-feed">
        <p role="alert">{response.error}</p>
        <button type="button" onClick={() => setRetry((n) => n + 1)}>Jaribu tena</button>
      </section>
    )
  }

  // Hali ya kupakia: skeleton ya kadi mbili (muundo ule ule wa kadi).
  if (!feed) {
    return (
      <section
        className="psh-feed"
        aria-label={spaceId ? `Shughuli za ${spaceLabel || 'Space'}` : 'Mkondo wa Home'}
        aria-busy="true"
      >
        {[0, 1].map((i) => (
          <div className="psh-skel" key={i}>
            <div className="psh-skel__row">
              <span className="psh-skel__ava" />
              <span className="psh-skel__lines">
                <span className="psh-skel__line psh-skel__line--w40" />
                <span className="psh-skel__line psh-skel__line--w70" />
              </span>
            </div>
            <div className="psh-skel__block" />
          </div>
        ))}
      </section>
    )
  }

  const filtersActive = filter !== 'all'
  const isLive = tab === 'live'
  /* ── Muonekano: 'auto' haukuwa na layout yoyote ya CSS (psh-feed--auto),
     hivyo mabadiliko ya CSS hayakuwa na athari. 'auto' sasa inatumia
     layout ya post-kubwa (default) — tabia ileile, muonekano unaofanya kazi.
     `data-view-mode` inahifadhi chaguo halisi la mtumiaji. ── */
  const layoutMode = feedMode === 'auto' || !feedMode ? 'large-post-feed' : feedMode

  // Kichujio cha hali ya Live ni cha kuonyesha pekee — data bado inatoka service.
  const items =
    isLive && feed.items.length
      ? feed.items.filter((item) => item.live?.state === segment)
      : feed.items

  const segmentCounts = isLive
    ? Object.fromEntries(
        LIVE_SEGMENTS.map((s) => [
          s.id,
          feed.items.filter((item) => item.live?.state === s.state).length,
        ]),
      )
    : null

  return (
    <section
      className={`psh-feed psh-feed--${layoutMode}`}
      data-view-mode={feedMode}
      aria-label={spaceId ? `Shughuli za ${spaceLabel || 'Space'}` : 'Mkondo wa Home'}
    >
      {feed.offline ? <p className="psh-feed__context" role="status">Hakuna mtandao · unaona mkondo uliohifadhiwa kwenye kifaa.</p> : null}
      {tabMeaning && !spaceId ? <p className="psh-feed__context">{tabMeaning}</p> : null}

      {isLive ? (
        <div className="psh-liveseg" role="tablist" aria-label="Hali za vikao vya Live">
          {LIVE_SEGMENTS.map((s) => {
            const isActive = segment === s.id
            return (
              <button
                key={s.id}
                type="button"
                role="tab"
                aria-selected={isActive}
                className={`psh-liveseg__pill ${isActive ? 'is-active' : ''}`}
                onClick={() => setSegment(s.id)}
              >
                {s.id === 'live' && isActive ? (
                  <span className="psh-liveseg__dot" aria-hidden="true" />
                ) : null}
                {s.label} ({segmentCounts[s.id]})
              </button>
            )
          })}
        </div>
      ) : null}

      {filtersActive ? (
        <p className="psh-feed__count">
          <IconInfo size={15} />
          Vitu {items.length} vya “{filterLabel}” kwenye tab hii
        </p>
      ) : null}

      {items.length === 0 ? (
        <div className="psh-feed__empty">
          <IconInfo size={20} />
          <p className="psh-feed__emptyTitle">
            {spaceId ? 'Hakuna shughuli hapa bado' : 'Hakuna content ya aina hii hapa bado'}
          </p>
          <p className="psh-feed__emptyText">
            {spaceId
              ? `Wanachama wa ${spaceLabel || 'nafasi hii'} hawajachapisha kitu bado — wewe waweza kuanza.`
              : 'Hakuna chapisho halisi hapa bado. Chapisha kwanza, au subiri maudhui kutoka kwa watu unaowafuata.'}
          </p>
        </div>
      ) : (
        <div className="psh-feed__items">
          {items.map((raw) => {
            const item = engagement ? { ...raw, engagement } : raw
            const hideActions = engagement
              ? [
                  engagement.reactions === false ? 'reactions' : null,
                  engagement.comments === false ? 'comments' : null,
                  engagement.sharing === false ? 'sharing' : null,
                ].filter(Boolean)
              : []
            return (
            <FeedItem
              key={item.id}
              item={item}
              hideActions={hideActions}
              onOpenProfile={onOpenProfile}
              onToast={onToast}
              onToggleLike={toggleLike}
              onToggleSave={toggleSave}
              onVote={vote}
              onOpenLive={(it) => onOpenPanel?.({ type: 'live', payload: it })}
              onOpenComments={(it) => onOpenPanel?.({ type: 'comments', payload: it })}
              onOpenShare={(it) => onOpenPanel?.({ type: 'share', payload: it })}
              onOpenRepost={repost}
              onOpenMenu={(it) => onOpenPanel?.({ type: 'postmenu', payload: it })}
              onCta={openCta}
              onOpenVideo={(it) => {
                /* Fullscreen view = post ZOTE za listeni (si video pekee);
                   anza kwenye post iliyobonyezwa. */
                const idx = items.findIndex((x) => x.id === it.id)
                setReelIndex(idx >= 0 ? idx : 0)
              }}
              onFollow={handleFollow}
              onFriendRequest={handleFriendRequest}
              onMessage={handleMessage}
              socialState={socialState}
            />
            )
          })}
        </div>
      )}

      {/* Channels zinazopendekezwa — discovery (tab ya Channels pekee) */}
      {!spaceId && tab === 'channels' && suggestions?.length ? (
        <section className="psh-discover" aria-label="Channels zinazopendekezwa">
          <header className="psh-discover__head">
            <h3 className="psh-discover__title">Channels zinazopendekezwa</h3>
            <p className="psh-discover__sub">Gundua maeneo mapya ya kufuatilia</p>
          </header>
          <ul className="psh-discover__list">
            {suggestions.map((channel) => (
              <li key={channel.id} className="psh-discover__item">
                <Avatar user={channel.user} size={40} shape="square" badge={false} />
                <div className="psh-discover__text">
                  <p className="psh-discover__name">
                    {channel.name}
                    {channel.verified ? (
                      <span className="psh-discover__tick" aria-label="Imethibitishwa">
                        <IconCheck size={13} />
                      </span>
                    ) : null}
                    {vocab?.roles?.[channel.type] ? (
                      <span className={`psh-role psh-role--${channel.type}`}>
                        {vocab.roles[channel.type]}
                      </span>
                    ) : null}
                  </p>
                  <p className="psh-discover__meta">
                    {channel.handle} · {channel.followers} wanaofuatilia
                  </p>
                </div>
                <EntityAction
                  className="psh-discover__btn"
                  vocab={vocab?.actions?.[channel.type]}
                  isDone={
                    (vocab?.actions?.[channel.type]?.done ?? 'Unafuatilia') ===
                    channel.relationship
                  }
                  busy={followBusy === channel.id}
                  onClick={() =>
                    act(async () => {
                      const done =
                        vocab?.actions?.[channel.type]?.done ?? 'Unafuatilia'
                      const on = channel.relationship === done
                      setFollowBusy(channel.id)
                      try {
                        const res = await feedService.toggleFollow(channel.id, !on)
                        onToast?.(followOutcome(res, channel.name).message)
                        refresh()
                      } finally {
                        setFollowBusy(null)
                      }
                    })
                  }
                />
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {/* ── Fullscreen Viewer (post zote: text · picha · video) ── */}
      {reelIndex !== null && (
        <VideoReelViewer
          items={items}
          startIndex={reelIndex}
          onClose={() => setReelIndex(null)}
          onLike={engagement?.reactions === false ? undefined : toggleLike}
          onComment={engagement?.comments === false ? undefined : (it) => onOpenPanel?.({ type: 'comments', payload: it })}
          onShare={engagement?.sharing === false ? undefined : (it) => onOpenPanel?.({ type: 'share', payload: it })}
          onRepost={engagement?.sharing === false ? undefined : repost}
          onSave={toggleSave}
          onFollow={handleFollow}
          onFriendRequest={handleFriendRequest}
          onVote={vote}
          onCta={openCta}
          onToast={onToast}
          hide={[
            engagement?.reactions === false ? 'reactions' : null,
            engagement?.comments === false ? 'comments' : null,
            engagement?.sharing === false ? 'sharing' : null,
          ].filter(Boolean)}
          onOpenLive={(it) => onOpenPanel?.({ type: 'live', payload: it })}
          friendStates={socialState}
        />
      )}

      {/* Mwisho wa mkondo — ni wa kweli, si maudhui ya kubuni */}
      {items.length > 0 ? (
        <div className="psh-feed__end">
          <span className="psh-feed__endicon" aria-hidden="true">
            <IconSpark size={20} />
          </span>
          <p className="psh-feed__endTitle">Umesoma yote kwa leo!</p>
          <p className="psh-feed__endText">
            Umeona machapisho yote mapya kwenye sehemu hii. Ungana na watu kwenye Chat au
            gundua maeneo mapya.
          </p>
          <button
            type="button"
            className="psh-btn psh-btn--primary psh-feed__endbtn"
            onClick={() => {
              if (onOpenChat) onOpenChat()
              else window.location.hash = '#/chat'
            }}
          >
            Fungua Chat
            <IconArrowRight size={16} />
          </button>
        </div>
      ) : null}
    </section>
  )
}
