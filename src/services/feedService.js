// ══════════════════════════════════════════════════════════════
// PASIHAI — APPLICATION SERVICE: HOME FEED
//
//   getFeed({ tab, filter }) → { items, total, shown, tab, filter }
//
// Kazi za application layer hapa:
//   1. Kuchagua items kwa Home tab + kichujio cha maudhui
//   2. Kuunganisha kila item na entity yake (identity repository)
//   3. Mpangilio wa DETERMINISTIC (mock relevance) — si ML, si analytics
//
// MUHIMU: hakuna behavior tracking, hakuna analytics, hakuna recommendation
// engine halisi. Mpangilio ni formula iliyoandikwa wazi hapa chini, ili UI
// iweze kuonyesha concept ya "Mchanganyiko".
// ══════════════════════════════════════════════════════════════

import {
  contentRepository,
  identityRepository,
  catalogRepository,
  REPOSITORY_MODE,
} from '../data/repositories/index.js'
import { AuthError, NetworkError, ValidationError } from '../utils/errors.js'
import { requireCurrentSession } from '../lib/supabaseClient.js'
import { metadata } from '../utils/localDatabase.js'
import { storage } from '../utils/storage.js'
import { validatePostMediaFile, PostMediaConfigurationError } from '../utils/postMedia.js'
import { StatusConfigurationError, validateStatusDraft } from '../utils/statusMedia.js'
import { evaluateSensitiveContent } from '../config/groupGovernance.js'
import { isRestrictedPost } from '../data/privateChannelRuntime.js'
import { applyFeedPreferences } from '../utils/feedPreferences.js'

/* ── Uzito wa uhusiano (deterministic mock relevance) ─────── */
const RELATIONSHIP_WEIGHT = {
  friend: 50,
  hub: 40,
  channel: 35,
  creator: 30,
  business: 25,
}

/* ── Uzito wa aina ya content ─────────────────────────────── */
const TYPE_WEIGHT = {
  liveActivity: 10,
  poll: 8,
  announcement: 6,
  reel: 4,
  video: 3,
  image: 2,
  audio: 2,
  text: 0,
}

/* ── Hali ya Live (kwa tab ya Live) ───────────────────────── */
const LIVE_STATE_WEIGHT = { live: 40, upcoming: 20, replay: 5 }

function scoreOf(item, entity) {
  const rel = RELATIONSHIP_WEIGHT[entity?.type] ?? 0
  const recency = Math.max(0, Math.min(30, 30 - Math.floor((item.ageMinutes ?? 0) / 60)))
  const type = TYPE_WEIGHT[item.kind] ?? 0
  const live = item.live ? (LIVE_STATE_WEIGHT[item.live.state] ?? 0) : 0
  return rel + recency + type + live
}

/* ── Kanuni za Home tab (deterministic, chanzo kimoja cha ukweli) ──
   Mchanganyiko : kila kitu (isipokuwa vikao vya Live — hivyo vina tab yao)
   Reels        : content yenye source 'reel'
   Friends      : content kutoka entity ya aina 'friend'  (marafiki ni wa kwanza)
   Channels     : content kutoka entity ya aina 'channel'
   Live         : vikao vya Live (live sessions)
   ─────────────────────────────────────────────────────────── */
const TAB_RULES = {
  // Kwa ajili yako: mchanganyiko wa posts/reels/friends/hubs; channels zinaingia zikifuatwa tu.
  mchanganyiko: (item, ctx) => item.source !== 'liveSession' && passesChannelGate(item, ctx) && isVisible(item, ctx),
  // Reels: video fupi kutoka vyanzo vilivyoruhusiwa na Home.
  reels: (item, ctx) => item.source === 'reel' && passesChannelGate(item, ctx) && isVisible(item, ctx),
  // Friends: marafiki pekee.
  friends: (item, ctx) => item.source !== 'liveSession' && item.entity?.type === 'friend' && isVisible(item, ctx),
  // Channels: channels zinazofuatwa pekee (channels mpya zinagunduliwa kupitia Gundua).
  channels: (item, ctx) =>
    item.source !== 'liveSession' && item.entity?.type === 'channel' && ctx.followed.has(item.entity.id) && isVisible(item, ctx),
  // Live: live sessions zinazoruhusiwa kwa mtumiaji (public, hata kutoka channels ambazo hazijafuatwa).
  live: (item, ctx) => item.source === 'liveSession' && isVisible(item, ctx),
}

