import { chatService } from '../src/services/chatService.js'
import { feedService } from '../src/services/feedService.js'
import { evaluateGroupPermission, evaluateSensitiveContent, heldActions, normalizeGovernance } from '../src/config/groupGovernance.js'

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

const settings = { stageConfig: { governance: normalizeGovernance({}) } }
ok(evaluateGroupPermission({ role: 'admin', status: 'active', userId: 'a', settings, action: 'group.ownership.transfer' }).decision === 'DENIED', 'Admin cannot transfer ownership')
ok(evaluateGroupPermission({ role: 'owner', status: 'active', userId: 'me', settings, action: 'group.ownership.transfer' }).decision === 'ALLOWED', 'Owner can transfer')
ok(evaluateGroupPermission({ role: 'admin', status: 'active', userId: 'a', settings, permissions: null, action: 'group.admins.appoint' }).decision === 'DENIED', 'Null-permission admin cannot appoint')
ok(evaluateGroupPermission({ role: 'moderator', status: 'active', userId: 'm', settings, action: 'group.admins.appoint' }).decision === 'DENIED', 'Moderator cannot appoint admins')
ok(evaluateGroupPermission({ role: 'member', status: 'active', userId: 'u', settings, action: 'group.transparency.view' }).decision === 'ALLOWED', 'Member sees transparency')
ok(evaluateGroupPermission({ role: 'member', status: 'left', userId: 'u', settings, action: 'group.transparency.view' }).decision === 'ROLE_INACTIVE', 'Inactive role denied')

const hybrid = normalizeGovernance({
  grants: {
    a: {
      status: 'active',
      sections: ['membership'],
      actions: { 'group.chat.video.manage': 'allow', 'group.chat.files.manage': 'deny', 'group.privacy.manage': 'approval' },
    },
  },
})
const hs = { stageConfig: { governance: hybrid } }
ok(evaluateGroupPermission({ role: 'admin', userId: 'a', settings: hs, action: 'group.members.invite' }).reason === 'section_grant', 'Section grant covers invite')
ok(evaluateGroupPermission({ role: 'admin', userId: 'a', settings: hs, action: 'group.chat.video.manage' }).decision === 'ALLOWED', 'Action grant allows video')
ok(evaluateGroupPermission({ role: 'admin', userId: 'a', settings: hs, action: 'group.chat.files.manage' }).decision === 'RESTRICTED', 'Explicit deny beats nothing else')
ok(evaluateGroupPermission({ role: 'admin', userId: 'a', settings: hs, action: 'group.privacy.manage' }).decision === 'APPROVAL_REQUIRED', 'Approval required')
ok(!heldActions(hybrid, 'a').includes('group.ownership.transfer'), 'Protected action not inherited from sections')

const expired = normalizeGovernance({
  grants: { a: { status: 'active', sections: ['membership'], expiresAt: '2020-01-01T00:00:00.000Z' } },
})
ok(evaluateGroupPermission({ role: 'admin', userId: 'a', settings: { stageConfig: { governance: expired } }, action: 'group.members.invite', now: new Date('2026-01-01') }).decision === 'TEMPORARILY_EXPIRED', 'Expired grant denied at check time')

ok(evaluateSensitiveContent({ text: 'password: hunter2' }).decision === 'QUARANTINED', 'Credential pattern quarantined')
ok(evaluateSensitiveContent({ text: 'kill yourself' }).decision === 'BLOCKED', 'Platform blocks direct harm')
ok(evaluateSensitiveContent({ text: 'Habari za Dar' }).decision === 'ALLOW', 'Ordinary text allowed')
ok(evaluateSensitiveContent({ text: 'anything', policy: { blockProhibited: false } }).decision !== 'BLOCKED', 'Client cannot disable platform block via false flag on clear text')
ok(evaluateSensitiveContent({ text: 'password: hunter2', policy: { blockProhibited: false } }).decision === 'QUARANTINED', 'Platform block ignores owner opt-out')

const created = await chatService.createGroup({
  name: 'Governance Group',
  members: ['juma', 'amina'],
  type: 'normal',
})
ok(created.settings?.stageConfig?.governance?.policies?.strictDelegation === true, 'New groups are strict')
const view = await chatService.governance.get(created.id)
ok(view.sections.includes('ownership') && view.sections.includes('sensitive'), 'Owner sees governance sections')

