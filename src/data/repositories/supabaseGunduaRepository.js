// ══════════════════════════════════════════════════════════════
// PASIHAI — SUPABASE GUNDUA REPOSITORY (discovery queries)
//
// Inatumia profiles table (migration 001) kwa discovery:
//   getModes, getCategories, getHighlights, getPeople, getBusinesses,
//   getChannels, getCommunities, getCounts, getEntity, search,
//   getFilterGroups, getFilterSchema, getSearchIdeas, getOffers,
//   getMode, getLive, getRooms, getGroups, getMyLink, getPrivateRegistry,
//   hideEntity, unhideEntity, listHidden, getFriendState
//
// Tables: profiles, follows, friendships, live_sessions (015)
// ══════════════════════════════════════════════════════════════

import { supabase, isSupabaseLive, requireCurrentSession } from '../../lib/supabaseClient.js'
import { parseSupabaseError } from '../../utils/errors.js'
import { sanitizeOrFilterTerm } from './postgrestFilter.js'

function handleError(error, context) {
  const parsed = parseSupabaseError(error, context)
  console.error(`[SupabaseGunduaRepo:${context}]`, parsed.message)
  return parsed
}

async function findFriendshipPair(firstUserId, secondUserId, context) {
  const selectPair = (requesterId, addresseeId) => supabase.from('friendships')
    .select('id, status, requester_id, addressee_id')
    .eq('requester_id', requesterId)
    .eq('addressee_id', addresseeId)
    .maybeSingle()
  const [forward, reverse] = await Promise.all([
    selectPair(firstUserId, secondUserId),
    selectPair(secondUserId, firstUserId),
  ])
  if (forward.error) throw parseSupabaseError(forward.error, `${context}.forward`)
  if (reverse.error) throw parseSupabaseError(reverse.error, `${context}.reverse`)
  return forward.data || reverse.data || null
}

/* ── Static data (same as mock — app config, not user data) ── */

const MODES = [
  { id: 'mchanganyiko', label: 'All', icon: 'grid', hint: 'Vitu vyote vilivyochanganywa' },
  { id: 'people', label: 'Watu', icon: 'users', hint: 'Watu wa kugundua' },
  { id: 'businesses', label: 'Biashara', icon: 'store', hint: 'Biashara na huduma' },
  { id: 'channels', label: 'Channels', icon: 'megaphone', hint: 'Channels za kufuata' },
  { id: 'communities', label: 'Jumuiya', icon: 'people', hint: 'Jumuiya za kujiiunga' },
  { id: 'groups', label: 'Vikundi', icon: 'chat', hint: 'Vikundi vya mazungumzo' },
  { id: 'live', label: 'Live', icon: 'radio', hint: 'Vipindi vya moja kwa moja' },
  { id: 'friends', label: 'Friends', icon: 'heart', hint: 'Marafiki na maombi' },
]

const CATEGORIES = [
  { id: 'people', label: 'Watu', icon: 'users' },
  { id: 'businesses', label: 'Biashara', icon: 'store' },
  { id: 'channels', label: 'Channels', icon: 'megaphone' },
  { id: 'communities', label: 'Jumuiya', icon: 'people' },
  { id: 'groups', label: 'Vikundi', icon: 'chat' },
  { id: 'live', label: 'Live', icon: 'radio' },
]

const FILTER_GROUPS = {
  mada: { id: 'mada', label: 'Shughuli na Mada', options: ['Teknolojia', 'Elimu', 'Afya', 'Biashara', 'Sanaa', 'Michezo', 'Habari'] },
  eneo: { id: 'eneo', label: 'Eneo', options: ['karibu', 'mji', 'mkoa', 'nchi', 'global', 'online'] },
  wakati: { id: 'wakati', label: 'Wakati', options: ['live_sasa', 'leo', 'upcoming', 'wiki'] },
  mahusiano: { id: 'mahusiano', label: 'Mahusiano', options: ['friends', 'not_friends', 'following', 'joined', 'new'] },
  biashara: { id: 'biashara', label: 'Kategoria za Biashara', options: ['Migahawa', 'Hoteli', 'Duka', 'Huduma', 'Ofisi'] },
  hali: { id: 'hali', label: 'Hali', options: ['open_now', 'offers', 'new'] },
}

const FILTER_SCHEMA = {
  mchanganyiko: ['mada', 'eneo', 'wakati'],
  people: ['mada', 'eneo', 'mahusiano'],
  businesses: ['biashara', 'eneo', 'hali'],
  channels: ['mada', 'eneo'],
  communities: ['mada', 'eneo'],
  groups: ['mada', 'eneo'],
  live: ['mada', 'wakati'],
  friends: ['mahusiano'],
}

const SEARCH_IDEAS = [
  'Teknolojia', 'Biashara', 'Elimu', 'Afya', 'Sanaa', 'Michezo',
  'Dar es Salaam', 'Dodoma', 'Arusha', 'Mwanza',
]

/* ── Map profile row → discovery entity ───────────────────── */

