// ══════════════════════════════════════════════════════════════
// PASIHAI — APPLICATION SERVICE: SPACES
//
//   getPage({tab, filter})  → { tabs, filters, sections, counts, mine }
//   getSpace(type, id)      → SpaceView (Hub · Jumuiya — familia moja)
//   getChannel(id)          → ChannelView (tawi la kuchapisha)
//   join() · leave() · requestJoin() · attendEvent() · saveResource()
//   createSpace(draft) · getMySpaces() · getVisibilityModel() · getStats()
//
// KANUNI:
//   · Hub na Jumuiya = familia MOJA; Channel = tawi la KUCHAPISHA (§2/§3).
//   · Vikundi = Chat pekee: hapa ni KIUNGO cha conversation iliyopo (§43).
//   · Hakuna engine ya pili: content/maoni/hifadhi zinapita feedService.
//   · Ufikivu ni HALI tatu: public · listed (ombi) · hidden (mwaliko).
//   · Eneo = umuhimu (relevance) — KAMWE si ruhusa (§5).
//   · Takwimu ni halisi pekee: hakuna views/wapato za kubuni.
// ══════════════════════════════════════════════════════════════

import { spacesRepository, contentRepository, gunduaRepository, chatRepository, offlineResourceRepository } from '../data/repositories/index.js'
import { uploadMediaToCloudinary } from '../utils/cloudinary.js'
import { ValidationError } from '../utils/errors.js'
import { GROUP_DP_MAX_BYTES, GROUP_IMAGE_TYPES } from '../config/groupLimits.js'

async function privateChannelConfigured(spaceId) {
  if (!spacesRepository.getPrivateConfig) return false
  try {
    const cfg = await spacesRepository.getPrivateConfig(spaceId)
    return !!cfg?.config
  } catch (err) {
    if (err?.code === 'not_found') return false
    throw err
  }
}

const TABS = [
  { id: 'places', label: 'Jumuiya', },
  { id: 'channels', label: 'Channels', },
]

const FILTERS = [
  { id: 'all', label: 'Zote' },
  { id: 'mine', label: 'Nafasi Zangu' },
  { id: 'nearby', label: 'Karibu Nami' },
  { id: 'new', label: 'Nipya Kwangu' },
]

/* Tabs za Space ya aina Jumuiya/Channel — muundo mmoja (§6/§16) */
const SPACE_TABS = [
  { id: 'muhtasari', label: 'Muhtasari' },
  { id: 'shughuli', label: 'Shughuli' },
  { id: 'watu', label: 'Watu' },
  { id: 'matukio', label: 'Matukio' },
  { id: 'rasilimali', label: 'Rasilimali' },
  { id: 'kuhusu', label: 'Kuhusu' },
]

/* Tabs za Channel — publishing-first, tofauti kwa muundo (§30/§31) */
const CHANNEL_TABS = [
  { id: 'vilivyoteuliwa', label: 'Vilivyoteuliwa' },
  { id: 'mapya', label: 'Mapya' },
  { id: 'media', label: 'Media' },
  { id: 'kuhusu', label: 'Kuhusu' },
]

function contentMediaResources(activity = []) {
  const supportedKinds = new Set(['image', 'video', 'reel', 'audio', 'document', 'file'])
  return activity
    .filter((item) => item.id && supportedKinds.has(item.kind) && (item.mediaUrl || item.media?.url))
    .map((item) => ({
      id: String(item.id),
      kind: item.kind,
      label: item.label || item.media?.fileName || `${item.kind}: ${(item.text || '').slice(0, 80)}`,
      meta: item.media?.caption || item.media?.fileName || `Media · ${item.kind}`,
      url: item.mediaUrl || item.media?.url,
      mimeType: item.media?.mimeType || item.media?.type,
      source: 'space_post',
      serverSaved: item.serverSaved === true,
    }))
}

async function addDeviceDownloadState(resources) {
  try {
    const [downloads, availability] = await Promise.all([
      offlineResourceRepository.listDownloaded(),
      offlineResourceRepository.getAvailability(),
    ])
    const downloadedIds = new Set(downloads.map((item) => item.id))
    return resources.map((resource) => ({
      ...resource,
      downloaded: downloadedIds.has(resource.id),
      offlineStorageState: availability.state,
      serverSaved: resource.serverSaved === true,
    }))
  } catch (error) {
    return resources.map((resource) => ({
      ...resource,
      downloaded: false,
      offlineStorageState: 'unavailable',
      offlineStorageError: error?.message || 'Hifadhi ya kifaa haipatikani.',
      serverSaved: resource.serverSaved === true,
    }))
  }
}

/* Hatua 3: member discovery nav ya PRIVATE channel (public = CHANNEL_TABS
   hapo juu bado — public haibadiliki). Muundo uleule wa SpaceTabs. */
const MEMBER_NAV = [
  { id: 'home', label: 'Nyumbani' },
  { id: 'posts', label: 'Machapisho' },
  { id: 'learning', label: 'Mafunzo' },
  { id: 'resources', label: 'Rasilimali' },
  { id: 'members', label: 'Wanachama' },
  { id: 'about', label: 'Kuhusu' },
]

const VISIBILITY_LABEL = {
  public: 'Wazi',
  listed: 'Binafsi · Iliyoorodheshwa',
  hidden: 'Binafsi · Fichwa',
}

function joinLabel(item) {
  if (item.visibility === 'listed') return 'Omba kujiunga'
  if (item.visibility === 'hidden') return 'Mwaliko pekee'
  return item.type === 'channel' ? 'Fuata' : item.type === 'community' ? 'Jiunge na Jumuiya' : 'Jiunge'
}

function countedText(n) {
  return new Intl.NumberFormat('sw-TZ').format(n ?? 0)
}

/* Kadi moja ya Space (Hub · Jumuiya · Channel) — muundo mmoja wa data */
function card(item) {
  return {
    id: item.id,
    type: item.type,
    name: item.name,
    handle: item.handle,
    purpose: item.purpose || item.bio,
    category: item.category,
    tone: item.tone,
    cover: item.cover,
    img: item.img,
    verified: item.verified,
    place: item.place,
    online: item.online,
    members: item.members,
    followers: item.followers,
    membersLabel: countedText(item.type === 'channel' ? item.followers : item.members),
    visibility: item.visibility,
    visibilityLabel: VISIBILITY_LABEL[item.visibility],
    joined: item.joined,
    owned: item.owned,
    requested: item.requested,
    joinMode: item.joinMode || null,
    joinLabel: joinLabel(item),
    /* Familia: hub na jumuiya zinaonekana kwa lugha ileile */
    family: item.type === 'channel' ? 'channel' : 'place',
    meta: [
      item.category || null,
      item.place?.mji ? item.place.mji : null,
      item.type === 'channel' ? `${countedText(item.followers)} wafuatiliaji` : `${countedText(item.members)} wanachama`,
    ].filter(Boolean),
  }
}

/* ══════════════════════════════════════════════════════════════
   PRIVATE CHANNEL WORKSPACE — ruhusa (§4 ya workspace brief)
   Chanzo: record ya timu iliyopo (team). Hii ni DERIVATION pekee —
   si mfumo mpya wa roles. Owner = nyingine zote; Admin = zilizo-
   pewa (default au `perms` whitelist); mwonekana = kwa ruhusa.
   ══════════════════════════════════════════════════════════════ */

export const WORKSPACE_NAV = [
  { id: 'overview', label: 'Overview', perm: 'view:overview' },
  { id: 'posts', label: 'Posts & Publishing', perm: 'view:posts' },
  { id: 'audience', label: 'Audience', perm: 'view:members' },
  { id: 'announcements', label: 'Announcements', perm: 'view:announcements' },
  { id: 'members', label: 'Members', perm: 'view:members' },
  { id: 'requests', label: 'Join Requests', perm: 'view:requests' },
  { id: 'adminTeam', label: 'Admin Team', perm: 'manage:team' },
  { id: 'resources', label: 'Resources', perm: 'view:resources' },
  { id: 'moderation', label: 'Moderation', perm: 'view:moderation' },
  { id: 'analytics', label: 'Analytics', perm: 'view:analytics' },
  { id: 'settings', label: 'Channel Settings', perm: 'manage:settings' },
]

const ALL_PERMS = WORKSPACE_NAV.map((n) => n.perm).concat([
  'publish:posts', 'publish:announcements',
  'manage:posts', 'manage:members', 'manage:requests', 'manage:resources', 'manage:moderation',
])

/* Admin chaguozima (bila `perms` kwenye record): KATAA team · analytics · settings */
const ADMIN_DEFAULT = [
  'view:overview', 'view:posts', 'view:announcements', 'view:members', 'view:requests',
  'view:resources', 'view:moderation',
  'publish:posts', 'publish:announcements',
  'manage:posts', 'manage:members', 'manage:requests', 'manage:resources', 'manage:moderation',
]

/* Timu si Owner/Admin (Moderator/Editor): view pekee */
const STAFF_VIEW = ['view:overview', 'view:posts', 'view:announcements', 'view:members', 'view:resources']

/* Moderator: maudhui pekee (kuona + kuchapisha + kusimamia) — SI
   timu wala mipangilio (permission resolution). */
const MOD_DEFAULT = [
  'view:overview', 'view:posts', 'view:members',
  'publish:posts', 'manage:posts',
]

function permsFor(role, teamEntry) {
  if (role === 'Owner') return [...ALL_PERMS]
  if (role === 'Admin') return Array.isArray(teamEntry?.perms) ? [...teamEntry.perms] : [...ADMIN_DEFAULT]
  if (role === 'Moderator') return Array.isArray(teamEntry?.perms) ? [...teamEntry.perms] : [...MOD_DEFAULT]
  return [...STAFF_VIEW]
}

function ageLabel(ageMinutes) {
  if (typeof ageMinutes !== 'number') return ''
  if (ageMinutes < 60) return `dakika ${ageMinutes}`
  if (ageMinutes < 1440) return `saa ${Math.round(ageMinutes / 60)}`
  return `siku ${Math.round(ageMinutes / 1440)}`
}

const ACTIVITY_VERB = {
  announcement: 'Alitangaza',
  event: 'Alitengeneza tukio',
  poll: 'Alitoa kura',
  image: 'Aliposta picha',
  video: 'Aliposta video',
  reel: 'Aliposta reel',
  audio: 'Aliposta sauti',
}

const POST_TYPE_LABEL = {
  announcement: 'Tangazo', event: 'Tukio', poll: 'Kura', text: 'Chapisho',
  image: 'Picha', video: 'Video', reel: 'Reel', audio: 'Sauti', liveActivity: 'Live',
}

/* Hatua 2: hali za chapisho kwenye workspace (rekodi halisi — si kubuni) */
const POST_STATUS_LABEL = {
  published: 'Yaliyochapishwa', scheduled: 'Yanayopangwa', draft: 'Rasimu',
  pending: 'Inasubiri kaguzi', rejected: 'Imekataliwa', archived: 'Imehifadhiwa',
}
const PUBLISH_MODES = [
  { id: 'all', label: 'A · Wote', desc: 'Kila mwanachama anachapisha moja kwa moja.' },
  { id: 'approval', label: 'B · Kukaguliwa', desc: 'Wanachama wanawasilisha; wenyeji wanakagua kabla ya kuonekana.' },
  { id: 'admins', label: 'C · Wenyeji pekee', desc: 'Wanachama hawachapishi — mmiliki na wenyeji pekee.' },
]
const POST_SORTS = [
  { id: 'newest', label: 'Mpya kabisa' },
  { id: 'oldest', label: 'Ya zamani zaidi' },
  { id: 'top', label: 'Zilizopendwa zaidi' },
]

