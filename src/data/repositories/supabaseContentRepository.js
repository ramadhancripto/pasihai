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

import { supabase, isSupabaseLive } from '../../lib/supabaseClient.js'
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
  POST_MEDIA_BUCKET,
  POST_MEDIA_SIGNED_URL_TTL,
  PostMediaConfigurationError,
  validatePostMediaFile,
} from '../../utils/postMedia.js'
import { STATUS_MAX_MEDIA_BYTES, validateStatusDraft } from '../../utils/statusMedia.js'
import { offlineActions } from '../../utils/offlineActions.js'
import { contentCache } from '../../utils/contentCache.js'

const STATUS_MEDIA_BUCKET = 'pasihai-status-media'
const STATUS_SIGNED_URL_TTL = 24 * 60 * 60
const STATUS_TONES = new Set(['green', 'blue', 'gold', 'plum'])
const STATUS_SELECT = 'id, user_id, media_url, media_path, media_type, text, tone, created_at, expires_at, author:profiles!statuses_user_id_fkey(user_id, username, display_name, entity_type, avatar_tone, verified)'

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
  const extension = extensionByType[file.type]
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
  async listFeed() {
    if (!isSupabaseLive) return [] // Mock mode: rudisha []
    if (!supabase) {
      throw new NetworkError('Supabase client haijasanidiwa')
    }

    // Jaribu kusoma kutoka server kwanza
    try {
      const { data, error } = await supabase
        .from('posts')
        .select('*')
        .is('deleted_at', null)
        .order('created_at', { ascending: false })
        .limit(50)

      if (error) {
        throw parseSupabaseError(error, 'listFeed')
      }

      const postRows = await signPostMediaRows(data || [], 'listFeed.media')
      const feed = mapSupabaseFeed({ posts: postRows })
      
      // Hifadhi kwenye cache kwa offline access
      // Cache ni msaada tu: ikishindwa (IndexedDB haipo — privacy mode/SSR) operation halisi isifeli.
      await contentCache.cacheFeed(feed).catch((e) => console.warn('[ContentRepo] cache imeshindwa:', e?.message))
      
      return feed
    } catch (err) {
      // Kama ni network error, jaribu kusoma kutoka cache
      if (err instanceof NetworkError) {
        console.log('[ContentRepo] Network error, reading from cache')
        const cached = await contentCache.getFeed()
        if (cached && cached.length > 0) {
          console.log(`[ContentRepo] Returning ${cached.length} cached posts`)
          return cached
        }
      }
      // Schema error (PGRST205) — table doesn't exist yet, return empty
      if (err?.code === 'SCHEMA_ERROR') {
        console.warn('[ContentRepo] listFeed: schema not ready, returning empty')
        return []
      }
      // Rudisha error kama hakuna cache
      throw err
    }
  },

  /* ── READ: Posts za mtumiaji mwenyewe ───────────────────── */
  async listMyPosts() {
    if (!isSupabaseLive) return []
    if (!supabase) {
      throw new NetworkError('Supabase client haijasanidiwa')
    }

    const { data: { user } } = await supabase.auth.getUser()
    if (!user) return [] // Halali: hakuna user aliyelogin

    const { data, error } = await supabase
      .from('posts')
      .select('*')
      .eq('author_id', user.id)
      .is('deleted_at', null)
      .order('created_at', { ascending: false })
      .limit(50)

    if (error) {
      const parsed = parseSupabaseError(error, 'listMyPosts')
      if (parsed?.code === 'SCHEMA_ERROR') return []
      throw parsed
    }

    const postRows = await signPostMediaRows(data || [], 'listMyPosts.media')
    return mapSupabaseFeed({ posts: postRows })
  },

  /* ── READ: Items zilizofichwa ───────────────────────────── */
  async listHidden() {
    if (!isSupabaseLive) return []
    if (!supabase) {
      throw new NetworkError('Supabase client haijasanidiwa')
    }

    try {
      const { data: { user } } = await supabase.auth.getUser()
      if (!user) return []

      const { data, error } = await supabase
        .from('hidden_items')
        .select('post_id')
        .eq('user_id', user.id)

      if (error) throw error

      return (data || []).map((row) => row.post_id)
    } catch (err) {
      handleError(err, 'listHidden')
      return []
    }
  },

  /* ── READ: Items zilizopendwa (likes) ───────────────────── */
  async listLikes() {
    if (!isSupabaseLive || !supabase) return []

    try {
      const { data: { user } } = await supabase.auth.getUser()
      if (!user) return []

      const { data, error } = await supabase
        .from('reactions')
        .select('post_id')
        .eq('user_id', user.id)

      if (error) throw error
      return (data || []).map((row) => row.post_id)
    } catch (err) {
      handleError(err, 'listLikes')
      return []
    }
  },

  /* ── READ: Items zilizohifadhiwa (bookmarks) ────────────── */
  async listSaved() {
    if (!isSupabaseLive || !supabase) return []

    try {
      const { data: { user } } = await supabase.auth.getUser()
      if (!user) return []

      // Bookmarks zina ref_type na ref_id (post au entity)
      const { data, error } = await supabase
        .from('bookmarks')
        .select('ref_id, ref_type, created_at')
        .eq('user_id', user.id)
        .order('created_at', { ascending: false })

      if (error) throw error

      // Rudisha format inayolingana na mockContentRepository.listSaved()
      return (data || []).map((row) => ({
        id: row.ref_id,
        kind: row.ref_type, // 'post' au 'entity'
        text: '', // Itajazwa na service layer kwa enrichFeedItems
        author: '', // Itajazwa na service layer
        at: new Date(row.created_at).toLocaleDateString(),
      }))
    } catch (err) {
      handleError(err, 'listSaved')
      return []
    }
  },

  /* ── READ: Kura za polls ────────────────────────────────── */
  async listVotes() {
    // Phase A haina poll_votes table — rudisha empty object
    return {}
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
      if (!channelErr && channelRead?.code !== 'not_private') {
        if (!channelRead?.ok) return []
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
            shares_count, created_at, deleted_at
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
      // Schema error (PGRST205) — table doesn't exist yet, return empty
      if (err?.code === 'SCHEMA_ERROR') {
        console.warn('[ContentRepo] listSpacePosts: schema not ready, returning empty')
        return []
      }
      if (err instanceof PASIHAIError) throw err
      handleError(err, 'listSpacePosts')
      return []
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
      const err = new ValidationError(error?.message || 'Ushirikiano umekataliwa.')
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

  /* ── WRITE: Toggle like/reaction ─────────────────────────── */
  async toggleLike(itemId, options = {}) {
    if (!isSupabaseLive) return false // Mock mode: rudisha false
    if (!supabase) {
      throw new NetworkError('Supabase client haijasanidiwa')
    }

    let privatePost = false
    try {
      const gate = await this.gatePrivateInteraction(itemId, 'reaction')
      privatePost = gate?.code !== 'not_private'
      const { data: { user } } = await supabase.auth.getUser()
      if (!user) {
        if (privatePost) {
          const err = new ValidationError('Ingia kwanza.')
          err.code = 'unauthenticated'
          throw err
        }
        return false
      }

      // Check if already liked
      const { data: existing } = await supabase
        .from('reactions')
        .select('user_id')
        .eq('user_id', user.id)
        .eq('post_id', itemId)
        .single()

      if (existing) {
        // Unlike - DELETE ni idempotent, hakuna haja ya idempotency_key
        const { error } = await supabase
          .from('reactions')
          .delete()
          .eq('user_id', user.id)
          .eq('post_id', itemId)

        if (error) {
          throw parseSupabaseError(error, 'toggleLike:unlike')
        }
        return false // Now unliked
      } else {
        // Like - INSERT inahitaji idempotency_key
        const insertData = {
          user_id: user.id,
          post_id: itemId,
          emoji: 'like',
        }

        if (options.idempotencyKey) {
          insertData.idempotency_key = options.idempotencyKey
        }

        const { error } = await supabase
          .from('reactions')
          .insert(insertData)

        if (error) {
          // Angalia kama ni duplicate (idempotency conflict)
          if (error.code === '23505' && options.idempotencyKey) {
            // Duplicate detected - like tayari ipo
            console.log('[ContentRepo] Duplicate like detected, already liked')
            return true // Already liked
          }
          throw parseSupabaseError(error, 'toggleLike:like')
        }
        return true // Now liked
      }
    } catch (err) {
      if (privatePost || (err?.code && err.code !== 'LIVE_NOT_IMPLEMENTED' && !(err instanceof NetworkError))) throw err
      // Kama ni network error na sio syncMode, andika offline
      if (!options.skipOffline && (err instanceof NetworkError || (typeof navigator !== 'undefined' && navigator.onLine === false))) {
        console.log('[ContentRepo] Network error, using offline actions for toggleLike')
        const { outboxManager } = await import('../../utils/outboxManager.js')
        await outboxManager.enqueue({
          type: 'toggleLike',
          payload: { postId: itemId },
          priority: 5, // Lower priority kuliko posts/comments
        })
        // Rudisha optimistic response
        return true // Assume liked
      }
      throw err
    }
  },

  /* ── WRITE: Toggle save/bookmark ─────────────────────────── */
  async toggleSaved(item, options = {}) {
    if (!isSupabaseLive) return false
    if (!supabase) {
      throw new NetworkError('Supabase client haijasanidiwa')
    }

    try {
      const { data: { user } } = await supabase.auth.getUser()
      if (!user) return false

      const itemId = item.id || item
      const refType = item.source === 'reel' ? 'post' : 'post'

      // Check if already saved
      const { data: existing } = await supabase
        .from('bookmarks')
        .select('id')
        .eq('user_id', user.id)
        .eq('ref_type', refType)
        .eq('ref_id', itemId)
        .single()

      if (existing) {
        // Unsave - DELETE ni idempotent
        const { error } = await supabase
          .from('bookmarks')
          .delete()
          .eq('user_id', user.id)
          .eq('ref_type', refType)
          .eq('ref_id', itemId)

        if (error) {
          throw parseSupabaseError(error, 'toggleSaved:unsave')
        }
        return false // Now unsaved
      } else {
        // Save - INSERT inahitaji idempotency_key
        const insertData = {
          user_id: user.id,
          ref_type: refType,
          ref_id: itemId,
        }

        if (options.idempotencyKey) {
          insertData.idempotency_key = options.idempotencyKey
        }

        const { error } = await supabase
          .from('bookmarks')
          .insert(insertData)

        if (error) {
          // Angalia kama ni duplicate
          if (error.code === '23505' && options.idempotencyKey) {
            console.log('[ContentRepo] Duplicate bookmark detected, already saved')
            return true // Already saved
          }
          throw parseSupabaseError(error, 'toggleSaved:save')
        }
        return true // Now saved
      }
    } catch (err) {
      // Kama ni network error na sio syncMode, andika offline
      if (!options.skipOffline && (err instanceof NetworkError || (typeof navigator !== 'undefined' && navigator.onLine === false))) {
        console.log('[ContentRepo] Network error, using offline actions for toggleSaved')
        const { outboxManager } = await import('../../utils/outboxManager.js')
        await outboxManager.enqueue({
          type: 'toggleSaved',
          payload: { item },
          priority: 5,
        })
        return true // Assume saved
      }
      throw err
    }
  },

  async isSaved(id) {
    const saved = await this.listSaved()
    return saved.some((item) => item.id === id)
  },

  async isLiked(id) {
    const likes = await this.listLikes()
    return likes.includes(id)
  },

  /* ── READ: List comments for a post ──────────────────────── */
  async listComments(itemId, { myId } = {}) {
    if (!isSupabaseLive || !supabase) {
      // Return empty array in mock mode instead of throwing
      return []
    }

    try {
      const { data: privateComments, error: privateErr } = await supabase.rpc('private_channel_list_comments', {
        p_post: itemId,
      })
      if (privateErr) {
        const err = new ValidationError(privateErr.message || 'Maoni hayapatikani.')
        err.code = 'unavailable'
        err.privateChannel = true
        throw err
      }
      if (privateComments?.code !== 'not_private') {
        if (!privateComments?.ok) {
          const err = new ValidationError('Maoni hayapatikani.')
          err.code = privateComments?.code || 'unavailable'
          err.privateChannel = true
          throw err
        }
        return (privateComments.comments || []).map((c) => normaliseComment(c, myId))
      }
      const { data, error } = await supabase
        .from('comments')
        .select(`
          id,
          text,
          author_id,
          parent_id,
          created_at,
          author:profiles!author_id(user_id, username, display_name, avatar_tone)
        `)
        .eq('post_id', itemId)
        .is('deleted_at', null)
        .order('created_at', { ascending: true })

      if (error) throw error

      const comments = (data || []).map((c) => normaliseComment(c, myId))

      // Hifadhi kwenye cache
      for (const comment of comments) {
        // Cache ni msaada tu: ikishindwa (IndexedDB haipo — privacy mode/SSR) operation halisi isifeli.
        await contentCache.cacheComment(comment).catch((e) => console.warn('[ContentRepo] cache imeshindwa:', e?.message))
      }

      return comments
    } catch (err) {
      if (err?.privateChannel) throw err
      // Kama ni network error, jaribu cache ya maoni ya umma pekee.
      if (err instanceof NetworkError) {
        console.log('[ContentRepo] Network error on listComments, reading from cache')
        const cached = await contentCache.getComments(itemId)
        if (cached && cached.length > 0) return cached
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
    if (!isSupabaseLive || !supabase) {
      // Return empty result in mock mode instead of throwing
      return null
    }

    let privatePost = false
    try {
      const { data: { user } } = await supabase.auth.getUser()
      if (!user) {
        const err = new ValidationError('Ingia kwanza.')
        err.code = 'unauthenticated'
        throw err
      }
      const mentions = await this.resolvePrivateMentionIds(itemId, text, options.mentionedUserIds)
      privatePost = mentions.private
      if (!privatePost) await this.gatePrivateInteraction(itemId, 'comment')

      // Andaa data ya INSERT
      const insertData = {
        post_id: itemId,
        author_id: user.id,
        text: text.trim(),
        parent_id: options.parentId || null,
        mentioned_user_ids: mentions.ids?.length ? mentions.ids : null,
      }

      // Ongeza idempotency_key kama ipo (kuzuia duplicates)
      if (options.idempotencyKey) {
        insertData.idempotency_key = options.idempotencyKey
      }

      const { data: comment, error } = await supabase
        .from('comments')
        .insert(insertData)
        .select('id, text, author_id, created_at')
        .single()

      if (error) {
        // Angalia kama ni duplicate (idempotency conflict)
        if (error.code === '23505' && options.idempotencyKey) {
          // Duplicate detected - jaribu kupata comment iliyopo
          console.log('[ContentRepo] Duplicate comment detected, fetching existing')
          const { data: existing } = await supabase
            .from('comments')
            .select('id, text, author_id, created_at')
            .eq('idempotency_key', options.idempotencyKey)
            .single()
          
          if (existing) {
            return {
              id: existing.id,
              text: existing.text,
              userId: existing.author_id,
              createdAt: existing.created_at,
            }
          }
        }
        throw parseSupabaseError(error, 'addComment')
      }

      const result = {
        id: comment.id,
        text: comment.text,
        userId: comment.author_id,
        createdAt: comment.created_at,
      }

      // Hifadhi kwenye cache
      // Cache ni msaada tu: ikishindwa (IndexedDB haipo — privacy mode/SSR) operation halisi isifeli.
      await contentCache.cacheComment(result).catch((e) => console.warn('[ContentRepo] cache imeshindwa:', e?.message))

      return normaliseComment(result, user.id)
    } catch (err) {
      if (privatePost || err?.code) throw err
      // Kama ni network error na sio syncMode, andika offline
      if (!options.skipOffline && (err instanceof NetworkError || (typeof navigator !== 'undefined' && navigator.onLine === false))) {
        console.log('[ContentRepo] Network error, using offline actions')
        const offlineComment = await offlineActions.addComment(itemId, text)
        return offlineComment
      }
      throw err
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
    // Supabase Storage inahitajika tu kama Cloudinary HAIJASANIDIWA na kuna faili.
    const useCloudinaryForPost = file && cloudinaryConfig.mode !== 'off'
    if (file && !useCloudinaryForPost && !supabase?.storage) {
      throw new NetworkError('Supabase Storage haijasanidiwa na Cloudinary haijawekwa. Pakia media haiwezekani.')
    }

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
      const { data: authData, error: authError } = await supabase.auth.getUser()
      if (authError) throw parseSupabaseError(authError, 'addPost.auth')
      const user = authData?.user
      if (!user) {
        if (file) throw new AuthError('Ingia kwenye akaunti yako kabla ya kupakia picha au video.')
        return null
      }

      let kind = normalizedKind === 'photo' ? 'image' : normalizedKind
      if (draft.pollQuestion) kind = 'poll'
      if (file) kind = normalizedKind === 'reel' ? 'reel' : fileDetails.mediaType
      const mediaMeta = { ...(draft.mediaMeta || {}) }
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

      if (file && cloudinaryConfig.mode !== 'off') {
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
        text: draft.text || null,
        media_url: file ? (cloudAsset ? cloudAsset.url : null) : mediaUrl,
        media_path: uploadedPath,
        media_meta: mediaMeta,
        poll_question: draft.pollQuestion || null,
        visibility: privatePublish ? 'private' : (draft.visibility || 'public'),
      }
      if (options.idempotencyKey) insertData.idempotency_key = options.idempotencyKey

      const selectColumns = 'id, kind, text, media_url, media_path, media_meta, poll_question, visibility, created_at'
      if (privatePublish) {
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
            .select('id, kind, text, media_url, media_path, media_meta, visibility, created_at')
            .eq('idempotency_key', options.idempotencyKey)
            .single()
          if (existingError) throw parseSupabaseError(existingError, 'addPost.idempotency')
          if (existing) {
            await removeUnattachedMedia()
            const signedExisting = await signPostMediaRow(existing, 'addPost.idempotency.media')
            return {
              id: signedExisting.id,
              kind: signedExisting.kind,
              text: signedExisting.text,
              mediaUrl: signedExisting.media_url,
              mediaMeta: signedExisting.media_meta || {},
              visibility: signedExisting.visibility,
              createdAt: signedExisting.created_at,
            }
          }
        }
        if (/media_path|column/i.test(error.message || '')) {
          throw new SchemaError(
            'Schema ya post media haijawekwa. Tumia supabase/migrations/018_post_media_storage_rls.sql kwenye Supabase.',
            { originalError: error },
          )
        }
        throw parseSupabaseError(error, 'addPost')
      }
      if (!post) throw new Error('Database haikurudisha chapisho lililohifadhiwa.')
      postInserted = true

      const result = {
        id: post.id,
        kind: post.kind,
        text: post.text,
        mediaUrl: mediaUrl || post.media_url,
        mediaMeta: post.media_meta || mediaMeta,
        visibility: post.visibility,
        createdAt: post.created_at,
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
      if (!privateAttempt && !file && !options.skipOffline && (error instanceof NetworkError || (typeof navigator !== 'undefined' && navigator.onLine === false))) {
        console.log('[ContentRepo] Network error, using offline actions')
        return offlineActions.addPost(draft)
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
      const { data: existing } = await supabase
        .from('hidden_items')
        .select('user_id')
        .eq('user_id', user.id)
        .eq('post_id', id)
        .single()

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
      handleError(err, 'hideItem')
      return false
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
    } catch (err) {
      handleError(err, 'saveEntity')
      return false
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
    } catch (err) {
      handleError(err, 'listSavedEntities')
      return []
    }
  },

  async joinLive(id) {
    if (!isSupabaseLive || !supabase) return false
    try {
      const { data: { user } } = await supabase.auth.getUser()
      if (!user) return false

      const { error } = await supabase
        .from('live_sessions')
        .update({ viewers_count: supabase.raw('viewers_count + 1') })
        .eq('id', id)
        .eq('state', 'live')

      if (error) throw error
      return true
    } catch (err) {
      handleError(err, 'joinLive')
      return false
    }
  },

  async listJoinedLive() {
    if (!isSupabaseLive || !supabase) return []
    try {
      const { data: { user } } = await supabase.auth.getUser()
      if (!user) return []

      // Would need a live_session_viewers table to track joined sessions
      // For now, return empty
      return []
    } catch (err) {
      handleError(err, 'listJoinedLive')
      return []
    }
  },

  /* ── WRITE: Vote on poll ─────────────────────────────────── */
  async votePoll(itemId, optionId) {
    if (!isSupabaseLive || !supabase) return null

    try {
      const { data: { user } } = await supabase.auth.getUser()
      if (!user) return null

      // Delete any existing vote for this poll
      await supabase
        .from('poll_votes')
        .delete()
        .eq('user_id', user.id)
        .eq('post_id', itemId)

      // Insert new vote
      const { error } = await supabase
        .from('poll_votes')
        .insert({
          user_id: user.id,
          option_id: optionId,
          post_id: itemId,
        })

      if (error) throw error
      return { optionId }
    } catch (err) {
      handleError(err, 'votePoll')
      return null
    }
  },

  /* ── WRITE: Start live session ───────────────────────────── */
  async startLive(mode) {
    // Phase 1C — rudisha null (live_sessions table inahitaji migration 015)
    return null
  },

  /* ── WRITE: End live session ─────────────────────────────── */
  async endLive(id) {
    // Phase 1C — rudisha false
    return false
  },

  /* ── READ: List my live sessions ─────────────────────────── */
  async listMyLive() {
    // Phase 1C — rudisha empty array
    return []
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
            contentType: st.file.type,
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
    if (!isSupabaseLive || !supabase) return { items: [], total: 0 }
    try {
      const { data, error } = await supabase.rpc('private_channel_list_media', {
        p_space: spaceId,
      })
      if (error) throw error
      if (!data?.ok) return { items: [], total: 0 }
      return { items: data.media || [], total: (data.media || []).length }
    } catch (err) {
      handleError(err, 'getGlobalMedia')
      return { items: [], total: 0 }
    }
  },

  async getMediaRequest(spaceId, requestId) {
    if (!isSupabaseLive || !supabase) return null
    try {
      const { data, error } = await supabase.rpc('private_channel_get_media_request', {
        p_space: spaceId,
        p_request_id: requestId,
      })
      if (error) throw error
      return data || null
    } catch (err) {
      handleError(err, 'getMediaRequest')
      return null
    }
  },

  async getPublishing(spaceId) {
    if (!isSupabaseLive || !supabase) return { enabled: false, config: null }
    try {
      const { data, error } = await supabase.rpc('private_channel_get_publishing', {
        p_space: spaceId,
      })
      if (error) throw error
      return data || { enabled: false, config: null }
    } catch (err) {
      handleError(err, 'getPublishing')
      return { enabled: false, config: null }
    }
  },

  async repost(itemId, options = {}) {
    if (!isSupabaseLive || !supabase) return { ok: false, error: 'not_live' }
    try {
      const { data: { user } } = await supabase.auth.getUser()
      if (!user) return { ok: false, error: 'unauthenticated' }

      // Get the original post
      const { data: post, error: postErr } = await supabase
        .from('posts')
        .select('*')
        .eq('id', itemId)
        .single()
      if (postErr) throw postErr
      if (!post) return { ok: false, error: 'not_found' }

      // Create a share record
      const { error } = await supabase
        .from('shares')
        .insert({
          post_id: itemId,
          user_id: user.id,
          platform: 'pasihai',
          message: options.message || null,
        })

      if (error) throw error
      return { ok: true, shared: true }
    } catch (err) {
      handleError(err, 'repost')
      return { ok: false, error: err?.message || 'failed' }
    }
  },

  async requestMediaDistribution(spaceId, payload = {}) {
    if (!isSupabaseLive || !supabase) return { ok: false, error: 'not_live' }
    try {
      const { data: { user } } = await supabase.auth.getUser()
      if (!user) return { ok: false, error: 'unauthenticated' }

      const { data, error } = await supabase.rpc('private_channel_request_media_distribution', {
        p_space: spaceId,
        p_media_type: payload.mediaType || 'image',
        p_caption: payload.caption || null,
        p_kind: payload.kind || 'post',
      })
      if (error) throw error
      return data || { ok: true }
    } catch (err) {
      handleError(err, 'requestMediaDistribution')
      return { ok: false, error: err?.message || 'failed' }
    }
  },

  async setGlobalMedia(spaceId, mediaId, action) {
    if (!isSupabaseLive || !supabase) return { ok: false, error: 'not_live' }
    try {
      const { data, error } = await supabase.rpc('private_channel_set_global_media', {
        p_space: spaceId,
        p_media_id: mediaId,
        p_action: action, // 'feature' | 'unfeature' | 'pin' | 'unpin'
      })
      if (error) throw error
      return data || { ok: true }
    } catch (err) {
      handleError(err, 'setGlobalMedia')
      return { ok: false, error: err?.message || 'failed' }
    }
  },

  async setPublishing(spaceId, config) {
    if (!isSupabaseLive || !supabase) return { ok: false, error: 'not_live' }
    try {
      const { data, error } = await supabase.rpc('private_channel_set_publishing', {
        p_space: spaceId,
        p_config: config || {},
      })
      if (error) throw error
      return data || { ok: true }
    } catch (err) {
      handleError(err, 'setPublishing')
      return { ok: false, error: err?.message || 'failed' }
    }
  },
}
