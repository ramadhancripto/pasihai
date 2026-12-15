// ══════════════════════════════════════════════════════════════
// PASIHAI — REPOSITORY: CONTENT
//
// CONTRACT (haitegemei provider yoyote — si Firebase-specific):
//   getStatuses()            → Promise<StatusItem[]>
//   listFeed()               → Promise<FeedItem[]>
//   listSpacePosts(spaceId)  → Promise<FeedItem[]>  (activity ya Space)
//
// HALI YA KIKAO (vitendo vya mtumiaji — halisi, bila backend):
//   listSaved() / toggleSaved(item) / isSaved(id)
//   listLikes() / toggleLike(id) / isLiked(id)
//   listComments(itemId) / addComment(itemId, text)
//   listMyPosts() / addPost(draft)
//   hideItem(id) / listHidden() / unhideItem(id)
//   reportItem(id, reason) / listReported()
//
// IMPLEMENTATION YA SASA : Mock (mock.js + hali ya kikao kwenye kumbukumbu)
// IMPLEMENTATION ZA BAADAYE: FirebaseContentRepository | LocalContentRepository
//
// KANUNI: vitendo hivi ni vya MTUMIAJI MMOJA (kikao hiki). Hakuna
// analytics, hakuna tracking, na hakuna kubadilisha data ya mtu mwingine
// kimya kimya — kila kitu kinachohifadhiwa ni cha mtumiaji mwenyewe.
// ══════════════════════════════════════════════════════════════

import { posts, reels, liveSessions, postComments, spacePosts, me } from '../mock.js'
import { mapFeed } from '../mappers/feedMapper.js'
import { ValidationError } from '../../utils/errors.js'
import { PostMediaConfigurationError } from '../../utils/postMedia.js'
import { StatusConfigurationError } from '../../utils/statusMedia.js'
import { assertAssociate, assertInteract, assertManage, assertMediaChange, assertPostVisibility, assertPrivateMentions, assertPublish, canRead, channelForPost, channelOf, editPrivatePost, getSessionActor, isInteractionBlocked, pinPrivatePost, rememberPost, rememberPrivateText } from '../privateChannelRuntime.js'
import { mockActivityRepository } from './activityRepository.js'
import { scheduleSupport } from '../../config/privateChannelPolicy.js'

/* ── Hali ya kikao (inapotea ukifunga app — prototype) ─────── */
const session = {
  liked: {},        // { itemId: true }
  votes: {},        // { itemId: optionId } — kura zangu
  live: [],         // vikao vyangu vya moja kwa moja
  savedEntities: {}, // { entityId: { id, kind, name, subtitle } }
  joined: {},        // { liveId: true }
  saved: [],        // [{ id, kind, text, author, at }] — mpya kwanza
  comments: {},     // { itemId: [{ id, author, tone, text, at, mine }] }
  reposted: {},     // { postId: true } — nani ameshirikisha upya
  myPosts: [],      // feed items za mtumiaji (zinaonekana juu ya mkondo)
  publishing: {},   // { spaceId: 'all' | 'approval' | 'admins' } — hali ya mchakato
  globalMedia: {},  // { spaceId: true } — idhini ya mmiliki kwa media ya umma
  mediaRequests: [], // [{ spaceId, at, state }] — maombi ya kusambaza media
  hidden: [],       // ids zilizofichwa kutoka mkondo
  reported: [],     // [{ id, reason, at }]
  identityModes: {}, // { spaceId: 'personal' | 'channel' | 'hidden' } — chaguo la mtumiaji
}

const nowLabel = 'sasa hivi'

/* ── KUMBUKUMBU: hifadhi ya vitendo vya mtumiaji ──────────────
   `session` ni ya kikao (inapotea ukifunga app). Ili mapendo na
   kuhifadhiwa ("like" · "save" · "repost") vibaki kama KUMBUKUMBU
   ya mtumiaji, tunayasajili kwenye localStorage (frontend tu —
   hakuna backend, hakuna tracking, ni kwa kifaa hiki pekee).
   Supabase live mode inatumia repository yake (hifadhi ya server);
   hii hapa ni kwa mock/local mode.                                      */
const ENGAGEMENT_KEY = 'pasihai:engagement:v1'

