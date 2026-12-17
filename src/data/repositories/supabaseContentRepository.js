// ══════════════════════════════════════════════════════════════
// PASIHAI — SUPABASE CONTENT REPOSITORY
//
// Implementation ya contentRepository inayotumia Supabase.
// Inalingana na contract ya mockContentRepository.
//
// MUHIMU:
//   - Inatumia anon key PEKEE (RLS ndio ulinzi wa kweli)
//   - Visibility inatekelezwa na RLS (can_see_post function)
//   - Frontend HAIPASWI kuamua ruhusa — RLS inafanya hivyo
//   - Katika LIVE MODE: throw errors (usifiche)
//   - Katika MOCK MODE: rudisha [] (kwa sababu hakuna data)
//
// ERROR HANDLING:
//   - Network errors: retryable, UI itaonyesha "jaribu tena"
//   - Auth errors: non-retryable, UI itaonyesha "login kwanza"
//   - RLS errors: non-retryable, UI itaonyesha "huna ruhusa"
//   - Schema errors: non-retryable, UI itaonyesha "database error"
// ══════════════════════════════════════════════════════════════

import { supabase, isSupabaseLive, getCurrentSession, requireCurrentSession } from '../../lib/supabaseClient.js'
import {
  cloudinaryConfig,
  cloudinaryMediaMeta,
  isOwnCloudinaryUrl,
  uploadMediaToCloudinary,
} from '../../utils/cloudinary.js'
import { mapSupabaseFeed } from '../mappers/supabaseFeedMapper.js'
import { mapSupabaseStatus } from '../mappers/statusMapper.js'
import {
  AuthError,
  ConflictError,
  NetworkError,
  PASIHAIError,
  RLSError,
  SchemaError,
  ValidationError,
  parseSupabaseError,
} from '../../utils/errors.js'
import {
  getPostMediaExtension,
  MAX_POST_MEDIA_BYTES,
  normalizeMimeType,
  POST_MEDIA_BUCKET,
  POST_MEDIA_SIGNED_URL_TTL,
  PostMediaConfigurationError,
  validatePostMediaFile,
} from '../../utils/postMedia.js'
import { STATUS_MAX_MEDIA_BYTES, validateStatusDraft } from '../../utils/statusMedia.js'
import { metadata } from '../../utils/localDatabase.js'
import { offlineActions } from '../../utils/offlineActions.js'
import { contentCache } from '../../utils/contentCache.js'

const STATUS_MEDIA_BUCKET = 'pasihai-status-media'
const STATUS_SIGNED_URL_TTL = 24 * 60 * 60
const STATUS_TONES = new Set(['green', 'blue', 'gold', 'plum'])
const STATUS_SELECT = 'id, user_id, media_url, media_path, media_type, text, tone, created_at, expires_at, author:profiles!statuses_user_id_fkey(user_id, username, display_name, entity_type, avatar_tone, verified)'

function liveUnavailable(operation, detail) {
  const error = new Error(detail)
  error.code = 'LIVE_NOT_IMPLEMENTED'
  error.operation = operation
  return error
}

/* RPC ya channel iliyokataliwa: code ya server inabaki bayana badala ya
   kufichwa kama "empty list" au kupewa LIVE_NOT_IMPLEMENTED isiyo sahihi. */
function rpcFailure(operation, data, fallback) {
  const code = data?.code || 'server_response'
  if (code === 'unauthenticated') return new AuthError(`${fallback} Ingia kwanza.`)
  if (code === 'not_member' || code === 'permission_denied') {
    return new RLSError(`${fallback} Huna ruhusa (${code}).`, { operation })
  }
  const error = new Error(`${fallback} (${code}).`)
  error.code = code
  error.operation = operation
  return error
}

function statusStorageError(error, context) {
  if (error instanceof PASIHAIError) return error
  const message = typeof error?.message === 'string' ? error.message : String(error || '')
  const upload = context === 'addStatus.upload'
  if (error?.status === 404 || error?.statusCode === '404' || /bucket.{0,40}(not found|does not exist)/i.test(message)) {
    return new SchemaError(
      `Bucket binafsi ya Status pasihai-status-media haipo. Inahitajika migration 017_status_media_storage_rls.sql na sera za Storage.${upload ? ' Upload imeshindikana; hakuna Status iliyohifadhiwa.' : ' Media ya Status haikuweza kusomwa.'}`,
      { context, originalError: error },
    )
  }
  if (/row-level security|permission denied|not authorized|unauthorized/i.test(message)) {
    return new RLSError(
      `Supabase Storage imekataa Status media (${context}). Hakikisha sera za migration 017 zimewekwa kwenye bucket pasihai-status-media.${upload ? ' Hakuna Status iliyohifadhiwa.' : ' Media ya Status haikuweza kusomwa.'}`,
      { context, originalError: error },
    )
  }
  return parseSupabaseError(error, context)
}

function postStorageError(error, context) {
  if (error instanceof PASIHAIError) return error
  const message = typeof error?.message === 'string' ? error.message : String(error || '')
  if (error?.status === 404 || error?.statusCode === '404' || /bucket.{0,40}(not found|does not exist)/i.test(message)) {
    return new SchemaError(
      `Bucket ya post media “${POST_MEDIA_BUCKET}” haipo. Tumia supabase/migrations/018_post_media_storage_rls.sql kwenye Supabase.`,
      { context, originalError: error },
    )
  }
  if (/row-level security|permission denied|not authorized|unauthorized/i.test(message)) {
    return new RLSError(
      `Supabase Storage imekataa media (${context}). Hakikisha migration 018 na sera za bucket ${POST_MEDIA_BUCKET} zimetumika.`,
      { context, originalError: error },
    )
  }
  return handleError(error, context)
}

function makePostMediaPath(userId, file) {
  const extension = getPostMediaExtension(file)
  if (!extension) throw new ValidationError('Aina ya faili haikubaliki kwa post media.')
  const randomId = globalThis.crypto?.randomUUID?.()
    || `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`
  return `${userId}/${randomId}.${extension}`
}

async function signPostMediaRow(row, context) {
  if (!row?.media_path) return row
  const storage = supabase?.storage
  if (!storage) throw new NetworkError('Supabase Storage client haijasanidiwa.')
  const { data, error } = await storage
    .from(POST_MEDIA_BUCKET)
    .createSignedUrl(row.media_path, POST_MEDIA_SIGNED_URL_TTL)
  if (error) throw postStorageError(error, context)
  if (!data?.signedUrl) {
    throw new NetworkError(`Supabase haikurudisha signed URL ya post media (${context}).`)
  }
  return { ...row, media_url: data.signedUrl }
}

async function signPostMediaRows(rows, context) {
  return Promise.all((rows || []).map((row) => signPostMediaRow(row, context)))
}

function makeStatusMediaName(file) {
  const extensionByType = {
    'image/jpeg': 'jpg',
    'image/png': 'png',
    'image/webp': 'webp',
    'image/gif': 'gif',
    'video/mp4': 'mp4',
    'video/webm': 'webm',
    'video/quicktime': 'mov',
  }
  const extension = extensionByType[normalizeMimeType(file?.type)]
  if (!extension) throw new ValidationError('Aina ya faili haikubaliki kwa status media.')
  const randomId = globalThis.crypto?.randomUUID?.()
    || `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`
  return `${randomId}.${extension}`
}

function statusUrlTtl(expiresAt) {
  const remaining = Math.floor((Date.parse(expiresAt) - Date.now()) / 1000)
  return Math.max(1, Math.min(STATUS_SIGNED_URL_TTL, remaining))
}

async function requireStatusUser(context) {
  const { data, error } = await supabase.auth.getUser()
  if (error) throw parseSupabaseError(error, context)
  if (!data?.user) throw new AuthError('Ingia ili kuendelea na status.')
  return data.user
}

function throwStatusError(error, context) {
  if (error instanceof PASIHAIError) throw error
  // Not-null violation: table exists but column constraint fails
  if (context === 'addStatus' && error?.code === '23502') {
    throw new SchemaError(
      'Status haijahifadhiwa: schema bado inahitaji migration 017_status_media_storage_rls.sql (media_url/media_type ziwe nullable kwa text-only Status); migration 015_live_statuses_reports.sql ndiyo hutengeneza statuses na RLS.',
      { context, originalError: error },
    )
  }
  // parseSupabaseError now handles 409/404/406 → SchemaError correctly
  throw handleError(error, context)
}

/* ── Error Helper ───────────────────────────────────────────── */
function handleError(error, context) {
  const parsed = parseSupabaseError(error, context)
  console.error(`[ContentRepo:${context}]`, parsed.message)
  return parsed
}

const COMMENT_SELECT = `id, text, author_id, parent_id, mentioned_user_ids, idempotency_key, created_at,
  author:profiles!author_id(user_id, username, display_name, avatar_tone)`

/* ── Comment normalisation ──────────────────────────────────
   Inalingana na shape za maoni kutoka kwenye Supabase (author ni object
   {id, name, handle, avatarTone}) na legacy mock data (author ni string).
   Husa kuzuia TypeError: c.author.split is not a function.                */
function normaliseComment(c, myId) {
  const authorObj = c.author || {}
  const authorName = typeof c.author === 'string'
    ? c.author
    : (authorObj.name || authorObj.display_name || authorObj.username || '')
  const tone = typeof c.author === 'string'
    ? 'green'
    : (authorObj.avatarTone || authorObj.avatar_tone || 'green')
  return {
    id: c.id,
    text: c.text,
    userId: c.userId || c.author_id || authorObj.id,
    parentId: c.parentId ?? c.parent_id ?? null,
    ...(myId && c.author_id === myId && c.idempotency_key ? { clientKey: c.idempotency_key } : {}),
    mentionedUserIds: c.mentionedUserIds || c.mentioned_user_ids || [],
    createdAt: c.createdAt || c.created_at || null,
    author: authorName,
    tone,
    at: relativeTimeAgo(c.createdAt || c.created_at),
    mine: myId ? String(c.userId || c.author_id || authorObj.id || '') === String(myId) : false,
  }
}

