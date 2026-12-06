// ══════════════════════════════════════════════════════════════
// Group Governance — huduma moja juu ya chatRepository.
// Hakuna jedwali jipya: stage_config.governance.
// Mabadiliko nyeti ni ya Owner (au grant isiyolindwa).
// Utekelezaji wa idhini ni whitelist, si eval ya ombi la mteja.
// ══════════════════════════════════════════════════════════════

import { chatRepository } from '../data/repositories/index.js'
import {
  ADMIN_TEMPLATES,
  PROTECTED_ACTIONS,
  evaluateGroupPermission,
  heldActions,
  normalizeGovernance,
  sectionActions,
  visibleSections,
} from '../config/groupGovernance.js'

function deny(message, code = 'forbidden') {
  const e = new Error(message)
  e.code = code
  return e
}

async function load(convId) {
  const [settings, members] = await Promise.all([
    chatRepository.getGroupSettings(convId),
    chatRepository.getGroupMembers(convId),
  ])
  if (!settings) throw deny('Mipangilio ya kikundi haipatikani.', 'not_found')
  const me = (members || []).find((m) => m.isMe) || null
  const gov = normalizeGovernance(settings.stageConfig?.governance)
  return { settings, members: members || [], me, gov }
}

function actorCtx(bag, extra = {}) {
  return {
    role: bag.me?.role || null,
    status: bag.me?.status || 'active',
    userId: bag.me?.userId || 'me',
    settings: { ...bag.settings, stageConfig: { ...(bag.settings.stageConfig || {}), governance: bag.gov } },
    permissions: bag.me?.permissions ?? null,
    ...extra,
  }
}

function must(bag, action, message) {
  const res = evaluateGroupPermission({ ...actorCtx(bag), action })
  if (res.decision !== 'ALLOWED') throw deny(message || 'Huna ruhusa ya kitendo hiki.', res.decision.toLowerCase())
  return res
}