function persistEngagement() {
  try {
    globalThis.localStorage?.setItem(
      ENGAGEMENT_KEY,
      JSON.stringify({
        liked: session.liked,
        saved: session.saved,
        reposted: session.reposted,
      }),
    )
  } catch {
    /* hali ya kifaa (private mode / quota) — session inaendelea kawaida */
  }
}

function loadEngagement() {
  try {
    const raw = globalThis.localStorage?.getItem(ENGAGEMENT_KEY)
    if (!raw) return
    const data = JSON.parse(raw)
    if (data && typeof data === 'object') {
      if (data.liked && typeof data.liked === 'object') session.liked = data.liked
      if (Array.isArray(data.saved)) session.saved = data.saved
      if (data.reposted && typeof data.reposted === 'object') session.reposted = data.reposted
    }
  } catch {
    /* JSON haujulikani — anza na session safi */
  }
}
loadEngagement()

function seedComments() {
  for (const [itemId, list] of Object.entries(postComments)) {
    session.comments[itemId] = list.map((c) => ({ ...c, mine: false }))
  }
}
seedComments()

function snapshotOf(item) {
  return {
    id: item.id,
    kind: item.kind ?? 'text',
    text: (item.text ?? item.live?.title ?? '').slice(0, 120),
    author: item.entity?.name ?? item.author ?? 'PASIHAI',
    authorId: item.entity?.id ?? item.userId ?? null,
    at: nowLabel,
  }
}