/* Community config DEFAULTS (Stage 5–9 safe defaults — zote ON /
   optional OFF). Hakuna data ya kubuni: hizi ni thamani za msingi
   zinazotumika pale record haifiki (seeded communities). */
const DEFAULT_COMMUNITY_CONFIG = {
  joinPolicy: 'open',
  discover: { status: 'discoverable', channels: { gundua: true, search: true, recommendations: true, link: true }, audience: 'everyone' },
  membership: { requirement: 'everyone', joinQuestions: [], invitePermission: 'admins', capacity: { mode: 'unlimited' }, welcome: null, guidelinesAcknowledgement: false },
  publishing: {
    whoCanPublish: 'all',
    formats: { text: true, photos: true, videos: true, articles: true, polls: true },
    comments: 'all',
    reactions: true,
    sharing: true,
    memberReporting: true,
    editPermission: 'author',
    language: 'English',
  },
  features: {
    featEvents: true,
    featMedia: true,
    featMembers: true,
    featPinned: true,
    featAnnouncements: true,
    featPolls: true,
    featSearch: true,
    featFeatured: true,
  },
  groups: { choice: 'later' },
  globalMedia: false,
  moderation: { reporting: true, spamProtection: true, adminOversight: true, guidelines: null, restrictedWords: [], newMemberPosting: false },
  /* M01: ugawanyaji wa sehemu za Nyumbani (Home) — kila sehumu
     inaweza kuzimwa; content haifutwi (sehemu zinazojitokeza pekee) */
  home: {
    sections: {
      header: true,
      membership: true,
      stats: true,
      summary: true,
      quickActions: true,
      featured: true,
      announcements: true,
      recent: true,
      groups: true,
      events: true,
      activity: true,
    },
  },
}

function mergeCommunityConfig(base, patch) {
  const out = { ...base, ...patch }
  const nested = ['discover', 'membership', 'publishing', 'features', 'groups', 'moderation', 'home']
  for (const key of nested) {
    if (patch && typeof patch[key] === 'object' && patch[key] !== null) {
      out[key] = { ...(base[key] || {}), ...patch[key] }
      /* features ni flat map — hifadhi funguo zote (hufunikwa na patch) */
      if (key === 'features') out[key] = { ...(base[key] || {}), ...(patch[key] || {}) }
      /* home.sections: merge kwa kila funguo (checkbox ya sehemu moja
         haifutwi nyingine) */
      if (key === 'home') {
        out[key] = {
          ...(base[key] || {}),
          ...patch[key],
          sections: { ...(base[key]?.sections || {}), ...(patch[key]?.sections || {}) },
        }
      }
    }
  }
  return out
}

/* Hatua 5: hali za utambulisho wa kuchapisha (Private Channel) */
const IDENTITY_MODES = [
  { id: 'personal', label: 'Binafsi', desc: 'Jina na nembo yako ya kibinafsi' },
  { id: 'channel', label: 'Chaneli', desc: 'Chapisho linaonekana kama channel hii' },
  { id: 'hidden', label: 'Siri', desc: 'Bila jina — “Mwanachama wa kibinafsi”' },
]

/* C2: publicConfig.formats ni OBJECT ya uwezo ({text:true, images:true, …}).
   Composer hutumia AINA za COMPOSE_KINDS — tunatafsiri hapa MARA MOJA. */
const FORMAT_TO_COMPOSE = {
  text: ['text'],
  images: ['photo'],
  videos: ['video', 'reel'],
  articles: ['text'],
  links: ['text'],
  documents: ['text'],
  polls: ['poll'],
}
export function normalizeFormats(formats) {
  if (!formats) return null
  const ids = Array.isArray(formats)
    ? formats
    : typeof formats === 'object'
      ? Object.keys(formats).filter((k) => formats[k] === true)
      : []
  if (!ids.length) return null
  const kinds = new Set(['text'])
  for (const id of ids) {
    const mapped = FORMAT_TO_COMPOSE[id] || (['text', 'photo', 'image', 'video', 'reel', 'poll', 'audio'].includes(id) ? [id] : [])
    for (const k of mapped) kinds.add(k)
  }
  return [...kinds]
}

const QUICK_ACTION_DEFS = [
  { id: 'createPost', label: 'Tengeneza Chapisho', perm: 'publish:posts', section: 'posts' },
  { id: 'announce', label: 'Tangazo Jipya', perm: 'publish:announcements', section: 'announcements' },
  { id: 'members', label: 'Simamia Wanachama', perm: 'manage:members', section: 'members' },
  { id: 'requests', label: 'Kagua Maombi', perm: 'manage:requests', section: 'requests' },
  { id: 'resources', label: 'Simamia Rasilimali', perm: 'manage:resources', section: 'resources' },
  { id: 'moderation', label: 'Moderation', perm: 'view:moderation', section: 'moderation' },
  { id: 'analytics', label: 'Takwimu', perm: 'view:analytics', section: 'analytics' },
  { id: 'settings', label: 'Mipangilio ya Channel', perm: 'manage:settings', section: 'settings' },
]