function profileToEntity(row, { currentUserId, followedIds, friendStates } = {}) {
  const isOwn = row.user_id === currentUserId
  const isFollowed = followedIds?.has(row.user_id) || false
  const friendState = friendStates?.[row.user_id] || (isOwn ? 'self' : 'not_friend')

  return {
    id: row.user_id,
    kind: row.entity_type === 'creator' ? 'person' : row.entity_type || 'person',
    type: row.entity_type || 'person',
    name: row.display_name || row.username,
    handle: `@${row.username}`,
    subtitle: row.bio?.slice(0, 60) || '',
    bio: row.bio || '',
    tone: row.avatar_tone || 'green',
    verified: !!row.verified,
    followers: row.followers_count || 0,
    friends: row.friends_count || 0,
    following: row.following_count || 0,
    posts: row.posts_count || 0,
    interests: [],
    friendState,
    discoverReason: isFollowed ? 'Umeifuata' : '',
    category: row.category || '',
    open: false,
    openLabel: '',
    offers: false,
    rating: null,
    reviews: 0,
    since: row.created_at,
    members: row.followers_count || 0,
    activityToday: 0,
    language: '',
    joined: false,
    following: isFollowed,
    preview: null,
    profile: null,
    mada: [],
    place: null,
    distanceKm: null,
    online: false,
    visibility: 'public',
    reach: ['global'],
    when: [],
    owned: isOwn,
  }
}

/* ── Supabase Gundua Repository ───────────────────────────── */