function appendAudit(gov, event) {
  const row = {
    id: `ga-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    at: new Date().toISOString(),
    outcome: 'ok',
    ...event,
  }
  return { ...gov, audit: [...(gov.audit || []), row].slice(-80) }
}

async function persist(convId, settings, gov, summary) {
  const versions = [
    ...(gov.versions || []),
    { n: (gov.versions?.length || 0) + 1, at: new Date().toISOString(), summary, actor: 'me' },
  ].slice(-20)
  const next = { ...gov, versions }
  const stageConfig = { ...(settings.stageConfig || {}), governance: next }
  await chatRepository.updateGroupSettings(convId, { stageConfig })
  return next
}

function member(bag, userId) {
  return bag.members.find((m) => m.userId === userId) || null
}

export const groupGovernanceService = {
  async get(convId) {
    const bag = await load(convId)
    const ctx = actorCtx(bag)
    return {
      governance: bag.gov,
      me: bag.me,
      members: bag.members,
      sections: visibleSections(ctx),
      catalogueSections: visibleSections({ ...ctx, role: 'owner' }).length,
    }
  },

  async evaluate(convId, action) {
    const bag = await load(convId)
    return evaluateGroupPermission({ ...actorCtx(bag), action })
  },

  async appointAdmin(convId, userId, templateId = 'recommended') {
    const bag = await load(convId)
    must(bag, 'group.admins.appoint', 'Ni Owner au mwenye ruhusa dhahiri anayeweza kuteua Admin.')
    const target = member(bag, userId)
    if (!target || target.status !== 'active') throw deny('Mwanachama hayupo.', 'not_found')
    if (target.role === 'owner') throw deny('Hauwezi kubadilisha Owner.', 'owner_protected')
    if (target.userId === bag.me?.userId) throw deny('Hauwezi kujiteua.', 'self')
    const template = ADMIN_TEMPLATES[templateId] || ADMIN_TEMPLATES.recommended
    const grant = {
      sections: [...template.sections],
      actions: Object.fromEntries(template.actions.map((id) => [id, 'allow'])),
      status: 'active',
      expiresAt: null,
      template: templateId,
      at: new Date().toISOString(),
    }
    if (bag.me?.role !== 'owner') {
      const mine = new Set(heldActions(bag.gov, bag.me.userId))
      const asked = [...grant.sections.flatMap(sectionActions), ...template.actions]
      if (asked.some((id) => PROTECTED_ACTIONS.includes(id) || !mine.has(id))) {
        throw deny('Huwezi kumpa mtu ruhusa usiyonayo.', 'escalation')
      }
    }
    await chatRepository.groupSetMember(convId, userId, { role: 'admin' })
    const gov = appendAudit(
      { ...bag.gov, grants: { ...bag.gov.grants, [userId]: grant } },
      { type: 'admin.appointed', actor: bag.me?.userId, target: userId, next: templateId },
    )
    return persist(convId, bag.settings, gov, `Admin ${userId} · ${templateId}`)
  },

  async updateGrants(convId, userId, patch = {}) {
    const bag = await load(convId)
    must(bag, 'group.governance.delegate', 'Huwezi kugawa ruhusa.')
    if (userId === bag.me?.userId && bag.me?.role !== 'owner') {
      throw deny('Hauwezi kujiongezea ruhusa.', 'self')
    }
    const target = member(bag, userId)
    if (!target || target.role === 'owner') throw deny('Lengo si halali.', 'owner_protected')
    const prev = bag.gov.grants[userId] || { sections: [], actions: {}, status: 'active' }
    const sections = Array.isArray(patch.sections) ? patch.sections.filter((id) => sectionActions(id).length || id === 'moderators') : prev.sections
    const actions = { ...(prev.actions || {}) }
    for (const [id, state] of Object.entries(patch.actions || {})) {
      if (PROTECTED_ACTIONS.includes(id)) throw deny('Kitendo hiki kinamilikiwa na Owner.', 'owner_protected')
      if (!['allow', 'deny', 'approval'].includes(state)) throw deny('Hali ya ruhusa si halali.', 'validation')
      actions[id] = state
    }
    if (bag.me?.role !== 'owner') {
      const mine = new Set(heldActions(bag.gov, bag.me.userId))
      const giving = [
        ...sections.flatMap(sectionActions),
        ...Object.entries(actions).filter(([, s]) => s === 'allow').map(([id]) => id),
      ]
      if (giving.some((id) => !mine.has(id))) throw deny('Huwezi kugawa ruhusa usiyonayo.', 'escalation')
    }
    const grant = {
      ...prev,
      sections,
      actions,
      expiresAt: patch.expiresAt === undefined ? prev.expiresAt || null : patch.expiresAt,
      status: patch.status || prev.status || 'active',
      reason: patch.reason || prev.reason || '',
    }
    const gov = appendAudit(
      { ...bag.gov, grants: { ...bag.gov.grants, [userId]: grant } },
      { type: 'grant.updated', actor: bag.me?.userId, target: userId, prev: prev.sections, next: sections },
    )
    return persist(convId, bag.settings, gov, `Ruhusa ${userId}`)
  },

  async setAdminLead(convId, userId) {
    const bag = await load(convId)
    must(bag, 'group.adminlead.appoint', 'Ni Owner pekee anayeteua Admin Lead.')
    if (userId) {
      const target = member(bag, userId)
      if (!target || target.role !== 'admin') throw deny('Admin Lead lazima awe Admin aliyeteuliwa.', 'validation')
    }
    const gov = appendAudit(
      { ...bag.gov, adminLead: userId || null },
      { type: 'adminlead.set', actor: bag.me?.userId, target: userId || null, prev: bag.gov.adminLead },
    )
    return persist(convId, bag.settings, gov, userId ? `Admin Lead ${userId}` : 'Admin Lead ameondolewa')
  },

  async suspendAuthority(convId, userId, on = true) {
    const bag = await load(convId)
    must(bag, 'group.admins.suspend', 'Huwezi kusimamisha mamlaka.')
    const prev = bag.gov.grants[userId]
    if (!prev) throw deny('Hana mgao wa ruhusa.', 'not_found')
    const grant = { ...prev, status: on ? 'suspended' : 'active' }
    const gov = appendAudit(
      { ...bag.gov, grants: { ...bag.gov.grants, [userId]: grant } },
      { type: on ? 'authority.suspended' : 'authority.restored', actor: bag.me?.userId, target: userId },
    )
    return persist(convId, bag.settings, gov, on ? `Mamlaka imesimamishwa ${userId}` : `Mamlaka imerudishwa ${userId}`)
  },

  async removeAdmin(convId, userId) {
    const bag = await load(convId)
    must(bag, 'group.admins.remove', 'Huwezi kuondoa Admin.')
    const target = member(bag, userId)
    if (!target || target.role === 'owner') throw deny('Owner haondolewi hapa.', 'owner_protected')
    await chatRepository.groupSetMember(convId, userId, { role: 'member' })
    const grants = { ...bag.gov.grants }
    delete grants[userId]
    const gov = appendAudit(
      { ...bag.gov, grants, adminLead: bag.gov.adminLead === userId ? null : bag.gov.adminLead },
      { type: 'admin.removed', actor: bag.me?.userId, target: userId },
    )
    return persist(convId, bag.settings, gov, `Admin ameondolewa ${userId} — uanachama umebaki`)
  },

  async appointModerator(convId, userId) {
    const bag = await load(convId)
    must(bag, 'group.moderators.manage', 'Huwezi kuteua Moderator.')
    const target = member(bag, userId)
    if (!target || target.role === 'owner') throw deny('Lengo si halali.', 'owner_protected')
    await chatRepository.groupSetMember(convId, userId, { role: 'moderator' })
    const grant = {
      sections: ['moderators'],
      actions: { 'sensitive_content.review': 'allow' },
      status: 'active',
      expiresAt: null,
    }
    const gov = appendAudit(
      { ...bag.gov, grants: { ...bag.gov.grants, [userId]: grant } },
      { type: 'moderator.appointed', actor: bag.me?.userId, target: userId },
    )
    return persist(convId, bag.settings, gov, `Moderator ${userId}`)
  },

  async requestApproval(convId, { action, targetId = null, reason = '' } = {}) {
    const bag = await load(convId)
    must(bag, 'group.approvals.request', 'Huwezi kuomba idhini.')
    if (PROTECTED_ACTIONS.includes(action)) throw deny('Kitendo hiki hakipitishwi kwa idhini ya Admin.', 'owner_protected')
    const row = {
      id: `apr-${Date.now().toString(36)}`,
      action,
      targetId,
      reason: String(reason || '').slice(0, 280),
      by: bag.me?.userId,
      status: 'pending',
      at: new Date().toISOString(),
      expiresAt: new Date(Date.now() + 7 * 86400000).toISOString(),
    }
    const gov = appendAudit(
      { ...bag.gov, approvals: [...bag.gov.approvals, row].slice(-40) },
      { type: 'approval.requested', actor: bag.me?.userId, target: targetId, next: action },
    )
    await persist(convId, bag.settings, gov, `Ombi ${action}`)
    return row
  },

  async decideApproval(convId, requestId, decision) {
    const bag = await load(convId)
    must(bag, 'group.approvals.review', 'Huwezi kuamua ombi hili.')
    const row = bag.gov.approvals.find((a) => a.id === requestId)
    if (!row || row.status !== 'pending') throw deny('Ombi halipo au limekwisha.', 'not_found')
    if (Date.parse(row.expiresAt) <= Date.now()) throw deny('Ombi limeisha muda.', 'expired')
    if (bag.gov.policies.separationOfDuties && row.by === bag.me?.userId && bag.me?.role !== 'owner') {
      throw deny('Huwezi kujithibitishia ombi lako.', 'separation')
    }
    if (PROTECTED_ACTIONS.includes(row.action)) throw deny('Idhini haiwezi kuvuka ulinzi wa Owner.', 'owner_protected')
    const status = decision === 'approved' ? 'approved' : 'rejected'
    let executed = false
    if (status === 'approved' && row.action === 'group.members.remove' && row.targetId) {
      await chatRepository.groupSetMember(convId, row.targetId, { status: 'left' })
      executed = true
    }
    const approvals = bag.gov.approvals.map((a) =>
      a.id === requestId ? { ...a, status: executed ? 'executed' : status, decidedBy: bag.me?.userId, decidedAt: new Date().toISOString() } : a,
    )
    const gov = appendAudit(
      { ...bag.gov, approvals },
      { type: 'approval.decided', actor: bag.me?.userId, target: row.targetId, next: status, ref: requestId },
    )
    await persist(convId, bag.settings, gov, `Uamuzi ${status}`)
    return { status: executed ? 'executed' : status, executed }
  },

  async setContentPolicy(convId, content) {
    const bag = await load(convId)
    must(bag, 'group.media.policy.manage', 'Huwezi kubadilisha sera ya maudhui.')
    const gov = appendAudit(
      { ...bag.gov, content: { ...(bag.gov.content || {}), ...content } },
      { type: 'content.policy', actor: bag.me?.userId, next: Object.keys(content || {}) },
    )
    return persist(convId, bag.settings, gov, 'Sera ya maudhui')
  },

  async setPolicies(convId, policies) {
    const bag = await load(convId)
    must(bag, 'group.governance.policies', 'Huwezi kubadilisha sera za utawala.')
    const next = { ...bag.gov.policies, ...policies, ownershipProtected: true }
    const gov = appendAudit(
      { ...bag.gov, policies: next },
      { type: 'policy.updated', actor: bag.me?.userId, prev: bag.gov.policies.separationOfDuties, next: next.separationOfDuties },
    )
    return persist(convId, bag.settings, gov, 'Sera za utawala')
  },

  async openDispute(convId, { category = 'authority', summary = '' } = {}) {
    const bag = await load(convId)
    must(bag, 'group.disputes.open', 'Huwezi kufungua kesi.')
    const row = {
      id: `dsp-${Date.now().toString(36)}`,
      category,
      summary: String(summary || '').slice(0, 400),
      by: bag.me?.userId,
      status: 'submitted',
      at: new Date().toISOString(),
      investigator: null,
    }
    const gov = appendAudit(
      { ...bag.gov, disputes: [...bag.gov.disputes, row] },
      { type: 'dispute.opened', actor: bag.me?.userId, ref: row.id },
    )
    await persist(convId, bag.settings, gov, `Kesi ${row.id}`)
    return row
  },

  async resolveDispute(convId, id, outcome = 'resolved') {
    const bag = await load(convId)
    must(bag, 'group.disputes.review', 'Huwezi kutatua kesi.')
    const row = bag.gov.disputes.find((d) => d.id === id)
    if (!row) throw deny('Kesi haipo.', 'not_found')
    if (row.by === bag.me?.userId && bag.me?.role !== 'owner') {
      throw deny('Huwezi kujichunguza.', 'conflict')
    }
    const disputes = bag.gov.disputes.map((d) =>
      d.id === id ? { ...d, status: outcome, investigator: bag.me?.userId, closedAt: new Date().toISOString() } : d,
    )
    const gov = appendAudit(
      { ...bag.gov, disputes },
      { type: 'dispute.closed', actor: bag.me?.userId, ref: id, next: outcome },
    )
    return persist(convId, bag.settings, gov, `Kesi ${outcome}`)
  },

  async openEmergency(convId, { reason = '', scope = [] } = {}) {
    const bag = await load(convId)
    must(bag, 'group.emergency.open', 'Huwezi kufungua dharura.')
    const safeScope = (scope || []).filter((id) => !PROTECTED_ACTIONS.includes(id)).slice(0, 6)
    const row = {
      id: `em-${Date.now().toString(36)}`,
      reason: String(reason || '').slice(0, 280),
      scope: safeScope,
      by: bag.me?.userId,
      status: 'pending',
      at: new Date().toISOString(),
    }
    const gov = appendAudit(
      { ...bag.gov, emergency: { ...bag.gov.emergency, active: row } },
      { type: 'emergency.opened', actor: bag.me?.userId, ref: row.id },
    )
    await persist(convId, bag.settings, gov, `Dharura ${row.id}`)
    return row
  },

  async grantEmergency(convId, userId) {
    const bag = await load(convId)
    must(bag, 'group.emergency.grant', 'Ni Owner pekee anayethibitisha ufikiaji wa dharura.')
    const active = bag.gov.emergency?.active
    if (!active || active.status === 'closed') throw deny('Hakuna kesi ya dharura.', 'not_found')
    if ((active.scope || []).some((id) => PROTECTED_ACTIONS.includes(id))) {
      throw deny('Dharura haiwezi kuhamisha umiliki.', 'owner_protected')
    }
    const expiresAt = new Date(Date.now() + 4 * 3600000).toISOString()
    const grant = {
      sections: [],
      actions: Object.fromEntries((active.scope || []).map((id) => [id, 'allow'])),
      status: 'active',
      expiresAt,
      reason: `emergency:${active.id}`,
    }
    const emergency = {
      active: { ...active, status: 'active', grantedTo: userId, expiresAt },
      history: [...(bag.gov.emergency.history || []), { ...active, status: 'active', grantedTo: userId }],
    }
    const gov = appendAudit(
      { ...bag.gov, grants: { ...bag.gov.grants, [userId]: grant }, emergency },
      { type: 'emergency.granted', actor: bag.me?.userId, target: userId, ref: active.id },
    )
    return persist(convId, bag.settings, gov, `Dharura imepewa ${userId} hadi ${expiresAt}`)
  },

  async closeEmergency(convId) {
    const bag = await load(convId)
    must(bag, 'group.emergency.grant', 'Ni Owner pekee anayefunga dharura.')
    const active = bag.gov.emergency?.active
    const grants = { ...bag.gov.grants }
    if (active?.grantedTo && grants[active.grantedTo]?.reason?.startsWith('emergency:')) {
      delete grants[active.grantedTo]
    }
    const gov = appendAudit(
      {
        ...bag.gov,
        grants,
        emergency: {
          active: null,
          history: [...(bag.gov.emergency.history || []), active ? { ...active, status: 'closed' } : null].filter(Boolean),
        },
      },
      { type: 'emergency.closed', actor: bag.me?.userId, ref: active?.id },
    )
    return persist(convId, bag.settings, gov, 'Dharura imefungwa')
  },
}