export const spacesService = {
  TABS,
  FILTERS,
  SPACE_TABS,
  CHANNEL_TABS,

  /* ── Ukurasa wa Spaces: orodha + sehemu ──────────────────── */

  async getPage({ tab = 'places', filter = 'all', query = '' } = {}) {
    const list = await spacesRepository.listSpaces()
    const q = String(query).trim().toLowerCase()
    const hit = (i) =>
      !q ||
      [i.name, i.handle, i.purpose, i.bio, i.category].filter(Boolean).join(' ').toLowerCase().includes(q)

    const base = tab === 'channels' ? list.channels : list.places
    let results = base.filter(hit)

    if (filter === 'mine') results = results.filter((i) => i.joined || i.owned)
    if (filter === 'nearby') {
      /* Eneo ni UMUHIMU pekee: Tanzania kwanza, kisha mengine — si ruhusa (§5) */
      results = [...results].sort(
        (a, b) =>
          Number(b.place?.nchi === 'Tanzania') - Number(a.place?.nchi === 'Tanzania') ||
          (a.place?.mji === 'Dar es Salaam' ? -1 : 0) - (b.place?.mji === 'Dar es Salaam' ? -1 : 0) ||
          String(a.name).localeCompare(String(b.name)),
      )
    }
    if (filter === 'new') {
      results = [...results].sort(
        (a, b) => Number(b.founded || 0) - Number(a.founded || 0) || String(a.name).localeCompare(String(b.name)),
      )
    }

    const mine = list.mine.map(card)
    const cards = results.map(card)

    /* Sehemu: Nafasi zangu (juu) → Zinazopendekezwa (zilizosalia) */
    const sections = []
    if (filter === 'all' && mine.length) {
      sections.push({
        id: 'mine',
        title: 'Nafasi Zangu',
        hint: 'Jumuiya · Channels ulizojiunga au kumiliki',
        layout: 'rail',
        items: mine,
      })
    }
    const mineIds = new Set(mine.map((m) => m.id))
    const rest = filter === 'all' ? cards.filter((c) => !mineIds.has(c.id)) : cards
    sections.push({
      id: 'results',
      title: filter === 'all' ? 'Zinazopendekezwa' : FILTERS.find((f) => f.id === filter)?.label || 'Matokeo',
      hint:
        tab === 'channels'
          ? 'Vyanzo unavyoweza kufuatilia'
          : 'Mahali pa kukutana, kushiriki na kushirikiana',
      layout: 'grid',
      items: rest,
    })

    return {
      tab,
      filter,
      query,
      tabs: TABS,
      filters: FILTERS,
      counts: { ...list.counts, mine: mine.length, shown: cards.length },
      allCount: base.length,
      mine,
      sections,
      /* Hali tupu inasema ukweli (§47) */
      empty:
        cards.length === 0
          ? filter === 'mine'
            ? {
                title: 'Bado hujaunga na nafasi yoyote',
                text: 'Hakuna bado',
              }
            : {
                title: 'Hakuna nafasi inayolingana',
                text: 'Jaribu kichujio kingine — au unda nafasi yako mwenyewe.',
              }
          : null,
      /* Kanuni ya faragha inaonekana wazi kwenye skrini (§15) */
      note: 'Nafasi za faragha hazionyeshwi kwenye orodha hii. Hali ya ufikivu inaonekana kwenye kila kadi; eneo ni umuhimu, si ruhusa.',
    }
  },

  /* ── Space moja (Hub · Jumuiya) ──────────────────────────── */

  async getSpace(type, id) {
    const item = await spacesRepository.getSpace(type, id)
    if (!item) return null
    const [events, resources, stats] = await Promise.all([
      spacesRepository.getEvents(id),
      spacesRepository.getResources(id),
      spacesRepository.getStats(id),
    ])
    const resourceSources = [...(resources.items || []), ...contentMediaResources(item.activity)]
    const uniqueResources = [...new Map(resourceSources.map((resource) => [resource.id, resource])).values()]
    const resourceItems = await addDeviceDownloadState(uniqueResources)

    const c = card(item)
    const relation = item.owned
      ? 'Umiliki wako'
      : item.joined
        ? 'Umejiunga'
        : item.requested
          ? 'Ombi limetumwa'
          : item.visibility === 'hidden'
            ? 'Mwaliko pekee'
            : 'Hujajiunga'

    return {
      ...c,
      tabs: SPACE_TABS,
      name: item.name,
      handle: item.handle,
      purpose: item.purpose,
      founded: item.founded,
      rules: item.rules || [],
      team: item.people.team,
      lead: item.people.lead,
      members: item.people.members,
      peopleCount: item.people.team.length + item.people.members.length,
      relatedGroups: item.relatedGroups,
      relatedChannels: item.relatedChannels,
      activity: item.activity,
      activityCount: item.activity.length,
      events,
      eventCount: events.length,
      resources: resourceItems,
      resourcesAvailable: resources.available || resourceItems.length > 0,
      resourcesState: resourceItems.length ? 'available' : (resources.state || (resources.available ? 'available' : 'empty')),
      stats,
      canManage: item.canManage,
      membership: { joined: item.joined, requested: item.requested, owned: item.owned, relation },
      overview: {
        lead: item.people.lead,
        activeToday: item.online ? 1 : 0,
        rulesPreview: (item.rules || []).slice(0, 2),
        nextEvent: events[0] || null,
        featuredResource: resourceItems[0] || null,
        latest: item.activity.slice(0, 2),
      },
    }
  },

  /* ── Channel (tawi la kuchapisha) ────────────────────────── */

  async getChannel(id) {
    const item = await spacesRepository.getSpace('channel', id)
    /* Channel haipo (mf. app imezinduliwa kabla ya kurudishwa, au
       imeondolewa): hali ya KWELI kwa UI — si "Inapakia…" ya milele. */
    if (!item) return { missing: true }
    const [stats, events, resources, access] = await Promise.all([
      spacesRepository.getStats(id),
      spacesRepository.getEvents(id),
      spacesRepository.getResources(id),
      spacesRepository.getAccess(id),
    ])
    const resourceSources = [...(resources.items || []), ...contentMediaResources(item.activity)]
    const uniqueResources = [...new Map(resourceSources.map((resource) => [resource.id, resource])).values()]
    const resourceItems = await addDeviceDownloadState(uniqueResources)
    const activity = item.activity
    const media = activity.filter((i) => ['image', 'video', 'reel', 'audio'].includes(i.kind))
    const featured = activity.filter((i) => i.kind === 'announcement' || i.label)
    const c = card(item)

    return {
      ...c,
      /* Private channel → member discovery nav; public → tabs zilizopo */
      tabs: item.privateChannel ? MEMBER_NAV : CHANNEL_TABS,
      privateChannel: !!item.privateChannel,
      publicConfig: item.publicConfig || null,
      privateConfig: item.privateConfig || null,
      isPrivateChannel: !!item.isPrivateChannel,
      engagement: item.engagement,
      people: item.people,
      purpose: item.purpose,
      founded: item.founded,
      rules: item.rules || [],
      team: item.people.team,
      stats,
      canManage: item.canManage,
      /* Entry ya workspace: Owner/Admin pekee — PUBLIC na PRIVATE
         zinatumia workspace MOJA (C1: hakuna shell ya pili). */
      manageEntry: access.state === 'ok',
      membership: {
        joined: item.joined,
        owned: item.owned,
        relation: item.owned ? 'Channel yako' : item.joined ? 'Unafuatilia' : 'Hujafuatilia',
      },
      sections: {
        featured: featured.length ? featured : activity.slice(0, 1),
        latest: activity,
        media,
        about: {
          purpose: item.purpose,
          rules: item.rules || [],
          founded: item.founded,
          category: item.category,
          place: item.place,
          visibilityLabel: c.visibilityLabel,
          team: item.people.team,
          relatedChannels: item.relatedChannels,
          resources: resourceItems,
          resourcesState: resourceItems.length ? 'available' : (resources.state || (resources.available ? 'available' : 'empty')),
          events,
        },
      },
      /* Uundaji wa channel ni wenye mipaka: logo · jalada · maelezo ·
         kategoria · kipengele — HAKUNA fonts/themes/wallpaper (§35) */
      appearance: {
        allowed: ['Nembo (logo)', 'Jalada (cover)', 'Maelezo', 'Kategoria', 'Kipengele'],
        note: 'Muonekano wa Channel unatumia rangi za PASIHAI pekee — hakuna fonts za nje, themes au wallpaper.',
      },
    }
  },

  /* ── Vitendo: kujiunga · kutoka · ombi · matukio · rasilimali ── */

  async join(type, id) {
    const res = await spacesRepository.join(type, id)
    return res
  },

  async requestJoin(type, id) {
    return spacesRepository.requestJoin(type, id)
  },

  async leave(type, id) {
    return spacesRepository.leave(type, id)
  },

  async attendEvent(eventId, on = true) {
    const res = await spacesRepository.attendEvent(eventId, on)
    return { ...res, note: res.attending ? 'Umeweka nia ya kuhudhuria' : 'Umeondoa nia ya kuhudhuria' }
  },

  /** Device-local download; no server-side bookmark or save record is created. */
  async saveResource(resource) {
    return spacesRepository.saveResource(resource)
  },

  async removeOfflineResource(id) {
    return spacesRepository.removeOfflineResource(id)
  },

  async getOfflineResource(id) {
    return offlineResourceRepository.getDownloaded(id)
  },

  async listOfflineResources() {
    return offlineResourceRepository.listDownloaded()
  },

  async getOfflineStorageAvailability() {
    return offlineResourceRepository.getAvailability()
  },

  /* ── Uundaji (hatua 3) ───────────────────────────────────── */

  async getCreateModel() {
    const [types, visibility] = await Promise.all([
      Promise.resolve([
        { id: 'community', label: 'Jumuiya' },
        { id: 'channel', label: 'Channel' },
      ]),
      spacesRepository.getVisibilityModel(),
    ])
    return {
      steps: [
        { id: 'type', label: 'Aina', hint: 'Jumuiya · Channel' },
        { id: 'name', label: 'Jina', hint: 'Jina la nafasi' },
        { id: 'about', label: 'Maelezo', hint: 'Kusudi — nani anakaribishwa' },
        { id: 'category', label: 'Kategoria', hint: 'Mada kuu ya nafasi' },
        { id: 'place', label: 'Eneo', hint: 'Relevance pekee — si ruhusa' },
        { id: 'access', label: 'Ufikivu', hint: 'Wazi · Iliyoorodheshwa · Fichwa' },
        { id: 'people', label: 'Wanachama', hint: 'Ongeza baada ya kuunda' },
        { id: 'options', label: 'Chaguzi', hint: 'Uchapishaji A/B/C · Media ya umma' },
        { id: 'look', label: 'Muonekano', hint: 'Rangi za PASIHAI pekee → Unda' },
      ],
      types,
      visibility,
      categories: [
        'Teknolojia',
        'Kilimo',
        'Afya',
        'Elimu',
        'Biashara',
        'Sanaa',
        'Michezo',
        'Habari',
        'Jumla',
      ],
      covers: [
        { id: 'green', label: 'Kijani (msingi)' },
        { id: 'blue', label: 'Bluu (taarifa)' },
        { id: 'teal', label: 'Teal (utulivu)' },
        { id: 'gold', label: 'Dhahabu (tahadhari — nadra)' },
      ],
      /* Kanuni inaonekana kwenye UI: kitu kimoja, mahali popote (§40) */
      note: 'Unachounda hapa ni kitu kilekile unachoona kwenye Spaces na Gundua — hakuna mfumo wa pili.',
    }
  },

  /* ── Private Channel · Page1: picha za channel ──────────────
     Upload kupitia UTIL ILIYOPO (uploadMediaToCloudinary) — hakuna
     njia mpya ya upload. Aina/kikomo vinalingana na kanuni za app
     (GROUP_IMAGE_TYPES · GROUP_DP_MAX_BYTES). Kama Cloudinary
     haijaandaliwa, util hurushwa ValidationError ya wazi (UI
     inaonyesha hitilafu + "Try again"; fomu haipotezi data). */
  async uploadChannelImage(file) {
    if (!file || typeof file.size !== 'number' || file.size <= 0) {
      throw new ValidationError('Faili la picha ni tupu au si sahihi.')
    }
    if (!GROUP_IMAGE_TYPES.includes(file.type)) {
      throw new ValidationError('Aina ya picha haitumiki (JPEG · PNG · WebP · GIF).')
    }
    if (file.size > GROUP_DP_MAX_BYTES) {
      throw new ValidationError(
        `Picha ni kubwa mno — kikomo ni ${Math.round(GROUP_DP_MAX_BYTES / 1048576)}MB.`,
      )
    }
    const asset = await uploadMediaToCloudinary(file, {
      mediaType: 'image',
      maxBytes: GROUP_DP_MAX_BYTES,
      purpose: 'channel',
    })
    return { url: asset.url, publicId: asset.publicId }
  },

  async getPrivateConfig(id) {
    return spacesRepository.getPrivateConfig(id)
  },
  async updatePrivateConfig(id, patch) {
    return spacesRepository.updatePrivateConfig(id, patch)
  },
  async createPrivateInvite(id, opts) {
    return spacesRepository.createPrivateInvite(id, opts)
  },
  async revokePrivateInvite(id, inviteId) {
    return spacesRepository.revokePrivateInvite(id, inviteId)
  },
  async acceptPrivateInvite(id, token, userId) {
    return spacesRepository.acceptPrivateInvite(id, token, userId)
  },
  async requestPrivateJoin(id, userId, opts = {}) {
    return spacesRepository.requestPrivateJoin(id, userId, opts)
  },
  async approvePrivateRequest(id, userId, approve = true) {
    return spacesRepository.approvePrivateRequest(id, userId, approve)
  },
  async removePrivateMember(id, targetId, userId) {
    return spacesRepository.removePrivateMember(id, targetId, userId)
  },
  async changePrivateRole(id, targetId, role, userId) {
    return spacesRepository.changePrivateRole(id, targetId, role, userId)
  },
  async readPrivateChannel(id, userId) {
    return spacesRepository.readPrivateChannel(id, userId)
  },

  async createSpace(draft) {
    const space = await spacesRepository.createSpace(draft)
    return {
      ...space,
      note:
        space.type === 'channel'
          ? `Channel “${space.name}” imeundwa — unaweza kuchapisha mara moja.`
          : `${space.type === 'community' ? 'Jumuiya' : 'Hub'} “${space.name}” imeundwa — unaweza kuchapisha na kualika wanachama.`,
    }
  },

  /* Orodha nyingi (parent/community options n.k.) — delegating kwa repository */
  async listSpaces(opts = {}) {
    return spacesRepository.listSpaces(opts)
  },

  /* ── Nafasi Zangu + ufikivu ──────────────────────────────── */

  async getMySpaces() {
    const list = await spacesRepository.listSpaces({ includeHidden: true })
    const mine = list.mine
    return {
      items: mine.map(card),
      communities: mine.filter((i) => i.type === 'community').map(card),
      channels: mine.filter((i) => i.type === 'channel').map(card),
      owned: mine.filter((i) => i.owned).map(card),
      requested: (await spacesRepository.listMyRequests()),
      counts: {
        total: mine.length,
        owned: mine.filter((i) => i.owned).length,
        joined: mine.filter((i) => i.joined && !i.owned).length,
      },
      /* Uamuzi wa mfumo: uanachama ni ule ule kwenye Spaces na Gundua */
      note: 'Nafasi zako ni object moja: ku-jiunge Gundua au Spaces kunabadilisha kitu kimoja.',
    }
  },

  /* ── Workspace ya Private Channel: Overview dashboard ───────
     State: missing | denied | ok — hakuna data ya kubuni. */

  async getWorkspace(id, userId = null) {
    const access = await spacesRepository.getAccess(id, userId)
    if (access.state !== 'ok') return { state: access.state }
    const perms = permsFor(access.role, access.teamEntry)
    const nav = WORKSPACE_NAV.filter((n) => perms.includes(n.perm))
    if (!nav.length) return { state: 'denied' }

    const [channel, stats, rawActivity, people] = await Promise.all([
      this.getChannel(id),
      spacesRepository.getStats(id),
      spacesRepository.getActivity(id),
      spacesRepository.getPeople(id),
    ])
    if (channel?.missing) return { state: 'missing' }
    /* Shughuli/maudhui ya Overview = YALIYOTAPISHWA pekee (rasimu na
       yaliyopangwa hayajatoka — si shughuli halisi bado) */
    const activity = rawActivity.filter((i) => (i.status || 'published') === 'published')

    /* Waigizaji wa activity — kutoka timu/wanachama halisi wa channel */
    const actorNames = new Map()
    for (const m of [...people.team, ...people.members]) actorNames.set(m.id, m.name)
    const resolveActor = (uid) => actorNames.get(uid) || (uid === 'me' ? 'Wewe' : uid)

    const mappedActivity = activity.map((i) => ({
      id: i.id,
      actor: resolveActor(i.userId),
      role: i.relationship || '',
      at: ageLabel(i.ageMinutes),
      kind: i.sourceKind || i.kind || 'text',
      desc: `${ACTIVITY_VERB[i.sourceKind || i.kind] || 'Aliposta'}: ${String(i.text || '').slice(0, 90)}`,
    }))

    const num = (v) => (typeof v === 'number' ? v : null)
    const statsCards = [
      perms.includes('view:members') ? { key: 'followers', label: 'Wafuatiliaji', value: num(stats?.followers) } : null,
      perms.includes('view:members') ? { key: 'members', label: 'Wanachama', value: num(stats?.members) } : null,
      perms.includes('view:posts') ? { key: 'posts', label: 'Machapisho Yaliyochapishwa', value: num(stats?.posts) } : null,
      perms.includes('view:posts') ? { key: 'reactions', label: 'Hisia', value: num(stats?.reactions) } : null,
      perms.includes('view:posts') ? { key: 'comments', label: 'Maoni', value: num(stats?.comments) } : null,
      perms.includes('view:posts') ? { key: 'shares', label: 'Majirikisho', value: num(stats?.shares) } : null,
      /* Views HAKUNA event system bado — hali tupu, SI sifuri (C1/C4) */
      perms.includes('view:analytics') ? { key: 'views', label: 'Matazamaji', value: null, note: 'Hakuna ukadiriaji wa matazamaji bado — hakuna event system' } : null,
      perms.includes('view:requests') ? { key: 'requests', label: 'Maombi Yanayosubiri', value: null, note: 'Hakuna rekodi za maombi katika kikao hiki' } : null,
      perms.includes('view:moderation') ? { key: 'reports', label: 'Ripoti Zisizotatuliwa', value: null, note: 'Hakuna ripoti zilizorekodiwa' } : null,
    ].filter(Boolean)

    const quickActions = QUICK_ACTION_DEFS.filter((a) => perms.includes(a.perm)).map((a) => ({ ...a }))
    /* C1: vitendo vya channel halisi (si navigate tu) */
    if (perms.includes('view:overview')) {
      quickActions.push({ id: 'viewPublic', label: 'Ona Channel Umma', perm: 'view:overview', kind: 'channel' })
      quickActions.push({ id: 'share', label: 'Shiriki Kiungo', perm: 'view:overview', kind: 'share' })
    }
    if (perms.includes('publish:posts')) {
      quickActions.push({ id: 'schedule', label: 'Panga Uchapishaji', perm: 'publish:posts', kind: 'compose', intent: 'schedule' })
    }

    const recent = mappedActivity.slice(0, 3).map((i) => {
      const srcPost = activity.find((x) => x.id === i.id) || {}
      return {
        id: i.id,
        title: String(srcPost.text || '').slice(0, 120),
        typeLabel: POST_TYPE_LABEL[srcPost.sourceKind || srcPost.kind] || 'Chapisho',
        author: i.actor,
        authorRole: i.role,
        at: i.at,
        reactions: srcPost.stats?.reactions ?? srcPost.reactions ?? null,
        comments: srcPost.stats?.comments ?? srcPost.comments ?? null,
      }
    })

    /* Kazi ZINAZOSUBIRI kutoka rekodi HALISI pekee (C1): */
    const tasks = []
    const pendingInvites = (channel.publicConfig?.pendingInvites || []).filter(
      (i) => (i.status || 'pending') === 'pending',
    )
    if (perms.includes('manage:team') && pendingInvites.length) {
      const names = pendingInvites.slice(0, 3).map((i) => i.name || i.handle || 'Mwaliko usiojulikana').join(', ')
      tasks.push({
        id: 'invites',
        label: `Maombi ya uongozi yanayosubiri: ${pendingInvites.length}`,
        note: `${names}${pendingInvites.length > 3 ? ' …' : ''}`,
        section: 'adminTeam',
      })
    }
    const pendingReview = rawActivity.filter((i) => (i.status || 'published') === 'pending').length
    if (perms.includes('manage:posts') && pendingReview) {
      tasks.push({
        id: 'review',
        label: `Machapisho ${pendingReview} yanayosubiri kaguzi`,
        note: 'Yanahitaji kukaguliwa kabla ya kuonekana kwenye channel.',
        section: 'posts',
      })
    }

    return {
      state: 'ok',
      access: {
        role: access.role,
        perms,
        nav,
        canPublish: perms.includes('publish:posts'),
        isPrivateLike: access.isPrivateLike,
      },
      summary: {
        id,
        name: channel.name,
        handle: channel.handle,
        img: channel.img || null,
        tone: channel.cover || channel.tone || 'green',
        purpose: channel.purpose || channel.bio || '',
        visibilityLabel: channel.visibilityLabel,
        members: stats?.members ?? null,
        posts: stats?.posts ?? null,
        status: `${channel.visibilityLabel || ''} · ${channel.membership?.relation || ''}`.trim(),
        myRole: access.role,
        isPrivate: access.isPrivateLike,
        isPublic: !access.isPrivateLike,
        /* Hali ya uchapishaji kutoka rekodi — SI hardcode */
        publicationStatus: access.isPrivateLike
          ? 'Kibinafsi'
          : `Imechapishwa · ${channel.visibilityLabel || 'Public'}`,
        formats: normalizeFormats(channel.publicConfig?.formats),
      },
      statsCards,
      quickActions,
      activity: mappedActivity.slice(0, 6),
      tasks,
      recent,
      team: people.team,
      memberCount: people.team.length + people.members.length,
      engagement: channel.engagement,
      note: stats?.note || '',
    }
  },

  /* Mabadiliko ya ruhusa za Admin (Owner pekee) — Test D */
  async setWorkspacePermissions(id, userId, perms) {
    const res = await spacesRepository.setTeamPermissions(id, userId, perms)
    if (!res.changed) return res
    const target = await this.getWorkspace(id, userId)
    return {
      ...res,
      nav: target.state === 'ok' ? target.access.nav.map((n) => n.id) : [],
      state: target.state,
    }
  },

  /* ── Hatua 2: Orodha ya Machapisho (Posts & Publishing) ──────
     Vichujio/hali/utafutaji/mupangaji HUFAANYWA hapa (ruhusa pia);
     UI hupokea tu orodha iliyokaguliwa. Ruhusa: view:posts. */
  async getWorkspacePosts(id, userId = null, opts = {}) {
    const { type = 'all', status = 'all', sort = 'newest', q = '' } = opts
    const acc = await this._postingAccess(id, userId)
    const access =
      acc.space && acc.space.type === 'community'
        ? { state: acc.state, role: acc.role, teamEntry: acc.teamEntry }
        : await spacesRepository.getAccess(id, userId)
    const empty = (state) => ({
      state, items: [], types: [], statuses: [], sorts: POST_SORTS,
      total: 0, shown: 0, canCreate: false, filtered: false,
    })
    if (access.state !== 'ok') return empty(access.state === 'missing' ? 'missing' : 'denied')
    const perms = permsFor(access.role, access.teamEntry)
    if (!perms.includes('view:posts')) return empty('denied')
    const canPublish = perms.includes('publish:posts') || perms.includes('publish:announcements')
    const canManage = perms.includes('manage:posts')

    const [rows, people, chanRow] = await Promise.all([
      spacesRepository.getActivity(id),
      spacesRepository.getPeople(id),
      spacesRepository.getSpace('channel', id),
    ])
    const chanName = chanRow?.name || ''
    const names = new Map()
    for (const m of [...people.team, ...people.members]) names.set(m.id, m.name)
    const nameOf = (uid) => names.get(uid) || (uid === 'me' ? 'Wewe' : uid)

    /* Mwonekano: rasimu = mhusika/manage tu; zilizopangwa = publisher/Owner */
    const visible = rows.filter((p) => {
      const st = p.status || 'published'
      if (st === 'draft') return canManage || p.userId === userId
      if (st === 'scheduled') return canPublish || access.role === 'Owner'
      if (st === 'pending') return canManage || p.userId === userId
      if (st === 'rejected') return canManage || p.userId === userId
      return true
    })

    const needle = String(q || '').trim().toLowerCase()
    const kindOf = (p) => p.sourceKind || p.kind || 'text'
    const stOf = (p) => p.status || 'published'
    let items = visible.filter((p) => {
      if (type !== 'all' && kindOf(p) !== type) return false
      if (status !== 'all' && stOf(p) !== status) return false
      if (needle) {
        const hay = `${p.text || ''} ${nameOf(p.userId)} ${p.label || ''}`.toLowerCase()
        if (!hay.includes(needle)) return false
      }
      return true
    })
    items = items.sort((a, b) => {
      if (sort === 'oldest') return (b.ageMinutes || 0) - (a.ageMinutes || 0)
      if (sort === 'top') return ((b.stats?.reactions ?? b.reactions ?? 0) - (a.stats?.reactions ?? a.reactions ?? 0)) || ((a.ageMinutes || 0) - (b.ageMinutes || 0))
      return (a.ageMinutes || 0) - (b.ageMinutes || 0)
    })

    /* C2: kichujio cha tarehe — createdAt INATOKANA na ageMinutes HALISI
       (hakuna tarehe iliyokaa kwenye rekodi; hakuna kubuni). */
    if (opts.from || opts.to) {
      const nowMs = Date.now()
      const createdMs = (p) => nowMs - (p.ageMinutes || 0) * 60000
      const fromMs = opts.from ? Date.parse(opts.from) : null
      const toMs = opts.to ? Date.parse(opts.to) + 86399999 : null
      if (fromMs != null && !Number.isNaN(fromMs)) items = items.filter((p) => createdMs(p) >= fromMs)
      if (toMs != null && !Number.isNaN(toMs)) items = items.filter((p) => createdMs(p) <= toMs)
    }

    /* C2: ukurasa-mlango wa upande wa SERVER (data ndogo ya mock: tunakata hapa) */
    const totalFiltered = items.length
    /* pageSize = 0 hakuna ukurasa (mandhari ya zamani); >0 = ukurasa */
    const rawSize = Number(opts.pageSize) || 0
    const pageSize = rawSize > 0 ? rawSize : 0
    let currentPage = Math.max(1, Number(opts.page) || 1)
    let totalPages = 1
    if (pageSize) {
      totalPages = Math.max(1, Math.ceil(totalFiltered / pageSize))
      if (currentPage > totalPages) currentPage = totalPages
      items = items.slice((currentPage - 1) * pageSize, currentPage * pageSize)
    }

    const presentTypes = [...new Set(visible.map(kindOf))]
    const presentStatuses = [...new Set(visible.map(stOf))]
    /* C2: view zilizothibiti (All/Published/Drafts/Scheduled/Archived) —
       kila moja ni view YA REKODI ZILE ZILE; hesabu = 0 ni kweli. */
    const CORE_STATUSES = ['published', 'draft', 'scheduled', 'archived']
    const statusIds = [...new Set([...presentStatuses, ...CORE_STATUSES])]
    const types = [
      { id: 'all', label: 'Zote', count: visible.length },
      ...presentTypes.map((k) => ({ id: k, label: POST_TYPE_LABEL[k] || 'Chapisho', count: visible.filter((p) => kindOf(p) === k).length })),
    ]
    const statuses = [
      { id: 'all', label: 'Zote', count: visible.length },
      ...statusIds.map((k) => ({ id: k, label: POST_STATUS_LABEL[k] || k, count: visible.filter((p) => stOf(p) === k).length })),
    ]

    return {
      state: 'ok',
      role: access.role,
      items: items.map((p) => {
        const st = stOf(p)
        return {
          id: p.id,
          type: kindOf(p),
          typeLabel: POST_TYPE_LABEL[kindOf(p)] || 'Chapisho',
          status: st,
          statusLabel: POST_STATUS_LABEL[st] || st,
          canReview: canManage && st === 'pending',
          scheduledFor: p.scheduledFor || '',
          text: String(p.text || ''),
          author: p.identityMode === 'channel'
            ? chanName
            : p.identityMode === 'hidden'
              ? 'Mwanachama wa kibinafsi'
              : nameOf(p.userId),
          authorRole: p.identityMode ? '' : p.relationship || '',
          at: ageLabel(p.ageMinutes),
          reactions: p.stats?.reactions ?? p.reactions ?? 0,
          comments: p.stats?.comments ?? p.comments ?? 0,
          mine: p.userId === userId,
          canEdit: canPublish || p.userId === userId,
          canDelete: canManage,
        }
      }),
      types,
      statuses,
      sorts: POST_SORTS,
      total: visible.length,
      matched: totalFiltered,
      shown: items.length,
      page: currentPage,
      pages: totalPages,
      pageSize: pageSize || null,
      filtered: !!needle || !!(opts.from || opts.to),
      canCreate: canPublish,
      filtered: type !== 'all' || status !== 'all' || !!needle,
    }
  },

  /* Futa chapisho — manage:posts pekee (Owner/Admin chaguozima) */
  async deleteWorkspacePost(id, postId, userId = null) {
    try {
      const gate = await spacesRepository.managePrivatePost(id, postId, 'delete', userId || undefined)
      if (!gate?.skipped) return spacesRepository.deleteSpacePost(id, postId)
    } catch (err) {
      if (err?.code) return { deleted: false, reason: err.code }
    }
    const access = await spacesRepository.getAccess(id, userId)
    if (access.state !== 'ok') return { deleted: false, reason: access.state }
    const perms = permsFor(access.role, access.teamEntry)
    if (!perms.includes('manage:posts')) return { deleted: false, reason: 'no-permission' }
    return spacesRepository.deleteSpacePost(id, postId)
  },

  /* Hatua 4: engagement ON-OFF (Owner — manage:settings) */
  async setChannelEngagement(id, patch, userId = null) {
    const res = await spacesRepository.setEngagement(id, patch, userId)
    if (res.changed) {
      const ch = await this.getChannel(id)
      return { ...res, engagement: ch.engagement }
    }
    return res
  },

  /* Listing ya MEMBER (channel): machapisho YALIYOTAPISHWA pekee —
     huna hitaji la timu; haki = yeyote anayefungua channel. Vichujio
     hutumia POST_TYPE_LABEL/POST_SORTS ZILE ZILE (template moja). */
  async getChannelListing(id, opts = {}) {
    const { type = 'all', sort = 'newest', q = '' } = opts
    const item = await spacesRepository.getSpace('channel', id)
    if (!item) return { state: 'missing', items: [], types: [], sorts: POST_SORTS, total: 0 }
    const rows = (await spacesRepository.getActivity(id)).filter(
      (i) => (i.status || 'published') === 'published',
    )
    const people = await spacesRepository.getPeople(id)
    const names = new Map()
    for (const m of [...people.team, ...people.members]) names.set(m.id, m.name)
    const nameOf = (uid) => names.get(uid) || (uid === 'me' ? 'Wewe' : uid)
    const kindOf = (p) => p.sourceKind || p.kind || 'text'
    const needle = String(q || '').trim().toLowerCase()
    let items = rows.filter((p) => {
      if (type !== 'all' && kindOf(p) !== type) return false
      if (needle) {
        const hay = `${p.text || ''} ${nameOf(p.userId)} ${p.label || ''}`.toLowerCase()
        if (!hay.includes(needle)) return false
      }
      return true
    })
    items = items.sort((a, b) => {
      if (sort === 'oldest') return (b.ageMinutes || 0) - (a.ageMinutes || 0)
      if (sort === 'top') return ((b.stats?.reactions ?? b.reactions ?? 0) - (a.stats?.reactions ?? a.reactions ?? 0)) || ((a.ageMinutes || 0) - (b.ageMinutes || 0))
      return (a.ageMinutes || 0) - (b.ageMinutes || 0)
    })
    const presentTypes = [...new Set(rows.map(kindOf))]
    return {
      state: 'ok',
      engagement: item.engagement,
      items: items.map((p) => ({
        id: p.id,
        type: kindOf(p),
        typeLabel: POST_TYPE_LABEL[kindOf(p)] || 'Chapisho',
        text: String(p.text || ''),
        author: p.identityMode === 'channel'
          ? item.name
          : p.identityMode === 'hidden'
            ? 'Mwanachama wa kibinafsi'
            : nameOf(p.userId),
        authorRole: p.identityMode ? '' : p.relationship || '',
        at: ageLabel(p.ageMinutes),
        reactions: p.stats?.reactions ?? p.reactions ?? 0,
        comments: p.stats?.comments ?? p.comments ?? 0,
      })),
      types: [
        { id: 'all', label: 'Zote', count: rows.length },
        ...presentTypes.map((k) => ({ id: k, label: POST_TYPE_LABEL[k] || 'Chapisho', count: rows.filter((p) => kindOf(p) === k).length })),
      ],
      sorts: POST_SORTS,
      total: rows.length,
      shown: items.length,
      filtered: type !== 'all' || !!needle,
    }
  },

  /* Mafunzo halisi (warsha/replays Mafunzo/Elimu) */
  async getChannelLearning(spaceId = null) {
    const rows = await spacesRepository.getLearning(spaceId)
    /* Mock hurejesha array; live hurejesha { items }. Bila kuunganisha shape
       .map() ingeanguka kwenye live (rows.map is not a function). */
    const list = Array.isArray(rows) ? rows : Array.isArray(rows?.items) ? rows.items : []
    return list.map((r) => ({
      id: r.id,
      title: r.title,
      host: r.host,
      mode: r.mode,
      state: r.state,
      viewers: r.viewers,
      since: r.since,
      category: r.category,
      kind: r.kind,
    }))
  },

  /* Hatua 5: utambulisho wa kuchapisha (chaguo la mtumiaji kwa channel) */
  /* ── Uchapishaji wa wanachama (Jumuiya — Hati A/B/C) ──────── */
  async _spaceAny(spaceId) {
    const raw =
      (await spacesRepository.getSpace('community', spaceId)) ||
      (await spacesRepository.getSpace('channel', spaceId))
    if (!raw) return null
    /* repository.getSpace ni RAW (owned top-level); hapa tunajenga membership
       kama service.getSpace ili haki (mmiliki/wanachama) zipimwe mahali pamoja. */
    return {
      ...raw,
      membership: {
        owned: raw.owned === true,
        joined: raw.joined === true,
        requested: raw.requested === true,
      },
      team: raw.team || [],
    }
  },
  /* Ruhusa za uchapishaji: Channel → getAccess (imepo);
     Jumuiya → timu/umiliki (Owner · Admin · Member · Guest). */
  async _postingAccess(spaceId, userId = null) {
    const space = await this._spaceAny(spaceId)
    if (!space) return { space: null, state: 'missing', role: null, teamEntry: null, canManage: false }
    if (space.type === 'channel') {
      const a = await spacesRepository.getAccess(spaceId, userId)
      return {
        space,
        state: a.state,
        role: a.role,
        teamEntry: a.teamEntry,
        canManage: a.state === 'ok',
      }
    }
    const isMe = !userId || userId === 'me'
    const uid = userId || 'me'
    const entry = (space.team || []).find((t) => t.userId === uid) || null
    const role =
      entry?.role ||
      (isMe && space.membership.owned ? 'Owner' : isMe && space.membership.joined ? 'Member' : 'Guest')
    return {
      space,
      state: 'ok',
      role,
      teamEntry: entry,
      canManage: role === 'Owner' || role === 'Admin',
    }
  },
  async getPublishing(spaceId) {
    const space = await this._spaceAny(spaceId)
    if (!space) return { state: 'missing', mode: 'all', options: PUBLISH_MODES, canEdit: false }
    if (space.type !== 'community') {
      return { state: 'ok', type: space.type, mode: 'all', options: PUBLISH_MODES, canEdit: false, canManage: false }
    }
    const saved = await this.getCommunityConfig(spaceId)
    const whoCanPublish = saved.config?.publishing?.whoCanPublish || 'all'
    const mode = whoCanPublish === 'admins' ? 'admins' : whoCanPublish === 'approval' ? 'approval' : 'all'
    return {
      state: 'ok', type: space.type, mode, options: PUBLISH_MODES,
      canEdit: space.membership?.owned === true, canManage: space.canManage === true,
    }
  },
  async setPublishing(spaceId, mode) {
    const space = await this._spaceAny(spaceId)
    if (!space) return { changed: false, reason: 'missing' }
    if (space.type !== 'community') return { changed: false, reason: 'not-community' }
    if (space.membership?.owned !== true) return { changed: false, reason: 'owner-only' }
    if (!PUBLISH_MODES.some((item) => item.id === mode)) return { changed: false, reason: 'invalid-mode' }
    const saved = await this.setCommunityConfig(spaceId, { publishing: { whoCanPublish: mode } })
    if (!saved?.changed) throw new Error('Server haikuthibitisha kuhifadhi sera ya uchapishaji.')
    const opt = PUBLISH_MODES.find((o) => o.id === mode)
    return { changed: true, mode, label: opt?.label || mode }
  },
  async getPostingRights(spaceId, userId = null) {
    const acc = await this._postingAccess(spaceId, userId)
    if (acc.state === 'missing') return { state: 'missing', mode: 'all', canPublish: false, needsApproval: false, blocked: false, formats: null }
    const modeState = await this.getPublishing(spaceId)
    const mode = modeState.mode
    /* C2: aina zilizoruhusiwa (publicConfig.formats) — hakuna thibitisho ya
       backend hapa; kizuizi kamili cha server = mapendekezo yaliyoainishwa
       kwenye ripoti (backend proposal). */
    let formats = null
    if (acc.space?.type === 'channel') {
      try {
        const chan = await spacesRepository.getSpace('channel', spaceId)
        formats = normalizeFormats(chan?.publicConfig?.formats)
      } catch { formats = null }
    }
    if (acc.space?.privateConfig) {
      const { evaluatePublish } = await import('../config/privateChannelPolicy.js')
      const { actorRole, channelOf, getSessionActor } = await import('../data/privateChannelRuntime.js')
      const registered = channelOf(spaceId)
      const actor = registered ? actorRole(registered, getSessionActor()) : { role: null, member: null, active: false }
      const decision = evaluatePublish({
        config: acc.space.privateConfig,
        role: actor.role,
        kind: 'text',
        member: actor.member,
      })
      const formats = Object.entries(acc.space.privateConfig.contentTypes || {}).filter(([, on]) => on).map(([id]) => id)
      return {
        state: 'ok',
        mode: decision.needsApproval ? 'approval' : 'all',
        canPublish: decision.ok,
        needsApproval: !!decision.needsApproval,
        blocked: !decision.ok,
        canManage: actor.role === 'owner' || actor.role === 'admin',
        role: actor.role,
        formats,
        reason: decision.ok ? null : decision.code,
      }
    }
    if (acc.state === 'denied') {
      return { state: 'ok', mode, canPublish: false, needsApproval: false, blocked: true, canManage: false, role: acc.role, formats }
    }
    /* Dharura: postingPaused inazuia wasimamizi WOTE isipokuwa
       Owner/Admin (Moderator pia anasimamishwa — mtu wa hali ya juu
       pekee anaweza kuchapisha wakati wa dharura). */
    let em = null
    if (acc.space?.type === 'community') {
      try {
        em = (await spacesRepository.getCommunityConfig(spaceId))?.emergency || null
      } catch { em = null }
    }
    const isMod = acc.role === 'Moderator'
    if (em?.postingPaused && !acc.canManage) {
      return {
        state: 'ok', mode, canPublish: false, needsApproval: false, blocked: true,
        canManage: false, role: acc.role, formats, reason: 'emergency',
        emergency: em,
      }
    }
    if (acc.space.type === 'channel' || acc.canManage) {
      return { state: 'ok', mode: 'all', canPublish: true, needsApproval: false, blocked: false, canManage: true, role: acc.role, formats }
    }
    /* Moderator: anachapisha hata kwa Hati B/C (maudhui pekee) */
    if (isMod) {
      return { state: 'ok', mode, canPublish: true, needsApproval: mode === 'approval' ? false : false, blocked: false, canManage: false, role: acc.role, formats }
    }
    if (mode === 'all') return { state: 'ok', mode, canPublish: true, needsApproval: false, blocked: false, canManage: false, role: acc.role, formats }
    if (mode === 'approval') return { state: 'ok', mode, canPublish: true, needsApproval: true, blocked: false, canManage: false, role: acc.role, formats }
    return { state: 'ok', mode, canPublish: false, needsApproval: false, blocked: true, canManage: false, role: acc.role, formats }
  },

  async _privatePostGate(spaceId, postId, action, userId) {
    let cfg = null
    try {
      cfg = await spacesRepository.getPrivateConfig?.(spaceId)
    } catch (err) {
      if (err?.code === 'not_found') return { ok: true, skipped: true }
      return { ok: false, reason: err?.code || 'unavailable' }
    }
    if (!cfg?.config) return { ok: false, reason: 'uncertain' }
    try {
      const gate = await spacesRepository.managePrivatePost(spaceId, postId, action, userId || undefined)
      if (!gate || gate.skipped || gate.ok === false) return { ok: false, reason: gate?.code || 'uncertain' }
      return { ok: true }
    } catch (err) {
      return { ok: false, reason: err?.code || 'unavailable' }
    }
  },
  async reviewSpacePost(spaceId, postId, decision, userId = null) {
    if (!['published', 'rejected'].includes(decision)) return { changed: false, reason: 'invalid-decision' }
    const acc = await this._postingAccess(spaceId, userId)
    if (acc.state === 'missing') return { changed: false, reason: 'missing' }
    /* Owner/Admin Msimamizi + Moderator (maudhui pekee) */
    if (!acc.canManage && acc.role !== 'Moderator') return { changed: false, reason: 'denied' }
    const gate = await this._privatePostGate(spaceId, postId, 'edit', userId)
    if (!gate.ok) return { changed: false, reason: gate.reason }
    const res = await contentRepository.setPostStatus(spaceId, postId, decision)
    if (!res?.changed) return { changed: false, reason: res?.reason || 'not-found' }
    let auditLogged = false
    try {
      const audit = await spacesRepository.logAudit(spaceId, 'ukaguzi', `Chapisho ${postId} → ${decision}`)
      auditLogged = audit?.ok !== false && audit?.logged !== false
    } catch {
      // The status write already succeeded; report the partial success honestly.
      auditLogged = false
    }
    return { changed: true, status: decision, label: POST_STATUS_LABEL[decision], auditLogged }
  },
  /* ── C2: vitendo vya usimamizi wa machapisho (ruhusa + ukaguzi) ── */
  async setWorkspacePostStatus(spaceId, postId, status, userId = null) {
    if (!['draft', 'archived', 'published'].includes(status)) return { changed: false, reason: 'invalid' }
    const access = await spacesRepository.getAccess(spaceId, userId)
    if (access.state !== 'ok') return { changed: false, reason: access.state === 'missing' ? 'missing' : 'denied' }
    const perms = permsFor(access.role, access.teamEntry)
    const allowed = status === 'published' ? perms.includes('publish:posts') : perms.includes('manage:posts')
    if (!allowed) return { changed: false, reason: 'denied' }
    const gate = await this._privatePostGate(spaceId, postId, status === 'published' ? 'edit' : 'delete', userId)
    if (!gate.ok) return { changed: false, reason: gate.reason }
    const res = await contentRepository.setPostStatus(spaceId, postId, status)
    if (!res?.changed) return { changed: false, reason: res?.reason || 'not-found' }
    return { changed: true, status, label: POST_STATUS_LABEL[status] || status }
  },

  /* Ratiba: rekodi tu (scheduledFor) — HAKUNA timer ya kivinjari */
  async scheduleWorkspacePost(spaceId, postId, scheduledFor, userId = null) {
    if (!scheduledFor || !String(scheduledFor).trim()) return { changed: false, reason: 'invalid-time', worker: false }
    try {
      const cfg = await spacesRepository.getPrivateConfig?.(spaceId)
      if (cfg?.config) {
        const res = await contentRepository.setPostSchedule(spaceId, postId, String(scheduledFor))
        return {
          changed: false,
          reason: res?.reason || 'schedule_unsupported',
          worker: false,
          automatic: false,
          note: 'Hakuna worker. Chapisho lililoratibiwa halichapishwi kiotomatiki.',
        }
      }
    } catch (err) {
      if (err?.code && err.code !== 'not_found') return { changed: false, reason: err.code, worker: false, automatic: false }
    }
    const access = await spacesRepository.getAccess(spaceId, userId)
    if (access.state !== 'ok') return { changed: false, reason: access.state === 'missing' ? 'missing' : 'denied' }
    const perms = permsFor(access.role, access.teamEntry)
    if (!perms.includes('publish:posts')) return { changed: false, reason: 'denied' }
    let scheduleNote = null
    try {
      const cfg = await spacesRepository.getPrivateConfig(spaceId)
      const { scheduleSupport } = await import('../config/privateChannelPolicy.js')
      const support = scheduleSupport(cfg.config)
      if (!support.ok) return { changed: false, reason: support.code, worker: false }
      scheduleNote = support.note
    } catch {
      scheduleNote = null
    }
    const res = await contentRepository.setPostSchedule(spaceId, postId, String(scheduledFor))
    if (!res?.changed) return { changed: false, reason: res?.reason || 'not-found' }
    return {
      changed: true,
      status: 'scheduled',
      scheduledFor: res.scheduledFor,
      label: POST_STATUS_LABEL.scheduled,
      worker: false,
      note: scheduleNote || 'Hakuna worker. Chapisho halichapishwi kiotomatiki.',
    }
  },

  async duplicateWorkspacePost(spaceId, postId, userId = null) {
    const access = await spacesRepository.getAccess(spaceId, userId)
    if (access.state !== 'ok') return { changed: false, reason: access.state === 'missing' ? 'missing' : 'denied' }
    const perms = permsFor(access.role, access.teamEntry)
    if (!perms.includes('publish:posts')) return { changed: false, reason: 'denied' }
    const gate = await this._privatePostGate(spaceId, postId, 'edit', userId)
    if (!gate.ok) return { changed: false, reason: gate.reason }
    const res = await contentRepository.duplicatePost(spaceId, postId)
    if (!res?.changed) return { changed: false, reason: res?.reason || 'not-found' }
    return { changed: true, id: res.item.id, status: 'draft', label: POST_STATUS_LABEL.draft }
  },

  async editWorkspacePost(spaceId, postId, patch = {}) {
    return contentRepository.editPost(spaceId, postId, patch)
  },
  async pinWorkspacePost(spaceId, postId, pinned = true) {
    return contentRepository.setPostPin(spaceId, postId, pinned)
  },
  async setWorkspacePostVisibility(spaceId, postId, visibility) {
    return contentRepository.setPostVisibility(spaceId, postId, visibility)
  },
  async attachWorkspaceMedia(spaceId, postId, draft = {}) {
    return contentRepository.attachPostMedia(spaceId, postId, draft)
  },
  async removeWorkspaceMedia(spaceId, postId) {
    return contentRepository.removePostMedia(spaceId, postId)
  },
  async associateWorkspacePost(spaceId, postId, targetSpaceId) {
    return contentRepository.associatePost(spaceId, postId, targetSpaceId)
  },
  async publishScheduledWorkspacePost(spaceId, postId) {
    return contentRepository.publishScheduledPost(spaceId, postId)
  },

  /* ── C3: Vizuizi vya channel (session — si chat) ─────────── */
  async listChannelBlocks(spaceId, userId = null) {
    const access = await spacesRepository.getAccess(spaceId, userId)
    if (access.state !== 'ok') return { state: access.state === 'missing' ? 'missing' : 'denied', items: [], total: 0 }
    if (!permsFor(access.role, access.teamEntry).includes('view:members')) return { state: 'denied', items: [], total: 0 }
    const items = spacesRepository.listChannelBlocks(spaceId)
    return { state: 'ok', items, total: items.length }
  },

  async blockChannelUser(spaceId, person, userId = null) {
    if (await privateChannelConfigured(spaceId)) return spacesRepository.blockChannelUser(spaceId, person)
    const access = await spacesRepository.getAccess(spaceId, userId)
    if (access.state !== 'ok') return { changed: false, reason: access.state === 'missing' ? 'missing' : 'denied' }
    if (!permsFor(access.role, access.teamEntry).includes('manage:members')) return { changed: false, reason: 'denied' }
    return spacesRepository.blockChannelUser(spaceId, person)
  },

  async unblockChannelUser(spaceId, personId, userId = null) {
    if (await privateChannelConfigured(spaceId)) return spacesRepository.unblockChannelUser(spaceId, personId)
    const access = await spacesRepository.getAccess(spaceId, userId)
    if (access.state !== 'ok') return { changed: false, reason: access.state === 'missing' ? 'missing' : 'denied' }
    if (!permsFor(access.role, access.teamEntry).includes('manage:members')) return { changed: false, reason: 'denied' }
    /* HAKUNA auto-follow: unabaki tu kwenye orodha ya wanachama/hali yake */
    return spacesRepository.unblockChannelUser(spaceId, personId)
  },

  /* ── C3: Audience (wafuatiliaji · ukuaji · uchanganuzi) ──── */
  async getAudience(spaceId, userId = null, opts = {}) {
    const { q = '', sort = 'newest', page = 1, pageSize = 8 } = opts
    const access = await spacesRepository.getAccess(spaceId, userId)
    if (access.state !== 'ok') return { state: access.state === 'missing' ? 'missing' : 'denied' }
    const perms = permsFor(access.role, access.teamEntry)
    if (!perms.includes('view:members')) return { state: 'denied' }

    let followersRaw = []
    let followersNote = ''
    try {
      followersRaw = spacesRepository.listChannelFollowers(spaceId) || []
    } catch {
      followersNote = 'Orodha ya wafuatiliaji haipo kwenye moduli hii bado (backend haijaunganishwa).'
    }

    const [stats, rows, blocked] = await Promise.all([
      spacesRepository.getStats(spaceId),
      contentRepository.listSpacePosts(spaceId),
      spacesRepository.listChannelBlocks(spaceId),
    ])

    /* Utafutaji + upangaji + ukurasa = HAPA (upande wa "server", si browser) */
    const needle = String(q || '').trim().toLowerCase()
    let followers = followersRaw.filter(
      (f) => !needle || `${f.name || ''} ${f.handle || ''}`.toLowerCase().includes(needle),
    )
    if (sort === 'name') followers = followers.slice().sort((a, b) => String(a.name || '').localeCompare(String(b.name || '')))
    else followers = followers.slice().sort((a, b) => (b.at || 0) - (a.at || 0))
    const total = followers.length
    const size = Math.max(1, Number(pageSize) || 8)
    const pages = Math.max(1, Math.ceil(total / size))
    const current = Math.min(Math.max(1, Number(page) || 1), pages)
    const items = followers.slice((current - 1) * size, current * size)

    /* Uchanganuzi wa uhusiano: jumla KWA AINA kutoka rekodi halisi (si unique) */
    const byKindMap = new Map()
    for (const p of rows) {
      const k = p.sourceKind || p.kind || 'text'
      const cur = byKindMap.get(k) || { kind: k, posts: 0, reactions: 0, comments: 0, shares: 0 }
      cur.posts += 1
      cur.reactions += p.stats?.reactions || 0
      cur.comments += p.stats?.comments || 0
      cur.shares += p.stats?.shares || 0
      byKindMap.set(k, cur)
    }
    const insights = [...byKindMap.values()].sort((a, b) => b.reactions + b.comments + b.shares - (a.reactions + a.comments + a.shares))

    return {
      state: 'ok',
      access: { role: access.role, perms },
      stats: {
        followers: typeof stats?.followers === 'number' ? stats.followers : null,
        members: typeof stats?.members === 'number' ? stats.members : null,
        posts: typeof stats?.posts === 'number' ? stats.posts : null,
        reactions: typeof stats?.reactions === 'number' ? stats.reactions : null,
        comments: typeof stats?.comments === 'number' ? stats.comments : null,
        shares: typeof stats?.shares === 'number' ? stats.shares : null,
        views: null,
        viewsNote: 'Hakuna ukadiriaji wa matazamaji bado — hakuna event system kwenye programu hii.',
      },
      followers: {
        items, total, page: current, pages, shown: items.length,
        filtered: !!needle,
        note: followersNote || 'Rekodi ni vitendo vya kufuata vilivyorekodiwa kwenye kikao hiki pekee.',
      },
      blocked: { items: blocked, total: blocked.length },
      insights,
      growth: {
        current: typeof stats?.followers === 'number' ? stats.followers : null,
        newFollowers: null, unfollows: null, net: null, percent: null,
        historyAvailable: false,
        note: 'Hakuna historia ya mwenendo bado (hakuna event/leadger ya follows) — hesabu za sasa pekee zinapatikana.',
        formula: 'Net = Wafuatiliaji Wapya − Waliokoma (hapatikana bila historia)',
      },
      engagement: {
        reactions: typeof stats?.reactions === 'number' ? stats.reactions : null,
        comments: typeof stats?.comments === 'number' ? stats.comments : null,
        shares: typeof stats?.shares === 'number' ? stats.shares : null,
        note: 'Jumla za machapisho yaliyochapishwa — si unique (hakuna dedup ya mtazamaji).',
      },
      exportAvailable: false,
      exportNote: 'Hakuna mfumo salama wa kuhamisha bado — kwa sasa ni utegemezi wa baadaye (dependency imeripotiwa).',
      canManage: perms.includes('manage:members'),
    }
  },

  /* ── C4: Analytics (data halisi; matukio hayapo → hali za kweli) ── */
  async getAnalytics(spaceId, userId = null, opts = {}) {
    const range = String(opts.range || '30')
    const access = await spacesRepository.getAccess(spaceId, userId)
    if (access.state !== 'ok') return { state: access.state === 'missing' ? 'missing' : 'denied' }
    const perms = permsFor(access.role, access.teamEntry)
    if (!perms.includes('view:analytics')) return { state: 'denied' }

    const [stats, rows] = await Promise.all([
      spacesRepository.getStats(spaceId),
      contentRepository.listSpacePosts(spaceId),
    ])
    const nowMs = Date.now()
    const withDates = rows.map((p) => ({ ...p, createdAt: nowMs - (p.ageMinutes || 0) * 60000 }))
    const rangeDays = range === 'all' ? null : Math.max(1, Number(range) || 30)
    const cutoff = rangeDays ? nowMs - rangeDays * 86400000 : 0
    const inRange = withDates.filter((p) => p.createdAt >= cutoff)
    const prevRange = rangeDays ? withDates.filter((p) => p.createdAt >= cutoff - rangeDays * 86400000 && p.createdAt < cutoff) : []
    const agg = (list) => ({
      posts: list.length,
      published: list.filter((p) => (p.status || 'published') === 'published').length,
      reactions: list.reduce((n, p) => n + (p.stats?.reactions || 0), 0),
      comments: list.reduce((n, p) => n + (p.stats?.comments || 0), 0),
      shares: list.reduce((n, p) => n + (p.stats?.shares || 0), 0),
    })
    const current = agg(inRange)
    const previous = agg(prevRange)
    const engagementOf = (a) => a.reactions + a.comments + a.shares
    const byKindMap = new Map()
    for (const p of inRange) {
      const k = p.sourceKind || p.kind || 'text'
      const cur = byKindMap.get(k) || { kind: k, posts: 0, reactions: 0, comments: 0, shares: 0 }
      cur.posts += 1
      cur.reactions += p.stats?.reactions || 0
      cur.comments += p.stats?.comments || 0
      cur.shares += p.stats?.shares || 0
      byKindMap.set(k, cur)
    }
    const byKind = [...byKindMap.values()].sort((a, b) => engagementOf(b) - engagementOf(a))
    const bySourceMap = new Map()
    for (const p of inRange) {
      const src = p.source || 'post'
      bySourceMap.set(src, (bySourceMap.get(src) || 0) + 1)
    }
    const top = inRange
      .map((p) => ({
        id: p.id,
        type: p.sourceKind || p.kind || 'text',
        typeLabel: POST_TYPE_LABEL[p.sourceKind || p.kind] || 'Chapisho',
        text: String(p.text || '').slice(0, 120),
        reactions: p.stats?.reactions || 0,
        comments: p.stats?.comments || 0,
        shares: p.stats?.shares || 0,
        engagement: (p.stats?.reactions || 0) + (p.stats?.comments || 0) + (p.stats?.shares || 0),
        at: ageLabel(p.ageMinutes),
      }))
      .sort((a, b) => b.engagement - a.engagement)
      .slice(0, 5)
    const videoCount = inRange.filter((p) => ['video', 'reel'].includes(p.sourceKind || p.kind)).length

    /* Mwenendo wa siku (ageMinutes halisi → vipimo vya siku) */
    const buckets = new Map()
    for (const p of inRange) {
      const day = Math.floor((nowMs - p.createdAt) / 86400000)
      const b = buckets.get(day) || { day, posts: 0, engagement: 0 }
      b.posts += 1
      b.engagement += (p.stats?.reactions || 0) + (p.stats?.comments || 0) + (p.stats?.shares || 0)
      buckets.set(day, b)
    }
    const daily = [...buckets.values()].sort((a, b) => a.day - b.day)

    return {
      state: 'ok',
      access: { role: access.role, perms },
      range,
      ranges: [
        { id: '7', label: 'Siku 7' },
        { id: '30', label: 'Siku 30' },
        { id: '90', label: 'Siku 90' },
        { id: 'all', label: 'Zote' },
      ],
      totals: {
        followers: typeof stats?.followers === 'number' ? stats.followers : null,
        members: typeof stats?.members === 'number' ? stats.members : null,
        publishedLifetime: typeof stats?.posts === 'number' ? stats.posts : null,
        reactions: typeof stats?.reactions === 'number' ? stats.reactions : null,
        comments: typeof stats?.comments === 'number' ? stats.comments : null,
        shares: typeof stats?.shares === 'number' ? stats.shares : null,
      },
      current,
      previous,
      previousAvailable: !!rangeDays && prevRange.length > 0,
      previousNote: rangeDays
        ? prevRange.length
          ? ''
          : 'Hakuna data ya kipindi kilichotangulia — kulinganisha hakapatikani bila historia.'
        : 'Kipindi kizima — hakuna kipindi kilichotangulia cha kulinganisha.',
      daily,
      top,
      byKind,
      bySource: [...bySourceMap.entries()].map(([source, posts]) => ({ source, posts })),
      video: { posts: videoCount, views: null, watchTime: null, note: 'Video zipo kwenye maudhui; hakuna ukadiriaji wa matazamaji/muda (event system haipo).' },
      unavailable: {
        views: true, reach: true, impressions: true, uniqueViewers: true, trafficSources: true, watchTime: true,
        note: 'Programu hii hajarekodi matukio (views/reach/impressions) bado — dependency imeripotiwa badala ya kubuni data.',
      },
      exportAvailable: false,
      exportNote: 'Hakuna mfumo wa kuhamisha uliopo — kwa sasa ni utegemezi wa baadaye.',
      note: stats?.note || '',
    }
  },

  /* Orodha ya machapisho ya Jumuiya kwa kaguzi (CommunitySettings). */
  async getCommunityPosts(spaceId, userId = null) {
    const acc = await this._postingAccess(spaceId, userId)
    if (acc.state === 'missing') return { state: 'missing', items: [], canReview: false }
    if (acc.state === 'denied') return { state: 'denied', items: [], canReview: false }
    const rows = await spacesRepository.getActivity(spaceId)
    const stOf = (p) => p.status || 'published'
    return {
      state: 'ok',
      role: acc.role,
      canReview: acc.canManage,
      items: rows.map((p) => ({
        id: p.id,
        text: String(p.text || ''),
        author: p.userId === 'me' ? 'Wewe' : p.userId,
        status: stOf(p),
        statusLabel: POST_STATUS_LABEL[stOf(p)] || stOf(p),
        canReview: acc.canManage && stOf(p) === 'pending',
      })),
      pendingCount: rows.filter((p) => stOf(p) === 'pending').length,
    }
  },
  /* ── Media ya umma (idhini ya mmiliki) ────────────────────── */
  async getGlobalMedia(spaceId) {
    const space = await this._spaceAny(spaceId)
    if (!space) return { state: 'missing', on: false, canEdit: false }
    if (space.type !== 'community') return { state: 'ok', type: space.type, visibility: space.visibility, on: false, canEdit: false, request: null }
    const stored = await this.getCommunityConfig(spaceId)
    return {
      state: 'ok', type: space.type, visibility: space.visibility,
      on: stored.config?.globalMedia === true,
      canEdit: space.membership?.owned === true,
      request: null,
    }
  },
  async setGlobalMedia(spaceId, on) {
    const space = await this._spaceAny(spaceId)
    if (!space) return { changed: false, reason: 'missing' }
    if (space.type !== 'community') return { changed: false, reason: 'not-community' }
    if (space.membership?.owned !== true) return { changed: false, reason: 'owner-only' }
    const saved = await this.setCommunityConfig(spaceId, { globalMedia: Boolean(on) })
    if (!saved?.changed) throw new Error('Server haikuthibitisha kuhifadhi ruhusa ya media.')
    return { changed: true, on: Boolean(on) }
  },
  async requestMediaDistribution(spaceId) {
    const space = await this._spaceAny(spaceId)
    if (!space) return { requested: false, reason: 'missing' }
    if (space.visibility === 'public') return { requested: false, reason: 'already-public' }
    // Current migrations 074/075 return a generated ID but persist no request row.
    // Do not turn that placeholder into a success toast.
    throw Object.assign(new Error('Ombi la kusambaza media halijahifadhiwa server-side bado.'), { code: 'LIVE_NOT_IMPLEMENTED' })
  },

  async getIdentity(spaceId) {
    const mode = await spacesRepository.getIdentityMode(spaceId)
    return { mode, options: IDENTITY_MODES }
  },
  async setIdentity(spaceId, mode) {
    const res = await spacesRepository.setIdentityMode(spaceId, mode)
    if (!res.changed) return res
    return { ...res, options: IDENTITY_MODES }
  },

  async getVisibilityModel() {
    return spacesRepository.getVisibilityModel()
  },

  async getStats(id) {
    return spacesRepository.getStats(id)
  },

  /* ══ Community platform (additive) ═══════════════════════ */

  /** Community config (Stages 2–9) + safe defaults. */
  async getCommunityConfig(spaceId) {
    const space = await this._spaceAny(spaceId)
    if (!space) return { state: 'missing', config: null, owned: false }
    const stored = await spacesRepository.getCommunityConfig(spaceId)
    return {
      state: 'ok',
      type: space.type,
      owned: space.membership?.owned === true,
      config: mergeCommunityConfig(DEFAULT_COMMUNITY_CONFIG, stored || {}),
    }
  },

  /** Owner pekee (repository huthibitisha) — patch huingia kama
      overrides; vitu vilivyohifadhiwa (created) vina record yake. */
  async setCommunityConfig(spaceId, patch) {
    const current = await this.getCommunityConfig(spaceId)
    if (current.state === 'missing') return { changed: false, reason: 'missing' }
    const merged = mergeCommunityConfig(current.config, patch || {})
    const res = await spacesRepository.setCommunityConfig(spaceId, merged)
    if (!res?.changed) return res || { changed: false, reason: 'not-confirmed' }
    const confirmed = await this.getCommunityConfig(spaceId)
    if (confirmed.state !== 'ok') throw new Error('Mabadiliko yameandikwa lakini hayakuweza kuthibitishwa kwa kusoma tena.')
    return { changed: true, config: confirmed.config }
  },

  /** Maombi ya kujiunga — Owner/Admin view. */
  async listJoinRequests(spaceId) {
    const space = await this._spaceAny(spaceId)
    if (!space) return { state: 'missing', items: [] }
    const canReview = space.membership?.owned === true || (space.team || []).some((t) => t.userId === 'me' && ['Owner', 'Admin'].includes(t.role))
    const items = await spacesRepository.listJoinRequests(spaceId)
    if (!Array.isArray(items)) throw new Error('Orodha ya maombi haikuthibitishwa na server.')
    return { state: 'ok', canReview, items }
  },

  async reviewJoinRequest(spaceId, userId, decision) {
    const space = await this._spaceAny(spaceId)
    if (!space) return { changed: false, reason: 'missing' }
    const canReview = space.membership?.owned === true || (space.team || []).some((t) => t.userId === 'me' && ['Owner', 'Admin'].includes(t.role))
    if (!canReview) return { changed: false, reason: 'forbidden' }
    const res = await spacesRepository.reviewJoinRequest(spaceId, userId, decision)
    if (res?.changed) {
      const item = await spacesRepository.getSpace('community', spaceId)
      const who = item?.name || 'jumuiya'
      return { ...res, note: decision === 'approved' ? `Ombi limekubaliwa — mwanachama ameongezwa kwenye ${who}` : 'Ombi limekataliwa' }
    }
    return res
  },

  /** Featured groups (presentation only — hakuna mamlaka ya kikundi). */
  async listFeaturedGroups(spaceId) {
    return spacesRepository.listFeaturedGroups(spaceId)
  },

  async setFeaturedGroup(spaceId, groupId, on) {
    return spacesRepository.setFeaturedGroup(spaceId, groupId, on)
  },

  /** Featured posts kwa Home — data halisi kutoka activity. */
  async getFeaturedPosts(spaceId) {
    const space = await this._spaceAny(spaceId)
    if (!space) return { state: 'missing', items: [], owned: false }
    const ids = spacesRepository.listFeaturedPosts(spaceId)
    const activity = await spacesRepository.getActivity(spaceId)
    const items = ids
      .map((pid) => activity.find((a) => a.id === pid))
      .filter(Boolean)
      .map((p) => ({
        id: p.id,
        text: String(p.text || ''),
        author: p.userId === 'me' ? 'Wewe' : p.userId,
        kind: p.kind || p.sourceKind || 'text',
        at: p.at || p.time || '',
        stats: p.stats || { reactions: 0, comments: 0, shares: 0 },
        status: p.status || 'published',
      }))
    return { state: 'ok', items, owned: space.membership?.owned === true }
  },

  async setFeaturedPost(spaceId, postId, on) {
    return spacesRepository.setFeaturedPost(spaceId, postId, on)
  },

  async getCommunityDraft(spaceId) {
    return spacesRepository.getCommunityDraft(spaceId)
  },
  async saveCommunityDraft(spaceId, draft) {
    return spacesRepository.saveCommunityDraft(spaceId, draft)
  },
  async clearCommunityDraft(spaceId) {
    return spacesRepository.clearCommunityDraft(spaceId)
  },
  async publishCommunityConfig(spaceId, draft) {
    return spacesRepository.publishCommunityConfig(spaceId, draft)
  },
  async listCommunityVersions(spaceId) {
    return spacesRepository.listCommunityVersions(spaceId)
  },
  async restoreCommunityVersion(spaceId, n) {
    return spacesRepository.restoreCommunityVersion(spaceId, n)
  },

  /* ── Control System wrappers ─────────────────────────────── */
  async listAudit(spaceId) {
    return spacesRepository.listAudit(spaceId)
  },
  async logAudit(spaceId, action, detail) {
    return spacesRepository.logAudit(spaceId, action, detail)
  },
  async transferOwnership(spaceId, newOwnerId) {
    return spacesRepository.transferOwnership(spaceId, newOwnerId)
  },
  async setEmergency(spaceId, patch) {
    const res = await spacesRepository.setEmergency(spaceId, patch)
    if (!res?.changed) return res
    /* CommunityHome na CommunityManage husoma config.emergency (config ya
       jumuiya), wakati RPC ya live huandika jedwali la community_emergency.
       Andika snapshot ile ile kwenye config ili hali isomeke baada ya reload. */
    const saved = await this.setCommunityConfig(spaceId, { emergency: res.emergency })
    if (!saved?.changed) {
      throw new Error('Dharura imewekwa lakini hali ya jumuiya haikuthibitishwa. Pakia upya.')
    }
    return res
  },
  async getEmergency(spaceId) {
    const cfg = await this.getCommunityConfig(spaceId)
    return cfg?.config?.emergency || null
  },
  async fileDispute(spaceId, payload) {
    return spacesRepository.fileDispute(spaceId, payload)
  },
  async listDisputes(spaceId) {
    return spacesRepository.listDisputes(spaceId)
  },
  async resolveDispute(spaceId, disputeId, status, note = '') {
    return spacesRepository.resolveDispute(spaceId, disputeId, status, note)
  },
  async setSpaceRules(spaceId, rules) {
    return spacesRepository.setSpaceRules(spaceId, rules)
  },
  /* Ridhaa (approvals hub): maombi + machapisho yanayosubiri */
  async getApprovals(spaceId) {
    const [reqs, posts] = await Promise.all([
      this.listJoinRequests(spaceId),
      this.getCommunityPosts(spaceId),
    ])
    const joins = (reqs.items || []).filter((r) => r.status === 'pending')
    const pending = (posts.items || []).filter((p) => p.status === 'pending')
    return { joins, posts: pending, count: joins.length + pending.length, canReview: !!posts.canReview || reqs.canReview === true }
  },
  /* Ruhusa (permission resolution — matrix ya kusoma) */
  async getPermissionMatrix() {
    const uniq = (arr) => [...new Set(arr)]
    return [
      { role: 'Owner', perms: uniq(ALL_PERMS), note: 'Kila kitu, daima' },
      { role: 'Admin', perms: uniq(ADMIN_DEFAULT), note: 'Chaguo la msingi (inaweza kubadilishwa)' },
      { role: 'Moderator', perms: uniq(MOD_DEFAULT), note: 'Maudhui pekee — si timu wala mipangilio' },
      { role: 'Member', perms: uniq(STAFF_VIEW), note: 'Kuona + kuchapisha kulingana na Hati' },
      { role: 'Guest', perms: [], note: 'Kuona tu (public) / si chochote (private)' },
    ]
  },
  async setTeamRole(spaceId, userId, role) {
    return spacesRepository.setTeamRole(spaceId, userId, role)
  },
  async updateCommunityIdentity(spaceId, patch) {
    const res = await spacesRepository.updateCommunityIdentity(spaceId, patch)
    if (!res.changed) return res
    const fresh = await this.getSpace('community', spaceId).catch(() => null)
    return { ...res, name: fresh?.name || res.space?.name }
  },

  /** Ruhusa za Admin — Owner pekee (repository huthibitisha);
      inatumia njia ile ile ya channel (setTeamPermissions). */
  async setTeamPermissions(spaceId, userId, perms) {
    return spacesRepository.setTeamPermissions(spaceId, userId, perms)
  },

  /** Groups zinazohusiana na Jumuiya hii — chanzo kimoja cha
      gunduaRepository (hakuna engine ya pili). */
  async getCommunityGroups(spaceId) {
    const space = await this._spaceAny(spaceId)
    if (!space) return { state: 'missing', items: [] }
    const ids = new Set(space.relatedGroups?.map((g) => (typeof g === 'string' ? g : g.id)) || [])
    const featured = new Set(spacesRepository.listFeaturedGroups(spaceId))
    const items = []
    let linked
    try {
      linked = typeof chatRepository.listGroupsForParent === 'function'
        ? await chatRepository.listGroupsForParent(spaceId) || []
        : []
    } catch (error) {
      return { state: 'unavailable', items: [], error: error?.message || 'Uhusiano wa vikundi haupatikani.' }
    }
    for (const g of linked) {
      if (!g?.id) continue
      ids.add(g.id)
      if (!items.some((x) => x.id === g.id)) items.push({ ...g, featured: featured.has(g.id) })
    }
    for (const id of [...ids]) {
      if (items.some((x) => x.id === id)) continue
      const g = await gunduaRepository.getEntity('group', id)
      if (!g) continue
      items.push({
        id: g.id,
        name: g.name,
        purpose: g.purpose || '',
        members: g.members ?? 0,
        visibility: g.visibility || 'public',
        joined: !!g.joined,
        tone: g.tone || 'green',
        groupIcon: g.groupIcon || 'group',
        featured: featured.has(g.id),
        ownerId: g.ownerId || null,
        nextSession: g.nextSession || '',
      })
    }
    return { state: 'ok', items, canCreate: space.membership?.owned === true || (space.team || []).some((t) => t.userId === 'me' && ['Owner', 'Admin'].includes(t.role)) }
  },
}
