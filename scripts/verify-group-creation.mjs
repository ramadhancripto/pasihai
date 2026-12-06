// Universal Group Creation — unit + repository checks (no browser).
import { mockChatRepository } from '../src/data/repositories/chatRepository.js'
import { mockGunduaRepository } from '../src/data/repositories/gunduaRepository.js'
import { normalizeDraftSettings, settingsToRow } from '../src/data/repositories/groupSettingsShape.js'
import { groupCan } from '../src/config/groupPermissions.js'
import {
  defaultStageConfig,
  accessSummary,
  validateCrossStage,
  JOIN_RULE_TO_METHOD,
  roleTemplateGrants,
  ADMIN_PERMISSION_ROWS,
} from '../src/config/groupCreationStages.js'
import { shouldDeliver, inQuietHours, personalPrefsFromGroupDefault } from '../src/config/groupNotificationPolicy.js'
import { initMemberNotifPrefs, readMemberNotifPrefs } from '../src/data/groupMemberPrefs.js'

let pass = 0
let fail = 0
const ok = (cond, label, extra = '') => {
  if (cond) {
    pass += 1
    console.log(`✓ ${label}`)
  } else {
    fail += 1
    console.log(`✗ ${label}${extra ? ` — ${extra}` : ''}`)
  }
}

const cfg = defaultStageConfig()
ok(cfg.roles.admin.includes('manage_members') && !cfg.roles.admin.includes('edit_settings'), 'Stage 5 defaults: members on, settings off')
ok(!cfg.roles.admin.includes('manage_roles') && cfg.roles.moderator.includes('moderate_messages'), 'Stage 5: roles off, moderator moderate on')
ok(cfg.chat.chatEnabled === true && cfg.chat.editPolicy === 'author', 'Stage 6 recommended defaults')
ok(cfg.notifications.newMemberDefault === 'all', 'Stage 8 new-member default')

const sums = ['public', 'private'].flatMap((privacy) =>
  ['discoverable', 'hidden'].flatMap((discoverability) =>
    ['open', 'approval', 'invite_only'].map((joinRule) => accessSummary({ privacy, discoverability, joinRule })),
  ),
)
ok(sums.length === 12, 'Access summary covers 12 combinations', String(sums.length))
ok(sums.every((s) => s.privacy && s.discoverability && s.joining && s.lines.length), 'Every summary has effective lines')

ok(JOIN_RULE_TO_METHOD.open === 'direct' && JOIN_RULE_TO_METHOD.approval === 'request' && JOIN_RULE_TO_METHOD.invite_only === 'invite', 'Join rules map onto 033 enums')

const bad = validateCrossStage({ privacy: 'nope', discoverability: 'hidden', joinRule: 'approval', stageConfig: cfg })
ok(!!bad.privacy, 'Invalid privacy is rejected')
const custom = validateCrossStage({
  privacy: 'private',
  discoverability: 'hidden',
  joinRule: 'approval',
  rules: '  ',
  stageConfig: { ...cfg, safety: { ...cfg.safety, rulesMode: 'custom' } },
})
ok(!!custom.customRules, 'Custom rules require text')

const draft = normalizeDraftSettings({
  name: '  A  ',
  privacy: 'public',
  discoverability: 'discoverable',
  joinMethod: 'direct',
  whoCanReply: 'admins_moderators',
  whoCanReact: 'none',
  stageConfig: cfg,
}, { type: 'normal', memberLimit: 1024 })
ok(draft.discoverability === 'discoverable' && draft.stageConfig.chat.chatEnabled === true, 'normalize keeps discoverability + stageConfig')
const row = settingsToRow(draft)
ok(row.discoverability === 'discoverable' && row.stage_config?.roles && row.who_can_reply === 'admins_moderators' && row.who_can_react === 'none', 'settingsToRow maps 043 columns')

const base = { status: 'active', kind: 'group', groupType: 'normal' }
ok(groupCan({ ...base, role: 'member', settings: { whoCanReply: 'all', stageConfig: { chat: { chatEnabled: false } } }, action: 'send_message' }) === false, 'Chat off denies send')
ok(groupCan({ ...base, role: 'member', settings: { whoCanReply: 'all', stageConfig: { chat: { mediaPolicy: 'text' } } }, action: 'send_media' }) === false, 'Text policy denies media')
ok(groupCan({ ...base, role: 'moderator', settings: { whoCanReply: 'admins_moderators' }, action: 'send_message' }) === true, 'Moderator can send under admins_moderators')
ok(groupCan({ ...base, role: 'member', settings: { whoCanReply: 'admins_moderators' }, action: 'send_message' }) === false, 'Member cannot send under admins_moderators')
ok(groupCan({ ...base, role: 'admin', settings: { whoCanReact: 'none' }, action: 'react_to_message' }) === false, 'Reactions none denies admin react')
ok(groupCan({ ...base, role: 'owner', settings: { whoCanReply: 'admins', stageConfig: { chat: { chatEnabled: false } } }, action: 'send_message' }) === true, 'Owner retains send authority in JS mirror')

