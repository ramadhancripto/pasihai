// ══════════════════════════════════════════════════════════════
// PASIHAI — SUPABASE SPACES REPOSITORY
//
// Inatumia: spaces (014), space_members (014), space_posts (014),
//           profiles (001), follows (002)
//
// Methods: listSpaces, getSpace, join, leave, getPeople,
//          getActivity, getEvents, getResources, getStats,
//          createSpace, getVisibilityModel, requestJoin,
//          attendEvent, saveResource, getRelatedGroups,
//          listCreated, listMyRequests
// ══════════════════════════════════════════════════════════════

import { supabase, isSupabaseLive } from '../../lib/supabaseClient.js'
import { AuthError, PASIHAIError, parseSupabaseError } from '../../utils/errors.js'
import { authorizePrivateAction, bindActor } from '../../config/privateChannelPolicy.js'
import { offlineResourceRepository } from './offlineResourceRepository.js'

function handleError(error, context) {
  const parsed = parseSupabaseError(error, context)
  console.error(`[SupabaseSpacesRepo:${context}]`, parsed.message)
  throw parsed
}

const SPACE_TYPES = ['community', 'channel']

/* ── Map DB row → Space item ──────────────────────────────── */

function mapSpace(row, { isMember, isOwner, isFollowed } = {}) {
  return {
    id: row.id,
    type: row.type,
    kind: row.type,
    name: row.name,
    handle: `@${row.slug}`,
    bio: row.description || '',
    purpose: row.description || '',
    category: '',
    tone: 'green',
    cover: 'green',
    avatarTone: 'green',
    verified: false,
    place: null,
    members: row.members_count || 0,
    followers: row.type === 'channel' ? row.members_count || 0 : 0,
    visibility: row.visibility || 'public',
    joinMode: row.type === 'channel' ? 'follow' : 'open',
    founded: new Date(row.created_at).getFullYear().toString(),
    rules: ['Kuwa mwenyewe katika kuchapisha.'],
    team: [],
    relatedGroups: [],
    relatedChannels: [],
    resources: [],
    online: false,
    owned: !!isOwner,
    joined: !!isMember,
    requested: false,
  }
}

/* ── Supabase Spaces Repository ───────────────────────────── */