export const supabaseGunduaRepository = {

  async getModes() {
    return MODES.map(m => ({ ...m }))
  },

  async getCategories() {
    return CATEGORIES.map(c => ({ ...c }))
  },

  async getFilterGroups() {
    return Object.values(FILTER_GROUPS).map(g => ({ ...g }))
  },

  async getFilterSchema(mode = 'mchanganyiko') {
    const ids = FILTER_SCHEMA[mode] || FILTER_SCHEMA.mchanganyiko
    return ids.map(id => ({ ...FILTER_GROUPS[id] }))
  },

  async getSearchIdeas() {
    return [...SEARCH_IDEAS]
  },

  async getHighlights(filters = {}) {
    if (!isSupabaseLive || !supabase) return []

    try {
      const { data: { user } } = await supabase.auth.getUser()
      const currentUserId = user?.id

      const followedIds = await this._getFollowedIds(currentUserId)
      const friendStates = await this._getFriendStates(currentUserId)

      // Get a mix of profiles for highlights
      const { data: profiles, error } = await supabase
        .from('profiles')
        .select('*')
        .is('deleted_at', null)
        .neq('user_id', currentUserId || '00000000-0000-0000-0000-000000000000')
        .order('followers_count', { ascending: false })
        .limit(30)

      if (error) throw error

      const entities = (profiles || []).map(p =>
        profileToEntity(p, { currentUserId, followedIds, friendStates })
      )

      const people = entities.filter(e => ['person', 'creator', 'friend'].includes(e.type) && e.friendState !== 'friend')
      const businesses = entities.filter(e => e.type === 'business')
      const channels = entities.filter(e => e.type === 'channel')
      const communities = entities.filter(e => e.type === 'community')

      const sections = []

      if (people.length) {
        sections.push({
          id: 'people', title: 'Watu wa Kugundua',
          hint: 'Kila mmoja ana sababu moja ya muktadha',
          mode: 'people', kind: 'person',
          items: people.slice(0, 3),
        })
      }
      if (businesses.length) {
        sections.push({
          id: 'near', title: 'Biashara Zilizo Wazi',
          hint: 'Biashara na huduma zilizothibitishwa',
          mode: 'businesses', kind: 'business',
          items: businesses.slice(0, 4),
        })
      }
      if (channels.length) {
        sections.push({
          id: 'channels', title: 'Channels za Kipekee',
          hint: 'Maudhui ya kuaminika kwa kufuata',
          mode: 'channels', kind: 'channel',
          items: channels.slice(0, 3),
        })
      }
      if (communities.length) {
        sections.push({
          id: 'spaces', title: 'Jumuiya za Wazi',
          hint: 'Makundi makubwa yenye maslahi kama yako',
          items: communities.slice(0, 3),
        })
      }

      return sections.filter(s => s.items.length > 0)
    } catch (err) {
      const parsed = handleError(err, 'getHighlights')
      // PGRST205: table doesn't exist yet — return empty, don't crash
      if (parsed?.code === 'SCHEMA_ERROR') return []
      throw parsed
    }
  },

  async getPeople(filters = {}) {
    return this._queryProfiles({ ...filters, types: ['person', 'creator', 'friend'] })
  },

  async getBusinesses(filters = {}) {
    return this._queryProfiles({ ...filters, types: ['business'] })
  },

  async getChannels(filters = {}) {
    return this._queryProfiles({ ...filters, types: ['channel'] })
  },


  async getCommunities(filters = {}) {
    return this._queryProfiles({ ...filters, types: ['community'] })
  },

  async getGroups() {
    return this._publicGroupListings('')
  },

  async _publicGroupListings(query = '') {
    if (!isSupabaseLive || !supabase) return []
    try {
      const { data, error } = await supabase.rpc('chat_group_public_listings', { p_query: query || '' })
      if (error) throw error
      return (data || []).map((g) => ({
        id: g.conversation_id,
        name: g.title,
        title: g.title,
        kind: 'group',
        type: 'group',
        visibility: g.privacy === 'public' ? 'public' : 'private',
        discoverability: 'discoverable',
        listingSafe: true,
        purpose: g.purpose || '',
        members: g.member_count ?? null,
        tone: 'green',
      }))
    } catch (err) {
      handleError(err, 'publicGroupListings')
      return []
    }
  },

  async getLive(filters = {}) {
    if (!isSupabaseLive || !supabase) return []
    try {
      const { data, error } = await supabase
        .from('live_sessions')
        .select('*')
        .eq('state', 'live')
        .eq('visibility', 'public')
        .order('viewers_count', { ascending: false })
        .limit(20)

      if (error) throw error

      return (data || []).map(s => ({
        id: s.id,
        kind: 'live',
        type: 'live',
        name: s.title,
        title: s.title,
        host: s.host_id,
        userId: s.host_id,
        mode: s.mode,
        state: s.state,
        viewers: s.viewers_count,
        since: s.started_at,
        whenLabel: 'Sasa',
        category: s.category,
        tone: 'green',
        liveNow: true,
        mada: [],
        place: { mji: '', mkoa: '', nchi: 'Tanzania' },
        lang: s.mode,
        discoverable: true,
        visibility: 'public',
        reach: ['global', 'online'],
        when: ['live_sasa', 'leo'],
      }))
    } catch (err) {
      const parsed = handleError(err, 'getLive')
      if (parsed?.code === 'SCHEMA_ERROR') return []
      throw parsed
    }
  },

  /* Audio rooms reuse live_sessions (mode = 'Sauti', 015): the schema
     already models them, so do not keep a second engine or a stub. */
  async getRooms(filters = {}) {
    if (!isSupabaseLive || !supabase) return []
    try {
      const { data, error } = await supabase
        .from('live_sessions')
        .select('*')
        .eq('state', 'live')
        .eq('visibility', 'public')
        .eq('mode', 'Sauti')
        .order('viewers_count', { ascending: false })
        .limit(20)

      if (error) throw error

      return (data || []).map(s => ({
        id: s.id,
        kind: 'room',
        type: 'room',
        name: s.title,
        title: s.title,
        host: s.host_id,
        hostId: s.host_id,
        listeners: s.viewers_count,
        state: s.state,
        liveNow: true,
        category: s.category,
        mada: s.category ? [s.category] : [],
        tone: 'green',
        place: { mji: '', mkoa: '', nchi: 'Tanzania' },
        visibility: 'public',
        reach: ['global', 'online'],
        when: ['live_sasa', 'leo'],
      }))
    } catch (err) {
      const parsed = handleError(err, 'getRooms')
      if (parsed?.code === 'SCHEMA_ERROR') return []
      throw parsed
    }
  },

  async getMode(mode, filters = {}) {
    switch (mode) {
      case 'businesses': return this.getBusinesses(filters)
      case 'friends': {
        const fr = await this.getFriends(filters)
        return [...fr.requests, ...fr.sent, ...fr.myFriends, ...fr.discover]
      }
      case 'people': return this.getPeople(filters)
      case 'groups': return this.getGroups(filters)
      case 'communities': return this.getCommunities(filters)
      case 'channels': return this.getChannels(filters)
      case 'live': return this.getLive(filters)
      default: return this.getPeople(filters)
    }
  },

  async getCounts(filters = {}) {
    if (!isSupabaseLive || !supabase) {
      return { mchanganyiko: 0, friends: 0, channels: 0, live: 0, businesses: 0, people: 0, groups: 0, communities: 0 }
    }
    try {
      const { count: total, error: totalError } = await supabase
        .from('profiles')
        .select('*', { count: 'exact', head: true })
        .is('deleted_at', null)
      if (totalError) throw totalError

      const getCount = async (types) => {
        const { count, error } = await supabase
          .from('profiles')
          .select('*', { count: 'exact', head: true })
          .is('deleted_at', null)
          .in('entity_type', types)
        if (error) throw error
        return count || 0
      }

      const [people, businesses, channels, communities] = await Promise.all([
        getCount(['person', 'creator']),
        getCount(['business']),
        getCount(['channel']),
        getCount(['community']),
      ])

      return {
        mchanganyiko: total || 0,
        friends: 0,
        channels,
        live: 0,
        businesses,
        people,
        groups: 0,
        communities,
      }
    } catch (err) {
      const parsed = handleError(err, 'getCounts')
      if (parsed?.code === 'SCHEMA_ERROR') return { mchanganyiko: 0, friends: 0, channels: 0, live: 0, businesses: 0, people: 0, groups: 0, communities: 0 }
      throw parsed
    }
  },

  async getEntity(type, id) {
    if (!isSupabaseLive || !supabase) return null
    try {
      const { data: { user }, error: authError } = await supabase.auth.getUser()
      if (authError) throw authError
      const currentUserId = user?.id

      if (type === 'group') {
        const { data: groups, error: groupsError } = await supabase.rpc('chat_group_public_listings', { p_query: '' })
        if (groupsError) throw groupsError
        const group = (groups || []).find((item) => item.conversation_id === id)
        if (!group) return null
        return {
          id: group.conversation_id,
          kind: 'group',
          type: 'group',
          name: group.title,
          title: group.title,
          visibility: group.privacy === 'public' ? 'public' : 'private',
          purpose: group.purpose || '',
          members: group.member_count,
          ownerId: null,
        }
      }

      const { data: profile, error } = await supabase
        .from('profiles')
        .select('*')
        .eq('user_id', id)
        .is('deleted_at', null)
        .maybeSingle()
      if (error) throw error
      if (!profile) return null

      const followedIds = await this._getFollowedIds(currentUserId)
      const friendStates = await this._getFriendStates(currentUserId)

      return profileToEntity(profile, { currentUserId, followedIds, friendStates })
    } catch (err) {
      throw handleError(err, 'getEntity')
    }
  },

  async getOffers() {
    if (!isSupabaseLive || !supabase) return []
    return { state: 'unavailable', reason: 'schema_missing', items: [] }
  },

  async search(query = '', filters = {}) {
    if (!isSupabaseLive || !supabase) {
      return { people: [], businesses: [], channels: [], communities: [], groups: [], live: [], total: 0 }
    }
    try {
      // Safisha neno kabla ya kuliweka ndani ya .or() (kinga ya filter injection)
      const q = sanitizeOrFilterTerm(query)
      if (!q) {
        return { people: [], businesses: [], channels: [], communities: [], groups: [], live: [], total: 0 }
      }

      const { data: { user } } = await supabase.auth.getUser()
      const currentUserId = user?.id
      const followedIds = await this._getFollowedIds(currentUserId)
      const friendStates = await this._getFriendStates(currentUserId)

      // Use full-text search if available, otherwise ILIKE
      const { data: profiles, error } = await supabase
        .from('profiles')
        .select('*')
        .is('deleted_at', null)
        .or(`display_name.ilike.%${q}%,username.ilike.%${q}%,bio.ilike.%${q}%`)
        .limit(50)

      if (error) throw error

      const entities = (profiles || []).map(p =>
        profileToEntity(p, { currentUserId, followedIds, friendStates })
      )

      const result = {
        people: entities.filter(e => ['person', 'creator', 'friend'].includes(e.type)),
        businesses: entities.filter(e => e.type === 'business'),
        channels: entities.filter(e => e.type === 'channel'),
        communities: entities.filter(e => e.type === 'community'),
        groups: await this._publicGroupListings(q),
        live: [],
      }
      result.total = Object.values(result).reduce((n, arr) => n + arr.length, 0)
      return result
    } catch (err) {
      const parsed = handleError(err, 'search')
      if (parsed?.code === 'SCHEMA_ERROR') return { people: [], businesses: [], channels: [], communities: [], groups: [], live: [], total: 0 }
      throw parsed
    }
  },

  /* ── Friend state helpers ──────────────────────────────── */

  async getFriendState(id) {
    if (!isSupabaseLive || !supabase) return 'not_friend'
    try {
      const { data: { user }, error: authError } = await supabase.auth.getUser()
      if (authError) throw authError
      if (!user) return 'not_friend'

      const data = await findFriendshipPair(user.id, id, 'getFriendState')
      if (!data) return 'not_friend'
      if (data.status === 'accepted') return 'friend'
      if (data.status === 'blocked') return 'blocked'
      if (data.status === 'pending') return data.requester_id === user.id ? 'sent' : 'received'
      return 'not_friend'
    } catch (error) {
      throw handleError(error, 'getFriendState')
    }
  },

  async getFriends(filters = {}) {
    if (!isSupabaseLive || !supabase) return { myFriends: [], requests: [], sent: [], discover: [], fromSpaces: [], nearby: [], blocked: [] }
    try {
      const { data: { user }, error: authError } = await supabase.auth.getUser()
      if (authError) throw authError
      if (!user) throw new Error('Ingia ili kuona mahusiano yako.')

      const { data: friendships, error } = await supabase
        .from('friendships')
        .select('id, requester_id, addressee_id, status, created_at')
        .or(`requester_id.eq.${user.id},addressee_id.eq.${user.id}`)
      if (error) throw error

      const rows = friendships || []
      const otherIds = [...new Set(rows.map((f) => f.requester_id === user.id ? f.addressee_id : f.requester_id).filter(Boolean))]
      let profileById = new Map()
      if (otherIds.length) {
        const { data: profiles, error: profileError } = await supabase
          .from('profiles')
          .select('user_id, username, display_name, entity_type, avatar_tone, verified')
          .in('user_id', otherIds)
          .is('deleted_at', null)
        if (profileError) throw profileError
        profileById = new Map((profiles || []).map((profile) => [profile.user_id, profile]))
      }

      const myFriends = []
      const requests = []
      const sent = []
      const blocked = []
      for (const f of rows) {
        const otherId = f.requester_id === user.id ? f.addressee_id : f.requester_id
        const isIncoming = f.addressee_id === user.id
        /* A visible friendship must not disappear because the counterpart
           profile is hidden/deleted — keep a placeholder entry instead. */
        const profile = profileById.get(otherId)
        const entry = {
          id: otherId,
          friendshipId: f.id,
          name: profile?.display_name || profile?.username || 'Mtumiaji',
          handle: profile?.username ? `@${profile.username}` : '',
          type: profile?.entity_type || 'person',
          avatarTone: profile?.avatar_tone || 'green',
          verified: profile?.verified || false,
          since: f.created_at,
        }
        if (f.status === 'accepted') myFriends.push({ ...entry, relationship: 'friend' })
        else if (f.status === 'pending' && isIncoming) requests.push({ ...entry, state: 'pending' })
        else if (f.status === 'pending') sent.push({ ...entry, state: 'sent' })
        else if (f.status === 'blocked') blocked.push({ ...entry, state: 'blocked' })
      }
      return { myFriends, requests, sent, discover: [], fromSpaces: [], nearby: [], blocked }
    } catch (error) {
      throw handleError(error, 'getFriends')
    }
  },

  async addFriend(id) {
    if (!isSupabaseLive || !supabase) throw new Error('Ombi la urafiki halipatikani kwenye live repository.')
    if (!id) throw new Error('Mtumiaji hajachaguliwa.')
    try {
      const { user } = await requireCurrentSession('addFriend')
      if (user.id === id) return { id, state: 'self', changed: false }

      const existing = await findFriendshipPair(user.id, id, 'addFriend.read')

      if (existing) {
        if (existing.status === 'accepted') return { id, state: 'friend', changed: false }
        if (existing.status === 'pending') return { id, state: existing.requester_id === user.id ? 'sent' : 'received', changed: false }
        if (existing.status === 'blocked') return { id, state: 'blocked', changed: false }
        if (existing.status === 'declined') {
          return { id, state: 'declined', changed: false, hint: 'Ombi jipya haliwezi kutumwa mpaka sera ya database iruhusu.' }
        }
      }

      const { data, error } = await supabase
        .from('friendships')
        .insert({ requester_id: user.id, addressee_id: id, status: 'pending' })
        .select('id, status, requester_id')
        .maybeSingle()
      if (error?.code === '23505') {
        const current = await findFriendshipPair(user.id, id, 'addFriend.confirmDuplicate')
        if (!current) throw parseSupabaseError(error, 'addFriend.duplicate')
        const state = current.status === 'accepted' ? 'friend'
          : current.status === 'blocked' ? 'blocked'
            : current.status === 'pending' ? (current.requester_id === user.id ? 'sent' : 'received')
              : current.status || 'unknown'
        return { id, state, changed: false }
      }
      if (error) throw parseSupabaseError(error, 'addFriend.write')
      if (!data) throw new Error('Server haikuthibitisha ombi la urafiki.')
      return { id, state: 'sent', changed: true }
    } catch (error) {
      throw handleError(error, 'addFriend')
    }
  },

  async cancelFriend(id) {
    if (!isSupabaseLive || !supabase) return { id, state: 'error', changed: false }
    try {
      const { data: { user } } = await supabase.auth.getUser()
      if (!user) return { id, state: 'error', changed: false }

      const { data, error } = await supabase
        .from('friendships')
        .delete()
        .eq('requester_id', user.id)
        .eq('addressee_id', id)
        .eq('status', 'pending')
        .select('id').maybeSingle()

      if (error) throw error
      return { id, state: data ? 'not_friend' : 'pending', changed: Boolean(data) }
    } catch (err) {
      throw handleError(err, 'cancelFriend')
    }
  },

  async respondFriend(id, action) {
    if (!isSupabaseLive || !supabase) throw new Error('Majibu ya urafiki hayapatikani kwenye live repository.')
    if (action !== 'accept' && action !== 'decline') return { id, state: 'unchanged', changed: false }
    try {
      const { user } = await requireCurrentSession('respondFriend')
      const { data: friendship, error: readError } = await supabase
        .from('friendships')
        .select('id, status')
        .eq('requester_id', id)
        .eq('addressee_id', user.id)
        .maybeSingle()
      if (readError) throw parseSupabaseError(readError, 'respondFriend.read')
      if (!friendship) return { id, state: 'not_found', changed: false }
      if (friendship.status !== 'pending') return { id, state: friendship.status, changed: false }

      if (action === 'accept') {
        const { data, error } = await supabase
          .from('friendships')
          .update({ status: 'accepted' })
          .eq('id', friendship.id)
          .eq('status', 'pending')
          .select('id, status')
          .maybeSingle()
        if (error) throw parseSupabaseError(error, 'respondFriend.accept')
        if (!data) return { id, state: 'stale', changed: false }
        return { id, state: 'friend', changed: true }
      }

      const { data, error } = await supabase.from('friendships')
        .delete()
        .eq('id', friendship.id)
        .eq('status', 'pending')
        .select('id')
        .maybeSingle()
      if (error) throw parseSupabaseError(error, 'respondFriend.decline')
      return { id, state: data ? 'not_friend' : 'stale', changed: Boolean(data) }
    } catch (error) {
      throw handleError(error, 'respondFriend')
    }
  },

  async getFriendRequests() {
    const friends = await this.getFriends({})
    return friends.requests || []
  },

  /* ── WRITE: follow an account/channel ─────────────────────────
     PORT 2026-11-28 (fix branch c397fc4 + migration 067). The SERVER decides
     the status (trigger follows_guard: private account → 'pending'), so the
     client does not send one. The stored row is read back and `state` is the
     honest outcome: 'following' | 'requested' | 'error'. Returning
     following:true for a private account would claim access the user lacks.
     ───────────────────────────────────────────────────────────── */
  async followChannel(id) {
    if (!isSupabaseLive || !supabase) return { id, following: false, state: 'error' }
    try {
      const { data: { user } } = await supabase.auth.getUser()
      if (!user) return { id, following: false, state: 'error' }
      const { error } = await supabase.from('follows').insert({ follower_id: user.id, followee_id: id })
      if (error && error.code !== '23505') throw error
      const { data: row, error: readErr } = await supabase
        .from('follows').select('status').eq('follower_id', user.id).eq('followee_id', id).maybeSingle()
      if (readErr) throw readErr
      if (row?.status === 'accepted') return { id, following: true, state: 'following' }
      if (row?.status === 'pending') return { id, following: false, state: 'requested' }
      return { id, following: false, state: 'error' }
    } catch (err) {
      handleError(err, 'followChannel')
      return { id, following: false, state: 'error' }
    }
  },

  /* ── READ: my incoming follow requests (Phase 5) ─────────────── */
  async listFollowRequests() {
    if (!isSupabaseLive || !supabase) return []
    try {
      const { data: { user } } = await supabase.auth.getUser()
      if (!user) return []
      const { data, error } = await supabase
        .from('follows')
        .select('follower_id, created_at, follower:profiles!follower_id(user_id, username, display_name, avatar_tone)')
        .eq('followee_id', user.id)
        .eq('status', 'pending')
        .order('created_at', { ascending: false })
      if (error) throw error
      return (data || []).map((r) => ({
        id: r.follower_id,
        name: r.follower?.display_name || r.follower?.username || 'Mtumiaji',
        handle: r.follower?.username ? `@${r.follower.username}` : '',
        avatarTone: r.follower?.avatar_tone || 'green',
        requestedAt: r.created_at,
      }))
    } catch (err) {
      handleError(err, 'listFollowRequests')
      return []
    }
  },

  /* ── WRITE: accept/decline a follow request (Phase 5) ──────────
     Only the followee may accept — enforced by the RLS policy
     `follows_update_followee_accepts`, independently of this code.

     Decline deletes the pending row. `follows_delete_own` (002) is
     follower-only, so it would have silently deleted 0 rows when the TARGET
     tried it; migration 047 adds `follows_delete_pending_request`, which
     lets the followee remove a PENDING row addressed to them and nothing
     else — an accepted follow can never be shed by the followee.

     Both paths select the row back, so `ok` reflects what the database did
     rather than what this function asked for.
     ───────────────────────────────────────────────────────────── */
  async respondFollowRequest(followerId, accept) {
    if (!isSupabaseLive || !supabase) return { id: followerId, ok: false }
    try {
      const { data: { user } } = await supabase.auth.getUser()
      if (!user) return { id: followerId, ok: false }

      if (accept) {
        const { data, error } = await supabase
          .from('follows')
          .update({ status: 'accepted' })
          .eq('follower_id', followerId)
          .eq('followee_id', user.id)
          .eq('status', 'pending')
          .select('follower_id')
          .maybeSingle()
        if (error) throw error
        return { id: followerId, ok: Boolean(data), state: 'accepted' }
      }

      const { data, error } = await supabase
        .from('follows')
        .delete()
        .eq('follower_id', followerId)
        .eq('followee_id', user.id)
        .eq('status', 'pending')
        .select('follower_id')
        .maybeSingle()
      if (error) throw error
      return { id: followerId, ok: Boolean(data), state: 'declined' }
    } catch (err) {
      handleError(err, 'respondFollowRequest')
      return { id: followerId, ok: false, state: 'error' }
    }
  },

  /* ── WRITE: make my account private/public (migration 067) ──── */
  async setAccountPrivate(isPrivate) {
    if (!isSupabaseLive || !supabase) return { ok: false, error: 'not_live' }
    try {
      const { data: { user } } = await supabase.auth.getUser()
      if (!user) return { ok: false, error: 'not_signed_in' }
      const { data, error } = await supabase
        .from('profiles').update({ is_private: Boolean(isPrivate) }).eq('user_id', user.id)
        .select('is_private').maybeSingle()
      if (error) throw error
      return { ok: data?.is_private === Boolean(isPrivate), isPrivate: data?.is_private === true }
    } catch (err) {
      handleError(err, 'setAccountPrivate')
      return { ok: false, error: err?.message || 'failed' }
    }
  },

  /* ── READ: mipangilio yangu ya faragha (067 is_private, 070 read_receipts) ── */
  async getPrivacySettings() {
    if (!isSupabaseLive || !supabase) return null
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) return null
    const { data, error } = await supabase.from('profiles').select('is_private, read_receipts').eq('user_id', user.id).maybeSingle()
    if (error) throw error
    return { isPrivate: data?.is_private === true, readReceipts: data?.read_receipts !== false }
  },

  /* ── WRITE: risiti za kusoma on/off (inatekelezwa na server kupitia chat_read_receipts) ── */
  async setReadReceipts(on) {
    if (!isSupabaseLive || !supabase) return { ok: false, error: 'not_live' }
    try {
      const { data: { user } } = await supabase.auth.getUser()
      if (!user) return { ok: false, error: 'not_signed_in' }
      const { data, error } = await supabase.from('profiles').update({ read_receipts: Boolean(on) }).eq('user_id', user.id)
        .select('read_receipts').maybeSingle()
      if (error) throw error
      return { ok: data?.read_receipts === Boolean(on), readReceipts: data?.read_receipts !== false }
    } catch (err) {
      handleError(err, 'setReadReceipts')
      return { ok: false, error: err?.message || 'failed' }
    }
  },

  async unfollowChannel(id) {
    if (!isSupabaseLive || !supabase) return { id, following: false, state: 'unavailable' }
    try {
      const { data: { user }, error: authError } = await supabase.auth.getUser()
      if (authError) throw authError
      if (!user) throw new Error('Ingia ili kuacha kufuata channel.')
      const { data, error } = await supabase.from('follows')
        .delete()
        .eq('follower_id', user.id)
        .eq('followee_id', id)
        .select('followee_id')
        .maybeSingle()
      if (error) throw error
      return { id, following: false, state: 'unfollowed', changed: Boolean(data) }
    } catch (error) {
      throw handleError(error, 'unfollowChannel')
    }
  },

  async getMyLink() {
    if (!isSupabaseLive || !supabase) return { link: '', code: '' }
    try {
      const { data: { user } } = await supabase.auth.getUser()
      if (!user) return { link: '', code: '' }
      const { data: profile } = await supabase
        .from('profiles')
        .select('username')
        .eq('user_id', user.id)
        .single()
      const username = profile?.username || user.id.slice(0, 8)
      return {
        link: `https://pasihaitz.netlify.app/#/gundua?add=${username}`,
        code: username,
      }
    } catch {
      return { link: '', code: '' }
    }
  },

  async getPrivateRegistry() {
    return [] // Private entities are session-only
  },

  /* ── Hidden entities (session-only) ────────────────────── */

  _hidden: {},

  async hideEntity(id, on = true) {
    if (on) this._hidden[id] = true
    else delete this._hidden[id]
    return { id, hidden: !!on }
  },

  async unhideEntity(id) {
    delete this._hidden[id]
    return { id, hidden: false }
  },

  async listHidden() {
    return Object.keys(this._hidden)
  },

  /* ── Private helpers ───────────────────────────────────── */

  async _getFollowedIds(userId) {
    if (!userId || !supabase) return new Set()
    try {
      const { data, error } = await supabase
        .from('follows')
        .select('followee_id')
        .eq('follower_id', userId)
      if (error) throw error
      return new Set((data || []).map(r => r.followee_id))
    } catch (error) {
      throw handleError(error, '_getFollowedIds')
    }
  },

  async _getFriendStates(userId) {
    if (!userId || !supabase) return {}
    try {
      const { data, error } = await supabase
        .from('friendships')
        .select('requester_id, addressee_id, status')
        .or(`requester_id.eq.${userId},addressee_id.eq.${userId}`)
      if (error) throw error

      const states = {}
      for (const row of data || []) {
        const other = row.requester_id === userId ? row.addressee_id : row.requester_id
        if (row.status === 'accepted') states[other] = 'friend'
        else if (row.status === 'blocked') states[other] = 'blocked'
        else if (row.status === 'pending') {
          states[other] = row.requester_id === userId ? 'sent' : 'received'
        }
      }
      return states
    } catch (error) {
      throw handleError(error, '_getFriendStates')
    }
  },

  /* ── Missing methods from live method coverage ───────────────── */

  async getHeroes() {
    if (!isSupabaseLive || !supabase) return []
    try {
      const { data, error } = await supabase
        .from('live_sessions')
        .select('*')
        .eq('state', 'live')
        .eq('visibility', 'public')
        .order('viewers_count', { ascending: false })
        .limit(5)

      if (error) throw error

      const { data: { user } } = await supabase.auth.getUser()
      const currentUserId = user?.id
      const followedIds = await this._getFollowedIds(currentUserId)
      const friendStates = await this._getFriendStates(currentUserId)

      return (data || []).map(s => ({
        id: s.id,
        kind: 'live',
        type: 'live',
        name: s.title,
        title: s.title,
        host: s.host_id,
        userId: s.host_id,
        mode: s.mode,
        state: s.state,
        viewers: s.viewers_count,
        since: s.started_at,
        whenLabel: 'Sasa',
        category: s.category,
        tone: 'green',
        liveNow: true,
        mada: [],
        place: { mji: '', mkoa: '', nchi: 'Tanzania' },
        lang: s.mode,
        discoverable: true,
        visibility: 'public',
        reach: ['global', 'online'],
        when: ['live_sasa', 'leo'],
      }))
    } catch (err) {
      const parsed = handleError(err, 'getHeroes')
      if (parsed?.code === 'SCHEMA_ERROR') return []
      throw parsed
    }
  },

  async getGroupMembership(conversationId) {
    if (!isSupabaseLive || !supabase) return null
    try {
      const { data: { user }, error: authError } = await supabase.auth.getUser()
      if (authError) throw authError
      if (!user) return null
      const { data, error } = await supabase
        .from('chat_participants')
        .select('status, role')
        .eq('conversation_id', conversationId)
        .eq('user_id', user.id)
        .maybeSingle()
      if (error) throw error
      return data?.status || null
    } catch (error) {
      throw parseSupabaseError(error, 'getGroupMembership')
    }
  },

  async getJoinedConversation(id) {
    if (!isSupabaseLive || !supabase) return null
    try {
      // For communities/channels, check if user is a member and get the associated group conversation
      const { data: { user } } = await supabase.auth.getUser()
      if (!user) return null

      // First check if this space has a linked group conversation
      const { data: space } = await supabase
        .from('spaces')
        .select('type, private_config')
        .eq('id', id)
        .maybeSingle()

      if (!space) return null

      // For communities, check for linked groups
      if (space.type === 'community') {
        const { data: linkedGroup } = await supabase
          .from('spaces')
          .select('id')
          .eq('type', 'group')
          .contains('private_config', { parent_community_id: id })
          .maybeSingle()

        if (linkedGroup) {
          // Check if user is member of the linked group
          const { data: membership } = await supabase
            .from('chat_participants')
            .select('conversation_id')
            .eq('user_id', user.id)
            .eq('conversation_id', linkedGroup.id)
            .maybeSingle()
          if (membership) return membership.conversation_id
        }
      }

      return null
    } catch (err) {
      handleError(err, 'getJoinedConversation')
      return null
    }
  },

  async join(type, id) {
    if (!isSupabaseLive || !supabase) return { type, id, joined: false }
    try {
      const { data: { user } } = await supabase.auth.getUser()
      if (!user) return { type, id, joined: false }

      if (type === 'community') {
        // Join community via space_members
        const { error } = await supabase
          .from('space_members')
          .upsert({
            space_id: id,
            user_id: user.id,
            role: 'member',
            status: 'active',
          }, { onConflict: 'space_id,user_id' })
        if (error) throw error
        return { type, id, joined: true }
      }

      if (type === 'group') {
        const { data, error } = await supabase.rpc('chat_group_join', { p_conversation_id: id })
        if (error && (error.code === '23505' || String(error.message || '').includes('chat_group_already_member'))) {
          const status = await this.getGroupMembership(id)
          if (status === 'active') return { type, id, joined: true, state: status, outcome: 'already_member' }
          if (status === 'pending') return { type, id, joined: false, state: status, requestSent: true, alreadyRequested: true }
        }
        if (error) throw parseSupabaseError(error, 'join.group')
        const status = data?.status
        if (!['active', 'pending'].includes(status)) throw new Error('Server haikurudisha hali halali ya kujiunga na kikundi.')
        return { type, id, joined: status === 'active', state: status, requestSent: status === 'pending' }
      }

      if (type === 'channel') {
        // Follow channel via follows table
        const { error } = await supabase
          .from('follows')
          .insert({ follower_id: user.id, followee_id: id })
        if (error && error.code !== '23505') throw error
        return { type, id, joined: true }
      }

      return { type, id, joined: false }
    } catch (err) {
      handleError(err, 'join')
      return { type, id, joined: false }
    }
  },

  async leave(type, id) {
    if (!isSupabaseLive || !supabase) return { type, id, joined: false }
    try {
      const { data: { user } } = await supabase.auth.getUser()
      if (!user) return { type, id, joined: false }

      if (type === 'community') {
        const { error } = await supabase
          .from('space_members')
          .delete()
          .eq('space_id', id)
          .eq('user_id', user.id)
        if (error) throw error
        return { type, id, joined: false }
      }

      if (type === 'group') {
        const { data, error } = await supabase.rpc('chat_group_leave', { p_conversation_id: id })
        if (error) throw parseSupabaseError(error, 'leave.group')
        if (data?.status !== 'left') throw new Error('Server haikuthibitisha kuondoka kwenye kikundi.')
        return { type, id, joined: false, state: 'left' }
      }

      if (type === 'channel') {
        const { error } = await supabase
          .from('follows')
          .delete()
          .eq('follower_id', user.id)
          .eq('followee_id', id)
        if (error) throw error
        return { type, id, joined: false }
      }

      return { type, id, joined: false }
    } catch (err) {
      handleError(err, 'leave')
      return { type, id, joined: false }
    }
  },

  async isJoined(type, id) {
    if (!isSupabaseLive || !supabase) return false
    try {
      const { data: { user } } = await supabase.auth.getUser()
      if (!user) return false

      if (type === 'community') {
        const { data } = await supabase
          .from('space_members')
          .select('space_id')
          .eq('space_id', id)
          .eq('user_id', user.id)
          .eq('status', 'active')
          .maybeSingle()
        return !!data
      }

      if (type === 'group') {
        const { data } = await supabase
          .from('chat_participants')
          .select('conversation_id')
          .eq('conversation_id', id)
          .eq('user_id', user.id)
          .maybeSingle()
        return !!data
      }

      if (type === 'channel') {
        const { data } = await supabase
          .from('follows')
          .select('followee_id')
          .eq('follower_id', user.id)
          .eq('followee_id', id)
          .maybeSingle()
        return !!data
      }

      return false
    } catch (err) {
      handleError(err, 'isJoined')
      return false
    }
  },

  async getMyLink() {
    if (!isSupabaseLive || !supabase) return { link: '', code: '' }
    try {
      const { data: { user } } = await supabase.auth.getUser()
      if (!user) return { link: '', code: '' }
      const { data: profile } = await supabase
        .from('profiles')
        .select('username')
        .eq('user_id', user.id)
        .single()
      const username = profile?.username || user.id.slice(0, 8)
      return {
        link: `https://pasihaitz.netlify.app/#/gundua?add=${username}`,
        code: username,
      }
    } catch {
      return { link: '', code: '' }
    }
  },

  /* ── Hidden entities (session-only, but persist for session) ────────────────────── */

  _hidden: {},

  async hideEntity(id, on = true) {
    if (on) this._hidden[id] = true
    else delete this._hidden[id]
    return { id, hidden: !!on }
  },

  async unhideEntity(id) {
    delete this._hidden[id]
    return { id, hidden: false }
  },

  async listHidden() {
    return Object.keys(this._hidden)
  },

  async getPrivateRegistry() {
    return [] // Private entities are session-only
  },

  async _queryProfiles({ types = [], filters = {} } = {}) {
    if (!isSupabaseLive || !supabase) return []
    try {
      const { data: { user } } = await supabase.auth.getUser()
      const currentUserId = user?.id

      let query = supabase
        .from('profiles')
        .select('*')
        .is('deleted_at', null)

      if (types.length > 0) {
        query = query.in('entity_type', types)
      }

      if (currentUserId) {
        query = query.neq('user_id', currentUserId)
      }

      query = query.order('followers_count', { ascending: false }).limit(50)

      const { data: profiles, error } = await query
      if (error) throw error

      const followedIds = await this._getFollowedIds(currentUserId)
      const friendStates = await this._getFriendStates(currentUserId)

      return (profiles || []).map(p =>
        profileToEntity(p, { currentUserId, followedIds, friendStates })
      )
    } catch (err) {
      const parsed = handleError(err, 'queryProfiles')
      if (parsed?.code === 'SCHEMA_ERROR') return []
      throw parsed
    }
  },
}