function relativeTimeAgo(iso) {
  if (!iso) return ''
  try {
    const d = new Date(iso)
    if (Number.isNaN(d.getTime())) return ''
    const now = new Date()
    const minutes = Math.floor((now - d) / 60000)
    if (minutes < 1) return 'sasa'
    if (minutes < 60) return `${minutes}m`
    const hours = Math.floor(minutes / 60)
    if (hours < 24) return `${hours}h`
    const days = Math.floor(hours / 24)
    return `${days}j`
  } catch {
    return ''
  }
}

/* ── Supabase Content Repository ──────────────────────────── */
export const supabaseContentRepository = {
  /* ── READ: Feed items (posts + reels) ───────────────────── */
  async listFeed({ allowCache = true } = {}) {
    if (!isSupabaseLive) return [] // Mock mode: rudisha []
    if (!supabase) {
      throw new NetworkError('Supabase client haijasanidiwa')
    }

    const { user } = await requireCurrentSession('listFeed')
    const cacheKey = `feed:${user.id}`
    try {
      if (globalThis.navigator?.onLine === false) throw new NetworkError('Mtandao haupatikani.')
      const { data, error } = await supabase
        .from('posts')
        .select('*, poll_options(id, label, position, votes_count)')
        .is('deleted_at', null)
        .order('created_at', { ascending: false })
        .limit(50)
      if (error) throw parseSupabaseError(error, 'listFeed')
      const feed = mapSupabaseFeed({ posts: await signPostMediaRows(data || [], 'listFeed.media') })
      if (cacheKey) await metadata.put({ key: cacheKey, value: feed }).catch(() => {})
      return feed
    } catch (error) {
      if (allowCache && error instanceof NetworkError) {
        const cached = await metadata.get(cacheKey)
        if (cached) return cached.value
      }
      throw error
    }
  },

  /* ── READ: Posts za mtumiaji mwenyewe ───────────────────── */
  async listMyPosts() {
    if (!isSupabaseLive) return []
    if (!supabase) {
      throw new NetworkError('Supabase client haijasanidiwa')
    }

    const { user } = await requireCurrentSession('listMyPosts')

    const { data, error } = await supabase
      .from('posts')
      .select('*, poll_options(id, label, position, votes_count)')
      .eq('author_id', user.id)
      .is('deleted_at', null)
      .order('created_at', { ascending: false })
      .limit(50)

    if (error) throw parseSupabaseError(error, 'listMyPosts')

    const postRows = await signPostMediaRows(data || [], 'listMyPosts.media')
    return mapSupabaseFeed({ posts: postRows })
  },

  /* ── READ: Items zilizofichwa ───────────────────────────── */
  async listHidden() {
    if (!isSupabaseLive) return []
    if (!supabase) throw new NetworkError('Supabase client haijasanidiwa')

    const { user } = await requireCurrentSession('listHidden')
    const { data, error } = await supabase
      .from('hidden_items')
      .select('post_id')
      .eq('user_id', user.id)

    if (error) throw parseSupabaseError(error, 'listHidden')
    return (data || []).map((row) => row.post_id)
  },

  /* ── READ: Items zilizopendwa (likes) ───────────────────── */
  async listLikes() {
    if (!isSupabaseLive || !supabase) return []

    const { user } = await requireCurrentSession('listLikes')
    const { data, error } = await supabase.from('reactions').select('post_id').eq('user_id', user.id)
    if (error) throw parseSupabaseError(error, 'listLikes')
    return (data || []).map((row) => row.post_id)
  },

  /* ── READ: Items zilizohifadhiwa (bookmarks) ────────────── */
  async listSaved({ details = true } = {}) {
    if (!isSupabaseLive || !supabase) return []
    const { user } = await requireCurrentSession('listSaved')
    const { data, error } = await supabase.from('bookmarks').select('ref_id, created_at')
      .eq('user_id', user.id).eq('ref_type', 'post').order('created_at', { ascending: false })
    if (error) throw parseSupabaseError(error, 'listSaved')
    const bookmarks = data || []
    if (!details) return bookmarks.map((row) => ({ id: row.ref_id }))

    // The bookmark is not permission to read a post. Re-read the referenced
    // rows under the current user's posts RLS and omit deleted/inaccessible items.
    const visible = new Map()
    for (let offset = 0; offset < bookmarks.length; offset += 100) {
      const ids = bookmarks.slice(offset, offset + 100).map((row) => row.ref_id)
      const response = await supabase.from('posts').select(`*,
        poll_options(id, label, position, votes_count),
        author:profiles!author_id(user_id, display_name, username, avatar_tone)
      `).in('id', ids).is('deleted_at', null)
      if (response.error) throw parseSupabaseError(response.error, 'listSaved.posts')
      const rows = await signPostMediaRows(response.data || [], 'listSaved.media')
      for (const row of rows) {
        const profile = row.author
        const [post] = mapSupabaseFeed({ posts: [row] })
        visible.set(row.id, { ...post, author: profile ? {
          id: profile.user_id, name: profile.display_name || profile.username, avatarTone: profile.avatar_tone,
        } : null, saved: true })
      }
    }
    return bookmarks.flatMap((row) => {
      const post = visible.get(row.ref_id)
      return post ? [{ ...post, at: new Date(row.created_at).toLocaleDateString() }] : []
    })
  },

  /* ── READ: Kura za polls ────────────────────────────────── */
  async listVotes() {
    if (!isSupabaseLive || !supabase) return {}
    const { user } = await requireCurrentSession('listVotes')
    const { data, error } = await supabase.from('poll_votes')
      .select('post_id, option_id')
      .eq('user_id', user.id)
    if (error) throw parseSupabaseError(error, 'listVotes')
    return Object.fromEntries((data || []).map((row) => [row.post_id, row.option_id]))
  },

  /* ── READ: Status/Stories ───────────────────────────────── */
  async getStatuses() {
    if (!isSupabaseLive) return []
    if (!supabase) throw new NetworkError('Supabase client haijasanidiwa')

    try {
      const user = await requireStatusUser('getStatuses')
      const { data, error } = await supabase
        .from('statuses')
        .select(STATUS_SELECT)
        .gt('expires_at', new Date().toISOString())
        .order('created_at', { ascending: false })
        .limit(100)

      if (error) throw error

      return await Promise.all((data || []).map(async (row) => {
        let mediaUrl = null
        if (row.media_path) {
          if (!supabase?.storage) {
            throw new SchemaError('Supabase Storage client haijaandaliwa kwa Status media.')
          }
          const expiresIn = statusUrlTtl(row.expires_at)
          const { data: signed, error: signingError } = await supabase.storage
            .from(STATUS_MEDIA_BUCKET)
            .createSignedUrl(row.media_path, expiresIn)
          if (signingError) throw statusStorageError(signingError, 'getStatuses.media')
          if (!signed?.signedUrl) throw new Error('Supabase haikurudisha kiungo cha muda cha media.')
          mediaUrl = signed.signedUrl
        }
        return mapSupabaseStatus(row, { currentUserId: user.id, mediaUrl })
      }))
    } catch (error) {
      // Schema error (PGRST205) — table doesn't exist yet, return empty
      const parsed = parseSupabaseError(error, 'getStatuses')
      if (parsed?.code === 'SCHEMA_ERROR') {
        console.warn('[ContentRepo] getStatuses: schema not ready, returning empty')
        return []
      }
      throwStatusError(error, 'getStatuses')
    }
  },

  /* ── READ: Space posts ──────────────────────────────────── */
  async listSpacePosts(spaceId) {
    if (!isSupabaseLive || !supabase) return []
    if (!spaceId) return []

    try {
      const { data: channelRead, error: channelErr } = await supabase.rpc('private_channel_list_posts', {
        p_space: spaceId,
      })
      if (channelErr) throw parseSupabaseError(channelErr, 'listSpacePosts.privateChannel')
      if (channelRead?.code !== 'not_private') {
        const denied = new RLSError('Huna ruhusa ya kusoma machapisho ya channel hii.')
        if (!channelRead?.ok) throw denied
        const privateRows = (channelRead.posts || []).map((row) => ({
          ...row,
          media_url: null,
          media_meta: {},
          reactions_count: 0,
          comments_count: 0,
          shares_count: 0,
        }))
        return mapSupabaseFeed({ posts: privateRows }).map((item) => ({
          ...item,
          authorId: item.userId,
          spaceId,
          visibility: 'private',
        }))
      }
      const { data, error } = await supabase
        .from('space_posts')
        .select(`
          post_id,
          posts!inner(
            id, author_id, kind, text, media_url, media_meta,
            poll_question, visibility, reactions_count, comments_count,
            shares_count, created_at, deleted_at,
            poll_options(id, label, position, votes_count)
          )
        `)
        .eq('space_id', spaceId)
        .is('posts.deleted_at', null)
        .order('created_at', { ascending: false })
        .limit(50)

      if (error) throw parseSupabaseError(error, 'listSpacePosts')

      const postRows = (data || []).map(row => row.posts).filter(Boolean)
      return mapSupabaseFeed({ posts: postRows })
    } catch (err) {
      if (err instanceof PASIHAIError) throw err
      throw parseSupabaseError(err, 'listSpacePosts')
    }
  },

  /* ══════════════════════════════════════════════════════════
     WRITE OPERATIONS (Phase 1B — haijatekelezwa bado)
     
     Hizi zinarejesha mock behavior kwa sasa. Baadaye zitatumia
     Supabase INSERT/UPDATE/DELETE.
     ══════════════════════════════════════════════════════════ */

  async gatePrivateInteraction(postId, action) {
    if (!supabase) {
      const err = new ValidationError('Ushirikiano umekataliwa.')
      err.code = 'unavailable'
      throw err
    }
    const { data, error } = await supabase.rpc('private_channel_can_interact_post', {
      p_post: postId,
      p_action: action,
    })
    if (error || !data) {
      if (error?.code === 'PGRST202') throw new SchemaError('Mwingiliano haupatikani: server haina RPC private_channel_can_interact_post (migration 053/054).', { originalError: error })
      if (error) throw parseSupabaseError(error, 'privateChannel.interaction')
      const err = new ValidationError('Ushirikiano umekataliwa.')
      err.code = 'unavailable'
      throw err
    }
    if (data.code === 'not_private') return data
    if (!data.ok) {
      const err = new ValidationError(data.code || 'Ushirikiano umekataliwa.')
      err.code = data.code || 'denied'
      throw err
    }
    return data
  },

  /* Use a desired state for replays. A plain toggle cannot be safely retried
     after an offline/lost-response request. */
  async toggleLike(itemId, options = {}) {
    if (!isSupabaseLive || !supabase) throw Object.assign(new Error('Reactions hazipatikani.'), { code: 'LIVE_NOT_IMPLEMENTED' })
    const desired = options.desired
    const offline = typeof navigator !== 'undefined' && navigator.onLine === false
    if (offline && !options.skipOffline) {
      if (typeof desired !== 'boolean') throw new Error('Hali lengwa ya like inahitajika kwa foleni ya offline.')
      return offlineActions.toggleLike(itemId, desired)
    }

    try {
      const user = await requireStatusUser('toggleLike')
      if (options.expectedUserId && options.expectedUserId !== user.id) throw new AuthError('Akaunti ya kitendo imebadilika.')
      await this.gatePrivateInteraction(itemId, 'reaction')
      const query = () => supabase.from('reactions')
      const { data: existing, error: readError } = await query().select('user_id')
        .eq('user_id', user.id).eq('post_id', itemId).maybeSingle()
      if (readError) throw parseSupabaseError(readError, 'toggleLike.read')
      const currentlyLiked = Boolean(existing)
      const nextLiked = typeof desired === 'boolean' ? desired : !currentlyLiked
      if (nextLiked === currentlyLiked) return nextLiked

      if (nextLiked) {
        const { data: confirmed, error } = await query()
          .insert({ user_id: user.id, post_id: itemId, emoji: 'like' })
          .select('user_id')
          .maybeSingle()
        if (error?.code === '23505') {
          const { data: replayed, error: replayError } = await query().select('user_id')
            .eq('user_id', user.id).eq('post_id', itemId).maybeSingle()
          if (replayError) throw parseSupabaseError(replayError, 'toggleLike.replay')
          if (replayed) return true
        }
        if (error) throw parseSupabaseError(error, 'toggleLike.write')
        if (!confirmed) throw new ConflictError('Server haikuthibitisha mabadiliko ya reaction. Pakia tena.')
        return true
      }

      const { data: deleted, error } = await query().delete()
        .eq('user_id', user.id)
        .eq('post_id', itemId)
        .select('user_id')
        .maybeSingle()
      if (error) throw parseSupabaseError(error, 'toggleLike.write')
      if (!deleted) {
        const { data: remaining, error: verifyError } = await query().select('user_id')
          .eq('user_id', user.id).eq('post_id', itemId).maybeSingle()
        if (verifyError) throw parseSupabaseError(verifyError, 'toggleLike.confirmDelete')
        if (remaining) throw new RLSError('Server haikuthibitisha kuondoa reaction.')
      }
      return false
    } catch (error) {
      const parsed = error instanceof PASIHAIError ? error : parseSupabaseError(error, 'toggleLike')
      if (!options.skipOffline && typeof desired === 'boolean'
        && (globalThis.navigator?.onLine === false || parsed instanceof NetworkError || parsed?.code === 'NETWORK')) {
        return offlineActions.toggleLike(itemId, desired)
      }
      throw parsed
    }
  },

  async toggleSaved(item, { desired, expectedUserId, skipOffline = false } = {}) {
    if (!isSupabaseLive || !supabase) throw Object.assign(new Error('Bookmarks hazipatikani.'), { code: 'LIVE_NOT_IMPLEMENTED' })
    const itemId = item?.id || item
    if (!itemId) throw new ValidationError('Chapisho halijachaguliwa.')
    const offline = typeof navigator !== 'undefined' && navigator.onLine === false
    if (offline && !skipOffline) {
      if (typeof desired !== 'boolean') throw new Error('Hali lengwa ya bookmark inahitajika kwa foleni ya offline.')
      return offlineActions.toggleSaved(item, desired)
    }

    try {
      const user = await requireStatusUser('toggleSaved')
      if (expectedUserId && expectedUserId !== user.id) throw new AuthError('Akaunti ya kitendo imebadilika.')
      const query = () => supabase.from('bookmarks')
      const { data: existing, error: readError } = await query().select('id')
        .eq('user_id', user.id).eq('ref_type', 'post').eq('ref_id', itemId).maybeSingle()
      if (readError) throw parseSupabaseError(readError, 'toggleSaved.read')
      const currentlySaved = Boolean(existing)
      const nextSaved = typeof desired === 'boolean' ? desired : !currentlySaved
      if (nextSaved === currentlySaved) return nextSaved

      if (nextSaved) {
        const { data: confirmed, error } = await query()
          .insert({ user_id: user.id, ref_type: 'post', ref_id: itemId })
          .select('id')
          .maybeSingle()
        if (error?.code === '23505') {
          const { data: replayed, error: replayError } = await query().select('id')
            .eq('user_id', user.id).eq('ref_type', 'post').eq('ref_id', itemId).maybeSingle()
          if (replayError) throw parseSupabaseError(replayError, 'toggleSaved.replay')
          if (replayed) return true
        }
        if (error) throw parseSupabaseError(error, 'toggleSaved.write')
        if (!confirmed) throw new ConflictError('Server haikuthibitisha mabadiliko ya bookmark. Pakia tena.')
        return true
      }

      const { data: deleted, error } = await query().delete()
        .eq('user_id', user.id)
        .eq('id', existing.id)
        .select('id')
        .maybeSingle()
      if (error) throw parseSupabaseError(error, 'toggleSaved.write')
      if (!deleted) {
        const { data: remaining, error: verifyError } = await query().select('id')
          .eq('user_id', user.id).eq('ref_type', 'post').eq('ref_id', itemId).maybeSingle()
        if (verifyError) throw parseSupabaseError(verifyError, 'toggleSaved.confirmDelete')
        if (remaining) throw new RLSError('Server haikuthibitisha kuondoa bookmark.')
      }
      return false
    } catch (error) {
      const parsed = error instanceof PASIHAIError ? error : parseSupabaseError(error, 'toggleSaved')
      if (!skipOffline && typeof desired === 'boolean'
        && (globalThis.navigator?.onLine === false || parsed instanceof NetworkError || parsed?.code === 'NETWORK')) {
        return offlineActions.toggleSaved(item, desired)
      }
      throw parsed
    }
  },

  async isSaved(id) {
    const saved = await this.listSaved({ details: false })
    return saved.some((item) => item.id === id)
  },

  async isLiked(id) {
    const likes = await this.listLikes()
    return likes.includes(id)
  },

  /* ── READ: List comments for a post ──────────────────────── */
  async listComments(itemId) {
    if (!isSupabaseLive || !supabase) return []
    const { user } = await requireCurrentSession('listComments')
    const cacheKey = `comments:${user.id}:${itemId}`
    const withOutbox = async (comments) => {
      const current = await requireCurrentSession('listComments.confirmAccount')
      if (current.user.id !== user.id) throw new AuthError('Akaunti ya maoni imebadilika.')
      const confirmed = new Set(comments.map((row) => row.clientKey).filter(Boolean))
      const queued = await offlineActions.listQueuedComments(itemId, user.id).catch(() => [])
      return [...comments, ...queued.filter((row) => !confirmed.has(row.clientKey))]
    }
    try {
      if (globalThis.navigator?.onLine === false) throw new NetworkError('Mtandao haupatikani.')
      // First try the private-channel RPC if the post is in a private channel.
      // If the RPC doesn't exist (migration 053 not applied), or the post is
      // not in a private channel, fall through to the direct SELECT below.
      let privateComments
      try {
        const { data, error } = await supabase.rpc('private_channel_list_comments', { p_post: itemId })
        if (error?.code === 'PGRST202') {
          // RPC not installed — skip private route, fall back to direct SELECT
        } else if (data?.code !== 'not_private') {
          privateComments = data
        }
      } catch (rpcErr) {
        // RPC not available — fall back to direct SELECT
      }
      if (privateComments?.ok) {
        await metadata.delete(cacheKey).catch(() => {})
        return (privateComments.comments || []).map((c) => normaliseComment(c, user.id))
      }
      // Fallback: direct SELECT with RLS. This path requires can_see_post() RPC
      // (migration 058) and the comments_select_visible policy from migration 009.
      // We do NOT silently return empty when can_see_post is unavailable.
      // Instead, we surface the real error so the operator can reconcile the
      // required schema, RPC and RLS dependencies.
      let comments = []
      try {
        const { data, error } = await supabase.from('comments').select(COMMENT_SELECT)
          .eq('post_id', itemId).is('deleted_at', null).order('created_at', { ascending: true })
        if (error) {
          // Surface the real error — do not mask it as an empty result.
          throw error
        } else {
          comments = (data || []).map((c) => normaliseComment(c, user.id))
        }
      } catch (selErr) {
        // Re-throw so the operator sees the actual error surface.
        throw selErr
      }
      const visible = await withOutbox(comments)
      await metadata.put({ key: cacheKey, value: comments }).catch(() => {})
      return visible
    } catch (err) {
      if (err instanceof NetworkError) {
        const snapshot = await metadata.get(cacheKey).catch(() => null)
        if (snapshot) return withOutbox(snapshot.value)
      }
      throw err
    }
  },

  /* ── WRITE: Add comment ──────────────────────────────────── */
  async resolvePrivateMentionIds(itemId, text, explicitIds = []) {
    const gate = await this.gatePrivateInteraction(itemId, 'comment')
    if (gate?.code === 'not_private') return { private: false, ids: [] }
    const handles = [...String(text || '').matchAll(/@([A-Za-z0-9_]+)/g)].map((match) => match[1])
    let ids = Array.isArray(explicitIds) ? explicitIds.filter(Boolean) : []
    if (handles.length && !ids.length) {
      const { data, error } = await supabase.from('profiles').select('user_id, username').in('username', handles)
      if (error) {
        const err = new ValidationError(error.message || 'Mtajiwa hajapatikana.')
        err.code = 'unavailable'
        throw err
      }
      const byName = new Map((data || []).map((row) => [String(row.username || '').toLowerCase(), row.user_id]))
      ids = handles.map((handle) => byName.get(handle.toLowerCase()) || null)
      if (ids.some((id) => !id)) {
        const err = new ValidationError('Mtajiwa si mwanachama anayejulikana wa channel hii.')
        err.code = 'mention_unresolved'
        throw err
      }
    }
    if (ids.length || handles.length) await this.gatePrivateInteraction(itemId, 'mention')
    return { private: true, ids }
  },

  async addComment(itemId, text, options = {}) {
    if (!isSupabaseLive || !supabase) return null
    const body = typeof text === 'string' ? text.trim() : ''
    if (!itemId || !body) throw new ValidationError('Andika maoni kwanza.')
    const { user } = await requireCurrentSession('addComment')
    if (options.expectedUserId && options.expectedUserId !== user.id) throw new AuthError('Akaunti ya maoni imebadilika.')
    const parentId = options.parentId || null
    if (String(parentId).startsWith('temp-')) throw new ValidationError('Subiri maoni yasawazishwe kabla ya kuyajibu.')
    const idempotencyKey = options.idempotencyKey || globalThis.crypto.randomUUID()
    let queueable = !options.skipOffline && !options.spaceId && !options.mentionedUserIds?.length
    try {
      if (globalThis.navigator?.onLine === false) throw new NetworkError('Mtandao haupatikani.')
      const mentions = await this.resolvePrivateMentionIds(itemId, body, options.mentionedUserIds)
      if (mentions.private) queueable = false
      const insertData = {
        post_id: itemId, author_id: user.id, text: body, parent_id: parentId, idempotency_key: idempotencyKey,
        mentioned_user_ids: mentions.ids?.length ? mentions.ids : null,
      }
      const { data, error } = await supabase.from('comments').insert(insertData).select(COMMENT_SELECT).single()
      let comment = data
      if (error?.code === '23505') {
        const { data: existing, error: readError } = await supabase.from('comments').select(COMMENT_SELECT)
          .eq('author_id', user.id).eq('post_id', itemId).eq('idempotency_key', idempotencyKey).maybeSingle()
        if (readError) throw parseSupabaseError(readError, 'addComment.replay')
        if (!existing || existing.text !== body || existing.parent_id !== parentId) {
          throw new ConflictError('Kitambulisho hiki tayari kimetumika kwa maoni tofauti.')
        }
        comment = existing
      } else if (error) {
        throw parseSupabaseError(error, 'addComment')
      }
      if (!comment?.id || comment.author_id !== user.id) throw new Error('Server haikuthibitisha maoni yako.')
      return normaliseComment(comment, user.id)
    } catch (error) {
      if (!(error instanceof NetworkError) || !queueable) throw error
      // Queue only on a previously loaded public Home post whose comments were
      // confirmed outside the private-channel route. Replay still goes through RLS.
      const [feed, comments] = await Promise.all([
        metadata.get(`home-feed:${user.id}`), metadata.get(`comments:${user.id}:${itemId}`),
      ]).catch(() => [null, null])
      const post = feed?.value?.joined?.find((row) => row.id === itemId && row.source === 'post')
      if (post?.visibility !== 'public' || !comments || (parentId && !comments.value.some((row) => row.id === parentId))) throw error
      const current = await requireCurrentSession('addComment.queueAccount')
      if (current.user.id !== user.id) throw new AuthError('Akaunti ya maoni imebadilika.')
      return offlineActions.addComment(itemId, body, { ownerId: user.id, idempotencyKey, parentId })
    }
  },

  /* ── WRITE: Create post ──────────────────────────────────── */
  async addPost(draft = {}, options = {}) {
    const file = draft.file || null
    const requestedKind = draft.kind ?? 'text'
    const normalizedKind = requestedKind === 'post'
      ? 'text'
      : requestedKind === 'photo'
        ? 'photo'
        : requestedKind
    const expectedType = normalizedKind === 'image'
      ? 'image'
      : normalizedKind === 'video' || normalizedKind === 'reel'
        ? 'video'
        : null
    const fileDetails = file ? validatePostMediaFile(file, expectedType) : null

    if (file && !isSupabaseLive) throw new PostMediaConfigurationError()
    if (!file && ['photo', 'image', 'video', 'reel'].includes(normalizedKind)) {
      throw new ValidationError(
        normalizedKind === 'video' || normalizedKind === 'reel'
          ? 'Chagua faili la video kabla ya kuchapisha.'
          : 'Chagua faili la picha kabla ya kuchapisha.',
      )
    }
    if (!isSupabaseLive) return null
    if (!supabase?.auth) {
      throw new NetworkError('Supabase client haijasanidiwa; hakikisha credentials za live zipo.')
    }
    const visibility = draft.visibility ?? 'public'
    if (!['public', 'followers', 'private'].includes(visibility)) throw new ValidationError('Hadhira ya chapisho si sahihi.')
    // Media yenye hadhira binafsi/wafuasi haipaswi kwenda Cloudinary ya umma — lazima ipite bucket binafsi yenye RLS.
    const isRestrictedVisibility = visibility !== 'public'
    const useCloudinaryForPost = Boolean(file) && !isRestrictedVisibility && cloudinaryConfig.mode !== 'off'
    if (file && !useCloudinaryForPost && !supabase?.storage) {
      throw new NetworkError(
        isRestrictedVisibility
          ? 'Supabase Storage haijasanidiwa; media binafsi au ya wafuasi haiwezi kupakiwa kwenye Cloudinary ya umma.'
          : 'Supabase Storage haijasanidiwa na Cloudinary haijawekwa. Pakia media haiwezekani.',
      )
    }

    if (draft.status && draft.status !== 'published') {
      throw new ValidationError('Rasimu, ratiba na idhini ya chapisho hili bado hazijaunganishwa.')
    }
    const queueable = !file && !draft.spaceId && !draft.mediaUrl && !draft.pollQuestion && normalizedKind === 'text'
    const text = typeof draft.text === 'string' ? draft.text.trim() : ''
    if (normalizedKind === 'text' && !file && !draft.mediaUrl && !draft.pollQuestion && !text) {
      throw new ValidationError('Andika maandishi kabla ya kuchapisha.')
    }
    const ownerId = options.expectedUserId || (queueable && (await getCurrentSession())?.user?.id)
    options = { ...options, idempotencyKey: options.idempotencyKey || (queueable ? globalThis.crypto.randomUUID() : null) }
    let uploadedPath = null
    let cloudAsset = null
    let postInserted = false
    let privateAttempt = false
    const removeUnattachedMedia = async () => {
      if (!uploadedPath) return
      try {
        const { error } = await supabase.storage.from(POST_MEDIA_BUCKET).remove([uploadedPath])
        if (error) console.warn('[ContentRepo:addPost] Uploaded media cleanup failed.')
      } catch {
        console.warn('[ContentRepo:addPost] Uploaded media cleanup failed.')
      }
      uploadedPath = null
    }

    try {
      if (globalThis.navigator?.onLine === false) throw new NetworkError('Mtandao haupatikani.')
      const { data: authData, error: authError } = await supabase.auth.getUser()
      if (authError && authError.name !== 'AuthSessionMissingError') throw parseSupabaseError(authError, 'addPost.auth')
      const user = authData?.user
      if (!user) throw new AuthError('Ingia kwenye akaunti yako kabla ya kuchapisha.')

      if (ownerId && user.id !== ownerId) throw new AuthError('Akaunti ya chapisho imebadilika.')

      let kind = normalizedKind === 'photo' ? 'image' : normalizedKind
      const wantsPoll = Boolean(draft.pollQuestion) || draft.kind === 'poll'
      if (wantsPoll) kind = 'poll'
      if (file) {
        /* Checked before the media kind overwrites it — otherwise a poll with
           an attached file was silently saved as an image/video without the poll. */
        if (wantsPoll) throw new ValidationError('Kura haiwezi kuchanganywa na faili la media.')
        kind = normalizedKind === 'reel' ? 'reel' : fileDetails.mediaType
      }
      const mediaMeta = { ...(draft.mediaMeta || {}) }
      const pollQuestion = kind === 'poll' ? String(draft.pollQuestion ?? draft.text ?? '').trim() : null
      const pollOptions = kind === 'poll'
        ? (Array.isArray(draft.pollOptions) ? draft.pollOptions : Array.isArray(draft.options) ? draft.options : [])
          .map((label) => String(label || '').trim())
          .filter(Boolean)
        : []
      if (kind === 'poll' && (!pollQuestion || pollOptions.length < 2 || pollOptions.length > 10 || pollOptions.some((label) => label.length > 200))) {
        throw new ValidationError('Kura inahitaji swali na chaguo 2–10, kila moja lisilozidi herufi 200.')
      }
      if (kind === 'poll' && file) throw new ValidationError('Kura haiwezi kuchanganywa na faili la media.')
      // Mteja hawezi kuingiza URL yake. URL pekee inayokubalika ni ya cloud yetu ya Cloudinary.
      if (draft.mediaUrl && !file && !isOwnCloudinaryUrl(draft.mediaUrl)) {
        throw new ValidationError('URL ya media haikubaliki. Chagua picha au video kutoka kwenye kifaa chako.')
      }
      let mediaUrl = !file && draft.mediaUrl ? draft.mediaUrl : null
      let privatePublish = false
      if (draft.spaceId) {
        const { data: gate, error: gateErr } = await supabase.rpc('private_channel_can_publish', {
          p_space: draft.spaceId,
          p_kind: kind || 'text',
          p_visibility: 'private',
        })
        if (gateErr) {
          privateAttempt = true
          const err = new ValidationError(gateErr.message || 'Uchapishaji umekataliwa.')
          err.code = 'unavailable'
          throw err
        }
        if (gate?.code !== 'not_private') {
          privateAttempt = true
          if (!gate?.ok) {
            const err = new ValidationError(gate?.code || 'Uchapishaji umekataliwa.')
            err.code = gate?.code || 'denied'
            throw err
          }
          if (gate?.needsApproval) {
            const err = new ValidationError('approval_required')
            err.code = 'approval_required'
            throw err
          }
          if (draft.visibility && draft.visibility !== 'private') {
            const err = new ValidationError('visibility_denied')
            err.code = 'visibility_denied'
            throw err
          }
          privatePublish = true
          if (file || draft.mediaUrl || draft.mediaPath || draft.media) {
            const err = new ValidationError('Chagua faili halisi na tumia Storage. Hakuna upload iliyokamilika.')
            err.code = 'media_unavailable'
            throw err
          }
        }
      }

      if (file && useCloudinaryForPost) {
        // Cloudinary: picha/video inakwenda Cloudinary; DB inahifadhi URL + metadata, si faili.
        cloudAsset = await uploadMediaToCloudinary(file, {
          mediaType: fileDetails.mediaType,
          maxBytes: MAX_POST_MEDIA_BYTES,
          purpose: 'post',
        })
        mediaUrl = cloudAsset.url
        Object.assign(mediaMeta, {
          mediaType: fileDetails.mediaType,
          mimeType: fileDetails.mimeType,
          size: fileDetails.size,
          ratio: kind === 'reel' ? '9 / 16' : fileDetails.mediaType === 'video' ? '16 / 9' : '4 / 3',
          ...cloudinaryMediaMeta(cloudAsset),
        })
      } else if (file) {
        const mediaPath = makePostMediaPath(user.id, file)
        const storage = supabase.storage.from(POST_MEDIA_BUCKET)
        const { error: uploadError } = await storage.upload(mediaPath, file, {
          cacheControl: String(POST_MEDIA_SIGNED_URL_TTL),
          contentType: fileDetails.mimeType,
          upsert: false,
        })
        if (uploadError) throw postStorageError(uploadError, 'addPost.upload')
        uploadedPath = mediaPath

        const signedRow = await signPostMediaRow({ media_path: mediaPath }, 'addPost.sign')
        mediaUrl = signedRow.media_url
        Object.assign(mediaMeta, {
          mediaType: fileDetails.mediaType,
          mimeType: fileDetails.mimeType,
          size: fileDetails.size,
          ratio: kind === 'reel' ? '9 / 16' : fileDetails.mediaType === 'video' ? '16 / 9' : '4 / 3',
        })
      }

      const insertData = {
        author_id: user.id,
        kind,
        text: text || null,
        media_url: file ? (cloudAsset ? cloudAsset.url : null) : mediaUrl,
        media_path: uploadedPath,
        media_meta: mediaMeta,
        poll_question: pollQuestion,
        visibility: privatePublish ? 'private' : visibility,
      }
      if (options.idempotencyKey) insertData.idempotency_key = options.idempotencyKey

      const selectColumns = 'id, author_id, kind, text, media_url, media_path, media_meta, poll_question, visibility, created_at'
      if (privatePublish) {
        if (kind === 'poll') {
          const { data: createdPoll, error: pollErr } = await supabase.rpc('private_channel_create_poll', {
            p_space: draft.spaceId,
            p_question: pollQuestion,
            p_options: pollOptions,
          })
          if (pollErr) {
            if (pollErr.code === 'PGRST202' || /private_channel_create_poll/i.test(pollErr.message || '')) {
              throw Object.assign(
                new Error('Kura kwenye private channel zinahitaji migration 083_live_contract_completions.sql kwenye Supabase.'),
                { code: 'LIVE_NOT_IMPLEMENTED' },
              )
            }
            throw parseSupabaseError(pollErr, 'addPost.privatePoll')
          }
          if (!createdPoll?.ok || !createdPoll?.postId) {
            const err = new ValidationError(createdPoll?.code || 'Uchapishaji wa kura umekataliwa.')
            err.code = createdPoll?.code || 'denied'
            throw err
          }
          return {
            id: createdPoll.postId,
            kind: 'poll',
            text: createdPoll.pollQuestion || pollQuestion,
            pollQuestion: createdPoll.pollQuestion || pollQuestion,
            pollOptions: Array.isArray(createdPoll.pollOptions) ? createdPoll.pollOptions : [],
            mediaUrl: null,
            mediaMeta: {},
            visibility: 'private',
            authorId: user.id,
            createdAt: new Date().toISOString(),
          }
        }
        const { data: created, error: createErr } = await supabase.rpc('private_channel_create_post', {
          p_space: draft.spaceId,
          p_kind: kind || 'text',
          p_text: draft.text || null,
          p_media_url: insertData.media_url,
          p_media_path: insertData.media_path,
          p_media_meta: insertData.media_meta || {},
        })
        if (createErr || !created?.ok || !created?.postId) {
          const err = new ValidationError(created?.code || createErr?.message || 'Uchapishaji umekataliwa.')
          err.code = created?.code || 'denied'
          throw err
        }
        return {
          id: created.postId,
          kind,
          text: draft.text || null,
          mediaUrl: insertData.media_url,
          mediaMeta: insertData.media_meta,
          visibility: 'private',
          authorId: user.id,
          createdAt: new Date().toISOString(),
        }
      }
      const { data: post, error } = await supabase
        .from('posts')
        .insert(insertData)
        .select(selectColumns)
        .single()

      if (error) {
        if (error.code === '23505' && options.idempotencyKey) {
          const { data: existing, error: existingError } = await supabase
            .from('posts')
            .select(selectColumns)
            .eq('author_id', user.id)
            .eq('idempotency_key', options.idempotencyKey)
            .single()
          if (existingError) throw parseSupabaseError(existingError, 'addPost.idempotency')
          if (existing) {
            await removeUnattachedMedia()
            if (queueable && (existing.kind !== kind || existing.text !== text || existing.visibility !== visibility)) {
              throw new ConflictError('Kitambulisho hiki tayari kimetumika kwa chapisho tofauti.')
            }
            const signedExisting = await signPostMediaRow(existing, 'addPost.idempotency.media')
            return {
              id: signedExisting.id,
              authorId: signedExisting.author_id,
              kind: signedExisting.kind,
              text: signedExisting.text,
              mediaUrl: signedExisting.media_url,
              mediaMeta: signedExisting.media_meta || {},
              visibility: signedExisting.visibility,
              createdAt: signedExisting.created_at,
            }
          }
        }
        if (['42703', 'PGRST204'].includes(error.code) && /\bmedia_path\b/.test(error.message || '')) {
          throw new SchemaError(
            'Schema ya post media haijawekwa. Tumia supabase/migrations/018_post_media_storage_rls.sql kwenye Supabase.',
            { originalError: error },
          )
        }
        throw parseSupabaseError(error, 'addPost')
      }
      if (!post?.id || post.author_id !== user.id) throw new Error('Database haikuthibitisha chapisho la akaunti hii.')
      postInserted = true

      let insertedPollOptions = []
      if (kind === 'poll') {
        const { data: pollRows, error: pollOptionsError } = await supabase.from('poll_options')
          .insert(pollOptions.map((label, position) => ({ post_id: post.id, label, position })))
          .select('id, label, position, votes_count')
        if (pollOptionsError || !Array.isArray(pollRows) || pollRows.length !== pollOptions.length) {
          const { data: deleted, error: cleanupError } = await supabase.from('posts')
            .delete().eq('id', post.id).eq('author_id', user.id).select('id').maybeSingle()
          if (cleanupError || !deleted) {
            throw new ConflictError('Poll options hazikuhifadhiwa, na post isiyokamilika haikuweza kufutwa.', {
              pollOptionsError,
              cleanupError,
              postId: post.id,
            })
          }
          postInserted = false
          if (pollOptionsError) throw parseSupabaseError(pollOptionsError, 'addPost.pollOptions')
          throw new ConflictError('Server haikurudisha poll options zote baada ya kuhifadhi.')
        }
        insertedPollOptions = [...pollRows].sort((a, b) => a.position - b.position)
      }

      const result = {
        id: post.id,
        authorId: post.author_id,
        kind: post.kind,
        text: post.text,
        mediaUrl: mediaUrl || post.media_url,
        mediaMeta: post.media_meta || mediaMeta,
        visibility: post.visibility,
        createdAt: post.created_at,
        ...(kind === 'poll' ? {
          poll: {
            question: pollQuestion,
            options: insertedPollOptions.map((option) => ({
              id: option.id,
              label: option.label,
              votes: Number(option.votes_count) || 0,
            })),
            total: 0,
          },
        } : {}),
      }
      try {
        // Cache ni msaada tu: ikishindwa (IndexedDB haipo — privacy mode/SSR) operation halisi isifeli.
        await contentCache.cachePost(result).catch((e) => console.warn('[ContentRepo] cache imeshindwa:', e?.message))
      } catch {
        console.warn('[ContentRepo:addPost] Post saved; local cache update failed.')
      }

      // Link post to space/channel if spaceId provided. A private channel link is not optional.
      if (draft.spaceId && post.id) {
        const { data: channel, error: channelErr } = await supabase
          .from('spaces')
          .select('type, private_config')
          .eq('id', draft.spaceId)
          .maybeSingle()
        if (channelErr) throw new ValidationError(channelErr.message || 'Channel haikuthibitishwa.')
        const isPrivate = channel?.type === 'private_channel' || !!channel?.private_config
        if (isPrivate) {
          const { data: gate, error: gateErr } = await supabase.rpc('private_channel_can_publish', {
            p_space: draft.spaceId,
            p_kind: draft.kind || 'text',
            p_visibility: 'private',
          })
          if (gateErr) throw new ValidationError(gateErr.message || 'Uchapishaji umekataliwa.')
          if (!gate?.ok) throw new ValidationError(gate?.code || 'Uchapishaji umekataliwa.')
          if (draft.visibility && draft.visibility !== 'private') {
            throw new ValidationError('visibility_denied')
          }
        }
        const { error: linkErr } = await supabase.from('space_posts').insert({
          space_id: draft.spaceId,
          post_id: post.id,
          pinned: false,
        })
        if (linkErr) {
          await supabase.from('posts').delete().eq('id', post.id)
          throw new ValidationError(linkErr.message || 'Kuunganisha chapisho na channel kumeshindwa.')
        }
      }

      return result
    } catch (error) {
      if (uploadedPath && !postInserted) await removeUnattachedMedia()
      if (cloudAsset && !postInserted) {
        // Unsigned Cloudinary haiwezi kufuta asset; inaripotiwa ili ifuatiliwe.
        console.warn('[ContentRepo:addPost] Cloudinary asset uploaded but post not saved; asset needs manual cleanup.', cloudAsset.publicId)
      }
      if (file && (error instanceof NetworkError || (typeof navigator !== 'undefined' && navigator.onLine === false))) {
        throw new NetworkError(
          'Mtandao haupatikani; picha/video haikutumwa na hakuna post iliyohifadhiwa. Unganisha mtandao kisha jaribu tena.',
          { originalError: error },
        )
      }
      // Faili za media haziwekwi kwenye offline queue: bila upload, hakuna post ya mafanikio.
      if (!privateAttempt && queueable && ownerId && !options.skipOffline && error instanceof NetworkError) {
        return offlineActions.addPost({ ...draft, kind: normalizedKind, text, visibility }, { ownerId, idempotencyKey: options.idempotencyKey })
      }
      throw error
    }
  },

  /* ── WRITE: Hide item ────────────────────────────────────── */
  async hideItem(id, options = {}) {
    if (!isSupabaseLive || !supabase) return false

    try {
      const { data: { user } } = await supabase.auth.getUser()
      if (!user) return false

      // Check if already hidden
      const { data: existing, error: readError } = await supabase
        .from('hidden_items')
        .select('user_id')
        .eq('user_id', user.id)
        .eq('post_id', id)
        .maybeSingle()
      if (readError) throw parseSupabaseError(readError, 'hideItem.read')

      if (existing) {
        // Unhide
        const { error } = await supabase
          .from('hidden_items')
          .delete()
          .eq('user_id', user.id)
          .eq('post_id', id)

        if (error) throw error
        return false // Now visible
      } else {
        // Hide - INSERT inahitaji idempotency_key
        const insertData = {
          user_id: user.id,
          post_id: id,
        }

        if (options.idempotencyKey) {
          insertData.idempotency_key = options.idempotencyKey
        }

        const { error } = await supabase
          .from('hidden_items')
          .insert(insertData)

        if (error) {
          // Angalia kama ni duplicate
          if (error.code === '23505' && options.idempotencyKey) {
            console.log('[ContentRepo] Duplicate hide detected, already hidden')
            return true // Already hidden
          }
          throw error
        }
        return true // Now hidden
      }
    } catch (err) {
      // Kama ni network error na sio syncMode, andika offline
      if (!options.skipOffline && (err instanceof NetworkError || (typeof navigator !== 'undefined' && navigator.onLine === false))) {
        console.log('[ContentRepo] Network error, using offline actions for hideItem')
        const { outboxManager } = await import('../../utils/outboxManager.js')
        await outboxManager.enqueue({
          type: 'hideItem',
          payload: { itemId: id },
          priority: 7, // Low priority
        })
        return true // Optimistic
      }
      throw parseSupabaseError(err, 'hideItem')
    }
  },

  /* ── WRITE: Report item ──────────────────────────────────── */
  async reportItem(id, reason, options = {}) {
    if (!isSupabaseLive || !supabase) {
      // Return false in mock mode instead of throwing
      return false
    }

    let privatePost = false
    try {
      const gate = await this.gatePrivateInteraction(id, 'report')
      privatePost = gate?.code !== 'not_private'
      const { data: { user } } = await supabase.auth.getUser()
      if (!user) {
        const err = new ValidationError('Ingia kwanza.')
        err.code = 'unauthenticated'
        throw err
      }

      const insertData = {
        reporter_id: user.id,
        target_type: 'post',
        target_id: id,
        reason: reason || 'other',
      }

      if (options.idempotencyKey) {
        insertData.idempotency_key = options.idempotencyKey
      }

      const { error } = await supabase
        .from('reports')
        .insert(insertData)

      if (error) {
        // Angalia kama ni duplicate
        if (error.code === '23505' && options.idempotencyKey) {
          console.log('[ContentRepo] Duplicate report detected, already reported')
          return true // Already reported
        }
        throw error
      }
      return true
    } catch (err) {
      if (privatePost || err?.code) throw err
      // Kama ni network error na sio syncMode, andika offline
      if (!options.skipOffline && (err instanceof NetworkError || (typeof navigator !== 'undefined' && navigator.onLine === false))) {
        console.log('[ContentRepo] Network error, using offline actions for reportItem')
        const { outboxManager } = await import('../../utils/outboxManager.js')
        await outboxManager.enqueue({
          type: 'reportItem',
          payload: { itemId: id, reason: reason || 'other' },
          priority: 6,
        })
        return true // Optimistic
      }
      throw err
    }
  },

  async unhideItem(id) {
    if (!isSupabaseLive || !supabase) return false
    try {
      const { data: { user } } = await supabase.auth.getUser()
      if (!user) return false

      const { error } = await supabase
        .from('hidden_items')
        .delete()
        .eq('user_id', user.id)
        .eq('post_id', id)

      if (error) throw error
      return true
    } catch (err) {
      handleError(err, 'unhideItem')
      return false
    }
  },

  async listReported() {
    if (!isSupabaseLive || !supabase) return []
    try {
      const { data: { user } } = await supabase.auth.getUser()
      if (!user) return []

      const { data, error } = await supabase
        .from('reports')
        .select('*')
        .eq('reporter_id', user.id)
        .order('created_at', { ascending: false })
        .limit(50)

      if (error) throw error
      return data || []
    } catch (err) {
      handleError(err, 'listReported')
      return []
    }
  },

  async saveEntity(entity, on = true) {
    if (!isSupabaseLive || !supabase) return false
    try {
      const { data: { user } } = await supabase.auth.getUser()
      if (!user) return false

      // Save entity would use bookmarks or a separate saved_entities table
      // For now, use bookmarks with ref_type 'entity'
      const entityId = entity.id || entity
      const refType = 'entity'

      if (on) {
        const { error } = await supabase
          .from('bookmarks')
          .upsert({
            user_id: user.id,
            ref_type: refType,
            ref_id: entityId,
          }, { onConflict: 'user_id,ref_type,ref_id' })
        if (error) throw error
      } else {
        const { error } = await supabase
          .from('bookmarks')
          .delete()
          .eq('user_id', user.id)
          .eq('ref_type', refType)
          .eq('ref_id', entityId)
        if (error) throw error
      }
      return true
    } catch (error) {
      throw parseSupabaseError(error, 'saveEntity')
    }
  },

  async listSavedEntities() {
    if (!isSupabaseLive || !supabase) return []
    try {
      const { data: { user } } = await supabase.auth.getUser()
      if (!user) return []

      const { data, error } = await supabase
        .from('bookmarks')
        .select('ref_id, ref_type, created_at')
        .eq('user_id', user.id)
        .eq('ref_type', 'entity')
        .order('created_at', { ascending: false })

      if (error) throw error
      return (data || []).map(row => ({
        id: row.ref_id,
        kind: 'entity',
        at: new Date(row.created_at).toLocaleDateString(),
      }))
    } catch (error) {
      throw parseSupabaseError(error, 'listSavedEntities')
    }
  },

  async joinLive() {
    if (!isSupabaseLive) return false
    throw liveUnavailable(
      'joinLive',
      'Kujiunga na kikao cha Live hakupatikani: schema haina jedwali la washiriki na hakuna streaming transport iliyounganishwa.',
    )
  },

  async listJoinedLive() {
    if (!isSupabaseLive) return []
    throw liveUnavailable(
      'listJoinedLive',
      'Orodha ya vikao ulivyojiunga haipatikani: schema haina jedwali la washiriki wa Live.',
    )
  },

  /* ── WRITE: Vote on poll ─────────────────────────────────── */
  async votePoll(itemId, optionId) {
    if (!isSupabaseLive || !supabase) throw new NetworkError('Kura hazipatikani bila Supabase.')
    if (!itemId || !optionId) throw new ValidationError('Kura au chaguo halijachaguliwa.')

    try {
      await requireCurrentSession('votePoll')
      const { data, error } = await supabase.rpc('vote_on_poll', {
        p_post_id: itemId,
        p_option_id: optionId,
      })
      /* vote_on_poll exists only in supabase/fixes/poll_vote_atomic_PROPOSED.sql,
         not in the applied migration set. Fail with an explicit unavailable
         error instead of a confusing schema error until it is deployed. */
      if (error && (error.code === 'PGRST202' || /vote_on_poll/.test(String(error.message || '')))) {
        throw liveUnavailable(
          'votePoll',
          'Kura haipatikani: RPC ya vote_on_poll haipo kwenye schema iliyowekwa (migration bado haijaidhinishwa).',
        )
      }
      if (error) throw parseSupabaseError(error, 'votePoll')
      const result = Array.isArray(data) ? data[0] : data
      if (result?.post_id !== itemId || result?.option_id !== optionId) {
        throw new Error('Server haikuthibitisha kura yako.')
      }
      return { itemId, optionId }
    } catch (error) {
      if (error?.code === 'LIVE_NOT_IMPLEMENTED') throw error
      throw parseSupabaseError(error, 'votePoll')
    }
  },

  /* ── WRITE: Start live session ───────────────────────────── */
  async startLive() {
    if (!isSupabaseLive) return null
    throw liveUnavailable(
      'startLive',
      'Kuanza Live hakupatikani: hakuna audio/video streaming transport iliyounganishwa, kwa hiyo session haitaundwa kwa metadata pekee.',
    )
  },

  /* ── WRITE: End an existing host-owned session ───────────── */
  async endLive(id) {
    if (!isSupabaseLive) return false
    if (!supabase) throw new NetworkError('Supabase client haijasanidiwa.')
    if (!id) throw new ValidationError('Kikao hakijachaguliwa.')
    const { user } = await requireCurrentSession('endLive')
    const { data, error } = await supabase
      .from('live_sessions')
      .update({ state: 'ended', ended_at: new Date().toISOString() })
      .eq('id', id)
      .eq('host_id', user.id)
      .eq('state', 'live')
      .select('id')
      .maybeSingle()
    if (error) throw parseSupabaseError(error, 'endLive')
    if (!data) throw new Error('Kikao haiendelei tena, hakipo, au si chako.')
    return { id: data.id, ended: true }
  },

  /* ── READ: Host-owned live session history ───────────────── */
  async listMyLive() {
    if (!isSupabaseLive) return []
    if (!supabase) throw new NetworkError('Supabase client haijasanidiwa.')
    const { user } = await requireCurrentSession('listMyLive')
    const { data, error } = await supabase
      .from('live_sessions')
      .select('id, title, mode, state, category, visibility, viewers_count, started_at, ended_at, created_at')
      .eq('host_id', user.id)
      .order('created_at', { ascending: false })
      .limit(100)
    if (error) throw parseSupabaseError(error, 'listMyLive')
    return (data || []).map((row) => ({
      id: row.id,
      kind: 'liveActivity',
      userId: user.id,
      relationship: 'Wewe',
      ageMinutes: row.created_at ? Math.max(0, Math.floor((Date.now() - new Date(row.created_at).getTime()) / 60000)) : 0,
      text: row.title,
      live: {
        // An ended session has no stored recording in this schema, so do not label it playable.
        state: row.state,
        mode: row.mode,
        title: row.title,
        host: 'Wewe',
        viewers: row.viewers_count || 0,
        when: row.ended_at || row.started_at || row.created_at,
      },
      source: 'liveSession',
      filters: ['live'],
      stats: { reactions: 0, comments: 0, shares: 0 },
      mine: true,
      liveRunning: row.state === 'live',
    }))
  },

  /* ── WRITE: Add status/story ─────────────────────────────── */
  async addStatus(st = {}) {
    if (!isSupabaseLive) return null
    if (!supabase) throw new NetworkError('Supabase client haijasanidiwa')

    const draft = validateStatusDraft(st)
    const tone = st.tone || 'green'
    if (!STATUS_TONES.has(tone)) throw new ValidationError('Rangi ya status haikubaliki.')

    const user = await requireStatusUser('addStatus')
    // Cloudinary: media ya status inakwenda Cloudinary; statuses.media_url inahifadhi URL
    // na media_path inabaki NULL (sharti la statuses_content_check, migration 017).
    const useCloudinary = Boolean(st.file) && cloudinaryConfig.mode !== 'off'
    if (st.file && !useCloudinary && !supabase?.storage) {
      throw new SchemaError('Supabase Storage client haijaandaliwa na Cloudinary haijawekwa. Status media haiwezi kupakiwa.')
    }
    const mediaPath = st.file && !useCloudinary ? `${user.id}/${makeStatusMediaName(st.file)}` : null
    let uploaded = false
    let cloudAsset = null

    try {
      if (useCloudinary) {
        cloudAsset = await uploadMediaToCloudinary(st.file, {
          mediaType: draft.mediaType,
          maxBytes: STATUS_MAX_MEDIA_BYTES,
          purpose: 'status',
        })
      } else if (st.file) {
        const { error: uploadError } = await supabase.storage
          .from(STATUS_MEDIA_BUCKET)
          .upload(mediaPath, st.file, {
            cacheControl: String(STATUS_SIGNED_URL_TTL),
            contentType: normalizeMimeType(st.file.type),
            upsert: false,
          })
        if (uploadError) throw statusStorageError(uploadError, 'addStatus.upload')
        uploaded = true
      }

      const { data: status, error } = await supabase
        .from('statuses')
        .insert({
          user_id: user.id,
          media_url: cloudAsset ? cloudAsset.url : null,
          media_path: mediaPath,
          media_type: draft.mediaType,
          text: draft.text,
          tone,
        })
        .select(STATUS_SELECT)
        .single()

      if (error) throw error
      if (!status) throw new Error('Database haikurudisha status iliyohifadhiwa.')

      let mediaUrl = cloudAsset ? cloudAsset.url : null
      let mediaWarning = false
      if (mediaPath) {
        try {
          const { data: signed, error: signingError } = await supabase.storage
            .from(STATUS_MEDIA_BUCKET)
            .createSignedUrl(mediaPath, statusUrlTtl(status.expires_at))
          if (signingError) throw signingError
          mediaUrl = signed?.signedUrl || null
          mediaWarning = !mediaUrl
        } catch (signingError) {
          // Upload na database row vimeshafaulu; kusaini upya kutajaribiwa kwenye read.
          mediaWarning = true
          console.warn('[ContentRepo:addStatus] Status saved; media URL will be retried on read.')
        }
      }

      return {
        ...mapSupabaseStatus(status, { currentUserId: user.id, mediaUrl }),
        mediaWarning,
      }
    } catch (error) {
      if (uploaded && mediaPath) {
        try {
          const { error: cleanupError } = await supabase.storage
            .from(STATUS_MEDIA_BUCKET)
            .remove([mediaPath])
          if (cleanupError) console.warn('[ContentRepo:addStatus] Uploaded status media cleanup failed.')
        } catch {
          console.warn('[ContentRepo:addStatus] Uploaded status media cleanup failed.')
        }
      }
      if (cloudAsset) {
        // Unsigned Cloudinary haiwezi kufuta asset; inaripotiwa ili ifuatiliwe.
        console.warn('[ContentRepo:addStatus] Cloudinary asset uploaded but status not saved; asset needs manual cleanup.', cloudAsset.publicId)
      }
      throwStatusError(error, 'addStatus')
    }
  },

  /* ── WRITE: Delete own status ─────────────────────────────── */
  async deleteStatus(statusId) {
    if (!isSupabaseLive) return { deleted: false, id: statusId }
    if (!supabase) throw new NetworkError('Supabase client haijasanidiwa')
    if (!statusId) return { deleted: false, id: statusId }

    const user = await requireStatusUser('deleteStatus')
    try {
      const { data: status, error: lookupError } = await supabase
        .from('statuses')
        .select('id, user_id, media_path')
        .eq('id', statusId)
        .maybeSingle()
      if (lookupError) throw lookupError
      if (!status) return { deleted: false, id: statusId, persistence: 'supabase' }
      if (status.user_id !== user.id) throw new RLSError('Unaweza kufuta status yako mwenyewe tu.')

      const { data: deleted, error: deleteError } = await supabase
        .from('statuses')
        .delete()
        .eq('id', statusId)
        .eq('user_id', user.id)
        .select('id')
        .maybeSingle()
      if (deleteError) throw deleteError
      if (!deleted) throw new RLSError('Status haikupatikana au huna ruhusa ya kuifuta.')

      let mediaCleanupPending = false
      if (status.media_path) {
        try {
          const { error: cleanupError } = await supabase.storage
            .from(STATUS_MEDIA_BUCKET)
            .remove([status.media_path])
          mediaCleanupPending = Boolean(cleanupError)
        } catch {
          mediaCleanupPending = true
        }
        if (mediaCleanupPending) {
          // Database row imefutwa; Storage policy inazuia tena kusoma faili orphan.
          console.warn('[ContentRepo:deleteStatus] Status row deleted; media cleanup is pending.')
        }
      }

      return { deleted: true, id: statusId, persistence: 'supabase', mediaCleanupPending }
    } catch (error) {
      throwStatusError(error, 'deleteStatus')
    }
  },

  async privatePublishGate(spaceId, kind, visibility = 'private') {
    const { data, error } = await supabase.rpc('private_channel_can_publish', {
      p_space: spaceId,
      p_kind: kind || 'text',
      p_visibility: visibility,
    })
    if (error) throw new ValidationError(error.message || 'Uchapishaji umekataliwa.')
    if (!data?.ok) {
      const err = new ValidationError(data?.code || 'Uchapishaji umekataliwa.')
      err.code = data?.code || 'denied'
      throw err
    }
    return data
  },

  async privateManageGate(spaceId, postId, action) {
    const { data, error } = await supabase.rpc('private_channel_can_manage_post', {
      p_space: spaceId,
      p_post: postId,
      p_action: action,
    })
    if (error) throw new ValidationError(error.message || 'Kitendo kimekataliwa.')
    if (!data?.ok) {
      const err = new ValidationError(data?.code || 'Kitendo kimekataliwa.')
      err.code = data?.code || 'denied'
      throw err
    }
    return data
  },

  async editPost(spaceId, postId, patch = {}) {
    if (patch.userId || patch.authorId || patch.author_id) {
      const err = new ValidationError('actor_mismatch')
      err.code = 'actor_mismatch'
      return { changed: false, reason: 'actor_mismatch' }
    }
    const { data, error } = await supabase.rpc('private_channel_edit_post', {
      p_space: spaceId,
      p_post: postId,
      p_text: typeof patch.text === 'string' ? patch.text : null,
      p_kind: patch.kind || null,
      p_clear_media: false,
    })
    if (error || !data?.ok) return { changed: false, reason: data?.code || 'denied' }
    return { changed: true, id: postId, authorId: data.authorId, visibility: 'private' }
  },

  async setPostPin(spaceId, postId, pinned = true) {
    const { data, error } = await supabase.rpc('private_channel_set_pin', {
      p_space: spaceId,
      p_post: postId,
      p_pinned: pinned === true,
    })
    if (error || !data?.ok) return { changed: false, reason: data?.code || 'denied' }
    return { changed: true, pinned: pinned === true }
  },

  async setPostVisibility(spaceId, postId, visibility) {
    if (visibility !== 'private') return { changed: false, reason: 'visibility_denied', visibility: 'private' }
    try {
      await this.privatePublishGate(spaceId, 'text', 'private')
    } catch (err) {
      return { changed: false, reason: err.code || 'denied', visibility: 'private' }
    }
    return { changed: false, reason: 'unchanged', visibility: 'private' }
  },

  async setPostSchedule(spaceId, postId, when) {
    const { data, error } = await supabase.rpc('private_channel_can_schedule', {
      p_space: spaceId,
      p_kind: 'text',
    })
    if (error) return { changed: false, reason: 'unavailable', worker: false, automatic: false }
    return { changed: false, reason: data?.code || 'schedule_unsupported', worker: false, automatic: false }
  },

  async publishScheduledPost(spaceId, postId) {
    const { data, error } = await supabase.rpc('private_channel_can_schedule', {
      p_space: spaceId,
      p_kind: 'text',
    })
    if (error || data?.code === 'not_private') return { changed: false, reason: data?.code || 'unavailable', worker: false, automatic: false }
    return { changed: false, reason: data?.ok ? 'schedule_unsupported' : (data?.code || 'denied'), worker: false, automatic: false }
  },

  async attachPostMedia(spaceId, postId, draft = {}) {
    try {
      await this.privatePublishGate(spaceId, draft.kind || 'image', 'private')
    } catch (err) {
      return { changed: false, reason: err.code || 'denied' }
    }
    const err = new ValidationError('Chagua faili halisi na tumia Storage. Hakuna upload iliyokamilika.')
    err.code = 'media_unavailable'
    throw err
  },

  async removePostMedia(spaceId, postId) {
    const { data, error } = await supabase.rpc('private_channel_edit_post', {
      p_space: spaceId,
      p_post: postId,
      p_text: null,
      p_kind: null,
      p_clear_media: true,
    })
    if (error || !data?.ok) return { changed: false, reason: data?.code || 'denied' }
    return { changed: true, media: null, authorId: data.authorId }
  },

  async associatePost(spaceId, postId, targetSpaceId) {
    const { data, error } = await supabase.rpc('private_channel_can_publish', {
      p_space: spaceId,
      p_kind: 'text',
      p_visibility: 'private',
    })
    if (error || !data?.ok) return { changed: false, reason: data?.code || 'denied' }
    if (targetSpaceId && targetSpaceId !== spaceId) return { changed: false, reason: 'cross_channel' }
    return { changed: false, reason: 'same-channel', spaceId }
  },

  async setPostStatus() {
    return { changed: false, reason: 'unsupported', worker: false }
  },

  async duplicatePost() {
    return { changed: false, reason: 'unsupported', worker: false }
  },

  async removeSpacePost(spaceId, postId) {
    const { data, error } = await supabase.rpc('private_channel_unlink_post', {
      p_space: spaceId,
      p_post: postId,
    })
    if (error || !data?.ok) return { removed: false, reason: data?.code || 'denied' }
    return { removed: true }
  },

  /* ── Missing methods from live method coverage ───────────────── */

  async getGlobalMedia(spaceId) {
    if (!isSupabaseLive || !supabase) throw new NetworkError('Orodha ya media ya channel haipatikani bila Supabase.')
    const { data, error } = await supabase.rpc('private_channel_list_media', {
      p_space: spaceId,
    })
    if (error) throw handleError(error, 'getGlobalMedia')
    if (!data?.ok) throw rpcFailure('getGlobalMedia', data, 'Orodha ya media haikupatikana.')
    const items = Array.isArray(data.media) ? data.media : []
    return { items, total: items.length }
  },

  async getMediaRequest(spaceId, requestId) {
    if (!isSupabaseLive || !supabase) throw new NetworkError('Ombi la media halipatikani bila Supabase.')
    const { data, error } = await supabase.rpc('private_channel_get_media_request', {
      p_space: spaceId,
      p_request_id: requestId,
    })
    if (error) throw handleError(error, 'getMediaRequest')
    if (!data?.ok) throw rpcFailure('getMediaRequest', data, 'Ombi la media halikupatikana.')
    return data
  },

  async getPublishing(spaceId) {
    if (!isSupabaseLive || !supabase) throw new NetworkError('Mipangilio ya uchapishaji haipatikani bila Supabase.')
    const { data, error } = await supabase.rpc('private_channel_get_publishing', {
      p_space: spaceId,
    })
    if (error) throw handleError(error, 'getPublishing')
    if (!data?.ok) throw rpcFailure('getPublishing', data, 'Mipangilio ya uchapishaji haikupatikana.')
    const config = data.config && typeof data.config === 'object' ? data.config : {}
    return { enabled: Object.keys(config).length > 0, config }
  },

  /* Repost kwenye live = rekodi halisi kwenye jedwali la `shares`
     (trigger huongeza posts.shares_count). Kosa lolote linarushwa —
     hakuna { ok:false } inayoonekana kama mafanikio kwenye UI. */
  async repost(itemId, options = {}) {
    if (!isSupabaseLive || !supabase) throw new NetworkError('Huduma ya mtandao haipatikani (repost).')
    if (!itemId) throw new ValidationError('Chapisho halijulikani.')
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) throw new AuthError('Ingia kwanza ili kushirikisha upya.')

    const { data: post, error: postErr } = await supabase
      .from('posts')
      .select('id')
      .eq('id', itemId)
      .maybeSingle()
    if (postErr) throw handleError(postErr, 'repost')
    if (!post) throw new ValidationError('Chapisho halikupatikana au huna ruhusa ya kukiona.')

    const { error } = await supabase
      .from('shares')
      .insert({
        post_id: itemId,
        user_id: user.id,
        platform: 'pasihai',
        message: options.message || null,
      })
    if (error) throw handleError(error, 'repost')
    return { ok: true, shared: true, kind: 'share_record' }
  },

  async requestMediaDistribution() {
    /* Migration 075's RPC returns a generated ID but stores no request row.
       Throwing keeps the placeholder from being shown as a real request. */
    throw liveUnavailable(
      'requestMediaDistribution',
      'Ombi la kusambaza media halijahifadhiwa server-side bado.',
    )
  },

  async setGlobalMedia() {
    /* Migration 074's RPC validates the post but persists no feature/pin state. */
    throw liveUnavailable(
      'setGlobalMedia',
      'Kuweka/kuondoa media kwenye orodha ya umma hakuhifadhiwi server-side bado.',
    )
  },

  async setPublishing(spaceId, config) {
    if (!isSupabaseLive || !supabase) throw new NetworkError('Mabadiliko ya uchapishaji hayapatikani bila Supabase.')
    const { data, error } = await supabase.rpc('private_channel_set_publishing', {
      p_space: spaceId,
      p_config: config || {},
    })
    if (error) throw handleError(error, 'setPublishing')
    if (!data?.ok) throw rpcFailure('setPublishing', data, 'Mabadiliko ya uchapishaji yamekataliwa.')
    return { ok: true, publishing: data.publishing || null }
  },
}
