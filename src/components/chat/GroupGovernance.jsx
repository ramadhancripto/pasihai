// Group Governance workspace — sehemu 18 + Sensitive Content.
// Sehemu zisizoruhusiwa HAZIONEKANI. Engine ni groupGovernanceService.

import { useCallback, useEffect, useState } from 'react'
import { chatService } from '../../services/chatService.js'
import {
  ACTION_CATALOGUE,
  ADMIN_TEMPLATES,
  GOVERNANCE_SECTIONS,
  PROTECTED_ACTIONS,
  summarizeGrants,
} from '../../config/groupGovernance.js'
import { Chip } from '../ui.jsx'
import { IconInfo, IconShield } from '../icons.jsx'

const CONTENT_KINDS = ['text', 'image', 'video', 'audio', 'file', 'link']

function Note({ children }) {
  return (
    <p className="psh-note">
      <IconInfo size={16} /> {children}
    </p>
  )
}

export default function GroupGovernance({ convId, onToast }) {
  const [section, setSection] = useState('ownership')
  const [busy, setBusy] = useState(false)
  const [pick, setPick] = useState('')
  const [template, setTemplate] = useState('recommended')
  const [reason, setReason] = useState('')
  const [data, setData] = useState(null)
  const [error, setError] = useState(null)
  const [loading, setLoading] = useState(true)
  const [revision, setRevision] = useState(0)
  const reload = useCallback(() => setRevision((value) => value + 1), [])

  useEffect(() => {
    let active = true
    setLoading(true)
    setError(null)
    Promise.resolve()
      .then(() => chatService.governance.get(convId))
      .then((result) => { if (active) setData(result) })
      .catch((cause) => {
        if (active) {
          setData(null)
          setError(cause)
        }
      })
      .finally(() => { if (active) setLoading(false) })
    return () => { active = false }
  }, [convId, revision])

  const run = async (fn, done) => {
    if (busy) return
    setBusy(true)
    try {
      await fn()
      onToast?.(done)
      reload()
    } catch (err) {
      onToast?.(err?.message || 'Kitendo hakikufanikiwa.')
    } finally {
      setBusy(false)
    }
  }

  if (loading) return <p className="psh-note" role="status">Inapakia utawala…</p>
  if (error) return (
    <div className="psh-note" role="alert">
      {error.message || 'Utawala haujapatikana.'}
      <button type="button" onClick={reload}>Jaribu tena</button>
    </div>
  )
  if (!data) return null

  const { governance: gov, me, members, sections } = data
  const visible = sections.length ? sections : ['transparency']
  const active = visible.includes(section) ? section : visible[0]
  const admins = members.filter((m) => m.role === 'admin')
  const mods = members.filter((m) => m.role === 'moderator')
  const owner = members.find((m) => m.role === 'owner')
  const eligible = members.filter((m) => m.status === 'active' && m.role !== 'owner' && !m.isMe)
  const isOwner = me?.role === 'owner'
  const lead = members.find((m) => m.userId === gov.adminLead)

  return (
    <div className="psh-gov" data-governance="workspace">
      <header className="psh-gov__head">
        <IconShield size={16} aria-hidden="true" />
        <span>
          <strong>Group Governance</strong>
          <span className="psh-gov__sub">Owner anabaki na mamlaka ya mwisho. Admin Lead si cheo cha juu.</span>
        </span>
      </header>
      <div className="psh-gov__nav" role="tablist" aria-label="Sehemu za utawala">
        {GOVERNANCE_SECTIONS.filter((s) => visible.includes(s.id)).map((s) => (
          <button
            key={s.id}
            type="button"
            role="tab"
            aria-selected={active === s.id}
            className={`psh-gov__tab ${active === s.id ? 'is-on' : ''}`}
            onClick={() => setSection(s.id)}
          >
            {s.label}
          </button>
        ))}
      </div>

      {active === 'ownership' ? (
        <section className="psh-gov__pane">
          <p className="psh-gov__kicker">Ownership</p>
          <p>Owner: <strong>{owner?.isMe ? 'Wewe' : owner?.name || owner?.userId || '—'}</strong></p>
          <p className="psh-gov__hint">Uhamisho wa umiliki uko kwenye Wanachama & roles — unathibitishwa na server, si hapa kwa kubofya tu.</p>
          <ul className="psh-gov__list">
            {PROTECTED_ACTIONS.map((id) => (
              <li key={id}>{id} · Owner pekee</li>
            ))}
          </ul>
        </section>
      ) : null}

      {active === 'admins' ? (
        <section className="psh-gov__pane">
          <p className="psh-gov__kicker">Admins · {admins.length}</p>
          {admins.map((m) => {
            const g = summarizeGrants(gov.grants[m.userId])
            return (
              <div key={m.userId} className="psh-gov__card">
                <strong>{m.isMe ? 'Wewe' : m.name || m.userId}</strong>
                <span className="psh-gov__hint">{g.sections.join(', ') || 'hakuna sehemu'} {g.suspended ? '· imesimamishwa' : ''}</span>
                {isOwner ? (
                  <div className="psh-gov__row">
                    <button type="button" className="psh-btn psh-btn--sm" disabled={busy} onClick={() => run(() => chatService.governance.suspendAuthority(convId, m.userId, !g.suspended), 'Hali ya mamlaka imebadilika')}>
                      {g.suspended ? 'Rudisha' : 'Simamisha'}
                    </button>
                    <button type="button" className="psh-btn psh-btn--sm" disabled={busy} onClick={() => run(() => chatService.governance.removeAdmin(convId, m.userId), 'Admin ameondolewa — bado mwanachama')}>
                      Ondoa cheo
                    </button>
                  </div>
                ) : null}
              </div>
            )
          })}
          {isOwner ? (
            <div className="psh-gov__card">
              <label className="psh-gw-field__hint" htmlFor="gov-admin">Teua Admin</label>
              <select id="gov-admin" className="psh-gw-input" value={pick} onChange={(e) => setPick(e.target.value)}>
                <option value="">Chagua mwanachama</option>
                {eligible.map((m) => (
                  <option key={m.userId} value={m.userId}>{m.name || m.userId} · {m.role}</option>
                ))}
              </select>
              <select className="psh-gw-input" aria-label="Admin template" value={template} onChange={(e) => setTemplate(e.target.value)}>
                {Object.entries(ADMIN_TEMPLATES).map(([id, t]) => (
                  <option key={id} value={id}>{t.label}</option>
                ))}
              </select>
              <button type="button" className="psh-btn psh-btn--primary psh-btn--sm" disabled={busy || !pick} onClick={() => run(() => chatService.governance.appointAdmin(convId, pick, template), 'Admin ameteuliwa kwa template')}>
                Thibitisha uteuzi
              </button>
            </div>
          ) : null}
        </section>
      ) : null}

      {active === 'moderators' ? (
        <section className="psh-gov__pane">
          <p className="psh-gov__kicker">Moderators · {mods.length}</p>
          <Note>Moderator hapati uteuzi wa Admin wala umiliki.</Note>
          {mods.map((m) => (
            <p key={m.userId}>{m.name || m.userId}</p>
          ))}
          {isOwner ? (
            <button type="button" className="psh-btn psh-btn--sm" disabled={busy || !pick} onClick={() => run(() => chatService.governance.appointModerator(convId, pick), 'Moderator ameteuliwa')}>
              Teua Moderator ({pick || 'chagua kwanza kwenye Admins'})
            </button>
          ) : null}
        </section>
      ) : null}

      {active === 'roles' || active === 'delegation' ? (
        <section className="psh-gov__pane">
          <p className="psh-gov__kicker">{active === 'roles' ? 'Catalogue' : 'Hybrid delegation'}</p>
          <Note>Sehemu inatoa vitendo vyake tu. Kitendo kilicholindwa hakijumuishwi. Zuio dhahiri linashinda sehemu.</Note>
          {GOVERNANCE_SECTIONS.filter((s) => s.id !== 'ownership').slice(0, active === 'roles' ? 8 : 19).map((s) => (
            <details key={s.id} className="psh-gov__card">
              <summary>{s.label}</summary>
              <ul className="psh-gov__list">
                {s.actions.map((id) => (
                  <li key={id}>{ACTION_CATALOGUE[id]?.protected ? 'Protected · ' : ''}{id}</li>
                ))}
              </ul>
            </details>
          ))}
          {isOwner && active === 'delegation' && pick ? (
            <button
              type="button"
              className="psh-btn psh-btn--sm psh-btn--primary"
              disabled={busy}
              onClick={() => run(() => chatService.governance.updateGrants(convId, pick, {
                sections: ['membership'],
                actions: { 'group.chat.video.manage': 'allow', 'group.chat.files.manage': 'deny' },
              }), 'Mgao mseto umehifadhiwa')}
            >
              Weka mfano: Membership + video, si files
            </button>
          ) : null}
        </section>
      ) : null}

      {active === 'content' || active === 'sensitive' ? (
        <section className="psh-gov__pane">
          <p className="psh-gov__kicker">{active === 'content' ? 'Content authority' : 'Sensitive content'}</p>
          {active === 'content' ? (
            <>
              <Note>Hakuna skana ya picha/video. Sera hii inatumika wakati wa kutuma. Aina isiyo na sera inafuata ruhusa za zamani.</Note>
              {isOwner ? (
                <button type="button" className="psh-btn psh-btn--sm" disabled={busy} onClick={() => run(() => chatService.governance.setContentPolicy(convId, {
                  file: { owner: 'allow', admin: 'allow', moderator: 'deny', member: 'deny' },
                }), 'Faili kwa wanachama imezuiwa')}>
                  Zuia faili kwa wanachama
                </button>
              ) : null}
              <ul className="psh-gov__list">
                {CONTENT_KINDS.map((k) => (
                  <li key={k}>{k}: {gov.content?.[k] ? JSON.stringify(gov.content[k]) : 'legacy (haijazuiliwa)'}</li>
                ))}
              </ul>
            </>
          ) : (
            <>
              <Note>Uainishaji si AI. Siri, unyanyasaji wa moja kwa moja, na viungo vya wizi vinazuiwa na jukwaa. Owner hawezi kuzima sheria hizi. Picha na video hazichanganuliwi kiotomatiki.</Note>
              <p>Platform block: <Chip tone="green">haiwezi kuzimwa</Chip></p>
              <p>Maombi ya ufikiaji: {gov.sensitive?.requestsEnabled ? 'yamewashwa' : 'yamezimwa'}</p>
            </>
          )}
        </section>
      ) : null}

      {active === 'membership' ? (
        <section className="psh-gov__pane">
          <p className="psh-gov__kicker">Membership governance</p>
          <Note>Kuondoa mwanachama na kubadilisha cheo ni vitendo tofauti. Jumuiya haitoi uanachama wa kikundi.</Note>
          <p>Wanachama hai: {members.filter((m) => m.status === 'active').length}</p>
        </section>
      ) : null}

      {active === 'restrictions' ? (
        <section className="psh-gov__pane">
          <ul className="psh-gov__list">
            <li>Admin hawezi kujiongezea ruhusa.</li>
            <li>Admin hawezi kuhamisha umiliki.</li>
            <li>Admin Lead hana ruhusa zaidi.</li>
            <li>Zuio dhahiri linashinda sehemu nzima.</li>
          </ul>
        </section>
      ) : null}

      {active === 'approvals' ? (
        <section className="psh-gov__pane">
          <p className="psh-gov__kicker">Approvals · {gov.approvals.filter((a) => a.status === 'pending').length} pending</p>
          {gov.approvals.slice(-5).map((a) => (
            <div key={a.id} className="psh-gov__card">
              <strong>{a.action}</strong>
              <span className="psh-gov__hint">{a.status} · {a.by}</span>
              {isOwner && a.status === 'pending' ? (
                <button type="button" className="psh-btn psh-btn--sm" disabled={busy} onClick={() => run(() => chatService.governance.decideApproval(convId, a.id, 'approved'), 'Ombi limeamuliwa')}>
                  Idhinisha
                </button>
              ) : null}
            </div>
          ))}
          <button type="button" className="psh-btn psh-btn--sm" disabled={busy} onClick={() => run(() => chatService.governance.requestApproval(convId, { action: 'group.members.remove', targetId: pick || null, reason }), 'Ombi limehifadhiwa')}>
            Omba idhini
          </button>
        </section>
      ) : null}

      {active === 'audit' ? (
        <section className="psh-gov__pane">
          <p className="psh-gov__kicker">Audit · {gov.audit.length}</p>
          <Note>Admin hawezi kufuta kumbukumbu. Orodha ni ya kuongeza tu.</Note>
          <ul className="psh-gov__list">
            {gov.audit.slice(-8).reverse().map((e) => (
              <li key={e.id}>{e.type} · {e.actor} → {e.target || '—'} · {e.outcome}</li>
            ))}
          </ul>
        </section>
      ) : null}

      {active === 'temporary' ? (
        <section className="psh-gov__pane">
          <Note>Muda unakaguliwa kila ombi, si kwa timer ya kivinjari pekee.</Note>
          {isOwner && pick ? (
            <button type="button" className="psh-btn psh-btn--sm" disabled={busy} onClick={() => run(() => chatService.governance.updateGrants(convId, pick, {
              sections: ['membership'],
              expiresAt: new Date(Date.now() + 3600000).toISOString(),
              reason: 'temporary',
            }), 'Mamlaka ya saa 1 imehifadhiwa')}>
              Mgao wa saa 1
            </button>
          ) : <p className="psh-gov__hint">Chagua mwanachama kwenye Admins kwanza.</p>}
        </section>
      ) : null}

      {active === 'policies' ? (
        <section className="psh-gov__pane">
          <p>Ulinzi wa umiliki: umewashwa, hauwezi kuzimwa.</p>
          <p>Mgawanyo wa majukumu: {gov.policies.separationOfDuties ? 'ndiyo' : 'hapana'}</p>
          {isOwner ? (
            <button type="button" className="psh-btn psh-btn--sm" disabled={busy} onClick={() => run(() => chatService.governance.setPolicies(convId, { separationOfDuties: !gov.policies.separationOfDuties }), 'Sera imehifadhiwa')}>
              Geuza mgawanyo wa majukumu
            </button>
          ) : null}
        </section>
      ) : null}

      {active === 'coordination' ? (
        <section className="psh-gov__pane">
          <p>Admin Lead: <strong>{lead ? (lead.isMe ? 'Wewe' : lead.name || lead.userId) : 'hajateuliwa'}</strong></p>
          <Note>Cheo hiki kinapanga kazi. Hakiongezi ruhusa, hakiamui idhini, wala hakihamishi umiliki.</Note>
          {isOwner ? (
            <button type="button" className="psh-btn psh-btn--sm" disabled={busy || !admins[0]} onClick={() => run(() => chatService.governance.setAdminLead(convId, gov.adminLead ? null : admins[0].userId), 'Admin Lead imesasishwa')}>
              {gov.adminLead ? 'Ondoa Admin Lead' : 'Teua Admin wa kwanza kuwa Lead'}
            </button>
          ) : null}
        </section>
      ) : null}

      {active === 'changes' ? (
        <section className="psh-gov__pane">
          <p className="psh-gov__kicker">Toleo {gov.versions.length}</p>
          <ul className="psh-gov__list">
            {gov.versions.slice(-5).reverse().map((v) => (
              <li key={v.n}>v{v.n} · {v.summary}</li>
            ))}
          </ul>
        </section>
      ) : null}

      {active === 'disputes' ? (
        <section className="psh-gov__pane">
          <textarea className="psh-gw-input" rows={2} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Muhtasari wa kesi" aria-label="Muhtasari wa kesi" />
          <button type="button" className="psh-btn psh-btn--sm" disabled={busy} onClick={() => run(() => chatService.governance.openDispute(convId, { summary: reason || 'Mgogoro wa mamlaka' }), 'Kesi imefunguliwa')}>
            Fungua kesi
          </button>
          {gov.disputes.slice(-4).map((d) => (
            <div key={d.id} className="psh-gov__card">
              <strong>{d.id}</strong>
              <span className="psh-gov__hint">{d.status} · {d.summary}</span>
              {isOwner && d.status === 'submitted' ? (
                <button type="button" className="psh-btn psh-btn--sm" disabled={busy} onClick={() => run(() => chatService.governance.resolveDispute(convId, d.id, 'resolved'), 'Kesi imefungwa')}>
                  Funga
                </button>
              ) : null}
            </div>
          ))}
        </section>
      ) : null}

      {active === 'emergency' ? (
        <section className="psh-gov__pane">
          <Note>Kufungua dharura hakupeani ufikiaji. Owner anathibitisha kwa muda, bila kuhamisha umiliki.</Note>
          <p>Hali: {gov.emergency?.active ? gov.emergency.active.status : 'hakuna'}</p>
          {isOwner ? (
            <div className="psh-gov__row">
              <button type="button" className="psh-btn psh-btn--sm" disabled={busy} onClick={() => run(() => chatService.governance.openEmergency(convId, { reason: reason || 'Owner hayupo kwa muda', scope: ['group.members.view'] }), 'Kesi ya dharura imefunguliwa')}>
                Fungua
              </button>
              <button type="button" className="psh-btn psh-btn--sm" disabled={busy || !pick} onClick={() => run(() => chatService.governance.grantEmergency(convId, pick), 'Ufikiaji wa muda umethibitishwa')}>
                Thibitisha kwa aliyechaguliwa
              </button>
              <button type="button" className="psh-btn psh-btn--sm" disabled={busy} onClick={() => run(() => chatService.governance.closeEmergency(convId), 'Dharura imefungwa')}>
                Funga
              </button>
            </div>
          ) : null}
        </section>
      ) : null}

      {active === 'performance' ? (
        <section className="psh-gov__pane">
          <Note>Hesabu za shughuli, si alama. Wajibu tofauti hailinganishwi kama ubora.</Note>
          <ul className="psh-gov__list">
            {admins.map((m) => (
              <li key={m.userId}>{m.name || m.userId}: {gov.audit.filter((e) => e.actor === m.userId).length} matukio</li>
            ))}
          </ul>
        </section>
      ) : null}

      {active === 'transparency' ? (
        <section className="psh-gov__pane" data-transparency="member">
          <p>Owner: {owner?.isMe ? 'Wewe' : owner?.name || 'Owner'}</p>
          <p>Admins: {admins.length} · Moderators: {mods.length}</p>
          {lead ? <p>Mratibu (Admin Lead): {lead.name || lead.userId} — hana mamlaka zaidi.</p> : null}
          <Note>Majadiliano ya ndani, ushahidi wa kesi, na kumbukumbu za siri hazionyeshwi hapa.</Note>
        </section>
      ) : null}
    </div>
  )
}