const members = await chatService.getGroupMembers(created.id)
const target = members.find((m) => !m.isMe)
await chatService.governance.appointAdmin(created.id, target.userId, 'limited')
const after = await chatService.governance.get(created.id)
ok(after.governance.grants[target.userId]?.template === 'limited', 'Limited template stored')
ok(after.governance.audit.some((e) => e.type === 'admin.appointed'), 'Appointment audited')

let other = null
try {
  await chatService.governance.updateGrants(created.id, 'missing-user', { sections: ['admins'] })
} catch (e) { other = e }
ok(!!other, 'Unknown grant target rejected', other?.code || 'none')

const safety = await chatService.sendMessage(created.id, { text: 'password: hunter2' }).then(() => null).catch((e) => e)
ok(safety?.code === 'content_blocked', 'Send path enforces sensitive content')
const fine = await chatService.sendMessage(created.id, { text: 'Mkutano kesho' })
ok(!!fine?.message?.id, 'Ordinary group message still sends')


await chatService.governance.setAdminLead(created.id, target.userId)
const lead = await chatService.governance.get(created.id)
ok(lead.governance.adminLead === target.userId, 'Admin Lead set without extra permission keys')
ok(!lead.governance.grants[target.userId]?.sections?.includes('ownership'), 'Lead grant has no ownership section')

const req = await chatService.governance.requestApproval(created.id, { action: 'group.members.remove', targetId: 'amina', reason: 'test' })
let replay = null
const first = await chatService.governance.decideApproval(created.id, req.id, 'approved')
try { await chatService.governance.decideApproval(created.id, req.id, 'approved') } catch (e) { replay = e }
ok(first.executed === true && replay?.code === 'not_found', 'Approval executes once')

let emergOwner = null
try {
  await chatService.governance.grantEmergency(created.id, target.userId)
} catch (e) { emergOwner = e }
ok(emergOwner?.code === 'not_found', 'Emergency grant without a case is denied')

await chatService.groupTransferOwnership(created.id, target.userId)
const asFormer = await chatService.updateGroupSettings(created.id, {
  stageConfig: { governance: { grants: { me: { sections: ['admins'], status: 'active', actions: { 'group.ownership.transfer': 'allow' } } } } },
}).then(() => 'wrote').catch((e) => e.code)
ok(asFormer === 'governance_denied', 'Former owner cannot rewrite governance', asFormer)
const afterTransfer = await chatService.getGroupMembers(created.id)
ok(afterTransfer.find((m) => m.isMe)?.role === 'admin' && afterTransfer.find((m) => m.userId === target.userId)?.role === 'owner', 'Transfer is atomic in the member rows')
const leadAfter = await chatService.governance.get(created.id)
ok(leadAfter.me.role === 'admin', 'Session actor is no longer owner')




const memberView = evaluateGroupPermission({ role: 'member', userId: 'u', settings, action: 'group.audit.view' })
ok(memberView.decision === 'DENIED', 'Member cannot read confidential audit')
const leadPerm = evaluateGroupPermission({
  role: 'admin', userId: 'lead', settings: { stageConfig: { governance: normalizeGovernance({ adminLead: 'lead', grants: { lead: { status: 'active', sections: ['membership'], actions: {} } } }) } },
  action: 'group.ownership.transfer',
})
ok(leadPerm.decision === 'DENIED', 'Admin Lead designation does not grant ownership')
const selfEsc = evaluateGroupPermission({
  role: 'admin', userId: 'a', settings: hs, action: 'group.governance.delegate',
})
ok(selfEsc.decision === 'DENIED', 'Membership section does not include delegation')
ok(evaluateSensitiveContent({ text: 'kill yourself', policy: { blockProhibited: false } }).decision === 'BLOCKED', 'Harm phrase stays blocked if policy flag is false')

let blockedComment = null
try { await feedService.addComment('p1', 'password: hunter2') } catch (e) { blockedComment = e }
ok(blockedComment?.code === 'content_blocked', 'Comments use the same safety decision', blockedComment?.code || 'none')

console.log(`\n${pass}/${pass + fail} zimepita`)
if (fail) process.exit(1)