/* Channel ambayo haijafuatwa haionekani kwenye tabs za feed (ugunduzi uko Gundua). Live haitumii kizuizi hiki. */
function passesChannelGate(item, ctx) {
  return item.entity?.type !== 'channel' || ctx.followed.has(item.entity.id)
}

/* Visibility: public = wote · followers = friends/channels zinazofuatwa · private = mimi.
   Thamani nyingine yoyote (k.m. 'restricted') imefichwa (fail-closed).
   Kichujio cha frontend (mock); si usalama wa backend. */
function isVisible(item, ctx) {
  const v = item.visibility ?? 'public'
  if (v === 'public') return true
  if (v === 'private') return !!item.mine
  if (v === 'followers') return item.entity?.type === 'friend' || ctx.followed.has(item.entity?.id)
  return false
}

/* ── Mpangilio kwa Home tab ────────────────────────────────
   Live     : live → upcoming → replay, kisha mpya kwanza.
   Friends/Reels/Channels : mpya kwanza.
   Kwa ajili yako: score iliyopo. Posts zangu hazibandikwi juu. */
const LIVE_ORDER = { live: 0, upcoming: 1, replay: 2 }

function orderFor(tab, items) {
  const byId = (a, b) => String(a.id).localeCompare(String(b.id))
  const byAge = (a, b) => (a.ageMinutes ?? 0) - (b.ageMinutes ?? 0)
  if (tab === 'live') {
    return [...items].sort(
      (a, b) => (LIVE_ORDER[a.live?.state] ?? 9) - (LIVE_ORDER[b.live?.state] ?? 9) || byAge(a, b) || byId(a, b),
    )
  }
  if (tab === 'mchanganyiko') {
    return [...items].sort((a, b) => scoreOf(b, b.entity) - scoreOf(a, a.entity) || byAge(a, b) || byId(a, b))
  }
  return [...items].sort((a, b) => byAge(a, b) || byId(a, b))
}

/* ── Mpangilio ────────────────────────────────────────────── */
function orderBy(items, entities) {
  return items
    .map((item) => ({ ...item, _score: scoreOf(item, item.entity) }))
    .sort(
      (a, b) =>
        // chapisho langu mwenyewe liko juu (mtumiaji anajua alichochapisha)
        Number(b.mine ?? false) - Number(a.mine ?? false) ||
        b._score - a._score ||
        (a.ageMinutes ?? 0) - (b.ageMinutes ?? 0) ||
        String(a.id).localeCompare(String(b.id)),
    )
    .map(({ _score, ...item }) => item)
}

