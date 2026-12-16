// ══════════════════════════════════════════════════════════════
// PASIHAI — SUPABASE IDENTITY REPOSITORY
//
// Implementation ya identityRepository inayotumia Supabase.
// Inalingana na contract ya mockIdentityRepository.
//
// SUPABASE TABLES:
//   profiles: user_id, username, display_name, avatar_tone, bio,
//             entity_type, verified, friends_count, followers_count,
//             following_count, posts_count, prefs, created_at
//   follows: follower_id, followee_id, created_at
//
// MAPPING:
//   profiles.entity_type → entity.type (person, channel, hub, etc.)
//   profiles.display_name → entity.name
//   profiles.username → entity.handle (with @ prefix)
// ══════════════════════════════════════════════════════════════

import { supabase, isSupabaseLive, getCurrentSession, requireCurrentSession } from '../../lib/supabaseClient.js'
import { AuthError, ConflictError, NetworkError, ValidationError, parseSupabaseError } from '../../utils/errors.js'
import { contentCache } from '../../utils/contentCache.js'
import { sanitizeOrFilterTerm } from './postgrestFilter.js'

/* ── Error handling helper ────────────────────────────────── */
function handleError(error, context) {
  console.error(`[SupabaseIdentityRepository] ${context}:`, error)
  return null
}

/* ── Vocabulary ya ROLE/ACTION (static — haihitaji DB query) ─ */
const ENTITY_VOCABULARY = {
  roles: {
    person: 'Mtu',
    channel: 'Channel',
    hub: 'Hub',
    community: 'Jumuiya',
    group: 'Kikundi',
    business: 'Biashara',
    creator: 'Mbunifu',
  },
  relationships: {
    friend: 'Rafiki',
    following: 'Unafuatilia',
    joined: 'Umejiunga',
    member: 'Mwanachama',
  },
  actions: {
    person: 'Omba urafiki',
    channel: 'Fuata',
    hub: 'Jiunge',
    community: 'Jiunge',
    group: 'Jiunge',
    business: 'Wasiliana',
    creator: 'Fuata',
  },
}

/* ── Supabase profile row → entity object ─────────────────── */
function mapProfileToEntity(row, relationship = null) {
  if (!row) return null

  return {
    id: row.user_id,
    name: row.display_name || row.username,
    handle: `@${row.username}`,
    type: row.entity_type || 'person',
    avatarTone: row.avatar_tone || 'green',
    avatarUrl: row.avatar_url || null,
    coverUrl: row.cover_url || null,
    bio: row.bio || '',
    location: row.location || '',
    prefs: row.prefs && typeof row.prefs === 'object' ? row.prefs : {},
    verified: row.verified || false,
    friends: row.friends_count || 0,
    followers: row.followers_count || 0,
    following: row.following_count || 0,
    posts: row.posts_count || 0,
    relationship,
    stats: [
      { key: 'friends', label: 'Marafiki', value: row.friends_count || 0 },
      { key: 'followers', label: 'Wanaonifuatilia', value: row.followers_count || 0 },
      { key: 'following', label: 'Ninafuatilia', value: row.following_count || 0 },
    ],
    tabs: ['Machapisho', 'Hifadhi', 'Niliyopenda', 'Kuhusu'],
  }
}