export const mockContentRepository = {
  async getStatuses() {
    // Status si mock: UI ibaki empty mpaka source ya Supabase iwe live.
    return []
  },

  async addStatus() {
    // Linda pia matumizi ya moja kwa moja ya repository dhidi ya mafanikio ya demo.
    throw new StatusConfigurationError()
  },

  async deleteStatus(statusId) {
    return { deleted: false, id: statusId, persistence: 'mock' }
  },

  async listFeed() {
    const base = mapFeed({ posts, reels, liveSessions })
    return [...session.live, ...base]
  },

  /* ── Content ya NDANI ya Space (activity) ──────────────────
     Njia ILEILE ya mapper ili vitendo (maoni · reactions · hifadhi)
     vifanye kazi bila tofauti. Content hii haiingilii hesabu za
     mkondo wa Home — inapatikana kwa spaceId pekee. */
  async listSpacePosts(spaceId, userId) {
    if (!spaceId) return []
    const space = channelOf(spaceId)
    const actorId = userId || getSessionActor()
    if (space?.privateConfig) {
      try {
        if (!canRead(space, actorId)) return []
      } catch {
        return []
      }
    }
    const inside = spacePosts.filter((p) => p.spaceId === spaceId)
    const byAuthor = posts.filter((p) => p.userId === spaceId)
    return [...session.myPosts.filter((p) => p.spaceId === spaceId), ...mapFeed({ posts: [...inside, ...byAuthor] })]
  },

  /* Hatua 2 (workspace): futa chapisho la space — session hii pekee.
     Haki hufanywa na spacesService (manage:posts) kabla ya kuitwa hapa. */
  removeSpacePost(spaceId, postId, userId) {
    const space = channelOf(spaceId)
    if (space?.privateConfig) {
      const actorId = userId || getSessionActor()
      const known = [...(space.privatePosts || []), ...(space._rememberedPosts || [])]
      const post = known.find((p) => p.id === postId)
      assertManage(space, actorId, 'delete', { isAuthor: post?.authorId === actorId })
      space._rememberedPosts = (space._rememberedPosts || []).filter((p) => p.id !== postId)
      space.privatePosts = (space.privatePosts || []).filter((p) => p.id !== postId)
    }
    const idx = spacePosts.findIndex((p) => p.spaceId === spaceId && p.id === postId)
    const mine = session.myPosts.findIndex((p) => p.spaceId === spaceId && p.id === postId)
    if (mine >= 0) session.myPosts.splice(mine, 1)
    if (idx < 0) return { deleted: mine >= 0, id: postId }
    spacePosts.splice(idx, 1)
    return { deleted: true, id: postId }
  },

  /* Hatua 4: mafunzo halisi (warsha/replays — kategoria Mafunzo/Elimu) */
  listLearning() {
    return liveSessions.filter((s) => s.category === 'Mafunzo' || s.category === 'Elimu')
  },

  /* ── Machapisho yangu (yanaonekana juu ya mkondo) ────────── */

  async listMyPosts() {
    return session.myPosts.map((p) => ({ ...p }))
  },

  async addPost(draft = {}) {
    const space = draft.spaceId ? channelOf(draft.spaceId) : null
    let decision = null
    if (space?.privateConfig) {
      const actorId = getSessionActor()
      if (draft.userId && actorId && draft.userId !== actorId) {
        const e = new Error('Kitambulisho si cha kikao hiki.')
        e.code = 'actor_mismatch'
        throw e
      }
      decision = assertPublish(space, actorId, draft)
      assertPrivateMentions(space, actorId, `${draft.text || ''} ${draft.title || ''}`, draft.mentionedUserIds)
    }
    if (draft.file || draft.mediaUrl) throw new PostMediaConfigurationError()
    if (['photo', 'image', 'video', 'reel'].includes(draft.kind)) {
      throw new ValidationError('Chagua faili halisi la picha/video na tumia Supabase Storage kabla ya kuhifadhi post.')
    }
    const item = {
      id: `my-${session.myPosts.length + 1}`,
      kind: draft.kind ?? 'text',
      userId: getSessionActor() || me.id,
      authorId: getSessionActor() || me.id,
      relationship: 'Wewe',
      ageMinutes: 0,
      text: draft.text ?? '',
      label: draft.label,
      poll: draft.poll,
      media: draft.media,
      live: draft.live,
      source: draft.source ?? 'post',
      filters: draft.filters ?? ['posts'],
      stats: { reactions: 0, comments: 0, shares: 0 },
      mine: true,
      /* Hatua 5: utambulisho wa kuchapisha (Personal/Channel/Hidden) */
      spaceId: draft.spaceId || null,
      identityMode: draft.identityMode || null,
      /* Hali ya kuchapisha: 'published' | 'pending' (kukaguliwa) | 'rejected' */
      /* Hali za workspace (C2): draft/scheduled zinaruhusiwa pia — status pekee, hakuna timer ya kivinjari */
      status: ['published', 'pending', 'rejected', 'draft', 'scheduled'].includes(draft.status) ? draft.status : 'published',
      scheduledFor: draft.scheduledFor || '',
      visibility: space?.privateConfig ? 'private' : (draft.visibility || 'public'),
    }
      if (space?.privateConfig) {
        if (draft.scheduledFor) {
          const e = new Error('Hakuna worker. Chapisho lililoratibiwa halichapishwi.')
          e.code = decision?.code === 'schedule_disabled' ? 'schedule_disabled' : 'schedule_unsupported'
          e.worker = false
          throw e
        }
        if (decision?.needsApproval) item.status = 'pending'
        rememberPost(space, item)
      }
    session.myPosts = [item, ...session.myPosts]
    return item
  },

  /* ── Hatua 5: utambulisho wa kuchapisha kwa channel ──────── */
  getIdentityMode(spaceId) {
    return session.identityModes[spaceId] || 'personal'
  },
  /* ── Uchapishaji wa wanachama (Hati ya Mipangilio ya Jumuiya) ── */
  getPublishing(spaceId) {
    return session.publishing[spaceId] || 'all'
  },
  setPublishing(spaceId, mode) {
    if (!['all', 'approval', 'admins'].includes(mode)) return { changed: false }
    session.publishing[spaceId] = mode
    return { changed: true, mode }
  },
  setPostStatus(spaceId, postId, status) {
    if (!['published', 'pending', 'rejected', 'draft', 'archived'].includes(status)) return { changed: false }
    const space = channelOf(spaceId)
    if (space?.privateConfig) {
      try {
        const actorId = getSessionActor()
        const known = [...(space.privatePosts || []), ...(space._rememberedPosts || [])]
        const post = known.find((p) => p.id === postId)
        if (status === 'published') assertPublish(space, actorId, { kind: post?.kind || 'text' })
        else assertManage(space, actorId, 'edit', { isAuthor: post?.authorId === actorId })
      } catch (err) {
        return { changed: false, reason: err.code || 'denied', worker: false }
      }
    }
    const mine = session.myPosts.find((p) => p.id === postId && p.spaceId === spaceId)
    if (mine) {
      mine.status = status
      return { changed: true, status }
    }
    const seeded = spacePosts.find((p) => p.spaceId === spaceId && p.id === postId)
    if (seeded) {
      seeded.status = status
      return { changed: true, status }
    }
    return { changed: false }
  },

  /* Ratiba: rekodi scheduledFor + hali (C2) — hakuna timer ya kivinjari */
  setPostSchedule(spaceId, postId, when) {
    if (!when) return { changed: false, worker: false }
    const space = channelOf(spaceId)
    const rec =
      session.myPosts.find((p) => p.id === postId && p.spaceId === spaceId) ||
      spacePosts.find((p) => p.spaceId === spaceId && p.id === postId) ||
      null
    if (!rec) return { changed: false, worker: false }
    if (space?.privateConfig) {
      try {
        assertPublish(space, getSessionActor(), { kind: rec.kind || 'text', scheduledFor: when })
      } catch (err) {
        return { changed: false, reason: err.code || 'denied', worker: false, automatic: false }
      }
      const support = scheduleSupport(space.privateConfig)
      return {
        changed: false,
        reason: support.ok ? 'schedule_unsupported' : support.code,
        worker: false,
        automatic: false,
      }
    }
    rec.status = 'scheduled'
    rec.scheduledFor = when
    rec.scheduleWorker = false
    return { changed: true, scheduledFor: when, worker: false, automatic: false }
  },

  /* Nakili chapisho → rasimu mpya (C2 Content Manager) */
  duplicatePost(spaceId, postId) {
    const space = channelOf(spaceId)
    const src =
      session.myPosts.find((p) => p.id === postId && p.spaceId === spaceId) ||
      spacePosts.find((p) => p.spaceId === spaceId && p.id === postId) ||
      null
    if (!src) return { changed: false, reason: 'not-found' }
    if (space?.privateConfig) {
      try {
        assertPublish(space, getSessionActor(), { kind: src.kind || 'text' })
      } catch (err) {
        return { changed: false, reason: err.code || 'denied' }
      }
    }
    const copy = {
      ...src,
      id: `my-${session.myPosts.length + 1}`,
      userId: getSessionActor() || me.id,
      authorId: getSessionActor() || me.id,
      ageMinutes: 0,
      status: 'draft',
      scheduledFor: '',
      stats: { reactions: 0, comments: 0, shares: 0 },
      mine: true,
    }
    session.myPosts = [copy, ...session.myPosts]
    return { changed: true, item: copy }
  },

  /* ── Media ya umma (idhini ya mmiliki — hakuna otomatiki) ── */
  getGlobalMedia(spaceId) {
    return session.globalMedia[spaceId] === true
  },
  setGlobalMedia(spaceId, on) {
    session.globalMedia[spaceId] = on === true
    return { changed: true, on: on === true }
  },
  requestMediaDistribution(spaceId) {
    const existing = session.mediaRequests.find((r) => r.spaceId === spaceId && r.state === 'pending')
    if (existing) return { requested: true, already: true }
    session.mediaRequests.unshift({ spaceId, at: 'sasa', state: 'pending' })
    return { requested: true, already: false }
  },
  getMediaRequest(spaceId) {
    return session.mediaRequests.find((r) => r.spaceId === spaceId) || null
  },

  setIdentityMode(spaceId, mode) {
    if (!['personal', 'channel', 'hidden'].includes(mode)) return { changed: false }
    session.identityModes[spaceId] = mode
    return { changed: true, mode }
  },

  /* ── Kuhifadhi (Saved) ───────────────────────────────────── */

  async listSaved() {
    return session.saved.map((s) => ({ ...s }))
  },

  async isSaved(id) {
    return session.saved.some((s) => s.id === id)
  },

  async toggleSaved(item, options = {}) {
    const itemId = typeof item === 'string' ? item : item?.id
    if (!itemId) throw new Error('Chapisho halijachaguliwa.')
    const exists = session.saved.some((savedItem) => savedItem.id === itemId)
    const desired = typeof options === 'boolean' ? options : options?.desired
    const nextSaved = typeof desired === 'boolean' ? desired : !exists
    if (nextSaved === exists) return { id: itemId, saved: exists }
    if (nextSaved) {
      const snapshot = typeof item === 'string' ? { id: itemId } : snapshotOf(item)
      session.saved = [snapshot, ...session.saved]
    } else {
      session.saved = session.saved.filter((savedItem) => savedItem.id !== itemId)
    }
    persistEngagement()
    return { id: itemId, saved: nextSaved }
  },

  /* ── Kupenda (Like) ──────────────────────────────────────── */

  async listLikes() {
    return Object.keys(session.liked).filter((k) => session.liked[k])
  },

  async isLiked(id) {
    return !!session.liked[id]
  },

  async toggleLike(id) {
    const likedSpace = channelForPost(id)
    if (likedSpace) {
      if (isInteractionBlocked(likedSpace, getSessionActor())) {
        const e = new Error('Umezuiwa kwenye channel hii.')
        e.code = 'blocked'
        throw e
      }
      assertInteract(likedSpace, getSessionActor(), 'reaction')
    }
    session.liked[id] = !session.liked[id]
    persistEngagement()
    return { id, liked: !!session.liked[id] }
  },

  /* ── Kushirikisha upya (repost) ─────────────────────────────
     Repost ni KITENDO tofauti na "tuma kiungo". Hapa:
       · chapisho jipya linaundwa likirejea asilia
       · `media_meta.repost_of` ndiyo kiungo (kama Supabase repo)
     Mock hii ni ya kikao cha mtumiaji mmoja — hakuna data ya wengine
     inayobadilishwa.                                                 */
  async repost(postId) {
    const shared = channelForPost(postId)
    if (shared) {
      if (isInteractionBlocked(shared, getSessionActor())) {
        const e = new Error('Umezuiwa kwenye channel hii.')
        e.code = 'blocked'
        throw e
      }
      assertInteract(shared, getSessionActor(), 'share')
    }
    if (!postId) throw new ValidationError('Chapisho halijulikani.')
    if (session.reposted[postId]) {
      // Bonyeza mara ya pili = ondoa
      delete session.reposted[postId]
      persistEngagement()
      return { id: postId, reposted: false }
    }
    session.reposted[postId] = true
    persistEngagement()
    if (shared?.privateConfig) {
      return { id: postId, reposted: true, visibility: 'private', granted: false, copied: false }
    }
    return { id: postId, reposted: true }
  },

  async isReposted(postId) {
    return Boolean(session.reposted[postId])
  },

  /* ── Maoni (Comments) ────────────────────────────────────── */

  async listComments(itemId) {
    const space = channelForPost(itemId)
    if (space?.privateConfig) {
      try {
        if (!canRead(space, getSessionActor())) return []
      } catch {
        return []
      }
    }
    return (session.comments[itemId] ?? []).map((c) => ({ ...c }))
  },

  async addComment(itemId, text, author = me) {
    const commented = channelForPost(itemId)
    const parentId = author?.parentId || null
    const mentionedIds = commented
      ? assertPrivateMentions(commented, getSessionActor(), text, author?.mentionedUserIds)
      : []
    if (commented) {
      if (isInteractionBlocked(commented, getSessionActor())) {
        const e = new Error('Umezuiwa kwenye channel hii.')
        e.code = 'blocked'
        throw e
      }
      assertInteract(commented, getSessionActor(), 'comment')
    }
    /* Wito mmoja hupita `options` ({ myId }) kama author — options haina
       `name`, hivyo maoni mapya yalitoka bila jina. Tumia author kamili
       ikiwa na `name`, vinginevyo kurudi kwa `me` (mtumiaji wa sasa). */
    const who = author && author.name ? author : me
    const c = {
      id: `c-${Date.now()}-${(session.comments[itemId]?.length ?? 0) + 1}`,
      authorId: who.id,
      author: who.name,
      tone: who.avatarTone ?? 'green',
      text,
      at: nowLabel,
      mine: true,
      parentId,
      mentionedUserIds: mentionedIds,
    }
    session.comments[itemId] = [...(session.comments[itemId] ?? []), c]
    if (commented?.privateConfig) rememberPrivateText(text)
    if (commented?.privateConfig && mentionedIds.length) {
      mockActivityRepository.pushNotification({
        id: `notice-${c.id}`,
        spaceId: commented.id,
        postId: itemId,
        title: 'Taarifa ya channel binafsi',
        text: 'Una taarifa. Maudhui hayajaonyeshwa hapa.',
        unread: true,
      })
    }
    return c
  },

  /* ── Hifadhi ya entities (mtu · biashara · channel · kikundi) ──
     Hifadhi ≠ Cached: hii ni uamuzi wa mtumiaji kuweka kando.            */

  async saveEntity(entity, on = true) {
    if (!entity?.id) return { id: null, saved: false }
    session.savedEntities[entity.id] = on
      ? { id: entity.id, kind: entity.kind || entity.type || 'entity', name: entity.name || entity.title || 'Bila jina', subtitle: entity.subtitle || entity.handle || '' }
      : null
    if (!on) delete session.savedEntities[entity.id]
    return { id: entity.id, saved: !!on }
  },

  async listSavedEntities() {
    return Object.values(session.savedEntities).filter(Boolean)
  },

  /* ── Kujiunga na kikao cha moja kwa moja (hali) ───────────── */

  async joinLive(id) {
    session.joined[id] = true
    if (id) {
      session.live = session.live.map((l) =>
        l.id === id ? { ...l, live: { ...l.live, viewers: (l.live?.viewers || 0) + 1 } } : l,
      )
    }
    return { id, joined: true }
  },

  async listJoinedLive() {
    return Object.keys(session.joined)
  },

  /* ── Kura za poll ────────────────────────────────────────── */

  async listVotes() {
    return { ...session.votes }
  },

  async votePoll(itemId, optionId) {
    const previous = session.votes[itemId] || null
    session.votes[itemId] = optionId
    /* The poll card adjusts counts from the stored poll, so the mock must
       move the count too — otherwise a vote reverts visibly after refresh. */
    const source = [...posts, ...reels].find((p) => p.id === itemId)
    const poll = source?.poll
    if (poll?.options) {
      if (previous && previous !== optionId) {
        const prev = poll.options.find((o) => o.id === previous)
        if (prev) prev.votes = Math.max(0, (Number(prev.votes) || 0) - 1)
      }
      if (previous !== optionId) {
        const next = poll.options.find((o) => o.id === optionId)
        if (next) next.votes = (Number(next.votes) || 0) + 1
        poll.total = Math.max(0, (Number(poll.total) || 0) + (previous ? 0 : 1))
      }
    }
    return { itemId, optionId }
  },

  /* ── Vikao vyangu vya Live (halisi: vinaanza na kukamilika) ── */

  async startLive(mode = 'Video') {
    const item = {
      id: `my-live-${session.live.length + 1}`,
      kind: 'liveActivity',
      userId: me.id,
      relationship: 'Wewe',
      ageMinutes: 0,
      text: mode === 'Sauti' ? 'Kikao changu cha sauti' : 'Kikao changu cha moja kwa moja',
      live: { state: 'live', mode, title: mode === 'Sauti' ? 'Kikao changu cha sauti' : 'Kikao changu cha moja kwa moja', host: me.name, viewers: 0, when: 'sasa hivi' },
      source: 'liveSession',
      filters: ['live'],
      stats: { reactions: 0, comments: 0, shares: 0 },
      mine: true,
      liveRunning: true,
    }
    session.live = [item, ...session.live]
    return item
  },

  async listMyLive() {
    return session.live.map((l) => ({ ...l }))
  },

  async endLive(id) {
    session.live = session.live.map((l) => (l.id === id ? { ...l, liveRunning: false, live: { ...l.live, state: 'replay' } } : l))
    return { id, ended: true }
  },

  /* ── Kuficha · Kuripoti ──────────────────────────────────── */

  editPost(spaceId, postId, patch = {}) {
    const space = channelOf(spaceId)
    if (!space?.privateConfig) return { changed: false, reason: 'not-private' }
    if (patch.authorId || patch.author_id) return { changed: false, reason: 'actor_mismatch' }
    try {
      const gate = editPrivatePost(space, undefined, postId, patch)
      const rec = session.myPosts.find((p) => p.id === postId && p.spaceId === spaceId)
      if (!rec && !gate.post) return { changed: false, reason: 'not-found' }
      const authorId = rec?.authorId || gate.post?.authorId || null
      if (rec) {
        if (typeof patch.text === 'string') rec.text = patch.text
        if (patch.kind) rec.kind = patch.kind
        rec.visibility = 'private'
      }
      if (gate.post && patch.kind) gate.post.kind = patch.kind
      return { changed: true, id: postId, authorId }
    } catch (err) {
      return { changed: false, reason: err.code || 'denied' }
    }
  },

  setPostPin(spaceId, postId, pinned = true) {
    const space = channelOf(spaceId)
    if (!space?.privateConfig) return { changed: false, reason: 'not-private' }
    try {
      const gate = pinPrivatePost(space, undefined, postId, pinned === true)
      const rec = session.myPosts.find((p) => p.id === postId && p.spaceId === spaceId)
      if (rec) rec.pinned = pinned === true
      if (gate.post) gate.post.pinned = pinned === true
      return { changed: true, pinned: pinned === true }
    } catch (err) {
      return { changed: false, reason: err.code || 'denied' }
    }
  },

  setPostVisibility(spaceId, postId, visibility) {
    const space = channelOf(spaceId)
    if (!space?.privateConfig) return { changed: false, reason: 'not-private' }
    try {
      assertPostVisibility(space, undefined, visibility)
      const rec = session.myPosts.find((p) => p.id === postId && p.spaceId === spaceId)
      if (!rec) return { changed: false, reason: 'not-found' }
      rec.visibility = 'private'
      return { changed: true, visibility: 'private' }
    } catch (err) {
      return { changed: false, reason: err.code || 'denied' }
    }
  },

  attachPostMedia(spaceId, postId, draft = {}) {
    const space = channelOf(spaceId)
    if (!space?.privateConfig) return { changed: false, reason: 'not-private' }
    try {
      assertMediaChange(space, undefined, postId, { kind: draft.kind || 'image' })
    } catch (err) {
      return { changed: false, reason: err.code || 'denied' }
    }
    const e = new Error('Chagua faili halisi na tumia Storage. Hakuna upload iliyokamilika.')
    e.code = 'media_unavailable'
    throw e
  },

  removePostMedia(spaceId, postId) {
    const space = channelOf(spaceId)
    if (!space?.privateConfig) return { changed: false, reason: 'not-private' }
    try {
      assertMediaChange(space, undefined, postId, { removing: true })
      const rec = session.myPosts.find((p) => p.id === postId && p.spaceId === spaceId)
      if (rec) {
        rec.media = null
        rec.mediaUrl = null
      }
      return { changed: true, media: null }
    } catch (err) {
      return { changed: false, reason: err.code || 'denied' }
    }
  },

  associatePost(spaceId, postId, targetSpaceId) {
    const space = channelOf(spaceId)
    if (!space?.privateConfig) return { changed: false, reason: 'not-private' }
    try {
      assertAssociate(space, undefined, targetSpaceId)
      return { changed: false, reason: 'same-channel', spaceId }
    } catch (err) {
      return { changed: false, reason: err.code || 'denied' }
    }
  },

  publishScheduledPost(spaceId, postId) {
    const space = channelOf(spaceId)
    if (!space?.privateConfig) return { changed: false, reason: 'not-private', worker: false, automatic: false }
    try {
      assertPublish(space, getSessionActor(), { kind: 'text' })
    } catch (err) {
      return { changed: false, reason: err.code || 'denied', worker: false, automatic: false }
    }
    return { changed: false, reason: 'schedule_unsupported', worker: false, automatic: false }
  },

  async listHidden() {
    return [...session.hidden]
  },

  async hideItem(id) {
    if (!session.hidden.includes(id)) session.hidden = [...session.hidden, id]
    return { id, hidden: true }
  },

  async unhideItem(id) {
    session.hidden = session.hidden.filter((x) => x !== id)
    return { id, hidden: false }
  },

  async listReported() {
    return session.reported.map((r) => ({ ...r }))
  },

  async reportItem(id, reason) {
    const reported = channelForPost(id)
    if (reported) {
      assertInteract(reported, getSessionActor(), 'report')
    }
    if (!session.reported.some((r) => r.id === id)) {
      session.reported = [...session.reported, { id, reason, at: nowLabel }]
    }
    return { id, reported: true }
  },
}
