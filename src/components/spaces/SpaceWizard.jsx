// ══════════════════════════════════════════════════════════════
// PASIHAI — SPACE WIZARD (sehemu 9 + Quick Setup)
//
// Uundaji wa Community · Channel kwa MUUNDO WA PICHA:
//   1. Select Type (Public/Private)  — channel hutoka SelectChannelType
//      (standalone) kwa startStep=2, hatua 1 imefungwa ✓ kwenye dots.
//   2. Information  3. Cover  4. Avatar
//   5. Access & Visibility  6. Settings  7. Review & Confirm  8. Success
//
// · Private Channel hatua 1 → PrivateChannelWizard (brief iliyoidhinishwa).
// · Kind stage (Community/Channel) ni kwa entry isiyo na type
//   (Spaces FAB) — App menu huchagua type moja kwa moja.
// · Hakuna backend mpya: createSpace(draft) ile ile ya Spaces service.
// · Copy ni ya picha (English) kama ilivyo kwenye mockups.
// ══════════════════════════════════════════════════════════════

import { useEffect, useState } from 'react'

import useAsyncData from '../../hooks/useAsyncData.js'
import { spacesService } from '../../services/spacesService.js'
import { storage } from '../../utils/storage.js'
import { Button } from '../ui.jsx'
import PrivateChannelWizard from '../privateChannel/PrivateChannelWizard.jsx'
import CommunityIdentityStep from './CommunityIdentityStep.jsx'
import {
  CommunityAccessStep,
  CommunityDiscoverStep,
  CommunityFeaturesStep,
  CommunityGroupsStep,
  CommunityMediaStep,
  CommunityMembershipStep,
  CommunityModerationStep,
  CommunityPublishingExtra,
  FEATURE_LIST,
  joinPolicyLabel,
  requirementLabel,
  groupChoiceLabel,
} from './CommunityStages.jsx'
import {
  IconCheck,
  IconChevronDown,
  IconComment,
  IconGlobe,
  IconInfo,
  IconLock,
  IconMegaphone,
  IconPeople,
  IconPhoto,
  IconSettings,
  IconShield,
} from '../icons.jsx'

/* ── Channel type options (copy ya picha — pia hutumika na
      SelectChannelType standalone) ─────────────────────────── */
export const CHANNEL_TYPE_OPTIONS = [
  {
    id: 'public',
    title: 'Public Channel',
    badge: 'Public',
    Icon: IconGlobe,
    desc: 'Share public content, updates, videos, articles and other publications with everyone.',
    bullets: [
      'Anyone can view published content.',
      'Following is optional.',
      'Interaction depends on channel settings.',
    ],
  },
  {
    id: 'private',
    title: 'Private Channel',
    badge: 'Private',
    Icon: IconShield,
    desc: 'Create a private space for controlled membership, exclusive content and channel activities.',
    bullets: [
      'Access is controlled by membership permissions.',
      'Members see content according to access rights.',
      'Owner controls membership and settings.',
    ],
  },
]

/* Kind picker (Spaces FAB — hakuna type iliyochaguliwa) */
const KIND_OPTIONS = [
  {
    id: 'community',
    label: 'Community',
    Icon: IconPeople,
    desc: 'Bring people together around shared interests.',
  },
  {
    id: 'channel',
    label: 'Channel',
    Icon: IconMegaphone,
    desc: 'Publish updates and content to your followers.',
  },
]

/* Hatua 1 kwa community (kama Group image: Public/Private) */
const VIS_TYPE_COPY = {
  community: {
    public: {
      title: 'Public Community',
      badge: 'Public',
      desc: 'Create a public community where anyone can join.',
    },
    private: {
      title: 'Private Community',
      badge: 'Private',
      desc: 'Create a private community with controlled membership.',
    },
  },
}

const TYPE_LABEL = { community: 'Community', channel: 'Channel' }
const TYPE_ICON = { community: IconPeople, channel: IconMegaphone }
const TONE_LABEL = { green: 'Green', blue: 'Blue', teal: 'Teal', gold: 'Gold' }

function cleanHandle(raw) {
  return String(raw || '')
    .toLowerCase()
    .replace(/^@+/, '')
    .replace(/[^a-z0-9._]+/g, '')
}

/* ── Compact type cards (hatua 1 ndani ya wizard) ──────────── */
export function TypeCards({ options, value, onChange, ariaLabel }) {
  return (
    <div className="psh-swz__cards" role="radiogroup" aria-label={ariaLabel}>
      {options.map((t) => {
        const on = value === t.id
        const Icon = t.Icon
        return (
          <button
            key={t.id}
            type="button"
            role="radio"
            aria-checked={on}
            className={`psh-swz__card ${on ? 'is-on' : ''}`}
            onClick={() => onChange(t.id)}
          >
            <span className="psh-swz__cardIllus" aria-hidden="true">
              <Icon size={34} />
            </span>
            <span className="psh-swz__cardBody">
              <span className="psh-swz__cardHead">
                <span className="psh-swz__cardTitle">{t.title || t.label}</span>
                {t.badge ? (
                  <span
                    className={`psh-swz__cardBadge psh-swz__cardBadge--${t.id}`}
                    aria-hidden="true"
                  >
                    {t.id === 'private' ? <IconLock size={12} /> : <IconGlobe size={12} />}
                    {t.badge}
                  </span>
                ) : null}
              </span>
              <span className="psh-swz__cardDesc">{t.desc}</span>
            </span>
            <span className={`psh-swz__cardTick ${on ? 'is-on' : ''}`} aria-hidden="true">
              {on ? <IconCheck size={15} strokeWidth={2.6} /> : null}
            </span>
          </button>
        )
      })}
    </div>
  )
}

/* ── Toggle (switch) ───────────────────────────────────────── */
function SwitchRow({ label, hint, checked, onChange }) {
  return (
    <div className="psh-swz__switchRow">
      <span className="psh-swz__switchText">
        <span className="psh-swz__switchLabel">{label}</span>
        {hint ? <span className="psh-swz__switchHint">{hint}</span> : null}
      </span>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={label}
        className={`psh-swz__switch ${checked ? 'is-on' : ''}`}
        onClick={() => onChange(!checked)}
      >
        <span className="psh-swz__switchKnob" aria-hidden="true" />
      </button>
    </div>
  )
}

/* ── Visibility radio row (hatua 5 — kama picha) ───────────── */
function VisRow({ on, title, desc, Icon, onChange }) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={on}
      className={`psh-swz__visRow ${on ? 'is-on' : ''}`}
      onClick={onChange}
    >
      <span className="psh-swz__visIc" aria-hidden="true">
        <Icon size={18} />
      </span>
      <span className="psh-swz__visText">
        <span className="psh-swz__visTitle">{title}</span>
        <span className="psh-swz__visDesc">{desc}</span>
      </span>
      <span className={`psh-swz__visRadio ${on ? 'is-on' : ''}`} aria-hidden="true" />
    </button>
  )
}

const STEP_KEYS = ['type', 'info', 'chaguzi', 'cover', 'avatar', 'access', 'settings', 'review', 'success']
const QUICK_KEYS = ['type', 'info', 'review', 'success']