/* ── Service ──────────────────────────────────────────────── */
export const feedService = {
  /* ── Hali ya kikao inayohitajika kwa mkondo wowote ─────────
     Chanzo kimoja: likes · saved · votes · hidden · vocabulary ·
     orodha ya entities. getFeed na getSpaceFeed wanashiriki hii. */
  async loadFeedState(authorIds) {
    const [hidden, likes, saved, votes, currentUser, vocabulary, directory, followedIds] = await Promise.all([
      contentRepository.listHidden(),
      contentRepository.listLikes(),
      contentRepository.listSaved({ details: false }),
      contentRepository.listVotes(),
      identityRepository.getCurrentUser(),
      catalogRepository.getEntityVocabulary(),
      REPOSITORY_MODE === 'supabase' && authorIds
        ? identityRepository.listUsers({ ids: authorIds })
        : identityRepository.listUsers(),
      identityRepository.listFollowed(),
    ])
    // Merge only explicitly saved mock prefs or unsynced live pending prefs;
    // never inject un-saved DEFAULT_PREFS over the baseline feed order.
    const savedLocalPrefs = REPOSITORY_MODE === 'supabase'
      ? (currentUser?.id ? storage.get(`userPrefs:${currentUser.id}:pending`, null) : null)
      : storage.get('userPrefs', null)
    const entities = new Map(directory.map((entity) => [entity.id, entity]))
    if (currentUser) entities.set(currentUser.id, currentUser)
    return {
      hidden,
      savedIds: new Set(saved.map((x) => x.id)),
      likedIds: new Set(likes),
      votes,
      vocabulary,
      entities,
      currentUserId: currentUser?.id,
      prefs: {
        ...(currentUser?.prefs || {}),
        ...(savedLocalPrefs && typeof savedLocalPrefs === 'object' ? savedLocalPrefs : {}),
      },
      followed: new Set(followedIds),
    }
  },

  /* ── Kuunganisha items na identity (ROLE ≠ RELATIONSHIP) ──── */
  enrichFeedItems(items, state) {
    const { savedIds, likedIds, votes, vocabulary, entities } = state
    return items.map((item) => {
      const entity = entities.get(item.userId) ?? null
      return {
        ...item,
        entity,
        mine: item.mine ?? Boolean(state.currentUserId && item.userId === state.currentUserId),
        role: entity ? (vocabulary.roles[entity.type] ?? null) : null,
        relationship: entity?.relationship ?? item.relationship ?? null,
        live: item.live
          ? {
              ...item.live,
              speakerIds: item.live.speakers,
              speakers: (item.live.speakers ?? [])
                .map((id) => entities.get(id))
                .filter(Boolean),
            }
          : item.live,
        saved: savedIds.has(item.id),
        liked: likedIds.has(item.id),
        poll: item.poll ? { ...item.poll, myVote: votes[item.id] || null } : item.poll,
      }
    })
  },

  async loadHomeItems() {
    const [feed, myPosts] = await Promise.all([
      contentRepository.listFeed({ allowCache: false }),
      contentRepository.listMyPosts().then((rows) => rows.filter((p) => (p.status || 'published') === 'published')),
    ])
    // Resolve actual authors on this page, not the first 100 users in the directory.
    const state = await this.loadFeedState([...myPosts, ...feed].map((post) => post.userId))
    // Posts zangu zinafuata sheria za feed (si pinned).
    // Dedupe kwa id: listFeed() inaweza kujumuisha posts zangu pia (Supabase).
    const seenIds = new Set()
    const all = [...myPosts, ...feed]
      .filter((i) => !isRestrictedPost(i))
      .filter((i) => {
        if (!i?.id) return true // items bila id hazifutwi
        if (seenIds.has(i.id)) return false
        seenIds.add(i.id)
        return true
      })
      .filter((i) => !state.hidden.includes(i.id))
    return { joined: this.enrichFeedItems(all, state), followed: state.followed, prefs: state.prefs }
  },

  async getFeed({ tab = 'mchanganyiko', filter = 'all' } = {}) {
    let snapshot
    let offline = false
    if (REPOSITORY_MODE === 'supabase') {
      const { user } = await requireCurrentSession('getFeed')
      const key = `home-feed:${user.id}`
      try {
        if (globalThis.navigator?.onLine === false) throw new NetworkError('Mtandao haupatikani.')
        snapshot = await this.loadHomeItems()
        const current = await requireCurrentSession('getFeed.confirmAccount')
        if (current.user.id !== user.id) throw new AuthError('Akaunti imebadilika. Pakia tena mkondo.')
        await metadata.put({ key, value: snapshot }).catch(() => {})
      } catch (error) {
        if (!(error instanceof NetworkError)) throw error
        snapshot = (await metadata.get(key).catch(() => null))?.value
        if (!snapshot) throw error
        const current = await requireCurrentSession('getFeed.cachedAccount')
        if (current.user.id !== user.id) throw new AuthError('Akaunti imebadilika. Pakia tena mkondo.')
        offline = true
      }
    } else {
      snapshot = await this.loadHomeItems()
    }
    const { joined, followed, prefs = {} } = snapshot
    const rule = TAB_RULES[tab] ?? TAB_RULES.mchanganyiko
    const byTab = joined.filter((item) => item.entity && rule(item, { followed }))
    const preferred = applyFeedPreferences(byTab, prefs, tab, (items) => orderFor(tab, items))
    const selected = filter === 'all' ? preferred : preferred.filter((item) => item.filters.includes(filter))

    return {
      items: selected,
      total: preferred.length,
      shown: selected.length,
      offline,
      tab,
      filter,
    }
  },

  /* ── Mkondo wa NDANI ya Space (activity ya Hub/Jumuiya/Channel) ──
     Njia ILEILE: enrich + filter + mpangilio wa mkondo. Hii ni
     content ya space pekee — haiingilii hesabu za mkondo wa Home (§7). */
  async getSpaceFeed({ spaceId, filter = 'all' } = {}) {
    if (!spaceId) return { items: [], total: 0, shown: 0, filter, spaceId }
    const raw = await contentRepository.listSpacePosts(spaceId)
    const state = await this.loadFeedState(raw.map((post) => post.userId))
    const visible = raw.filter((i) => !state.hidden.includes(i.id))
    const joined = this.enrichFeedItems(visible, state)
    const byFilter = filter === 'all' ? joined : joined.filter((i) => i.filters.includes(filter))
    return {
      items: orderBy(byFilter, state.entities),
      total: joined.length,
      shown: byFilter.length,
      filter,
      spaceId,
    }
  },

  // Vocabulary ya ROLE/ACTION (UI haitumii catalog moja kwa moja).
  async getEntityVocabulary() {
    return catalogRepository.getEntityVocabulary()
  },

  /* ── Vitendo halisi vya mtumiaji (hali ya kikao) ─────────
     Zote zinapita contentRepository — chanzo kimoja, bila backend. */

  async toggleLike(itemId, options = {}) {
    if (options.spaceId) {
      const { spacesRepository } = await import('../data/repositories/index.js')
      if (spacesRepository.assertPrivateInteract) {
        await spacesRepository.assertPrivateInteract(options.spaceId, 'reaction')
      }
    }
    const result = await contentRepository.toggleLike(itemId, options)
    return typeof result === 'boolean' ? { liked: result } : result
  },

  async repost(itemId) {
    return contentRepository.repost(itemId)
  },

  async preparePrivateShare(item = {}) {
    const { channelForPost, channelOf, assertInteract, getSessionActor } = await import('../data/privateChannelRuntime.js')
    const space = channelForPost(item.id) || (item.spaceId ? channelOf(item.spaceId) : null)
    if (!space?.privateConfig) return { private: false }
    assertInteract(space, getSessionActor(), 'share')
    return { private: true, text: null, granted: false }
  },

  async toggleSaved(item, options) {
    const result = await contentRepository.toggleSaved(item, options)
    return typeof result === 'boolean' ? { saved: result } : result
  },

  /** Machapisho yangu (pamoja na vikao vyangu vya Live) — halisi */
  async listMine() {
    const feed = await this.getFeed({ tab: 'mchanganyiko' })
    return feed.items.filter((i) => i.mine)
  },

  /** Nilizopenda — halisi */
  async listLikedItems() {
    const feed = await this.getFeed({ tab: 'mchanganyiko' })
    return feed.items.filter((i) => i.liked)
  },

  async listSaved() {
    return contentRepository.listSaved()
  },

  async listComments(itemId, { myId } = {}) {
    return contentRepository.listComments(itemId, { myId })
  },

  async addComment(itemId, text, options = {}) {
    const safety = evaluateSensitiveContent({ text: text || '', kind: 'text' })
    if (safety.decision === 'BLOCKED' || safety.decision === 'QUARANTINED') {
      const e = new Error('Maoni hayajahifadhiwa. Sera ya usalama ya jukwaa imezuia maandishi haya.')
      e.code = 'content_blocked'
      throw e
    }
    if (options.spaceId) {
      const { spacesRepository } = await import('../data/repositories/index.js')
      if (spacesRepository.assertPrivateInteract) {
        await spacesRepository.assertPrivateInteract(options.spaceId, 'comment')
        if (/@\w/.test(text || '')) await spacesRepository.assertPrivateInteract(options.spaceId, 'mention')
      }
    }
    return contentRepository.addComment(itemId, text, options)
  },

  async hidePost(itemId) {
    return contentRepository.hideItem(itemId)
  },

  async reportPost(itemId, reason, options = {}) {
    if (options.spaceId) {
      const { spacesRepository } = await import('../data/repositories/index.js')
      if (spacesRepository.assertPrivateInteract) {
        await spacesRepository.assertPrivateInteract(options.spaceId, 'report')
      }
    }
    return contentRepository.reportItem(itemId, reason)
  },

  /** Hifadhi post; picha/video lazima zitokane na faili halisi na Storage. */
  async createPost(draft = {}) {
    const safety = evaluateSensitiveContent({ text: `${draft.text || ''} ${draft.title || ''}`, kind: draft.kind || 'text' })
    if (safety.decision === 'BLOCKED' || safety.decision === 'QUARANTINED') {
      const e = new Error('Chapisho halijahifadhiwa. Sera ya usalama ya jukwaa imezuia maandishi haya.')
      e.code = 'content_blocked'
      throw e
    }
    if (draft.spaceId) {
      const { spacesRepository } = await import('../data/repositories/index.js')
      if (spacesRepository.assertPrivatePublish) {
        await spacesRepository.assertPrivatePublish(draft.spaceId, draft)
      }
    }
    const requestedKind = draft.kind ?? 'text'
    const normalizedKind = requestedKind === 'post'
      ? 'text'
      : requestedKind === 'photo'
        ? 'photo'
        : requestedKind
    const file = draft.file || null
    let fileDetails = null

    if (file) {
      const expectedType = normalizedKind === 'image'
        ? 'image'
        : normalizedKind === 'video' || normalizedKind === 'reel'
          ? 'video'
          : null
      fileDetails = validatePostMediaFile(file, expectedType)
      if (REPOSITORY_MODE !== 'supabase') throw new PostMediaConfigurationError()
    } else if (['photo', 'image', 'video', 'reel'].includes(normalizedKind)) {
      throw new ValidationError(
        normalizedKind === 'video' || normalizedKind === 'reel'
          ? 'Chagua faili la video kabla ya kuchapisha.'
          : 'Chagua faili la picha kabla ya kuchapisha.',
      )
    }

    // "photo" ni chaguo la UI la picha-au-video; aina halisi huamuliwa na faili.
    // "post" ni alias ya text ya CreateArea, si aina ya posts table.
    const kind = file
      ? (normalizedKind === 'reel' ? 'reel' : fileDetails.mediaType)
      : normalizedKind === 'photo'
        ? 'image'
        : normalizedKind
    const TONE = ['green', 'blue', 'gold', 'teal', 'plum', 'clay', 'slate']
    const tone = draft.tone || TONE[Math.floor(Math.random() * TONE.length)]

    const payload = { ...draft, kind }
    if (fileDetails) {
      payload.mediaType = fileDetails.mediaType
      payload.mediaMeta = {
        ...(draft.mediaMeta || {}),
        mediaType: fileDetails.mediaType,
        mimeType: fileDetails.mimeType,
        size: fileDetails.size,
        ratio: kind === 'reel' ? '9 / 16' : fileDetails.mediaType === 'video' ? '16 / 9' : '4 / 3',
      }
    }

    if (kind === 'poll') {
      const pollQuestion = String(draft.pollQuestion ?? draft.text ?? '').trim()
      const pollOptions = (Array.isArray(draft.pollOptions) ? draft.pollOptions : draft.options || [])
        .map((label) => String(label || '').trim())
        .filter(Boolean)
      if (!pollQuestion || pollOptions.length < 2 || pollOptions.length > 10 || pollOptions.some((label) => label.length > 200)) {
        throw new ValidationError('Kura inahitaji swali na chaguo 2–10, kila moja lisilozidi herufi 200.')
      }
      payload.pollQuestion = pollQuestion
      payload.pollOptions = pollOptions
      payload.poll = {
        question: pollQuestion,
        options: pollOptions.map((label, i) => ({ id: `o${i + 1}`, label, votes: 0 })),
        total: 0,
      }
      payload.filters = ['polls', 'posts']
    } else if (kind === 'image') {
      payload.filters = ['picha', 'posts']
    } else if (kind === 'video' || kind === 'reel') {
      payload.filters = kind === 'reel' ? ['reels', 'video'] : ['video', 'posts']
      if (kind === 'reel') payload.source = 'reel'
    } else if (kind === 'audio') {
      payload.media = { tone, duration: '0:42', caption: draft.text || 'Sauti yangu' }
      payload.filters = ['audio']
    } else {
      payload.filters = ['posts']
    }

    return contentRepository.addPost(payload)
  },

  /** Hifadhi entity (mtu · biashara · channel · kikundi) — hali ya kikao */
  async saveEntity(entity, on = true) {
    return contentRepository.saveEntity(entity, on)
  },

  async listSavedEntities() {
    return contentRepository.listSavedEntities()
  },

  /** Kujiunga na kikao cha moja kwa moja (hali inabaki) */
  async joinLive(id) {
    return contentRepository.joinLive(id)
  },

  async listJoinedLive() {
    return contentRepository.listJoinedLive()
  },

  async votePoll(itemId, optionId) {
    return contentRepository.votePoll(itemId, optionId)
  },

  /** Anza kikao cha moja kwa moja (kinaonekana kwenye tab ya Live) */
  async startLive(mode) {
    return contentRepository.startLive(mode)
  },

  async endLive(id) {
    return contentRepository.endLive(id)
  },

  async listMyLive() {
    return contentRepository.listMyLive()
  },

  /** Status: maandishi ni ya hiari ikiwa faili halali imechaguliwa. */
  async createStatus(payload = {}) {
    const validated = validateStatusDraft(payload)
    if (REPOSITORY_MODE !== 'supabase') throw new StatusConfigurationError()
    return contentRepository.addStatus({ ...payload, ...validated })
  },

  /** Futa status; ruhusa ya mwisho inatekelezwa na RLS. */
  async deleteStatus(statusId) {
    if (!statusId) return { deleted: false, id: statusId }
    return contentRepository.deleteStatus(statusId)
  },

  /** Kufuata: chanzo kimoja ni identityRepository (§ subscriptions) */
  async toggleFollow(id, on) {
    return identityRepository.toggleFollow(id, on)
  },

  async listFollowed() {
    return identityRepository.listFollowed()
  },

  // Channels zinazopendekezwa (Channels tab) — entity kamili kwa UI.
  async getChannelSuggestions() {
    const list = await identityRepository.listChannelSuggestions()
    return list.map((entity) => ({
      id: entity.id,
      name: entity.name,
      handle: entity.handle,
      type: entity.type,
      verified: entity.verified ?? false,
      followers: entity.followers ?? 0,
      user: entity,
    }))
  },
}