export const supabaseSpacesRepository = {

  async listSpaces({ includeHidden = false } = {}) {
    if (!isSupabaseLive || !supabase) {
      return { hubs: [], communities: [], channels: [], places: [], counts: { hubs: 0, communities: 0, places: 0, channels: 0 }, mine: [], followed: [] }
    }

    try {
      const { data, error: authError } = await supabase.auth.getUser()
      if (authError && authError.name !== 'AuthSessionMissingError') throw authError
      const currentUserId = data?.user?.id
      if (!currentUserId) throw new AuthError('Ingia ili kuona Spaces.')

      // Get all visible spaces
      let query = supabase
        .from('spaces')
        .select('*')
        .is('deleted_at', null)

      if (!includeHidden) {
        query = query.in('visibility', ['public', 'listed'])
      }

      const { data: spaces, error } = await query.order('members_count', { ascending: false })
      if (error) throw error

      // Get user's memberships
      let memberSpaceIds = new Set()
      let ownedSpaceIds = new Set()
      if (currentUserId) {
        const { data: memberships, error: membershipsError } = await supabase
          .from('space_members').select('space_id, role')
          .eq('user_id', currentUserId).eq('status', 'active')
        if (membershipsError) throw membershipsError

        for (const m of memberships || []) {
          memberSpaceIds.add(m.space_id)
          if (m.role === 'owner') ownedSpaceIds.add(m.space_id)
        }
      }

      // Get followed channels
      let followedChannelIds = new Set()
      if (currentUserId) {
        const { data: follows, error: followsError } = await supabase
          .from('follows').select('followee_id').eq('follower_id', currentUserId)
        if (followsError) throw followsError
        followedChannelIds = new Set((follows || []).map(f => f.followee_id))
      }

      const items = (spaces || []).map(s =>
        mapSpace(s, {
          isMember: memberSpaceIds.has(s.id),
          isOwner: ownedSpaceIds.has(s.id),
          isFollowed: followedChannelIds.has(s.creator_id),
        })
      )

      const communities = items.filter(i => i.type === 'community')
      const channels = items.filter(i => i.type === 'channel')

      return {
        communities,
        channels,
        places: [...communities],
        counts: {
          communities: communities.length,
          // Ukaguzi 2026-11-28: hubs ziliunganishwa na communities (037); `hubs` iliyobaki hapa
          // ilirusha ReferenceError kwa KILA listSpaces kwenye live mode.
          places: communities.length,
          channels: channels.length,
        },
        mine: items.filter(i => i.joined || i.owned),
        followed: channels.filter(i => i.joined),
      }
    } catch (err) {
      throw err instanceof PASIHAIError ? err : handleError(err, 'listSpaces')
    }
  },

  async getSpace(type, id) {
    if (!isSupabaseLive || !supabase) return null
    try {
      const { data: space, error } = await supabase
        .from('spaces')
        .select('*')
        .eq('id', id)
        .is('deleted_at', null)
        .maybeSingle()

      if (error) throw error
      if (!space) return null

      const { data: authData, error: authError } = await supabase.auth.getUser()
      if (authError && authError.name !== 'AuthSessionMissingError') throw authError
      const currentUserId = authData?.user?.id

      let isMember = false
      let isOwner = space.creator_id === currentUserId
      if (currentUserId) {
        const { data: membership, error: membershipError } = await supabase
          .from('space_members').select('role')
          .eq('space_id', id).eq('user_id', currentUserId).eq('status', 'active').maybeSingle()
        if (membershipError) throw membershipError
        isMember = !!membership
        if (membership?.role === 'owner') isOwner = true
      }

      const item = mapSpace(space, { isMember, isOwner })

      // Get people
      const people = await this.getPeople(id)
      // Get activity
      const activity = await this.getActivity(id)
      // Get related groups
      const relatedGroups = await this.getRelatedGroups(id)

      return {
        ...item,
        people,
        activity,
        relatedGroups,
        canManage: isOwner,
      }
    } catch (err) {
      handleError(err, 'getSpace')
      return null
    }
  },

  async getPeople(id) {
    if (!isSupabaseLive || !supabase) return { team: [], members: [], lead: null }
    try {
      const { data: memberships, error } = await supabase
        .from('space_members')
        .select('user_id, role, status, profiles!inner(user_id, username, display_name, avatar_tone, verified)')
        .eq('space_id', id)
        .eq('status', 'active')

      if (error) throw error

      const members = (memberships || []).map(m => ({
        id: m.user_id,
        name: m.profiles?.display_name || m.profiles?.username || '',
        handle: `@${m.profiles?.username || ''}`,
        tone: m.profiles?.avatar_tone || 'green',
        verified: !!m.profiles?.verified,
        role: m.role === 'owner' ? 'Owner' : m.role === 'admin' ? 'Admin' : m.role === 'moderator' ? 'Moderator' : 'Mwanachama',
        isTeam: ['owner', 'admin', 'moderator'].includes(m.role),
      }))

      const team = members.filter(m => m.isTeam)
      const regular = members.filter(m => !m.isTeam)
      const lead = members.find(m => m.role === 'Owner') || null

      return { lead, team, members: regular, memberRoles: [...new Set(members.map(m => m.role))] }
    } catch (err) {
      handleError(err, 'getPeople')
      return { team: [], members: [], lead: null }
    }
  },

  async getActivity(id, { kind = 'all' } = {}) {
    if (!isSupabaseLive || !supabase) return []
    try {
      const { data, error } = await supabase
        .from('space_posts')
        .select('post_id, posts!inner(id, kind, text, media_url, media_meta, author_id, visibility, reactions_count, comments_count, shares_count, created_at)')
        .eq('space_id', id)
        .order('created_at', { ascending: false })
        .limit(50)

      if (error) throw error

      const items = (data || []).map(row => ({
        id: row.posts.id,
        kind: row.posts.kind,
        sourceKind: row.posts.kind,
        text: row.posts.text || '',
        mediaUrl: row.posts.media_url,
        media: row.posts.media_url ? { url: row.posts.media_url, ...(row.posts.media_meta || {}) } : undefined,
        userId: row.posts.author_id,
        visibility: row.posts.visibility,
        stats: {
          reactions: row.posts.reactions_count || 0,
          comments: row.posts.comments_count || 0,
          shares: row.posts.shares_count || 0,
        },
        createdAt: row.posts.created_at,
        filters: [],
        source: 'post',
      }))

      if (kind === 'event') return items.filter(i => i.sourceKind === 'event')
      if (kind === 'media') return items.filter(i => ['image', 'video', 'reel', 'audio'].includes(i.kind))
      return items
    } catch (err) {
      handleError(err, 'getActivity')
      return []
    }
  },

  async getEvents(id) {
    return this.getActivity(id, { kind: 'event' })
  },

  /* Hakuna jedwali la mahudhurio (event_attendees) kwenye schema ya live.
     Badala ya kurudisha "attending:true" ya uongo, tunarusha kosa wazi. */
  async attendEvent(eventId, on = true) {
    const err = new Error('Kuthibitisha mahudhurio ya tukio bado hakupatikana kwenye mfumo wa mtandao.')
    err.code = 'NOT_IMPLEMENTED'
    err.details = { op: 'attendEvent', eventId, on: !!on }
    throw err
  },

  async getResources() {
    // No live resource schema exists yet. Distinguish that from an actual
    // empty resource list so the UI does not report "none" as confirmed data.
    return { items: [], available: false, state: 'unavailable' }
  },

  async saveResource(resource) {
    // Device download only: this does not create a server-side bookmark.
    return offlineResourceRepository.download(resource)
  },

  async removeOfflineResource(id) {
    return offlineResourceRepository.removeDownloaded(id)
  },

  async getRelatedGroups(id) {
    if (!isSupabaseLive || !supabase) return []
    try {
      const { data, error } = await supabase
        .from('spaces')
        .select('id, name, type, private_config')
        .eq('type', 'group')
        .contains('private_config', { parent_community_id: id })
        .is('deleted_at', null)

      if (error) throw error
      return (data || []).map(g => ({
        id: g.id,
        name: g.name,
        type: 'group',
        privateConfig: g.private_config,
      }))
    } catch (err) {
      handleError(err, 'getRelatedGroups')
      return []
    }
  },

  async getStats(id) {
    if (!isSupabaseLive || !supabase) return null
    try {
      const { data: space, error } = await supabase.from('spaces')
        .select('members_count').eq('id', id).maybeSingle()
      if (error) throw error
      if (!space) return null

      const activity = await this.getActivity(id)
      const reactions = activity.reduce((n, i) => n + (i.stats?.reactions || 0), 0)
      const comments = activity.reduce((n, i) => n + (i.stats?.comments || 0), 0)
      const shares = activity.reduce((n, i) => n + (i.stats?.shares || 0), 0)

      return {
        followers: space?.members_count || 0,
        members: space?.members_count || 0,
        posts: activity.length,
        events: 0,
        reactions,
        comments,
        shares,
        note: 'Takwimu hizi ni kutoka kwenye database.',
      }
    } catch (err) {
      handleError(err, 'getStats')
      return null
    }
  },

  async join(type, id) {
    if (!isSupabaseLive || !supabase) return { id, joined: false }
    try {
      const { data: { user } } = await supabase.auth.getUser()
      if (!user) return { id, joined: false }

      const { error } = await supabase
        .from('space_members')
        .upsert({
          space_id: id,
          user_id: user.id,
          role: 'member',
          status: 'active',
        }, { onConflict: 'space_id,user_id' })

      if (error) throw error
      return { type, id, joined: true, note: 'Umejiunga' }
    } catch (err) {
      throw handleError(err, 'join')
    }
  },

  async requestJoin(type, id) {
    if (!isSupabaseLive || !supabase) return { id, requested: false }
    try {
      const { data: { user } } = await supabase.auth.getUser()
      if (!user) return { id, requested: false }

      const { error } = await supabase
        .from('space_members')
        .upsert({
          space_id: id,
          user_id: user.id,
          role: 'member',
          status: 'pending',
        }, { onConflict: 'space_id,user_id' })

      if (error) throw error
      return { id, type, requested: true, joined: false, note: 'Ombi limekutumwa' }
    } catch (err) {
      throw handleError(err, 'requestJoin')
    }
  },

  async leave(type, id) {
    if (!isSupabaseLive || !supabase) return { id, joined: false }
    try {
      const { data: { user } } = await supabase.auth.getUser()
      if (!user) return { id, joined: false }

      const { error } = await supabase
        .from('space_members')
        .delete()
        .eq('space_id', id)
        .eq('user_id', user.id)

      if (error) throw error
      return { id, joined: false, note: 'Umetoka' }
    } catch (err) {
      throw handleError(err, 'leave')
    }
  },

  /* Handle uniqueness (Public Channel): slug = handle — unique index
     ya DB + ukaguzi wa kabla ya kuunda. */
  async isHandleTaken(username) {
    const bare = String(username || '')
      .replace(/^@+/, '')
      .toLowerCase()
    if (!bare) return false
    if (!isSupabaseLive || !supabase) return false
    try {
      const { data, error } = await supabase
        .from('spaces')
        .select('id')
        .ilike('slug', bare)
        .limit(1)
      if (error) throw parseSupabaseError(error, 'spaceSlugExists')
      return Boolean(data && data.length)
    } catch (error) {
      throw parseSupabaseError(error, 'spaceSlugExists')
    }
  },

  async createSpace(draft) {
    if (!isSupabaseLive || !supabase) return null
    try {
      const { data: { user } } = await supabase.auth.getUser()
      if (!user) return null

      const type = SPACE_TYPES.includes(draft?.type) ? draft.type : 'community'
      /* Private Channel (Page7): slug linatoka username iliyothibitishwa
         (sanitized kwa slug charset). Public flow: kanuni ya zamani. */
      const slug = draft?.username
        ? String(draft.username).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 50)
        : (draft?.name || `${type}-space`).toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 50)

      // Ukaguzi 2026-11-28: INSERT … RETURNING ilishindwa kwa Private Channel — RLS ya SELECT
      // inahitaji uanachama, na safu ya owner ilikuwa bado haijaundwa ("Huna ruhusa").
      // Sasa: id inatengenezwa hapa, INSERT bila RETURNING → owner → kisha safu inasomwa.
      const spaceId = globalThis.crypto.randomUUID()
      const { error } = await supabase
        .from('spaces')
        .insert({
          id: spaceId,
          name: draft?.name || (type === 'channel' ? 'Channel yangu' : type === 'community' ? 'Jumuiya yangu' : 'Hub yangu'),
          slug,
          type,
          description: draft?.purpose || '',
          creator_id: user.id,
          ...(draft?.isPrivateChannel
            ? {
                private_config: draft.privateConfig || {},
                join_mode: draft.joinMode === 'request' ? 'request' : 'invite',
                visibility: 'private',
              }
            : {}),
          /* DB inaruhusu public/listed/private ('hidden' haipo) —
             hidden ya app → private ya DB (hufichwa kwa wasio wanachama). */
          visibility: draft?.isPrivateChannel
            ? 'private'
            : draft?.visibility === 'hidden'
              ? 'private'
              : ['public', 'listed'].includes(draft?.visibility)
                ? draft.visibility
                : 'public',
          /* Profile image (Public/Private Page1) — hupotea kimya kimya kabla. */
          avatar_url: draft?.profileUrl || null,
          /* Community Creation Stage 1: cover image (nguzo INAYOPO
             spaces.cover_url — hakuna schema mpya). */
          cover_url: draft?.coverUrl || null,
        })

      if (error) {
        const msg = String(error.message || '')
        if (draft?.isPrivateChannel && /private_config/i.test(msg)) {
          const e = new Error('Private Channel haiwezi kuhifadhiwa kwenye hosted hadi migration 045 iidhinishwe. Mipangilio haijatupwa kimya.')
          e.code = 'private_channel_schema_missing'
          throw e
        }
        throw error
      }

      // Add creator as owner (migration 063 inaruhusu hili mara moja tu kwa muundaji).
      // Kosa halimezwi tena: space bila owner haiwezi kusimamiwa na mtu yeyote.
      const { error: ownerError } = await supabase
        .from('space_members')
        .insert({ space_id: spaceId, user_id: user.id, role: 'owner', status: 'active' })
      if (ownerError && ownerError.code !== '23505') {
        throw new Error(`Space imeundwa lakini umiliki haukuhifadhiwa: ${ownerError.message}`)
      }
      const { data: space, error: readErr } = await supabase.from('spaces').select('*').eq('id', spaceId).single()
      if (readErr || !space) throw readErr || new Error('Space imeundwa lakini haisomeki.')

      return {
        ...mapSpace(space, { isMember: true, isOwner: true }),
        owned: true,
        joined: true,
        isPrivateChannel: !!draft?.isPrivateChannel,
        privateConfig: space.private_config || draft?.privateConfig || null,
      }
    } catch (err) {
      throw handleError(err, 'createSpace')
    }
  },

  async listCreated() {
    if (!isSupabaseLive || !supabase) throw Object.assign(new Error('Spaces server haipatikani.'), { code: 'LIVE_NOT_IMPLEMENTED' })
    const { data: authData, error: authError } = await supabase.auth.getUser()
    if (authError) throw parseSupabaseError(authError, 'listCreated.auth')
    if (!authData?.user) throw new AuthError('Ingia ili kuona jumuiya ulizounda.')
    const { data, error } = await supabase.from('spaces').select('*')
      .eq('creator_id', authData.user.id).is('deleted_at', null)
    if (error) throw parseSupabaseError(error, 'listCreated')
    return (data || []).map((space) => mapSpace(space, { isOwner: true, isMember: true }))
  },

  async getVisibilityModel() {
    return [
      { id: 'public', label: 'Wazi (Public)', hint: 'Inaonekana kwenye Gundua na Spaces. Kujiunga ni papo hapo.', joinLabel: 'Jiunge' },
      { id: 'listed', label: 'Binafsi — Iliyoorodheshwa', hint: 'Utambulisho unaonekana; content haipatikani hadi ujiunge kwa ombi.', joinLabel: 'Omba kujiunga' },
      { id: 'hidden', label: 'Binafsi — Fichwa', hint: 'Haipatikani kwa kutafuta — mwaliko au kiungo pekee.', joinLabel: 'Mwaliko pekee' },
    ]
  },

  listMyRequests() {
    return [] // Session-only in mock
  },

  isAttending(eventId) {
    return false
  },

  async getPrivateConfig(id) {
    if (!isSupabaseLive || !supabase) return null
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) {
      const e = new Error('Ingia kwanza.')
      e.code = 'unauthenticated'
      throw e
    }
    const { data, error } = await supabase.from('spaces').select('private_config').eq('id', id).maybeSingle()
    if (error) {
      const e = new Error(/private_config/i.test(error.message || '')
        ? 'Schema ya Private Channel haipo. Hakuna config iliyotupwa.'
        : (error.message || 'Sera haijasomwa.'))
      e.code = /private_config/i.test(error.message || '') ? 'private_channel_schema_missing' : 'read_failed'
      throw e
    }
    if (!data) {
      const e = new Error('Channel haipo.')
      e.code = 'not_found'
      throw e
    }
    return { config: data.private_config || null }
  },

  async _liveActor(claimedUserId) {
    if (!isSupabaseLive || !supabase) {
      const e = new Error('Ingia kwanza.')
      e.code = 'unauthenticated'
      throw e
    }
    const { data: { user } } = await supabase.auth.getUser()
    const bound = bindActor(user?.id || null, claimedUserId)
    if (!bound.ok) {
      const e = new Error(bound.code === 'unauthenticated' ? 'Ingia kwanza.' : 'Kitambulisho si cha kikao hiki.')
      e.code = bound.code
      throw e
    }
    return bound.userId
  },

  async _loadMembership(spaceId, userId) {
    const { data, error } = await supabase
      .from('space_members')
      .select('space_id, user_id, role, status, expires_at')
      .eq('space_id', spaceId)
      .eq('user_id', userId)
      .maybeSingle()
    if (error) {
      const e = new Error(error.message || 'Uanachama haujasomwa.')
      e.code = 'membership_read_failed'
      throw e
    }
    if (!data) return null
    return {
      userId: data.user_id,
      spaceId: data.space_id,
      role: data.role,
      status: data.status,
      expiresAt: data.expires_at,
    }
  },

  async _authorizeLive(spaceId, action, claimedUserId, extra = {}) {
    const userId = await this._liveActor(claimedUserId)
    const membership = await this._loadMembership(spaceId, userId)
    const cfg = await this.getPrivateConfig(spaceId)
    const decision = authorizePrivateAction({
      sessionUserId: userId,
      claimedUserId: userId,
      membership,
      spaceId,
      config: cfg.config,
      action,
      ...extra,
    })
    if (!decision.ok) {
      const e = new Error('Kitendo hiki hakiruhusiwi.')
      e.code = decision.code
      throw e
    }
    return { userId, membership, config: cfg.config, decision }
  },

  async updatePrivateConfig(id, patch, claimedUserId) {
    await this._authorizeLive(id, 'settings', claimedUserId)
    const current = await this.getPrivateConfig(id)
    const next = { ...(current?.config || {}), ...(patch || {}), ownerFinalControl: true }
    const { data, error } = await supabase.from('spaces').update({ private_config: next }).eq('id', id).select('private_config').single()
    if (error || !data?.private_config) {
      const e = new Error(error?.message || 'Hifadhi haikurudisha sera.')
      e.code = /private_config|owner_only/i.test(error?.message || '') ? 'rules_denied' : 'persist_failed'
      throw e
    }
    if (data.private_config.ownerFinalControl !== true) {
      const e = new Error('Hifadhi haikuhifadhi mamlaka ya Owner.')
      e.code = 'persist_failed'
      throw e
    }
    return data.private_config
  },

  async createPrivateInvite(id, claimedUserId) {
    await this._authorizeLive(id, 'invite', claimedUserId)
    const { data, error } = await supabase.rpc('private_channel_create_invite', { p_space: id, p_bound: null })
    if (error) {
      const e = new Error('Mwaliko haujaundwa. RPC haipo au huna ruhusa.')
      e.code = /private_channel_invite_denied/i.test(error.message || '') ? 'invite_denied' : 'private_channel_schema_missing'
      throw e
    }
    return data
  },

  async acceptPrivateInvite(id, token, claimedUserId) {
    const userId = await this._liveActor(claimedUserId)
    const { data, error } = await supabase.rpc('private_channel_accept_invite', { p_space: id, p_token: token })
    if (error) {
      const e = new Error('Mwaliko si halali.')
      e.code = 'invite_invalid'
      throw e
    }
    const membership = await this._loadMembership(id, userId)
    if (!membership || membership.status !== 'active') {
      const e = new Error('Uanachama haujaandikwa.')
      e.code = 'persist_failed'
      throw e
    }
    return data
  },

  async requestPrivateJoin(id, claimedUserId) {
    const userId = await this._liveActor(claimedUserId)
    const { error } = await supabase.from('space_members').insert({
      space_id: id,
      user_id: userId,
      role: 'member',
      status: 'pending',
    })
    if (error) {
      const e = new Error(error.message || 'Ombi limekataliwa.')
      e.code = /invite_required|self_activate|self_role/i.test(error.message || '') ? 'invite_required' : 'join_denied'
      throw e
    }
    return { status: 'pending' }
  },

  async approvePrivateRequest(id, targetId, approve = true, claimedUserId) {
    await this._authorizeLive(id, 'approve', claimedUserId)
    const next = approve ? 'active' : 'left'
    const { data, error } = await supabase
      .from('space_members')
      .update({ status: next })
      .eq('space_id', id)
      .eq('user_id', targetId)
      .select('status, role')
      .maybeSingle()
    if (error || !data) {
      const e = new Error(error?.message || 'Ombi halijaidhinishwa.')
      e.code = 'approve_denied'
      throw e
    }
    return { status: data.status }
  },

  async removePrivateMember(id, targetId, claimedUserId) {
    await this._authorizeLive(id, 'remove_member', claimedUserId)
    const { data, error } = await supabase
      .from('space_members')
      .update({ status: 'left' })
      .eq('space_id', id)
      .eq('user_id', targetId)
      .neq('role', 'owner')
      .select('status')
      .maybeSingle()
    if (error || !data) {
      const e = new Error(error?.message || 'Huwezi kumuondoa mwanachama huyu.')
      e.code = 'remove_denied'
      throw e
    }
    return { status: 'left', userId: targetId }
  },

  async changePrivateRole(id, targetId, role, claimedUserId) {
    await this._authorizeLive(id, 'change_role', claimedUserId)
    if (!['admin', 'moderator', 'member'].includes(role)) {
      const e = new Error('Cheo hicho halipewi.')
      e.code = 'role_denied'
      throw e
    }
    const { data, error } = await supabase
      .from('space_members')
      .update({ role })
      .eq('space_id', id)
      .eq('user_id', targetId)
      .neq('role', 'owner')
      .select('role')
      .maybeSingle()
    if (error || !data) {
      const e = new Error(error?.message || 'Cheo halijabadilika.')
      e.code = 'role_denied'
      throw e
    }
    return { role: data.role, userId: targetId }
  },

  async assertPrivatePublish(id, payload = {}, claimedUserId) {
    const cfg = await this.getPrivateConfig(id)
    if (!cfg?.config) return { ok: true, skipped: true }
    return this._authorizeLive(id, 'publish', claimedUserId, { kind: payload.kind || 'text', scheduled: !!payload.scheduledFor })
  },

  async managePrivatePost(id, postId, action, claimedUserId) {
    await this._liveActor(claimedUserId)
    const cfg = await this.getPrivateConfig(id)
    if (!cfg?.config) return { skipped: true }
    const { data, error } = await supabase.rpc('private_channel_can_manage_post', {
      p_space: id,
      p_post: postId,
      p_action: action,
    })
    if (error) {
      const e = new Error(error.message || 'Kitendo kimekataliwa.')
      e.code = 'unavailable'
      throw e
    }
    if (data?.code === 'not_private') return { skipped: true }
    if (!data?.ok) {
      const e = new Error('Kitendo hiki hakiruhusiwi.')
      e.code = data?.code || 'denied'
      throw e
    }
    return data
  },

  async assertPrivateInteract(id, action, claimedUserId) {
    return this._authorizeLive(id, action, claimedUserId)
  },

  async blockChannelUser(spaceId, person) {
    if (!isSupabaseLive || !supabase) {
      // Return appropriate error response in mock mode
      return { changed: false, reason: 'not_live' }
    }
    const { data, error } = await supabase.rpc('private_channel_block_member', {
      p_space: spaceId,
      p_user: person?.id,
    })
    if (error) {
      const err = new Error(error.message || 'Kizuizi kimeshindwa.')
      err.code = 'unavailable'
      throw err
    }
    if (!data?.ok) return { changed: false, reason: data?.code || 'denied' }
    return { changed: true, id: person?.id }
  },

  async unblockChannelUser(spaceId, userId) {
    if (!isSupabaseLive || !supabase) {
      // Return appropriate response in mock mode
      return { changed: false, reason: 'not_live' }
    }
    const { data, error } = await supabase.rpc('private_channel_unblock_member', {
      p_space: spaceId,
      p_user: userId,
    })
    if (error) {
      const err = new Error(error.message || 'Kuondoa kizuizi kumeshindwa.')
      err.code = 'unavailable'
      throw err
    }
    if (!data?.ok) return { changed: false, reason: data?.code || 'denied' }
    return { changed: true, id: userId }
  },

  async readPrivateChannel(id, claimedUserId) {
    try {
      await this._authorizeLive(id, 'read', claimedUserId)
      return { state: 'ok', id }
    } catch (err) {
      if (err?.code === 'unauthenticated' || err?.code === 'actor_mismatch') throw err
      return { state: 'unavailable' }
    }
  },

  async readPrivatePost(id, postId, claimedUserId) {
    try {
      await this._authorizeLive(id, 'read', claimedUserId)
    } catch (err) {
      if (err?.code === 'unauthenticated' || err?.code === 'actor_mismatch') throw err
      return { state: 'unavailable' }
    }
    const { data, error } = await supabase.rpc('private_channel_read_post', {
      p_space: id,
      p_post: postId,
    })
    if (error || !data?.ok || !data?.post?.id || data.post.space_id !== id) return { state: 'unavailable' }
    return {
      state: 'ok',
      post: {
        id: data.post.id,
        kind: data.post.kind,
        text: data.post.text,
        authorId: data.post.author_id,
        spaceId: data.post.space_id,
        visibility: 'private',
      },
    }
  },

  /* ── Missing methods from live method coverage ───────────────── */

  async clearCommunityDraft(spaceId) {
    if (!isSupabaseLive || !supabase) return { ok: false }
    try {
      const { data, error } = await supabase.rpc('community_clear_draft', { p_space: spaceId })
      if (error) throw error
      return data || { ok: true }
    } catch (err) {
      handleError(err, 'clearCommunityDraft')
      return { ok: false }
    }
  },

  async deleteSpacePost(spaceId, postId) {
    if (!isSupabaseLive || !supabase) return { removed: false }
    try {
      const { error } = await supabase
        .from('space_posts')
        .delete()
        .eq('space_id', spaceId)
        .eq('post_id', postId)
      if (error) throw error
      return { removed: true }
    } catch (err) {
      handleError(err, 'deleteSpacePost')
      return { removed: false }
    }
  },

  async fileDispute(spaceId, payload = {}) {
    if (!isSupabaseLive || !supabase) return { ok: false }
    try {
      const { data, error } = await supabase.rpc('community_file_dispute', {
        p_space: spaceId,
        p_reason: payload.reason || 'other',
        p_details: payload.details || null,
      })
      if (error) throw error
      return data || { ok: true }
    } catch (err) {
      handleError(err, 'fileDispute')
      return { ok: false }
    }
  },

  async getAccess(spaceId) {
    if (!isSupabaseLive || !supabase) return null
    try {
      const { data, error } = await supabase.rpc('private_channel_get_access', { p_space: spaceId })
      if (error) throw error
      return data
    } catch (err) {
      handleError(err, 'getAccess')
      return null
    }
  },

  async getCommunityConfig(spaceId) {
    if (!isSupabaseLive || !supabase) throw Object.assign(new Error('Mipangilio ya jumuiya haipatikani.'), { code: 'LIVE_NOT_IMPLEMENTED' })
    try {
      const { data, error } = await supabase.rpc('community_get_config', { p_space: spaceId })
      if (error) throw error
      if (!data?.ok) throw Object.assign(new Error(`Mipangilio haipatikani (${data?.code || 'server_response'}).`), { code: data?.code || 'CONFIG_UNAVAILABLE' })
      return data.config || {}
    } catch (err) {
      return handleError(err, 'getCommunityConfig')
    }
  },

  async getCommunityDraft(spaceId) {
    if (!isSupabaseLive || !supabase) return null
    try {
      const { data, error } = await supabase.rpc('community_get_draft', { p_space: spaceId })
      if (error) throw error
      return data
    } catch (err) {
      handleError(err, 'getCommunityDraft')
      return null
    }
  },

  async getIdentityMode(spaceId) {
    // Contract (spacesService.getIdentity): a bare mode string.
    if (!isSupabaseLive || !supabase) return 'personal'
    try {
      const { data, error } = await supabase.rpc('private_channel_get_identity_mode', { p_space: spaceId })
      if (error) throw error
      return ['personal', 'channel', 'hidden'].includes(data) ? data : 'personal'
    } catch (err) {
      handleError(err, 'getIdentityMode')
      return 'personal'
    }
  },

  async getLearning(spaceId) {
    if (!isSupabaseLive || !supabase) return { items: [], total: 0 }
    try {
      const { data, error } = await supabase.rpc('community_get_learning', { p_space: spaceId })
      if (error) throw error
      return { items: data || [], total: (data || []).length }
    } catch (err) {
      handleError(err, 'getLearning')
      return { items: [], total: 0 }
    }
  },

  async listAudit(spaceId) {
    if (!isSupabaseLive || !supabase) return []
    try {
      const { data, error } = await supabase.rpc('private_channel_list_audit', { p_space: spaceId })
      if (error) throw error
      return data || []
    } catch (err) {
      handleError(err, 'listAudit')
      return []
    }
  },

  async listChannelBlocks(spaceId) {
    if (!isSupabaseLive || !supabase) return []
    try {
      const { data, error } = await supabase.rpc('private_channel_list_blocks', { p_space: spaceId })
      if (error) throw error
      return data || []
    } catch (err) {
      handleError(err, 'listChannelBlocks')
      return []
    }
  },

  async listChannelFollowers(spaceId) {
    if (!isSupabaseLive || !supabase) return []
    try {
      const { data, error } = await supabase.rpc('private_channel_list_followers', { p_space: spaceId })
      if (error) throw error
      return data || []
    } catch (err) {
      handleError(err, 'listChannelFollowers')
      return []
    }
  },

  async listCommunityVersions(spaceId) {
    if (!isSupabaseLive || !supabase) return []
    try {
      const { data, error } = await supabase.rpc('community_list_versions', { p_space: spaceId })
      if (error) throw error
      return data || []
    } catch (err) {
      handleError(err, 'listCommunityVersions')
      return []
    }
  },

  async listDisputes(spaceId) {
    if (!isSupabaseLive || !supabase) return []
    try {
      const { data, error } = await supabase.rpc('community_list_disputes', { p_space: spaceId })
      if (error) throw error
      return data || []
    } catch (err) {
      handleError(err, 'listDisputes')
      return []
    }
  },

  async listFeaturedGroups(spaceId) {
    if (!isSupabaseLive || !supabase) return []
    try {
      const { data, error } = await supabase
        .from('spaces')
        .select('id')
        .contains('private_config', { parent_community_id: spaceId, featured: true })
        .is('deleted_at', null)
      if (error) throw error
      return (data || []).map(d => d.id)
    } catch (err) {
      handleError(err, 'listFeaturedGroups')
      return []
    }
  },

  async listFeaturedPosts(spaceId) {
    if (!isSupabaseLive || !supabase) return []
    try {
      const { data, error } = await supabase.rpc('private_channel_list_featured_posts', { p_space: spaceId })
      if (error) throw error
      return data || []
    } catch (err) {
      handleError(err, 'listFeaturedPosts')
      return []
    }
  },

  async listJoinRequests(spaceId) {
    if (!isSupabaseLive || !supabase) return []
    try {
      const { data, error } = await supabase
        .from('space_members')
        .select('user_id, created_at, profiles!inner(user_id, username, display_name, avatar_tone)')
        .eq('space_id', spaceId)
        .eq('status', 'pending')
        .order('created_at', { ascending: false })
      if (error) throw error
      return (data || []).map(r => ({
        userId: r.user_id,
        name: r.profiles?.display_name || r.profiles?.username || '',
        handle: `@${r.profiles?.username || ''}`,
        avatarTone: r.profiles?.avatar_tone || 'green',
        requestedAt: r.created_at,
      }))
    } catch (err) {
      handleError(err, 'listJoinRequests')
      return []
    }
  },

  async logAudit(spaceId, payload = {}) {
    if (!isSupabaseLive || !supabase) return { ok: false }
    try {
      const { data, error } = await supabase.rpc('private_channel_log_audit', {
        p_space: spaceId,
        p_action: payload.action || 'update',
        p_details: payload.details || {},
      })
      if (error) throw error
      return data || { ok: true }
    } catch (err) {
      handleError(err, 'logAudit')
      return { ok: false }
    }
  },

  async publishCommunityConfig(spaceId) {
    if (!isSupabaseLive || !supabase) return { ok: false }
    try {
      const { data, error } = await supabase.rpc('community_publish_config', { p_space: spaceId })
      if (error) throw error
      return data || { ok: true }
    } catch (err) {
      handleError(err, 'publishCommunityConfig')
      return { ok: false }
    }
  },

  async resolveDispute(spaceId, disputeId, action) {
    if (!isSupabaseLive || !supabase) return { ok: false }
    try {
      const { data, error } = await supabase.rpc('community_resolve_dispute', {
        p_space: spaceId,
        p_dispute_id: disputeId,
        p_action: action, // 'uphold' | 'dismiss'
      })
      if (error) throw error
      return data || { ok: true }
    } catch (err) {
      handleError(err, 'resolveDispute')
      return { ok: false }
    }
  },

  async restoreCommunityVersion(spaceId, versionId) {
    if (!isSupabaseLive || !supabase) return { ok: false }
    try {
      const { data, error } = await supabase.rpc('community_restore_version', {
        p_space: spaceId,
        p_version_id: versionId,
      })
      if (error) throw error
      return data || { ok: true }
    } catch (err) {
      handleError(err, 'restoreCommunityVersion')
      return { ok: false }
    }
  },

  async reviewJoinRequest(spaceId, userId, approve = true) {
    if (!isSupabaseLive || !supabase) return { ok: false }
    try {
      const { error } = await supabase
        .from('space_members')
        .update({ status: approve ? 'active' : 'left' })
        .eq('space_id', spaceId)
        .eq('user_id', userId)
        .eq('status', 'pending')
      if (error) throw error
      return { ok: true, approved: approve }
    } catch (err) {
      handleError(err, 'reviewJoinRequest')
      return { ok: false }
    }
  },

  async revokePrivateInvite(spaceId, inviteId) {
    if (!isSupabaseLive || !supabase) return { ok: false }
    try {
      const { error } = await supabase
        .from('space_invites')
        .delete()
        .eq('space_id', spaceId)
        .eq('id', inviteId)
      if (error) throw error
      return { ok: true }
    } catch (err) {
      handleError(err, 'revokePrivateInvite')
      return { ok: false }
    }
  },

  async saveCommunityDraft(spaceId, draft) {
    if (!isSupabaseLive || !supabase) return { ok: false }
    try {
      const { data, error } = await supabase.rpc('community_save_draft', {
        p_space: spaceId,
        p_draft: draft || {},
      })
      if (error) throw error
      return data || { ok: true }
    } catch (err) {
      handleError(err, 'saveCommunityDraft')
      return { ok: false }
    }
  },

  async setCommunityConfig(spaceId, config) {
    if (!isSupabaseLive || !supabase) throw Object.assign(new Error('Kubadilisha mipangilio ya jumuiya hakupatikani.'), { code: 'LIVE_NOT_IMPLEMENTED' })
    try {
      const { data, error } = await supabase.rpc('community_set_config', {
        p_space: spaceId, p_config: config || {},
      })
      if (error) throw error
      if (!data?.ok) throw Object.assign(new Error(`Mabadiliko yamekataliwa (${data?.code || 'server_response'}).`), { code: data?.code || 'CONFIG_WRITE_DENIED' })
      return { changed: true, config: data.config }
    } catch (err) {
      return handleError(err, 'setCommunityConfig')
    }
  },

  async setEmergency(spaceId, enabled) {
    if (!isSupabaseLive || !supabase) return { ok: false }
    try {
      const { data, error } = await supabase.rpc('community_set_emergency', {
        p_space: spaceId,
        p_enabled: Boolean(enabled),
      })
      if (error) throw error
      return data || { ok: true }
    } catch (err) {
      handleError(err, 'setEmergency')
      return { ok: false }
    }
  },

  async setEngagement(spaceId, payload = {}) {
    if (!isSupabaseLive || !supabase) return { ok: false }
    try {
      const { data, error } = await supabase.rpc('private_channel_set_engagement', {
        p_space: spaceId,
        p_settings: payload || {},
      })
      if (error) throw error
      return data || { ok: true }
    } catch (err) {
      handleError(err, 'setEngagement')
      return { ok: false }
    }
  },

  async setFeaturedGroup(spaceId, groupId, featured = true) {
    if (!isSupabaseLive || !supabase) return { ok: false }
    try {
      const { error } = await supabase
        .from('spaces')
        .update({ private_config: { featured: featured } })
        .eq('id', groupId)
        .eq('type', 'group')
      if (error) throw error
      return { ok: true, featured }
    } catch (err) {
      handleError(err, 'setFeaturedGroup')
      return { ok: false }
    }
  },

  async setFeaturedPost(spaceId, postId, featured = true) {
    if (!isSupabaseLive || !supabase) return { ok: false }
    try {
      const { data, error } = await supabase.rpc('private_channel_set_featured_post', {
        p_space: spaceId,
        p_post: postId,
        p_featured: featured,
      })
      if (error) throw error
      return data || { ok: true, featured }
    } catch (err) {
      handleError(err, 'setFeaturedPost')
      return { ok: false }
    }
  },

  async setIdentityMode(spaceId, mode) {
    // Contract (spacesService.setIdentity): { changed, mode } — the RPC
    // returns { ok, identityMode }, so normalise it here.
    if (!isSupabaseLive || !supabase) return { changed: false }
    try {
      const { data, error } = await supabase.rpc('private_channel_set_identity_mode', {
        p_space: spaceId,
        p_mode: mode,
      })
      if (error) throw error
      if (!data?.ok) return { changed: false, reason: data?.code }
      return { changed: true, mode: data.identityMode || mode }
    } catch (err) {
      handleError(err, 'setIdentityMode')
      return { changed: false }
    }
  },

  async setSpaceRules(spaceId, rules) {
    if (!isSupabaseLive || !supabase) return { ok: false }
    try {
      const { error } = await supabase
        .from('spaces')
        .update({ private_config: { rules: rules || [] } })
        .eq('id', spaceId)
      if (error) throw error
      return { ok: true }
    } catch (err) {
      handleError(err, 'setSpaceRules')
      return { ok: false }
    }
  },

  async setTeamPermissions(spaceId, userId, perms) {
    if (!isSupabaseLive || !supabase) return { ok: false }
    try {
      const { data, error } = await supabase.rpc('private_channel_set_team_permissions', {
        p_space: spaceId,
        p_user: userId,
        p_permissions: perms || [],
      })
      if (error) throw error
      return data || { ok: true }
    } catch (err) {
      handleError(err, 'setTeamPermissions')
      return { ok: false }
    }
  },

  async setTeamRole(spaceId, userId, role) {
    if (!isSupabaseLive || !supabase) return { ok: false }
    try {
      const { error } = await supabase
        .from('space_members')
        .update({ role })
        .eq('space_id', spaceId)
        .eq('user_id', userId)
        .neq('role', 'owner')
      if (error) throw error
      return { ok: true, role }
    } catch (err) {
      handleError(err, 'setTeamRole')
      return { ok: false }
    }
  },

  async transferOwnership(spaceId, newOwnerId) {
    if (!isSupabaseLive || !supabase) return { ok: false }
    try {
      const { data, error } = await supabase.rpc('community_transfer_ownership', {
        p_space: spaceId,
        p_new_owner: newOwnerId,
      })
      if (error) throw error
      return data || { ok: true }
    } catch (err) {
      handleError(err, 'transferOwnership')
      return { ok: false }
    }
  },

  async updateCommunityIdentity(spaceId, patch = {}) {
    if (!isSupabaseLive || !supabase) return { ok: false }
    try {
      const safePatch = {}
      if (patch.name) safePatch.name = patch.name
      if (patch.description) safePatch.description = patch.description
      if (patch.avatarUrl) safePatch.avatar_url = patch.avatarUrl
      if (patch.coverUrl) safePatch.cover_url = patch.coverUrl
      if (patch.visibility) safePatch.visibility = patch.visibility
      if (Object.keys(safePatch).length === 0) return { ok: false, reason: 'no_changes' }

      const { error } = await supabase
        .from('spaces')
        .update(safePatch)
        .eq('id', spaceId)
      if (error) throw error
      return { ok: true }
    } catch (err) {
      handleError(err, 'updateCommunityIdentity')
      return { ok: false }
    }
  },
}