/* ── Community Creation draft (localStorage) — Stages 1–9 ──────
   Hifadhi ya utambulisho + mipangilio yote ya hatua (access ·
   discover · membership · publishing · features · groups · media ·
   moderation) — hurejeshwa mwanzoni mwa wizard ya community na
   huondolewa baada ya kuunda (Stage 10). Status ya handle
   haifunikwi (hubaki 'idle' → availability hupimwa upya). */
const IDENTITY_DRAFT_KEY = 'communityCreationDraft'
const IDENTITY_FIELDS = [
  /* Stage 1 — identity */
  'name',
  'username',
  'usernameEdited',
  'purpose',
  'category',
  'cover',
  'profileUrl',
  'coverUrl',
  'tagline',
  'showCategory',
  /* Stage 2 — access */
  'joinPolicy',
  /* Stage 3 — discoverability */
  'discoverStatus',
  'discGundua',
  'discSearch',
  'discRecs',
  'discLink',
  'discAudience',
  /* Stage 4 — membership */
  'memRequirement',
  'joinQEnabled',
  'joinQuestions',
  'invitePerm',
  'limitEnabled',
  'limitValue',
  'welcomeEnabled',
  'welcomeText',
  'guidelinesAck',
  /* Stage 5 — publishing */
  'publishMode',
  'formats',
  'commentsPerm',
  'reactionsOn',
  'sharingOn',
  'reportingOn',
  'editPerm',
  'lang',
  'globalMedia',
  /* Stage 6 — features */
  'featEvents',
  'featMedia',
  'featMembers',
  'featPinned',
  'featAnnouncements',
  'featPolls',
  'featSearch',
  'featFeatured',
  /* Stage 7 — groups */
  'groupsChoice',
  /* Stage 9 — moderation */
  'modReporting',
  'modSpam',
  'modAdmin',
  'guidelinesText',
  'restrictedWords',
  'newMemberPosts',
]