/* ── Supabase Identity Repository ─────────────────────────── */
export const supabaseIdentityRepository = {
  /* ── READ: Current user ─────────────────────────────────── */
  async getCurrentUser() {
    if (!isSupabaseLive) return null
    if (!supabase) throw new AuthError('Supabase client haijasanidiwa.')

    let authUser = null
    const cachedForUser = async (userId) => {
      if (!userId) return null
      const cached = await contentCache.getProfile(userId).catch(() => null)
      return cached ? { ...cached, id: userId, userId, type: 'you', _offline: true } : null
    }

    try {
      const { data, error: authError } = await supabase.auth.getUser()
      if (authError?.name === 'AuthSessionMissingError') return null
      if (authError) {
        const session = await getCurrentSession().catch(() => null)
        authUser = session?.user || null
        if (authUser && globalThis.navigator?.onLine === false) {
          const cached = await cachedForUser(authUser.id)
          if (cached) return cached
        }
        throw authError
      }
      authUser = data?.user || null
      if (!authUser) return null

      const { data: profile, error } = await supabase
        .from('profiles')
        .select('*')
        .eq('user_id', authUser.id)
        .maybeSingle()
      if (error) throw error

      let row = profile
      if (!row) {
        const { data: ensured, error: ensureError } = await supabase
          .rpc('ensure_profile', { p_user_id: authUser.id })
          .single()
        if (ensureError) throw ensureError
        if (!ensured) throw new Error('Server haikuunda wala kuthibitisha wasifu.')
        row = ensured
      }

      const result = {
        ...mapProfileToEntity(row),
        type: 'you',
        userId: authUser.id,
        location: row.location || '',
        since: row.created_at
          ? `Mwanachama tangu ${new Date(row.created_at).toLocaleDateString('sw-TZ', { month: 'long', year: 'numeric' })}`
          : 'Mwanachama',
        spaces: [],
      }
      await contentCache.cacheProfile(result).catch(() => {})
      return result
    } catch (error) {
      if (authUser && globalThis.navigator?.onLine === false) {
        const cached = await cachedForUser(authUser.id)
        if (cached) return cached
      }
      throw parseSupabaseError(error, 'getCurrentUser')
    }
  },

  /* ── READ: Single user by ID ────────────────────────────── */
  async getUser(id) {
    if (!id || !isSupabaseLive || !supabase) return null
    const { user } = await requireCurrentSession('getUser')
    let relationship = null
    if (user.id !== id) {
      const { data: follow, error } = await supabase
        .from('follows').select('followee_id').eq('follower_id', user.id).eq('followee_id', id).eq('status', 'accepted').maybeSingle()
      if (error) throw parseSupabaseError(error, 'getUser.follows')
      if (follow) relationship = 'following'
    }
    const { data: profile, error } = await supabase
      .from('profiles').select('*').eq('user_id', id).is('deleted_at', null).maybeSingle()
    if (error) throw parseSupabaseError(error, 'getUser.profiles')
    return mapProfileToEntity(profile, relationship)
  },

  /* ── READ: All users (entities) ─────────────────────────── */
  async listUsers({ ids } = {}) {
    if (!isSupabaseLive || !supabase) return []
    const { user } = await requireCurrentSession('listUsers')
    const requestedIds = Array.isArray(ids) ? [...new Set(ids.filter(Boolean))] : null
    if (requestedIds?.length === 0) return []
    let profileQuery = supabase.from('profiles').select('*').is('deleted_at', null)
    let followQuery = supabase.from('follows').select('followee_id').eq('follower_id', user.id).eq('status', 'accepted')
    if (requestedIds) {
      profileQuery = profileQuery.in('user_id', requestedIds)
      followQuery = followQuery.in('followee_id', requestedIds)
    } else {
      profileQuery = profileQuery.order('display_name').limit(100)
    }
    const [follows, profiles] = await Promise.all([followQuery, profileQuery])
    if (follows.error) throw parseSupabaseError(follows.error, 'listUsers.follows')
    if (profiles.error) throw parseSupabaseError(profiles.error, 'listUsers.profiles')
    const followedIds = new Set((follows.data || []).map((f) => f.followee_id))
    return (profiles.data || []).map((profile) => mapProfileToEntity(profile, followedIds.has(profile.user_id) ? 'following' : null))
  },

  /* ── USERNAME UNIQUENESS (Private Channel · Page1) ─────────
     Ukaguzi wa moja kwa moja kwenye profiles (username au handle).
     Tofauti na searchUsers: makosa ya mtandau HURIUSHIWA hapa —
     hurushwa juu ili UI ionyeshe hali ya "error" na SIITANGAZE
     username kuwa available bila kuhakiki. */
  async findUserByUsername(username) {
    if (!isSupabaseLive || !supabase) return null
    const u = String(username || '')
      .toLowerCase()
      .replace(/^@+/, '')
    if (!u) return null

    /* profiles has no `handle` column — the app-level handle is
       '@' + username (as the mappers and migration 076 build it). */
    const { data: rows, error } = await supabase
      .from('profiles')
      .select('user_id, username, display_name')
      .eq('username', u)
      .is('deleted_at', null)
      .limit(1)
    if (error) throw parseSupabaseError(error, 'findUserByUsername.username')
    const row = rows?.[0] || null
    if (!row) return null
    return {
      id: row.user_id,
      name: row.display_name || '',
      handle: row.username ? `@${row.username}` : '',
    }
  },

  /* ── SEARCH: Users by name/handle (for @mentions) ───────── */
  async searchUsers(query, limit = 8) {
    if (!isSupabaseLive || !supabase) return []
    // Safisha neno kabla ya kuliweka ndani ya .or() (kinga ya filter injection)
    const term = sanitizeOrFilterTerm(query)
    if (term.length < 2) return []

    try {
      const pattern = `%${term}%`
      const { data, error } = await supabase
        .from('profiles')
        .select('user_id, display_name, username, avatar_url, entity_type')
        .or(`display_name.ilike.${pattern},username.ilike.${pattern}`)
        .is('deleted_at', null)
        .limit(limit)

      if (error) throw error

      return (data || []).map((r) => ({
        id: r.user_id,
        name: r.display_name || r.username || 'Mtumiaji',
        handle: r.username ? `@${r.username}` : '',
        avatarUrl: r.avatar_url || null,
        type: r.entity_type || 'person',
      }))
    } catch (err) {
      throw parseSupabaseError(err, 'searchUsers')
    }
  },

  /* ── READ: Channel suggestions ──────────────────────────── */
  async listChannelSuggestions() {
    if (!isSupabaseLive || !supabase) return []

    try {
      // Channels ambazo mtumiaji hafuati
      const { user: currentUser } = await requireCurrentSession('listChannelSuggestions')
      const followedIds = new Set()

      if (currentUser) {
        const { data: follows, error: followsError } = await supabase
          .from('follows')
          .select('followee_id')
          .eq('follower_id', currentUser.id)
        if (followsError) throw parseSupabaseError(followsError, 'listChannelSuggestions.follows')

        for (const follow of follows || []) followedIds.add(follow.followee_id)
      }

      const { data: channels, error } = await supabase
        .from('profiles')
        .select('*')
        .eq('entity_type', 'channel')
        .is('deleted_at', null)
        .order('followers_count', { ascending: false })
        .limit(5)

      if (error) throw error

      return (channels || [])
        .filter((ch) => !followedIds.has(ch.user_id))
        .map((ch) => mapProfileToEntity(ch))
    } catch (err) {
      throw parseSupabaseError(err, 'listChannelSuggestions')
    }
  },

  /* ── READ: Followed user IDs ────────────────────────────── */
  async listFollowed() {
    if (!isSupabaseLive || !supabase) return []
    const { user } = await requireCurrentSession('listFollowed')
    const { data, error } = await supabase.from('follows').select('followee_id')
      .eq('follower_id', user.id).eq('status', 'accepted')
    if (error) throw parseSupabaseError(error, 'listFollowed')
    return (data || []).map((row) => row.followee_id)
  },

  /* ── READ: Is following? ────────────────────────────────── */
  async isFollowing(id) {
    const followed = await this.listFollowed()
    return followed.includes(id)
  },

  /* ── READ: Entity vocabulary ────────────────────────────── */
  async getEntityVocabulary() {
    return ENTITY_VOCABULARY
  },

  /* ══════════════════════════════════════════════════════════
     WRITE OPERATIONS (Phase 1B — haijatekelezwa bado)
     ══════════════════════════════════════════════════════════ */

  /* ── WRITE: Update profile ───────────────────────────────── */
  async updateProfile(patch = {}, options = {}) {
    if (!isSupabaseLive) return null
    if (!options.skipOffline && typeof navigator !== 'undefined' && navigator.onLine === false) {
      const session = await getCurrentSession()
      if (!session?.user?.id) throw new AuthError('Ingia mtandaoni angalau mara moja kabla ya kuhifadhi wasifu offline.')
      const { offlineActions } = await import('../../utils/offlineActions.js')
      return offlineActions.updateProfile(patch)
    }
    if (!supabase) throw new Error('Supabase client haijasanidiwa.')

    try {
      const { user } = await requireCurrentSession('updateProfile')
      if (options.expectedUserId && options.expectedUserId !== user.id) throw new AuthError('Akaunti ya kitendo imebadilika.')
      const safePatch = {}
      const displayName = patch.displayName ?? patch.name
      if (displayName !== undefined) {
        const value = String(displayName).trim()
        if (!value) throw new Error('Jina la wasifu haliwezi kuwa tupu.')
        safePatch.display_name = value
      }
      if (patch.bio !== undefined) safePatch.bio = String(patch.bio).trim()
      /* profiles has no location column (only a review-only proposal in
         supabase/fixes). Writing it failed the whole profile update, so the
         live path drops it — the UI already labels location as unavailable. */
      if (patch.avatarTone !== undefined) safePatch.avatar_tone = patch.avatarTone
      if (patch.avatarUrl !== undefined) safePatch.avatar_url = patch.avatarUrl
      if (patch.category !== undefined) safePatch.category = patch.category

      if (Object.keys(safePatch).length === 0) throw new Error('Hakuna mabadiliko ya kuhifadhi.')

      const { data: profile, error } = await supabase
        .from('profiles')
        .update(safePatch)
        .eq('user_id', user.id)
        .select('*')
        .single()

      if (error) throw error
      if (!profile) throw new Error('Server haikuthibitisha sasisho la wasifu.')
      return mapProfileToEntity(profile)
    } catch (error) {
      const parsed = parseSupabaseError(error, 'updateProfile')
      if (!options.skipOffline && (typeof navigator !== 'undefined' && navigator.onLine === false || parsed instanceof NetworkError)) {
        const { offlineActions } = await import('../../utils/offlineActions.js')
        return offlineActions.updateProfile(patch)
      }
      throw parsed
    }
  },

  /* ── WRITE: Toggle follow ────────────────────────────────── */
  /* Ukaguzi 2026-11-28: ilirudisha boolean, lakini kila caller (panels, FeedList,
     FeedPanels) inasoma `res.following` — kwenye live kufuata kulionyesha
     "Umekoma kufuata". Sasa umbo ni sawa na mock: { id, following, state },
     na status inasomwa kutoka DB (067: akaunti binafsi → 'requested'). */
  async toggleFollow(id, on, options = {}) {
    const fail = { id, following: !on, state: 'error' }
    if (!isSupabaseLive || !supabase) return fail
    if (!id || typeof on !== 'boolean') throw new ValidationError('Hali lengwa la follow halijachaguliwa.')
    if (!options.skipOffline && typeof navigator !== 'undefined' && navigator.onLine === false) {
      const { offlineActions } = await import('../../utils/offlineActions.js')
      return offlineActions.toggleFollow(id, on)
    }
    try {
      const { user } = await requireCurrentSession('toggleFollow')
      if (options.expectedUserId && options.expectedUserId !== user.id) throw new AuthError('Akaunti ya kitendo imebadilika.')
      if (on) {
        const insertData = { follower_id: user.id, followee_id: id }
        if (options.idempotencyKey) insertData.idempotency_key = options.idempotencyKey
        const { error } = await supabase.from('follows').insert(insertData)
        if (error && error.code !== '23505') throw error
        const { data: row, error: readErr } = await supabase
          .from('follows').select('status').eq('follower_id', user.id).eq('followee_id', id).maybeSingle()
        if (readErr) throw readErr
        if (row?.status === 'accepted') return { id, following: true, state: 'following' }
        if (row?.status === 'pending') return { id, following: false, state: 'requested' }
        throw new Error('Follow state could not be confirmed.')
      }
      const { error } = await supabase.from('follows').delete().eq('follower_id', user.id).eq('followee_id', id)
      if (error) throw error
      return { id, following: false, state: 'unfollowed' }
    } catch (error) {
      const parsed = parseSupabaseError(error, 'toggleFollow')
      if (!options.skipOffline && (typeof navigator !== 'undefined' && navigator.onLine === false || parsed instanceof NetworkError)) {
        const { offlineActions } = await import('../../utils/offlineActions.js')
        return offlineActions.toggleFollow(id, on)
      }
      throw parsed
    }
  },

  /**
   * Pakia profile picture (avatar).
   * Inatumia Supabase Storage bucket 'profile-media'.
   * @param {File} file - Faili la picha
   * @returns {Promise<{url: string}|null>} - URL ya picha iliyopakiwa
   */
  async uploadAvatar(file) {
    if (!isSupabaseLive || !supabase) throw new NetworkError('Upakiaji wa picha ya wasifu haupatikani.')
    const { user } = await requireCurrentSession('uploadAvatar')
    if (!file) throw new ValidationError('Chagua picha ya wasifu kwanza.')
    if (file.size > 5 * 1024 * 1024) throw new ValidationError('Picha ni kubwa sana (max 5MB)')
    if (!['image/jpeg', 'image/png', 'image/webp', 'image/gif'].includes(file.type)) {
      throw new ValidationError('Tumia picha ya JPEG, PNG, WebP au GIF.')
    }

    const ext = file.name.split('.').pop()?.toLowerCase() || 'jpg'
    const path = `${user.id}/avatar.${ext}`
    try {
      const { error: uploadError } = await supabase.storage
        .from('profile-media')
        .upload(path, file, { upsert: true })
      if (uploadError) throw uploadError

      const { data: urlData } = supabase.storage.from('profile-media').getPublicUrl(path)
      const baseUrl = urlData?.publicUrl
      if (!baseUrl) throw new Error('URL haipatikani')
      const url = `${baseUrl}?v=${Date.now()}`
      const profile = await this.updateProfile({ avatarUrl: url }, { expectedUserId: user.id })
      if (!profile) throw new ConflictError('Picha imepakiwa, lakini server haikuthibitisha sasisho la wasifu.')
      return { url }
    } catch (error) {
      throw parseSupabaseError(error, 'uploadAvatar')
    }
  },

  /**
   * Pakia cover/background ya profile.
   * @param {File} file - Faili la picha
   * @returns {Promise<{url: string}|null>} - URL ya picha iliyopakiwa
   */
  async uploadCover(file) {
    if (!isSupabaseLive || !supabase) throw new NetworkError('Upakiaji wa cover haupatikani.')
    const { user } = await requireCurrentSession('uploadCover')
    if (!file) throw new ValidationError('Chagua cover kwanza.')
    if (file.size > 5 * 1024 * 1024) throw new ValidationError('Picha ni kubwa sana (max 5MB)')
    if (!['image/jpeg', 'image/png', 'image/webp', 'image/gif'].includes(file.type)) {
      throw new ValidationError('Tumia picha ya JPEG, PNG, WebP au GIF.')
    }

    const ext = file.name.split('.').pop()?.toLowerCase() || 'jpg'
    const path = `${user.id}/cover.${ext}`
    try {
      const { error: uploadError } = await supabase.storage
        .from('profile-media')
        .upload(path, file, { upsert: true })
      if (uploadError) throw uploadError

      const { data: urlData } = supabase.storage.from('profile-media').getPublicUrl(path)
      const baseUrl = urlData?.publicUrl
      if (!baseUrl) throw new Error('URL haipatikani')
      const url = `${baseUrl}?v=${Date.now()}`

      const { data: profile, error: updateError } = await supabase
        .from('profiles')
        .update({ cover_url: url })
        .eq('user_id', user.id)
        .select('user_id')
        .maybeSingle()
      if (updateError) throw updateError
      if (!profile) throw new ConflictError('Cover imepakiwa, lakini server haikuthibitisha sasisho la wasifu.')
      return { url }
    } catch (error) {
      throw parseSupabaseError(error, 'uploadCover')
    }
  },

  /**
   * Futa profile picture.
   */
  async deleteAvatar() {
    if (!isSupabaseLive || !supabase) throw new NetworkError('Kufuta picha ya wasifu hakupatikani.')
    try {
      const { user } = await requireCurrentSession('deleteAvatar')
      const { data: files, error: listError } = await supabase.storage.from('profile-media').list(user.id)
      if (listError) throw listError
      for (const file of files || []) {
        if (!file.name.startsWith('avatar')) continue
        const { error } = await supabase.storage.from('profile-media').remove([`${user.id}/${file.name}`])
        if (error) throw error
      }

      const profile = await this.updateProfile({ avatarUrl: null }, { expectedUserId: user.id })
      if (!profile) throw new ConflictError('Picha iliondolewa kwenye hifadhi lakini sasisho la wasifu halikuthibitishwa.')
      return true
    } catch (error) {
      throw parseSupabaseError(error, 'deleteAvatar')
    }
  },

  /**
   * Futa cover/background.
   */
  async deleteCover() {
    if (!isSupabaseLive || !supabase) throw new NetworkError('Kufuta cover hakupatikani.')
    try {
      const { user } = await requireCurrentSession('deleteCover')
      const { data: files, error: listError } = await supabase.storage.from('profile-media').list(user.id)
      if (listError) throw listError
      for (const file of files || []) {
        if (!file.name.startsWith('cover')) continue
        const { error } = await supabase.storage.from('profile-media').remove([`${user.id}/${file.name}`])
        if (error) throw error
      }

      const { data: profile, error } = await supabase.from('profiles')
        .update({ cover_url: null })
        .eq('user_id', user.id)
        .select('user_id')
        .maybeSingle()
      if (error) throw error
      if (!profile) throw new ConflictError('Cover iliondolewa kwenye hifadhi lakini sasisho la wasifu halikuthibitishwa.')
      return true
    } catch (error) {
      throw parseSupabaseError(error, 'deleteCover')
    }
  },
}