const adminTpl = roleTemplateGrants(cfg, 'admin')
ok(adminTpl.length === ADMIN_PERMISSION_ROWS.filter((r) => r.defaultOn).length, 'Admin template matches recommended rows')
ok(roleTemplateGrants(cfg, 'member') === null, 'Member has no creation template')

const prefs = personalPrefsFromGroupDefault({ newMemberDefault: 'muted', mentions: true })
ok(prefs.level === 'muted' && prefs.initialized, 'Muted default initializes personal prefs')
const seen = new Set(['e1'])
ok(shouldDeliver({ group: cfg.notifications, personal: prefs, category: 'messages', eventId: 'e1', seen }).reason === 'duplicate', 'Duplicate event suppressed')
ok(shouldDeliver({ group: cfg.notifications, personal: prefs, category: 'messages', eventId: 'e2', seen }).reason === 'personal_muted', 'Muted personal pref blocks ordinary messages')
ok(shouldDeliver({ group: cfg.notifications, personal: prefs, category: 'safety', mandatory: true, eventId: 'e3', seen }).deliver === true, 'Mandatory safety still delivers')
const night = new Date('2026-11-24T20:30:00Z') // 23:30 in Africa/Dar_es_Salaam (UTC+3)
ok(inQuietHours({ enabled: true, start: '22:00', end: '07:00', timeZone: 'Africa/Dar_es_Salaam' }, night) === true, 'Quiet hours cross midnight')
ok(inQuietHours({ enabled: true, start: '22:00', end: '07:00', timeZone: 'Africa/Dar_es_Salaam' }, new Date('2026-11-24T10:00:00Z')) === false, 'Outside quiet hours')

const first = initMemberNotifPrefs('conv-test', 'user-a', { newMemberDefault: 'important' })
const second = initMemberNotifPrefs('conv-test', 'user-a', { newMemberDefault: 'all' })
ok(first.created === true && second.created === false && readMemberNotifPrefs('conv-test', 'user-a').level === 'important', 'Defaults apply once and do not overwrite')

const created = await mockChatRepository.createGroup({
  name: 'Hidden Test Group',
  members: ['juma'],
  tone: 'green',
  settings: normalizeDraftSettings({
    privacy: 'private',
    discoverability: 'hidden',
    joinMethod: 'request',
    stageConfig: cfg,
  }, { type: 'normal', memberLimit: 1024 }),
  parentContext: { type: 'community', spaceId: 'darTechHub', label: 'Dar Tech Hub', visibility: 'public' },
})
ok(!!created.id && created.ownerId === 'me', 'Mock create assigns owner')
ok(created.settings.discoverability === 'hidden', 'Hidden persisted on settings')
const listings = mockChatRepository.listDiscoverableGroupListings()
ok(!listings.some((g) => g.id === created.id), 'Hidden group excluded from public listings')
const parentGroups = mockChatRepository.listGroupsForParent('darTechHub')
ok(parentGroups.some((g) => g.id === created.id), 'Hidden group still linked to parent community')

const pub = await mockChatRepository.createGroup({
  name: 'Listed Private Group',
  members: ['amina'],
  settings: normalizeDraftSettings({
    privacy: 'private',
    discoverability: 'discoverable',
    joinMethod: 'invite',
    purpose: 'SIRI-PURPOSE',
    stageConfig: cfg,
  }, { type: 'normal', memberLimit: 1024 }),
})
const listed = mockChatRepository.listDiscoverableGroupListings().find((g) => g.id === pub.id)
ok(!!listed && listed.purpose === '' && listed.visibility === 'private', 'Private+Discoverable listing hides purpose')
const found = await mockGunduaRepository.search('Listed Private')
ok((found.groups || []).some((g) => g.id === pub.id), 'Gundua search can list private+discoverable by name')
ok(!(found.groups || []).some((g) => String(g.purpose || '').includes('SIRI')), 'Search result has no private purpose')
const hiddenSearch = await mockGunduaRepository.search('Hidden Test Group')
ok(!(hiddenSearch.groups || []).some((g) => g.id === created.id), 'Hidden group absent from ordinary search')

console.log(`\n${pass}/${pass + fail} zimepita`)
if (fail) process.exit(1)