export default function SpaceWizard({
  spaceType = null,
  startStep = 1,
  onToast,
  onClose,
  onOpen,
  onCreated,
  onExplore,
  onBack,
  onChannelType = null,
}) {
  const model = useAsyncData(() => spacesService.getCreateModel(), [])

  /* Mock data: jaza category na kategoria ya kwanza (Teknolojia) baada
     ya modeli kupakia — ikiwa bado wazi. */
  useEffect(() => {
    /* categories ni MAJI tupu (strings) kwenye getCreateModel — tumia
       thamani yenyewe. CHANNEL pekee: Jumuiya (Stage 1) kategoria ni
       HIARI na hutoka kwenye orodha maalum ya Stage 1 — hakuna autofill. */
    if (type !== 'channel') return
    const first = model?.categories?.[0]
    const firstId = typeof first === 'string' ? first : first?.id
    if (firstId) setDraft((d) => (d.category ? d : { ...d, category: firstId }))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [model])

  const [stage, setStage] = useState(spaceType ? 'wizard' : 'kind') // kind | wizard | private
  const [pickedType, setPickedType] = useState(null)
  const [step, setStep] = useState(Math.min(Math.max(startStep, 1), STEP_KEYS.length))
  const [setup, setSetup] = useState('quick') // quick | full
  const [vis, setVis] = useState(startStep > 1 ? 'public' : null) // 'public' | 'private' | null
  /* Mock data (kwa picha ya Create Channel/Group): fomu imejaa — inaweza
     kuhaririwa kabla ya Submit. */
  const [draft, setDraft] = useState(() => {
    const base = {
    /* Jumuiya: jina la msingi lisilo na handle mgongano (seed ya mock
       ina @techinnovators — handle ya jumuiya iliyopo). Channel: kama
       ilivyokuwa (handle ya channel haigatiwi na availability hapa). */
    name: spaceType === 'channel' ? 'Tech Innovators' : 'Habari Bora',
    username: spaceType === 'channel' ? 'techinnovators' : '',
    usernameEdited: false,
    usernameStatus: 'idle',
    purpose:
      spaceType === 'channel'
        ? 'Latest tech news, innovations and digital trends.'
        : 'Share ideas, updates and grow together in a welcoming space.',
    category: '',
    cover: 'green',
    publishMode: 'all',
    globalMedia: false,
    /* Stage 1 identity (additive — channel flow haizitumii) */
    profileUrl: '',
    coverUrl: '',
    tagline: '',
    showCategory: true,
    /* Stage 2 access */
    joinPolicy: 'open',
    /* Stage 3 discoverability (defaults salama kwa Stage 7 §7) */
    discoverStatus: 'discoverable',
    discGundua: true,
    discSearch: true,
    discRecs: true,
    discLink: true,
    discAudience: 'everyone',
    /* Stage 4 membership */
    memRequirement: 'everyone',
    joinQEnabled: false,
    joinQuestions: [],
    invitePerm: 'admins',
    limitEnabled: false,
    limitValue: '',
    welcomeEnabled: false,
    welcomeText:
      'Karibu kwenye Community yetu! Tafadhali soma Community Guidelines na ushiriki kwa heshima.',
    guidelinesAck: false,
    /* Stage 5 publishing (publishMode/globalMedia tayari juu) */
    formats: { text: true, photos: true, videos: true, articles: true, polls: true },
    commentsPerm: 'all',
    reactionsOn: true,
    sharingOn: true,
    reportingOn: true,
    editPerm: 'author',
    lang: 'English',
    /* Stage 6 features (safe defaults: zote zimewashwa) */
    featEvents: true,
    featMedia: true,
    featMembers: true,
    featPinned: true,
    featAnnouncements: true,
    featPolls: true,
    featSearch: true,
    featFeatured: true,
    /* Stage 7 groups (DEFAULT: Add Groups Later) */
    groupsChoice: 'later',
    /* Stage 9 moderation (safe defaults ON) */
    modReporting: true,
    modSpam: true,
    modAdmin: true,
    guidelinesText: '',
    restrictedWords: '',
    newMemberPosts: false,
    }
    /* Direct entry (menu → community): restore kabla ya render ya kwanza
       (race-free kwa suggest/persist). */
    if (spaceType === 'community') {
      try {
        const saved = storage.get(IDENTITY_DRAFT_KEY)
        if (saved && typeof saved === 'object') {
          for (const k of IDENTITY_FIELDS) {
            if (saved[k] !== undefined) base[k] = saved[k]
          }
          base.usernameStatus = 'idle'
        }
      } catch {
        /* storage isipatikana — draft mpya */
      }
    }
    return base
  })
  const [settings, setSettings] = useState({
    comments: true,
    reactions: true,
    sharing: true,
    posting: true,
    liveChat: false,
    approval: false,
    follow: true,
    joinApproval: true,
    language: 'English',
  })
  const [busy, setBusy] = useState(false)
  const [created, setCreated] = useState(null)

  const type = spaceType || pickedType
  const set = (patch) => setDraft((d) => ({ ...d, ...patch }))
  const setS = (patch) => setSettings((s) => ({ ...s, ...patch }))

  /* ── Stage 1 draft: restore (community tu) + persist ──────────── */
  /* Restore RACE-FREE: (1) direct entry (menu → community) = lazy
     initializer kabla ya render ya kwanza; (2) FAB entry = ndani ya
     Continue event (batch moja na setStage). Hakuna effect ambayo
     inaweza kuandika defaults juu ya saved kabla ya restore. */

  useEffect(() => {
    /* Persist NDIO wizard ya community (kind stage = bado — kuzuia
       defaults kuandika juu ya draft iliyohifadhiwa kabla ya restore). */
    if (stage !== 'wizard' || type !== 'community') return
    try {
      const subset = {}
      for (const k of IDENTITY_FIELDS) subset[k] = draft[k]
      subset.usernameEdited = !!draft.usernameEdited
      subset.showCategory = draft.showCategory !== false
      subset.vis = vis || 'public'
      storage.set(IDENTITY_DRAFT_KEY, subset)
    } catch {
      /* quota/privacy mode — draft inabaki kwenye memory */
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stage, type, draft, vis])

  /* Mfumo wa hatua kwa aina: Jumuiya = Community Creation 10-stage
     (identity → access → discover → membership → publishing →
     features → groups → media → moderation → review → success);
     Channel = hatua za jadi hazibadilishwi. */
  const stepKeys =
    type === 'channel'
      ? ['type', 'info', 'cover', 'avatar', 'access', 'settings', 'review', 'success']
      : ['info', 'access', 'discover', 'membership', 'chaguzi', 'features', 'groups', 'media', 'moderation', 'review', 'success']
  const quickKeys =
    type === 'channel' ? ['type', 'info', 'review', 'success'] : ['info', 'review', 'success']

  const handleClean = type === 'channel' ? cleanHandle(draft.username) : ''
  const nameOk = draft.name.trim().length >= 3
  const categoryOk = !!draft.category
  const handleOk = type !== 'channel' || handleClean.length >= 3
  /* Stage 1 (Jumuiya): jina lazima (3+) + handle lazima na
     availability imeidhinishwa na BACKEND (checkChannelHandleAvailable).
     Kategoria · maelezo ni hiari — hayazuii maendeleo. */
  const infoOk =
    type === 'community'
      ? nameOk && draft.usernameStatus === 'available'
      : nameOk && categoryOk && handleOk
  const step1Ok = !!vis

  const previewHandle =
    type === 'channel' && handleClean
      ? `@${handleClean}`
      : type === 'community' && draft.username
        ? `@${draft.username}`
      : `@${(draft.name || 'nafasi').toLowerCase().replace(/[^a-z0-9]+/g, '')}`.slice(0, 24)

  const step1Options =
    type === 'channel'
      ? CHANNEL_TYPE_OPTIONS
      : type && VIS_TYPE_COPY[type]
        ? [
            {
              id: 'public',
              title: VIS_TYPE_COPY[type].public.title,
              badge: 'Public',
              Icon: IconGlobe,
              desc: VIS_TYPE_COPY[type].public.desc,
            },
            {
              id: 'private',
              title: VIS_TYPE_COPY[type].private.title,
              badge: 'Private',
              Icon: IconShield,
              desc: VIS_TYPE_COPY[type].private.desc,
            },
          ]
        : []

  const stepHead = () => {
    const t = TYPE_LABEL[type] || 'Space'
    switch (stepKeys[step - 1]) {
      case 'type':
        return {
          kicker: `Select ${t} Type`,
          sub:
            type === 'channel'
              ? 'Choose the type of channel you want to create.'
              : `Choose the type of ${t.toLowerCase()} you want to create.`,
        }
      case 'info':
        if (type === 'community') {
          return {
            kicker: 'Community Identity',
            sub: 'Cover, logo, name, handle and description — with a live preview.',
          }
        }
        return {
          kicker:
            type === 'channel'
              ? 'Basic Information'
              : `${t} Information`,
          sub:
            type === 'channel'
              ? 'Start by giving your channel a name and handle.'
              : `Start by giving your ${t.toLowerCase()} a name and description.`,
        }
      case 'chaguzi':
        if (type === 'community') {
          return {
            kicker: 'Publishing Settings',
            sub: 'Who can publish, allowed formats, comments, reactions, sharing and editing.',
            Icon: IconMegaphone,
          }
        }
        return {
          kicker: 'Chaguzi za Jumuiya',
          sub: 'Uchapishaji wa wanachama (A/B/C) na media ya umma — optional.',
        }
      case 'discover':
        return { kicker: 'Discoverability', sub: 'How people find your community — access still follows Stage 2.', Icon: IconGlobe }
      case 'membership':
        return { kicker: 'Membership Settings', sub: 'Eligibility, join questions, invitations, capacity and welcome.', Icon: IconPeople }
      case 'features':
        return { kicker: 'Community Features', sub: 'Choose which sections and tools your community offers.', Icon: IconSettings }
      case 'groups':
        return { kicker: 'Optional Group Setup', sub: 'Groups are optional — the default is to add them later.', Icon: IconPeople }
      case 'media':
        return { kicker: 'Global Media Integration', sub: 'Optional and OFF by default — sharing always needs explicit action.', Icon: IconShield }
      case 'moderation':
        return { kicker: 'Moderation & Safety', sub: 'Safe defaults first; advanced settings stay optional.', Icon: IconShield }
      case 'cover':
        return {
          kicker: `${t} Cover`,
          sub:
            type === 'channel'
              ? 'Add a cover image for your channel.'
              : `Add a cover photo for your ${t.toLowerCase()}.`,
        }
      case 'avatar':
        return {
          kicker: `${t} Avatar`,
          sub:
            type === 'channel' ? 'Upload a logo for your channel.' : `Upload a ${t.toLowerCase()} avatar.`,
        }
      case 'access':
        if (type === 'community') {
          return { kicker: 'Access & Privacy', sub: 'Public or private access and how people join.', Icon: IconGlobe }
        }
        return {
          kicker: 'Access & Visibility',
          sub:
            type === 'channel'
              ? 'Set who can see and follow your channel.'
              : `Choose who can join and see your ${t.toLowerCase()}.`,
        }
      case 'settings':
        return {
          kicker: `${t} Settings`,
          sub: `Customize how your ${t.toLowerCase()} works.`,
          Icon: IconSettings,
        }
      case 'review':
        if (type === 'community') {
          return { kicker: 'Review & Create', sub: 'Review every section, edit anything, then create your community.', Icon: IconCheck }
        }
        return {
          kicker: 'Review & Confirm',
          sub: `Review your ${t.toLowerCase()} details before creating.`,
          Icon: IconCheck,
        }
      default:
        return { kicker: '', sub: '' }
    }
  }

  const goBack = () => {
    if (stage === 'private') {
      setStage('wizard')
      return
    }
    if (stage === 'kind') {
      onClose?.()
      return
    }
    if (step > startStep) {
      const key = stepKeys[step - 1]
      if (setup === 'quick' && key === 'review') {
        setStep(stepKeys.indexOf('info') + 1)
        return
      }
      setStep(step - 1)
      return
    }
    if (onBack) {
      onBack()
      return
    }
    if (!spaceType) {
      setStage('kind')
      return
    }
    onClose?.()
  }

  const goNext = () => {
    const key = stepKeys[step - 1]
    if (key === 'type') {
      if (!step1Ok) return
      if (type === 'channel' && vis === 'private') {
        setStage('private')
        return
      }
      setStep(2)
      return
    }
    if (setup === 'quick') {
      if (key === 'info') {
        setStep(stepKeys.indexOf('review') + 1)
        return
      }
      setStep((s) => Math.min(s + 1, stepKeys.length))
      return
    }
    setStep((s) => Math.min(s + 1, stepKeys.length))
  }

  const create = async () => {
    if (!infoOk || busy) return
    setBusy(true)
    try {
      const payload = {
        type,
        name: draft.name.trim(),
        purpose: draft.purpose.trim(),
        category: draft.category,
        visibility: vis === 'private' ? 'listed' : 'public',
        cover: draft.cover,
        ...(type === 'channel' && handleClean ? { username: handleClean } : {}),
        /* Stage 1 identity (Jumuiya): handle + picha + tagline —
           repository huchunguza uniqueness TENA (double-check backend). */
        ...(type === 'community' && draft.username
          ? {
              username: draft.username,
              profileUrl: draft.profileUrl || '',
              coverUrl: draft.coverUrl || '',
              tagline: draft.tagline || '',
              showCategory: draft.showCategory !== false,
            }
          : {}),
        /* Stages 2–9: mipangilio yote ya community huenda kwa kimoja
           (communityConfig) — repository/mock huihifadhi kama object
           moja (hosted schema: sehemu za kuongeza — ripoti). */
        ...(type === 'community'
          ? {
              communityConfig: {
                joinPolicy: draft.joinPolicy || 'open',
                discover: {
                  status: draft.discoverStatus || 'discoverable',
                  channels: {
                    gundua: draft.discGundua !== false,
                    search: draft.discSearch !== false,
                    recommendations: draft.discRecs !== false,
                    link: draft.discLink !== false,
                  },
                  audience: draft.discAudience || 'everyone',
                },
                membership: {
                  requirement: draft.memRequirement || 'everyone',
                  joinQuestions: draft.joinQuestions || [],
                  invitePermission: draft.invitePerm || 'admins',
                  capacity: draft.limitEnabled
                    ? { mode: 'limited', value: Number(draft.limitValue) || null }
                    : { mode: 'unlimited' },
                  welcome: draft.welcomeEnabled ? draft.welcomeText : null,
                  guidelinesAcknowledgement: !!draft.guidelinesAck,
                },
                publishing: {
                  whoCanPublish: draft.publishMode || 'all',
                  formats: Object.keys(draft.formats || {}).filter((k) => draft.formats[k]),
                  comments: draft.commentsPerm || 'all',
                  reactions: draft.reactionsOn !== false,
                  sharing: draft.sharingOn !== false,
                  memberReporting: draft.reportingOn !== false,
                  editPermission: draft.editPerm || 'author',
                  language: draft.lang || 'English',
                },
                features: FEATURE_LIST.reduce((acc, f) => {
                  acc[f.key] = draft[f.key] !== false
                  return acc
                }, {}),
                groups: { choice: draft.groupsChoice || 'later' },
                globalMedia: !!draft.globalMedia,
                moderation: {
                  reporting: draft.modReporting !== false,
                  spamProtection: draft.modSpam !== false,
                  adminOversight: draft.modAdmin !== false,
                  guidelines: draft.guidelinesText.trim() || null,
                  restrictedWords: (draft.restrictedWords || '')
                    .split(/[,\n]/)
                    .map((s) => s.trim())
                    .filter(Boolean),
                  newMemberPosting: !!draft.newMemberPosts,
                },
              },
            }
          : {}),
      }
      const space = await spacesService.createSpace(payload)
      if (space?.id && type !== 'channel') {
        if (draft.publishMode !== 'all') await spacesService.setPublishing(space.id, draft.publishMode)
        if (draft.globalMedia) await spacesService.setGlobalMedia(space.id, true)
      }
      if (type === 'community') {
        /* Draft imekamilika — ondoa (Stage 10 ndiyo itakapo mtumia
           baadaye kwa hatua zilizobaki — sio sehemu ya Stage 1). */
        try {
          storage.remove(IDENTITY_DRAFT_KEY)
        } catch {
          /* hakuna kitu */
        }
      }
      onToast?.(space.note)
      onCreated?.(space)
      setCreated(space)
      setStep(stepKeys.length)
    } catch (err) {
      onToast?.(err?.message || 'Imeshindikana kuunda nafasi — jaribu tena.')
    } finally {
      setBusy(false)
    }
  }

  const openCreated = () => {
    if (!created) return
    onOpen?.(created)
    onClose?.()
  }

  const explore = () => {
    if (onExplore) onExplore()
    else onClose?.()
  }

  /* ── Stage: kind picker (Spaces FAB) ───────────────────── */
  if (stage === 'kind') {
    return (
      <div className="psh-swz" data-stage="kind">
        <p className="psh-swz__kicker">Select Space Type</p>
        <p className="psh-swz__sub">Choose what you want to create.</p>
        <TypeCards
          options={KIND_OPTIONS}
          value={pickedType}
          onChange={setPickedType}
          ariaLabel="Space type"
        />
        <div className="psh-swz__foot">
          <Button variant="ghost" onClick={onClose}>
            ← Back
          </Button>
          <p className="psh-swz__hint">
            {pickedType ? 'Selected — continue to create.' : 'Select one type to continue.'}
          </p>
          <Button
            variant="primary"
            disabled={!pickedType}
            onClick={() => {
              /* Channel → mlango wa Channel type (Public/Private) —
                 hakuna njia ya jadi ya channel tena hapa. */
              if (pickedType === 'channel' && onChannelType) {
                onChannelType()
                return
              }
              /* Community: restore draft NDANI ya event hii (batch moja
                 na setStage — suggest/persist hazina nafasi ya kuharibu). */
              if (pickedType === 'community') {
                try {
                  const saved = storage.get(IDENTITY_DRAFT_KEY)
                  if (saved && typeof saved === 'object') {
                    setDraft((d) => {
                      const next = { ...d }
                      for (const k of IDENTITY_FIELDS) {
                        if (saved[k] !== undefined) next[k] = saved[k]
                      }
                      /* Availability haifunikwi — hupimwa upya (hakuna cache). */
                      next.usernameStatus = 'idle'
                      return next
                    })
                    if (saved.vis === 'public' || saved.vis === 'private') setVis(saved.vis)
                  }
                } catch {
                  /* storage isipatikana — draft mpya */
                }
              }
              setStage('wizard')
            }}
          >
            Continue →
          </Button>
        </div>
      </div>
    )
  }

  /* ── Stage: Private Channel Wizard (brief iliyoidhinishwa) ── */
  if (stage === 'private') {
    return (
      <PrivateChannelWizard
        onToast={onToast}
        onClose={() => setStage('wizard')}
        onOpenChannel={(target) => {
          onCreated?.(target)
          onOpen?.(target)
          onClose?.()
        }}
      />
    )
  }

  if (!model) return null

  const head = stepHead()
  const stepKey = stepKeys[step - 1]
  const TypeIc = TYPE_ICON[type] || IconPeople
  const visibilityLabel = vis === 'private' ? 'Private' : 'Public'
  const visibilityRow = vis === 'private' ? 'Private' : 'Public'

  const accessCopy =
    type === 'channel'
      ? {
          public: 'Anyone can discover and follow this channel.',
          private: 'Only invited members can access this channel.',
        }
      : {
          public: `Anyone can find and join this ${type === 'community' ? 'community' : 'channel'}.`,
          private: 'Only invited members can join.',
        }

  const noticeCopy =
    type === 'channel'
      ? vis === 'private'
        ? 'Only invited members can access this channel. You can change these settings later.'
        : 'Your channel will be visible to everyone and followable. You can change these settings later.'
      : vis === 'private'
        ? `Only invited members can join this ${type === 'community' ? 'community' : 'channel'}. You can change these settings later.`
        : `Your ${type === 'community' ? 'community' : 'channel'} will be visible to everyone and joinable. You can change these settings later.`

  const settingLines =
    type === 'channel'
      ? [
          `Comments: ${settings.comments ? 'On' : 'Off'}`,
          `Reactions: ${settings.reactions ? 'On' : 'Off'}`,
          `Sharing: ${settings.sharing ? 'On' : 'Off'}`,
        ]
      : [
          `Posting: ${settings.posting ? 'Allowed' : 'Off'}`,
          `Reactions: ${settings.reactions ? 'Allowed' : 'Off'}`,
          `Sharing: ${settings.sharing ? 'Allowed' : 'Off'}`,
          `Live chat: ${settings.liveChat ? 'On' : 'Off'}`,
        ]

  const categoryList = model.categories || []
  const coverList = model.covers || []

  return (
    <div className="psh-swz" data-stage="wizard" data-step={step} data-type={type || ''}>
      {/* ── Dots 1–8 (kama picha) ─────────────────────────── */}
      <div className="psh-wsp__chips" role="group" aria-label="Mundo wa kuunda">
        <button
          type="button"
          className={`psh-spth__tab ${setup === 'quick' ? 'is-active' : ''}`}
          aria-pressed={setup === 'quick'}
          onClick={() => {
            setSetup('quick')
            if (!quickKeys.includes(stepKeys[step - 1])) setStep(stepKeys.indexOf('info') + 1)
          }}
        >
          Quick Setup
        </button>
        <button
          type="button"
          className={`psh-spth__tab ${setup === 'full' ? 'is-active' : ''}`}
          aria-pressed={setup === 'full'}
          onClick={() => setSetup('full')}
        >
          Hatua 9 (kina)
        </button>
      </div>

      <ol className="psh-swz__dots" aria-label={`Hatua ${step} kati ya ${stepKeys.length}`}>
        {stepKeys.map((k, i) => {
          const n = i + 1
          if (setup === 'quick' && !quickKeys.includes(k)) return null
          const state = n === step ? 'is-active' : n < step ? 'is-done' : ''
          return (
            <li key={k} className={`psh-swz__dot ${state}`} aria-current={n === step ? 'step' : undefined}>
              {n < step ? <IconCheck size={12} strokeWidth={2.6} /> : n}
            </li>
          )
        })}
      </ol>

      {/* ── Success (hatua 9) ─────────────────────────────── */}
      {stepKey === 'success' ? (
        <div className="psh-swz__success">
          <div className="psh-swz__confetti" aria-hidden="true">
            {[
              ['8%', '12%', 'gold'],
              ['22%', '4%', 'tomato'],
              ['38%', '14%', 'royalblue'],
              ['58%', '6%', 'mediumseagreen'],
              ['74%', '13%', 'darkorange'],
              ['90%', '7%', 'crimson'],
              ['14%', '26%', 'royalblue'],
              ['84%', '24%', 'gold'],
              ['48%', '2%', 'crimson'],
              ['66%', '22%', 'mediumseagreen'],
            ].map(([left, top, color], i) => (
              <span key={i} className="psh-swz__bit" style={{ left, top, background: color }} />
            ))}
          </div>
          <span className="psh-swz__successIc" aria-hidden="true">
            <IconCheck size={44} strokeWidth={2.6} />
          </span>
          <h3 className="psh-swz__successTitle">
            {type === 'community' ? 'Your Community is Ready!' : `${TYPE_LABEL[type] || 'Space'} Created!`}
          </h3>
          <p className="psh-swz__successSub">
            {type === 'community'
              ? 'Your community has been created. Group Chat stays optional — add it later from Community Settings.'
              : `Your ${TYPE_LABEL[type]?.toLowerCase() || 'space'} has been successfully created and is ready to use.`}
          </p>
          <div className="psh-swz__successCard">
            <span className="psh-swz__successAv" data-tone={created?.cover || draft.cover} aria-hidden="true">
              <TypeIc size={26} />
            </span>
            <span className="psh-swz__successMeta">
              <span className="psh-swz__successName">{created?.name || draft.name}</span>
              <span className="psh-swz__successHandle">
                {created?.handle || previewHandle}
              </span>
              <span className="psh-swz__badge" data-vis={vis === 'private' ? 'private' : 'public'}>
                {vis === 'private' ? <IconLock size={12} /> : <IconGlobe size={12} />}
                {visibilityLabel}
              </span>
            </span>
          </div>
          <div className="psh-swz__successActions">
            <Button variant="primary" onClick={openCreated}>
              {type === 'community' ? 'Go to Community' : `View ${TYPE_LABEL[type] || 'Space'}`}
            </Button>
            <Button variant="ghost" onClick={explore}>
              Explore {type === 'community' ? 'Communities' : 'Channels'}
            </Button>
          </div>
        </div>
      ) : (
        <>
          {/* ── Heading ─────────────────────────────────────── */}
          <div className="psh-swz__head">
            {head.Icon ? (
              <span className="psh-swz__headIc" aria-hidden="true">
                <head.Icon size={26} />
              </span>
            ) : null}
            <div className="psh-swz__headText">
              <h3 className="psh-swz__title">{head.kicker}</h3>
              <p className="psh-swz__sub">{head.sub}</p>
            </div>
          </div>

          {/* ── Hatua 1: aina ──────────────────────────────── */}
          {stepKey === 'type' ? (
            <TypeCards
              options={step1Options}
              value={vis}
              onChange={setVis}
              ariaLabel={`${TYPE_LABEL[type] || 'Space'} type`}
            />
          ) : null}

          {/* ── Hatua 2: Stage 1 Community Identity (Jumuiya) ─── */}
          {stepKey === 'info' && type === 'community' ? (
            <div className="psh-swz__pane psh-swz__pane--identity">
              <CommunityIdentityStep draft={draft} set={set} onToast={onToast} />
            </div>
          ) : null}

          {/* ── Hatua 2: maelezo (Channel) ──────────────────── */}
          {stepKey === 'info' && type !== 'community' ? (
            <div className="psh-swz__pane">
              <label className="psh-swz__field">
                <span className="psh-swz__label">
                  {type === 'channel' ? 'Channel Name' : `${TYPE_LABEL[type]} Name`}
                  <sup aria-hidden="true">*</sup>
                </span>
                <input
                  className="psh-swz__input"
                  value={draft.name}
                  onChange={(e) => set({ name: e.target.value })}
                  placeholder={type === 'channel' ? 'Tech Innovators' : 'Tech Innovators'}
                  maxLength={100}
                  autoComplete="off"
                />
                <span className="psh-swz__counter">{draft.name.length}/100</span>
              </label>

              {type === 'channel' ? (
                <label className="psh-swz__field">
                  <span className="psh-swz__label">
                    Channel Handle<sup aria-hidden="true">*</sup>
                  </span>
                  <span className="psh-swz__handleWrap">
                    <span className="psh-swz__handleAt" aria-hidden="true">
                      @
                    </span>
                    <input
                      className="psh-swz__input psh-swz__input--handle"
                      value={draft.username}
                      onChange={(e) => set({ username: e.target.value })}
                      placeholder="techinnovators"
                      maxLength={30}
                      autoComplete="off"
                      spellCheck={false}
                    />
                    {handleClean.length >= 3 ? (
                      <span className="psh-swz__handleOk" aria-label="Handle format valid">
                        <IconCheck size={15} strokeWidth={2.6} />
                      </span>
                    ) : null}
                  </span>
                  <span className="psh-swz__hintText">
                    This handle will be your channel address.
                  </span>
                </label>
              ) : null}

              <label className="psh-swz__field">
                <span className="psh-swz__label">
                  {type === 'channel' ? 'Channel Category' : `${TYPE_LABEL[type]} Category`}
                  <sup aria-hidden="true">*</sup>
                </span>
                <span className="psh-swz__selectWrap">
                  <select
                    className="psh-swz__input psh-swz__select"
                    value={draft.category}
                    onChange={(e) => set({ category: e.target.value })}
                  >
                    <option value="">Select category</option>
                    {categoryList.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                  <IconChevronDown size={16} aria-hidden="true" />
                </span>
              </label>

              <label className="psh-swz__field">
                <span className="psh-swz__label">
                  {type === 'channel' ? 'Short Description' : `${TYPE_LABEL[type]} Description`}
                </span>
                <textarea
                  className="psh-swz__input psh-swz__area"
                  rows={3}
                  value={draft.purpose}
                  onChange={(e) => set({ purpose: e.target.value })}
                  placeholder={
                    type === 'channel'
                      ? 'Latest tech news, innovations and digital trends.'
                      : 'A community for tech lovers to share ideas, learn and grow together.'
                  }
                  maxLength={type === 'channel' ? 200 : 500}
                />
                <span className="psh-swz__counter">
                  {draft.purpose.length}/{type === 'channel' ? 200 : 500}
                </span>
              </label>
            </div>
          ) : null}

          {/* ── Chaguzi: uchapishaji A/B/C · media ya umma ──── */}
          {stepKey === 'chaguzi' && type === 'community' ? (
            <div className="psh-swz__pane">
              <div className="psh-swz__block">
                <p className="psh-swz__blockTitle">Uchapishaji wa wanachama</p>
                <div className="psh-swz__cards" role="radiogroup" aria-label="Uchapishaji wa wanachama">
                  {[
                    { id: 'all', title: 'A · Wote', desc: 'Kila mwanachama anachapisha moja kwa moja.' },
                    {
                      id: 'approval',
                      title: 'B · Kukaguliwa',
                      desc: 'Wanachama wanawasilisha; wenyeji wanakagua kabla ya kuonekana.',
                    },
                    { id: 'admins', title: 'C · Wenyeji pekee', desc: 'Wanachama hawachapishi — mmiliki na wenyeji pekee.' },
                  ].map((o) => {
                    const on = draft.publishMode === o.id
                    return (
                      <button
                        key={o.id}
                        type="button"
                        role="radio"
                        aria-checked={on}
                        aria-label={`Uchapishaji: ${o.title}`}
                        className={`psh-swz__card ${on ? 'is-on' : ''}`}
                        onClick={() => set({ publishMode: o.id })}
                      >
                        <span className="psh-swz__cardBody">
                          <span className="psh-swz__cardHead">
                            <span className="psh-swz__cardTitle">{o.title}</span>
                          </span>
                          <span className="psh-swz__cardDesc">{o.desc}</span>
                        </span>
                        <span className={`psh-swz__cardTick ${on ? 'is-on' : ''}`} aria-hidden="true">
                          {on ? <IconCheck size={15} strokeWidth={2.6} /> : null}
                        </span>
                      </button>
                    )
                  })}
                </div>
                <p className="psh-swz__hint">
                  Hii hutumika mara moja; unaweza kubadilisha kwenye Mipangilio ya Jumuiya baada ya
                  kuunda.
                </p>
              </div>

              {/* Stage 5 extras — formats · comments · reactions · sharing ·
                  edit · language. (Global Media hatua ya `media` — Stage 8.) */}
              <CommunityPublishingExtra draft={draft} set={set} />
            </div>
          ) : null}

          {/* ── Hatua 3: cover ─────────────────────────────── */}
          {stepKey === 'cover' ? (
            <div className="psh-swz__pane">
              <div className="psh-swz__cover" data-tone={draft.cover}>
                <span className="psh-swz__coverIc" aria-hidden="true">
                  <TypeIc size={44} />
                </span>
                <button
                  type="button"
                  className="psh-swz__coverBtn"
                  onClick={() => {
                    if (!coverList.length) return
                    const i = coverList.findIndex((c) => c.id === draft.cover)
                    set({ cover: coverList[(i + 1) % coverList.length].id })
                  }}
                >
                  <IconPhoto size={15} aria-hidden="true" /> Change Cover
                </button>
              </div>
              <p className="psh-swz__sizeHint">Recommended size: 1280 × 720 pixels</p>
              <div className="psh-swz__field">
                <span className="psh-swz__label">Cover tone</span>
                <div className="psh-swz__chips">
                  {coverList.map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      className={`psh-swz__chip psh-swz__chip--${c.id} ${draft.cover === c.id ? 'is-active' : ''}`}
                      aria-pressed={draft.cover === c.id}
                      onClick={() => set({ cover: c.id })}
                    >
                      {TONE_LABEL[c.id] || c.label}
                    </button>
                  ))}
                </div>
                <span className="psh-swz__hintText">
                  Rangi ni za PASIHAI pekee — hakuna picha za nje.
                </span>
              </div>
            </div>
          ) : null}

          {/* ── Hatua 4: avatar ────────────────────────────── */}
          {stepKey === 'avatar' ? (
            <div className="psh-swz__pane psh-swz__pane--center">
              <span className="psh-swz__avatar" data-tone={draft.cover} aria-hidden="true">
                <TypeIc size={54} />
              </span>
              <button
                type="button"
                className="psh-swz__coverBtn psh-swz__coverBtn--below"
                onClick={() => {
                  if (!coverList.length) return
                  const i = coverList.findIndex((c) => c.id === draft.cover)
                  set({ cover: coverList[(i + 1) % coverList.length].id })
                }}
              >
                <IconPhoto size={15} aria-hidden="true" /> Change Avatar
              </button>
              <p className="psh-swz__sizeHint">Recommended size: 512 × 512 pixels</p>
            </div>
          ) : null}

          {/* ── Stage 2: Access & Privacy (Jumuiya) ─────────── */}
          {stepKey === 'access' && type === 'community' ? (
            <CommunityAccessStep draft={draft} set={set} vis={vis} setVis={setVis} />
          ) : null}

          {/* ── Stages 3–6 · 9: discover → membership → features → moderation ── */}
          {stepKey === 'discover' ? <CommunityDiscoverStep draft={draft} set={set} /> : null}
          {stepKey === 'membership' ? <CommunityMembershipStep draft={draft} set={set} vis={vis} /> : null}
          {stepKey === 'features' ? <CommunityFeaturesStep draft={draft} set={set} /> : null}
          {stepKey === 'groups' ? <CommunityGroupsStep draft={draft} set={set} /> : null}
          {stepKey === 'media' ? <CommunityMediaStep draft={draft} set={set} /> : null}
          {stepKey === 'moderation' ? <CommunityModerationStep draft={draft} set={set} /> : null}

          {/* ── Hatua 5: access & visibility (Channel) ──────── */}
          {stepKey === 'access' && type !== 'community' ? (
            <div className="psh-swz__pane">
              <p className="psh-swz__label psh-swz__label--plain">
                {type === 'channel' ? 'Visibility' : `${TYPE_LABEL[type]} Visibility`}
              </p>
              <div role="radiogroup" aria-label="Visibility">
                <VisRow
                  on={vis === 'public'}
                  title="Public"
                  desc={accessCopy.public}
                  Icon={IconGlobe}
                  onChange={() => setVis('public')}
                />
                {type === 'channel' ? (
                  <p className="psh-swz__or" aria-hidden="true">
                    Or
                  </p>
                ) : null}
                <VisRow
                  on={vis === 'private'}
                  title="Private"
                  desc={accessCopy.private}
                  Icon={IconLock}
                  onChange={() => setVis('private')}
                />
              </div>

              {type === 'channel' ? (
                <div className="psh-swz__block">
                  <p className="psh-swz__label psh-swz__label--plain">Follow Settings</p>
                  <SwitchRow
                    label="Allow anyone to follow this channel"
                    checked={settings.follow}
                    onChange={(v) => setS({ follow: v })}
                  />
                </div>
              ) : (
                <div className="psh-swz__block">
                  <p className="psh-swz__label psh-swz__label--plain">Join Approval</p>
                  <SwitchRow
                    label="Require approval for new members"
                    checked={settings.joinApproval}
                    onChange={(v) => setS({ joinApproval: v })}
                  />
                </div>
              )}
            </div>
          ) : null}

          {/* ── Hatua 6: settings ──────────────────────────── */}
          {stepKey === 'settings' ? (
            <div className="psh-swz__pane">
              <div className="psh-swz__block">
                <p className="psh-swz__blockTitle">
                  <IconComment size={16} aria-hidden="true" />
                  {type === 'channel' ? 'Content Settings' : 'Participation'}
                </p>
                {type === 'channel' ? (
                  <>
                    <SwitchRow
                      label="Allow comments on posts"
                      hint="Let your audience comment on your content."
                      checked={settings.comments}
                      onChange={(v) => setS({ comments: v })}
                    />
                    <SwitchRow
                      label="Allow reactions"
                      hint="Enable reactions like like, love and more."
                      checked={settings.reactions}
                      onChange={(v) => setS({ reactions: v })}
                    />
                    <SwitchRow
                      label="Allow sharing"
                      hint="Let followers share your content."
                      checked={settings.sharing}
                      onChange={(v) => setS({ sharing: v })}
                    />
                  </>
                ) : (
                  <>
                    <SwitchRow
                      label="Allow members to post"
                      checked={settings.posting}
                      onChange={(v) => setS({ posting: v })}
                    />
                    <SwitchRow
                      label="Allow reactions"
                      checked={settings.reactions}
                      onChange={(v) => setS({ reactions: v })}
                    />
                    <SwitchRow
                      label="Allow sharing"
                      checked={settings.sharing}
                      onChange={(v) => setS({ sharing: v })}
                    />
                    <SwitchRow
                      label="Enable live chat"
                      checked={settings.liveChat}
                      onChange={(v) => setS({ liveChat: v })}
                    />
                  </>
                )}
              </div>

              <div className="psh-swz__block">
                <p className="psh-swz__blockTitle">
                  <IconShield size={16} aria-hidden="true" />
                  Moderation
                </p>
                <SwitchRow
                  label={type === 'channel' ? 'Require approval for new posts' : 'Require approval for posts'}
                  hint={type === 'channel' ? 'Review posts before they appear.' : undefined}
                  checked={settings.approval}
                  onChange={(v) => setS({ approval: v })}
                />
              </div>

              <div className="psh-swz__block">
                <p className="psh-swz__blockTitle">
                  <IconGlobe size={16} aria-hidden="true" />
                  Language
                </p>
                <label className="psh-swz__field psh-swz__field--inline">
                  <span className="psh-swz__label">
                    {type === 'channel' ? 'Channel language' : `${TYPE_LABEL[type]} language`}
                  </span>
                  <span className="psh-swz__selectWrap">
                    <select
                      className="psh-swz__input psh-swz__select"
                      value={settings.language}
                      onChange={(e) => setS({ language: e.target.value })}
                    >
                      <option value="English">English</option>
                      <option value="Kiswahili">Kiswahili</option>
                    </select>
                    <IconChevronDown size={16} aria-hidden="true" />
                  </span>
                </label>
                <span className="psh-swz__hintText">
                  Select the primary language for your {TYPE_LABEL[type]?.toLowerCase()}.
                </span>
              </div>

              {type === 'channel' ? (
                <p className="psh-swz__note">
                  <IconInfo size={15} aria-hidden="true" />
                  These settings can be changed later in your channel settings.
                </p>
              ) : null}
            </div>
          ) : null}

          {/* ── Stage 10: Review & Create (Jumuiya) — kila sehemu
                 ina Edit yake; hakuna kitu kinachounganishwa hadi
                 Create Community. Hakuna Group/Chat kwenye orodha. ── */}
          {stepKey === 'review' && type === 'community' ? (
            <div className="psh-swz__pane">
              <p className="psh-swz__title psh-stg__stageTitle">Your community, ready to create</p>
              <p className="psh-swz__hint" style={{ marginTop: 0 }}>
                Every setting below is saved in your draft — tap <strong>Edit</strong> to change
                anything. Nothing is created until you tap <strong>Create Community</strong>.
              </p>
              {[
                {
                  key: 'info',
                  h: 'Community Identity',
                  v: `${draft.name || '—'} · ${previewHandle} · ${draft.category || '—'}`,
                },
                {
                  key: 'access',
                  h: 'Access & Privacy',
                  v: `${visibilityLabel} · ${joinPolicyLabel(draft.joinPolicy, vis)}${
                    draft.joinQuestions?.length ? ` · ${draft.joinQuestions.length} join question(s)` : ''
                  }`,
                },
                {
                  key: 'discover',
                  h: 'Discoverability',
                  v: `${
                    draft.discoverStatus === 'hidden'
                      ? 'Hidden'
                      : ['Gundua', 'Search', 'Recommendations', 'Link']
                          .filter((_, i) => [draft.discGundua, draft.discSearch, draft.discRecs, draft.discLink][i])
                          .join(', ') || 'No channels'
                  } · ${draft.discAudience === 'everyone' ? 'Everyone' : 'Relevant locations only'}`,
                },
                {
                  key: 'membership',
                  h: 'Membership Settings',
                  v: `${requirementLabel(draft.memRequirement)} · invite: ${
                    draft.invitePerm === 'admins' ? 'Admins' : 'Members'
                  } · capacity: ${draft.limitEnabled ? draft.limitValue || '—' : 'Unlimited'}`,
                },
                {
                  key: 'chaguzi',
                  h: 'Publishing Settings',
                  v: `${draft.publishMode === 'all' ? 'Everyone can publish' : draft.publishMode === 'approval' ? 'Approval required' : 'Admins only'} · formats: ${
                    Object.values(draft.formats || {}).filter(Boolean).length
                  } · comments: ${draft.commentsPerm === 'all' ? 'Everyone' : draft.commentsPerm === 'admins' ? 'Admins' : 'Off'} · edit: ${
                    draft.editPerm === 'author' ? 'Author + Admins' : 'Admins only'
                  }`,
                },
                {
                  key: 'features',
                  h: 'Community Features',
                  v: `${FEATURE_LIST.filter((f) => draft[f.key] !== false).length} of ${FEATURE_LIST.length} enabled`,
                },
                { key: 'groups', h: 'Optional Group Setup', v: groupChoiceLabel(draft.groupsChoice) },
                { key: 'media', h: 'Global Media Integration', v: draft.globalMedia ? 'Ndiyo — idhini ya mmiliki' : 'Hapana (msingi)' },
                {
                  key: 'moderation',
                  h: 'Moderation & Safety',
                  v: `${[draft.modReporting, draft.modSpam, draft.modAdmin].filter(Boolean).length} of 3 safe defaults on · guidelines: ${
                    draft.guidelinesText.trim() ? 'set' : 'not set'
                  }`,
                },
              ].map((r) => (
                <div key={r.key} className="psh-spc__sec">
                  <div className="psh-spc__secHead">
                    <span className="psh-spc__secTitle">{r.h}</span>
                    <button
                      type="button"
                      className="psh-swz__editBtn"
                      aria-label={`Edit ${r.h}`}
                      onClick={() => setStep(stepKeys.indexOf(r.key) + 1)}
                    >
                      Edit
                    </button>
                  </div>
                  <p className="psh-swz__hint" style={{ marginTop: 0 }}>
                    {r.v || '—'}
                  </p>
                </div>
              ))}
            </div>
          ) : null}

          {/* ── Hatua 7: review (Channel) ──────────────────── */}
          {stepKey === 'review' && type !== 'community' ? (
            <div className="psh-swz__pane">
              <div className="psh-swz__reviewCard">
                <div className="psh-swz__reviewTop">
                  <span className="psh-swz__label psh-swz__label--plain">Summary</span>
                  <button
                    type="button"
                    className="psh-swz__editBtn"
                    onClick={() => setStep(2)}
                  >
                    <IconSettings size={13} aria-hidden="true" /> Edit
                  </button>
                </div>
                <div className="psh-swz__reviewCover" data-tone={draft.cover} aria-hidden="true">
                  {type === 'community' && draft.coverUrl ? (
                    <img src={draft.coverUrl} alt="" className="psh-swz__reviewImg" />
                  ) : (
                    <TypeIc size={30} />
                  )}
                </div>
                <div className="psh-swz__reviewId">
                  <span className="psh-swz__reviewAv" data-tone={draft.cover} aria-hidden="true">
                    {type === 'community' && draft.profileUrl ? (
                      <img src={draft.profileUrl} alt="" className="psh-swz__reviewImg" />
                    ) : (
                      <TypeIc size={22} />
                    )}
                  </span>
                  <span className="psh-swz__reviewMeta">
                    <span className="psh-swz__reviewName">{draft.name || '—'}</span>
                    <span className="psh-swz__reviewHandle">{previewHandle}</span>
                    <span className="psh-swz__badge" data-vis={vis === 'private' ? 'private' : 'public'}>
                      {vis === 'private' ? <IconLock size={12} /> : <IconGlobe size={12} />}
                      {visibilityLabel}
                    </span>
                  </span>
                </div>
                <dl className="psh-swz__rows">
                  <div className="psh-swz__row">
                    <dt>Category</dt>
                    <dd>{draft.category || '—'}</dd>
                  </div>
                  {type === 'community' ? (
                    <>
                      <div className="psh-swz__row">
                        <dt>Uchapishaji</dt>
                        <dd>
                          {draft.publishMode === 'all'
                            ? 'A · Wote'
                            : draft.publishMode === 'approval'
                              ? 'B · Kukaguliwa'
                              : 'C · Wenyeji pekee'}
                        </dd>
                      </div>
                      <div className="psh-swz__row">
                        <dt>Media ya umma</dt>
                        <dd>{draft.globalMedia ? 'Imeruhusiwa' : 'Imezuiwa (msingi)'}</dd>
                      </div>
                    </>
                  ) : null}
                  <div className="psh-swz__row">
                    <dt>Description</dt>
                    <dd>{draft.purpose || '—'}</dd>
                  </div>
                  <div className="psh-swz__row">
                    <dt>Language</dt>
                    <dd>{settings.language}</dd>
                  </div>
                  <div className="psh-swz__row">
                    <dt>Visibility</dt>
                    <dd>{visibilityRow}</dd>
                  </div>
                  <div className="psh-swz__row">
                    <dt>Settings</dt>
                    <dd>
                      {settingLines.map((l) => (
                        <span key={l} className="psh-swz__rowLine">
                          {l}
                        </span>
                      ))}
                    </dd>
                  </div>
                </dl>
              </div>
              <p className="psh-swz__notice">
                <IconShield size={16} aria-hidden="true" />
                {noticeCopy}
              </p>
            </div>
          ) : null}

          {/* ── Foot ───────────────────────────────────────── */}
          <div className="psh-swz__foot">
            <Button variant="ghost" onClick={goBack}>
              ← Back
            </Button>
            <p className="psh-swz__hint">
              {stepKey === 'info' && !infoOk
                ? type === 'community'
                  ? 'Jaza jina (3+) na handle inayopatikana.'
                  : 'Jaza jina, kategoria' + (type === 'channel' ? ' na handle.' : '.')
                : `Hatua ${step} kati ya ${stepKeys.length}`}
            </p>
            {stepKey === 'review' ? (
              <Button variant="primary" onClick={create} disabled={!infoOk || busy} loading={busy}>
                Create {TYPE_LABEL[type] || 'Space'}
              </Button>
            ) : stepKey === 'type' ? (
              <Button variant="primary" onClick={goNext} disabled={!step1Ok}>
                Continue →
              </Button>
            ) : (
              <Button
                variant="primary"
                onClick={goNext}
                disabled={stepKey === 'info' ? !infoOk : false}
              >
                Next →
              </Button>
            )}
          </div>
        </>
      )}
    </div>
  )
}
