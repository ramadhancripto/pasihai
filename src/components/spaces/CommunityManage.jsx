// ══════════════════════════════════════════════════════════════
// PASIHAI — COMMUNITY CONTROL CENTER (Manage)
//
// Workspace MOJA ya usimamizi — sehemu zinazojitokeza kwa ruhusa
// halisi (mmiliki/wenyeji pekee). Hakuna engine mpya: kila kitu
// hutumia spacesService/contentRepository zilizopo.
//
// SEHEMU: Dashboard · Uanachama (maombi) · Timu & Ruhusa ·
// Utambulisho · Uchapishaji & Vipengele · Faragha · Usalama ·
// Uwazi. (Ownership transfer · approvals · disputes · emergency =
// Phase 2 dependency — si kubuni hapa.)
// ══════════════════════════════════════════════════════════════

import { useState } from 'react'
import useAsyncData from '../../hooks/useAsyncData.js'
import { spacesService } from '../../services/spacesService.js'
import CommunitySettings from './CommunitySettings.jsx'
import { IconCheck, IconClose, IconShield } from '../icons.jsx'

/* Control System — SEHEMU 20 (spec: permission resolution ·
   ownership/admin/moderator lifecycle · delegation · policies ·
   approvals · audit · disputes · emergency · recovery · transparency) */
const SECTIONS = [
  { id: 'dashboard', label: 'Dashboard' },
  { id: 'home', label: 'Nyumbani' },
  { id: 'membership', label: 'Uanachama' },
  { id: 'team', label: 'Timu & Nafasi' },
  { id: 'perms', label: 'Ruhusa' },
  { id: 'transfer', label: 'Uhamisho' },
  { id: 'policies', label: 'Sera' },
  { id: 'rules', label: 'Kanuni' },
  { id: 'approvals', label: 'Ridhaa' },
  { id: 'identity', label: 'Utambulisho' },
  { id: 'publishing', label: 'Uchapishaji' },
  { id: 'features', label: 'Vipengele' },
  { id: 'privacy', label: 'Faragha' },
  { id: 'safety', label: 'Usalama' },
  { id: 'audit', label: 'Kumbukumbu' },
  { id: 'disputes', label: 'Migogoro' },
  { id: 'emergency', label: 'Dharura' },
  { id: 'recovery', label: 'Kuokoa' },
  { id: 'transparency', label: 'Uwazi' },
  { id: 'stats', label: 'Takwimu' },
]

const FEATURE_ROWS = [
  { key: 'featEvents', label: 'Matukio (Events)' },
  { key: 'featMedia', label: 'Media Library' },
  { key: 'featMembers', label: 'Orodha ya Wanachama' },
  { key: 'featPinned', label: 'Machapisho yaliyobandikwa' },
  { key: 'featAnnouncements', label: 'Tangazo' },
  { key: 'featPolls', label: 'Kura (Polls)' },
  { key: 'featSearch', label: 'Utafutaji wa Jumuiya' },
  { key: 'featFeatured', label: 'Vilivyoteuliwa' },
]

const FORMAT_ROWS = [
  { key: 'text', label: 'Maandishi' },
  { key: 'photos', label: 'Picha' },
  { key: 'videos', label: 'Video' },
  { key: 'articles', label: 'Makala' },
  { key: 'polls', label: 'Kura' },
]

/* M01: sehumu za Nyumbani — kila moja inaweza kuzimwa (draft/preview) */
const HOME_SECTIONS = [
  { key: 'header', label: 'Kichwa & vitendo' },
  { key: 'membership', label: 'Hali ya uanachama' },
  { key: 'stats', label: 'Takwimu' },
  { key: 'summary', label: 'Muhtasari wa shughuli' },
  { key: 'quickActions', label: 'Vitendo vya haraka' },
  { key: 'featured', label: 'Vilivyoteuliwa' },
  { key: 'announcements', label: 'Tangazo' },
  { key: 'recent', label: 'Machapisho mapya' },
  { key: 'groups', label: 'Vikundi' },
  { key: 'events', label: 'Matukio' },
  { key: 'activity', label: 'Shughuli (historia)' },
]

function Toggle({ label, checked, onChange, disabled = false, hint = '' }) {
  return (
    <label className={`psh-stg__toggle ${disabled ? 'is-disabled' : ''}`}>
      <span className="psh-stg__toggleText">
        <span className="psh-stg__toggleLabel">{label}</span>
        {hint ? <span className="psh-stg__toggleHint">{hint}</span> : null}
      </span>
      <input type="checkbox" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} />
    </label>
  )
}

export default function CommunityManage({ space, onToast, onChanged }) {
  const [section, setSection] = useState('dashboard')
  const [version, setVersion] = useState(0)
  const [busy, setBusy] = useState(false)
  const spaceId = space?.id

  const cfg = useAsyncData(
    () => (spaceId ? spacesService.getCommunityConfig(spaceId) : Promise.resolve(null)),
    [spaceId, version],
  )
  const reqs = useAsyncData(
    () => (spaceId ? spacesService.listJoinRequests(spaceId) : Promise.resolve(null)),
    [spaceId, version],
  )
  const posts = useAsyncData(
    () => (spaceId ? spacesService.getCommunityPosts(spaceId) : Promise.resolve(null)),
    [spaceId, version],
  )
  const featured = useAsyncData(
    () => (spaceId ? spacesService.getFeaturedPosts(spaceId) : Promise.resolve(null)),
    [spaceId, version],
  )
  const versions = useAsyncData(
    () => (spaceId ? spacesService.listCommunityVersions(spaceId) : Promise.resolve([])),
    [spaceId, version],
  )
  const serverDraft = useAsyncData(
    () => (spaceId ? spacesService.getCommunityDraft(spaceId) : Promise.resolve(null)),
    [spaceId, version],
  )
  const auditLog = useAsyncData(
    () => (spaceId ? spacesService.listAudit(spaceId) : Promise.resolve([])),
    [spaceId, version],
  )
  const disputes = useAsyncData(
    () => (spaceId ? spacesService.listDisputes(spaceId) : Promise.resolve([])),
    [spaceId, version],
  )
  const approvals = useAsyncData(
    () => (spaceId ? spacesService.getApprovals(spaceId) : Promise.resolve(null)),
    [spaceId, version],
  )
  const matrix = useAsyncData(() => spacesService.getPermissionMatrix(), [])
  const activity = useAsyncData(
    () => (spaceId ? spacesService.getSpace(space.type || 'community', spaceId) : Promise.resolve(null)),
    [spaceId, version],
  )

  const reload = () => setVersion((v) => v + 1)
  const config = cfg?.config || null
  const owned = !!space?.membership?.owned
  const team = space?.team || []

  const act = async (fn) => {
    if (busy) return
    setBusy(true)
    try {
      await fn()
      reload()
      onChanged?.()
    } catch (error) {
      onToast?.(error?.message || 'Kitendo hakikufanikiwa. Jaribu tena.')
    } finally {
      setBusy(false)
    }
  }

  /* ── Uanachama: maombi ya kujiunga ─────────────────────── */
  const reviewReq = (userId, decision) =>
    act(async () => {
      const res = await spacesService.reviewJoinRequest(spaceId, userId, decision)
      onToast?.(res?.note || (res?.changed ? 'Amefanyiwa maamuzi' : res?.reason || 'Haikuweza'))
    })

  /* ── Timu: ruhusa za Admin ─────────────────────────────── */
  const toggleAdminPerm = (userId, perm, on) =>
    act(async () => {
      const entry = team.find((t) => t.userId === userId)
      const cur = Array.isArray(entry?.perms)
        ? entry.perms
        : ['view:posts', 'publish:posts', 'publish:announcements', 'manage:posts']
      const next = on ? [...new Set([...cur, perm])] : cur.filter((p) => p !== perm)
      const res = await spacesService.setTeamPermissions(spaceId, userId, next)
      onToast?.(res?.changed ? 'Ruhusa zimehifadhiwa' : res?.reason === 'owner-only' ? 'Ni Mmiliki pekee' : 'Haikuweza kubadilishwa')
    })

  /* ── Utambulisho ───────────────────────────────────────── */
  const [ident, setIdent] = useState(null)
  const identityVal = ident || { name: space?.name || '', tagline: space?.purpose || '', category: space?.category || '' }
  const saveIdentity = () =>
    act(async () => {
      const res = await spacesService.updateCommunityIdentity(spaceId, {
        name: identityVal.name.trim(),
        purpose: identityVal.tagline,
        tagline: identityVal.tagline,
        category: identityVal.category,
      })
      onToast?.(res?.changed ? 'Utambulisho umehifadhiwa' : res?.reason === 'owner-only' ? 'Ni Mmiliki pekee' : 'Hakuna mabadiliko')
      setIdent(null)
    })

  /* ── Vipengele / formats ───────────────────────────────── */
  const flipFeature = (key, on) =>
    act(async () => {
      const res = await spacesService.setCommunityConfig(spaceId, {
        features: { ...(config?.features || {}), [key]: on },
      })
      onToast?.(res?.changed ? 'Kipengele kimehifadhiwa' : res?.reason || 'Haikuweza kubadilishwa')
    })

  const flipFormat = (key, on) =>
    act(async () => {
      const res = await spacesService.setCommunityConfig(spaceId, {
        publishing: {
          ...(config?.publishing || {}),
          formats: { ...(config?.publishing?.formats || {}), [key]: on },
        },
      })
      onToast?.(res?.changed ? 'Muundo umehifadhiwa' : res?.reason || 'Haikuweza kubadilishwa')
    })

  /* ── Featured posts (teua/ondoa) ───────────────────────── */
  const toggleFeatured = (postId, on) =>
    act(async () => {
      const res = await spacesService.setFeaturedPost(spaceId, postId, on)
      onToast?.(res?.changed ? 'Vilivyoteuliwa vimehifadhiwa' : res?.reason === 'owner-only' ? 'Ni Mmiliki pekee' : 'Haikuweza')
    })

  /* ── M01: Nyumbani — draft → preview → publish → versioning ── */
  const [homeDraft, setHomeDraft] = useState(null)
  const [homePreview, setHomePreview] = useState(false)
  const homeView = homeDraft || serverDraft?.home || config?.home || null
  const homeSections = homeView?.sections || {}
  const setHomeSection = (key, val) =>
    setHomeDraft({
      ...(homeView || {}),
      sections: { ...(homeView?.sections || {}), [key]: val },
    })
  const saveHomeDraft = () =>
    act(async () => {
      const res = await spacesService.saveCommunityDraft(spaceId, { home: homeView })
      onToast?.(res?.saved ? 'Rasimu imehifadhiwa — bado haijachapishwa' : 'Rasimu haiwezi kuhifadhiwa')
    })
  const publishHome = () =>
    act(async () => {
      const res = await spacesService.publishCommunityConfig(spaceId, { home: homeView })
      if (res?.changed) {
        setHomeDraft(null)
        setHomePreview(false)
        onToast?.(`Nyumbani imechapishwa — toleo ${res.version ?? 'jipya'}`)
      } else {
        onToast?.(res?.reason === 'owner-only' ? 'Ni Mmiliki pekee' : 'Kuchapisha kunashindwa')
      }
    })
  const restoreVersion = (n) =>
    act(async () => {
      const res = await spacesService.restoreCommunityVersion(spaceId, n)
      if (res?.changed) {
        setHomeDraft(null)
        onToast?.(`Toleo ${n} limerudishwa (toleo jipya ${res.version ?? '—'})`)
      } else {
        onToast?.(res?.reason === 'owner-only' ? 'Ni Mmiliki pekee' : 'Toleo halikuwezi kurudishwa')
      }
    })

  /* ── Control System: state + vitendo ─────────────────────── */
  const [transferTarget, setTransferTarget] = useState('')
  const [transferConfirm, setTransferConfirm] = useState('')
  const [emergencyNote, setEmergencyNote] = useState('')
  const [rulesDraft, setRulesDraft] = useState(null)
  const rulesText = rulesDraft ?? (space?.rules || []).join('\n')

  const doTransfer = () =>
    act(async () => {
      const res = await spacesService.transferOwnership(spaceId, transferTarget)
      if (res?.changed) {
        setTransferTarget('')
        setTransferConfirm('')
        onToast?.(res.note)
      } else {
        onToast?.(
          res?.reason === 'owner-only'
            ? 'Ni Mmiliki pekee'
            : res?.reason === 'target-not-member'
              ? 'Lengo si mwanachama wa nafasi hii'
              : res?.reason === 'invalid-target'
                ? 'Chagua mwanachama mwingine'
                : 'Uhamisho umeshindwa',
        )
      }
    })

  const doEmergency = (patch) =>
    act(async () => {
      const res = await spacesService.setEmergency(spaceId, {
        ...patch,
        ...(patch.announcement !== undefined ? {} : {}),
      })
      if (res?.changed) {
        const flags = [
          res.emergency.lockdown ? 'lockdown' : null,
          res.emergency.postingPaused ? 'posting imesimamishwa' : null,
        ].filter(Boolean)
        onToast?.(flags.length ? `Dharura: ${flags.join(' · ')}` : 'Hali ya dharura imeondolewa')
      } else {
        onToast?.(res?.reason === 'owner-only' ? 'Ni Mmiliki pekee' : 'Haikuweza kubadilishwa')
      }
    })

  const pendingPosts = (posts?.items || []).filter((p) => p.status === 'pending')
  const pendingReqs = (reqs?.items || []).filter((r) => r.status === 'pending')
  const reported = useAsyncData(async () => {
    const { contentRepository } = await import('../../data/repositories/index.js')
    const all = await contentRepository.listReported()
    const ids = new Set((activity?.activity || []).map((a) => a.id))
    return all.filter((r) => ids.has(r.id))
  }, [activity?.activity, version])

  const staffRole = (space?.team || []).find((t) => (t.userId || t.id) === 'me')?.role
  const canEnter = owned || staffRole === 'Owner' || staffRole === 'Admin'
  if (!canEnter) {
    return (
      <div className="psh-sp__pane">
        <div className="psh-sp__card">
          <h2 className="psh-sp__h">Simamia</h2>
          <p className="psh-sp__text">Sehemu hii ni kwa Mmiliki na wenyeji waliothibitishwa wa {space.name}.</p>
        </div>
      </div>
    )
  }
  /* Vitendo vya mmiliki PEKEE (backend huthibitisha pia) */
  const ownerOnly = !owned

  return (
    <div className="psh-sp__pane psh-cman" data-community-manage={spaceId}>
      <div className="psh-shome__filters" role="tablist" aria-label="Sehemu za usimamizi">
        {SECTIONS.map((s) => (
          <button
            key={s.id}
            type="button"
            role="tab"
            aria-selected={section === s.id}
            className={`psh-spth__tab ${section === s.id ? 'is-active' : ''}`}
            onClick={() => setSection(s.id)}
          >
            {s.label}
          </button>
        ))}
      </div>

      {/* ── Dashboard ─────────────────────────────────────── */}
      {section === 'dashboard' ? (
        <div className="psh-sp__card">
          <h2 className="psh-sp__h">Dashboard</h2>
          <dl className="psh-sp__dl">
            <div><dt>Wanachama</dt><dd>{space.membersLabel || '—'}</dd></div>
            <div><dt>Machapisho</dt><dd>{space.activityCount ?? 0}</dd></div>
            <div><dt>Maombi mapya</dt><dd>{pendingReqs.length}</dd></div>
            <div><dt>Yanayosubiri kaguzi</dt><dd>{pendingPosts.length}</dd></div>
            <div><dt>Ufikivu</dt><dd>{space.visibilityLabel}</dd></div>
            <div><dt>Uchapishaji</dt><dd>{config?.publishing?.whoCanPublish === 'approval' ? 'B · Kukaguliwa' : config?.publishing?.whoCanPublish === 'admins' ? 'C · Wenyeji pekee' : 'A · Wote'}</dd></div>
          </dl>
        </div>
      ) : null}

      {/* ── Ruhusa (permission resolution — matrix ya kusoma) ── */}
      {section === 'perms' ? (
        <div className="psh-sp__card">
          <h2 className="psh-sp__h">Ruhusa (Permission Resolution)</h2>
          <p className="psh-sp__text">
            Kila nafasi ina ruhusa ZILIZOTOKANA nayo — hazibadilishwi na kiolesura tu.
            Kubadilisha ruhusa za Admin/Moderator → Timu &amp; Nafasi.
          </p>
          {(matrix || []).map((row) => (
            <div key={row.role} className="psh-cman__row" style={{ alignItems: 'flex-start' }}>
              <span style={{ minWidth: 90 }}>
                <strong>{row.role}</strong>
                <br />
                <small className="psh-sp__text">{row.note}</small>
              </span>
              <span className="psh-cman__perms">
                {row.perms.length ? (
                  row.perms.map((perm) => (
                    <span key={perm} className="psh-shome__badge" style={{ background: 'var(--bg-subtle)', color: 'var(--t-2)' }}>
                      {perm}
                    </span>
                  ))
                ) : (
                  <span className="psh-sp__text">Hakuna ruhusa</span>
                )}
              </span>
            </div>
          ))}
        </div>
      ) : null}

      {/* ── Uhamisho wa umiliki (ownership lifecycle) ───────── */}
      {section === 'transfer' ? (
        <div className="psh-sp__card">
          <h2 className="psh-sp__h">Uhamisho wa Umiliki</h2>
          {!ownerOnly ? (
            <>
              <p className="psh-sp__text">
                Hamisha umiliki kwa mwanachama mwingine. Baada ya kuhamisha: wewe unakuwa
                <strong> Admin</strong> (si Mmiliki tena), mpya anakuwa Owner. Kitendo hiki
                kinaandikwa kwenye Kumbukumbu.
              </p>
              <label className="psh-swz__field">
                <span className="psh-swz__label">Mmiliki mpya</span>
                <select
                  className="psh-swz__input"
                  value={transferTarget}
                  onChange={(e) => setTransferTarget(e.target.value)}
                  aria-label="Mmiliki mpya"
                >
                  <option value="">— Chagua mwanachama —</option>
                  {[...(space.team || []), ...(space.members || [])]
                    .map((m) => ({ id: m.userId || m.id, name: m.name || m.userId || m.id, role: m.role }))
                    .filter((m, i, arr) => m.id && m.id !== 'me' && arr.findIndex((x) => x.id === m.id) === i)
                    .map((m) => (
                      <option key={m.id} value={m.id}>{m.name} ({m.role || 'Mwanachama'})</option>
                    ))}
                </select>
              </label>
              <label className="psh-swz__field">
                <span className="psh-swz__label">Andika jina la nafasi kuthibitisha</span>
                <input
                  className="psh-swz__input"
                  value={transferConfirm}
                  onChange={(e) => setTransferConfirm(e.target.value)}
                  placeholder={space.name}
                  aria-label="Thibitisha jina la nafasi"
                />
              </label>
              <button
                type="button"
                className="psh-btn psh-btn--sm psh-btn--primary"
                disabled={busy || !transferTarget || transferConfirm.trim() !== space.name}
                onClick={doTransfer}
                aria-label="Hamisha umiliki"
              >
                Hamisha umiliki
              </button>
            </>
          ) : (
            <p className="psh-sp__text">Uhamisho wa umiliki ni kwa Mmiliki pekee.</p>
          )}
        </div>
      ) : null}

      {/* ── Sera (policies) ─────────────────────────────────── */}
      {section === 'policies' ? (
        <div className="psh-sp__card">
          <h2 className="psh-sp__h">Sera za Jumuiya</h2>
          <label className="psh-swz__field">
            <span className="psh-swz__label">Sera ya kujiunga</span>
            <select
              className="psh-swz__input"
              value={config?.joinPolicy || 'open'}
              disabled={busy || ownerOnly}
              aria-label="Sera ya kujiunga"
              onChange={(e) =>
                act(async () => {
                  const res = await spacesService.setCommunityConfig(spaceId, { joinPolicy: e.target.value })
                  onToast?.(res?.changed ? 'Sera ya kujiunga imehifadhiwa' : res?.reason || 'Haikuweza')
                })
              }
            >
              <option value="open">Wazi — jiunge papo hapo</option>
              <option value="request">Ombi — inahitaji idhini</option>
              <option value="invite">Mwaliko — kiungo pekee</option>
            </select>
          </label>
          <label className="psh-swz__field">
            <span className="psh-swz__label">Mahitaji ya mwanachama</span>
            <select
              className="psh-swz__input"
              value={config?.membership?.requirement || 'everyone'}
              disabled={busy || ownerOnly}
              aria-label="Mahitaji ya mwanachama"
              onChange={(e) =>
                act(async () => {
                  const res = await spacesService.setCommunityConfig(spaceId, {
                    membership: { ...(config?.membership || {}), requirement: e.target.value },
                  })
                  onToast?.(res?.changed ? 'Mahitaji yamehifadhiwa' : res?.reason || 'Haikuweza')
                })
              }
            >
              <option value="everyone">Hakuna mahitaji</option>
              <option value="profile">Wasifu kamili</option>
            </select>
          </label>
          <div className="psh-stg__toggles">
            <Toggle
              label="Mwanachama mpya anakubali kanuni"
              checked={config?.membership?.guidelinesAcknowledgement === true}
              disabled={busy || ownerOnly}
              onChange={(v) =>
                act(async () => {
                  const res = await spacesService.setCommunityConfig(spaceId, {
                    membership: { ...(config?.membership || {}), guidelinesAcknowledgement: v },
                  })
                  onToast?.(res?.changed ? 'Sera imehifadhiwa' : res?.reason || 'Haikuweza')
                })
              }
            />
          </div>
          {ownerOnly ? <p className="psh-sp__text">Badilisha sera ni kwa Mmiliki.</p> : null}
        </div>
      ) : null}

      {/* ── Kanuni (rules editor) ───────────────────────────── */}
      {section === 'rules' ? (
        <div className="psh-sp__card">
          <h2 className="psh-sp__h">Kanuni za Jumuiya</h2>
          <p className="psh-sp__text">Kanuni zinazoonekana kwenye Uwazi na kwenye ukurasa wa Kuhusu. Kila mstari = kanuni moja.</p>
          <label className="psh-swz__field">
            <span className="psh-swz__label">Orodha ya kanuni</span>
            <textarea
              className="psh-swz__input"
              rows={6}
              value={rulesText}
              disabled={busy || ownerOnly}
              aria-label="Kanuni za Jumuiya"
              onChange={(e) => setRulesDraft(e.target.value)}
            />
          </label>
          <button
            type="button"
            className="psh-btn psh-btn--sm psh-btn--primary"
            disabled={busy || ownerOnly}
            onClick={() =>
              act(async () => {
                const res = await spacesService.setSpaceRules(
                  spaceId,
                  rulesDraft.split('\n').map((r) => r.trim()).filter(Boolean),
                )
                onToast?.(res?.changed ? 'Kanuni zimehifadhiwa' : res?.reason === 'owner-only' ? 'Ni Mmiliki pekee' : 'Haikuweza')
              })
            }
          >
            Hifadhi kanuni
          </button>
          <h3 className="psh-cman__sub">Maneno yaliyozuiwa (moderation)</h3>
          <p className="psh-sp__text">
            {(config?.moderation?.restrictedWords || []).length
              ? config.moderation.restrictedWords.join(', ')
              : 'Hakuna maneno yaliyowekwa — ongeza kutoka kwenye Community Creation (Stage 9).'}
          </p>
        </div>
      ) : null}

      {/* ── Ridhaa (approvals hub: maombi + machapisho) ──────── */}
      {section === 'approvals' ? (
        <div className="psh-sp__card">
          <h2 className="psh-sp__h">
            Ridhaa — zinazosubiri {approvals ? `(${approvals.count})` : ''}
          </h2>
          <h3 className="psh-cman__sub">Maombi ya kujiunga ({approvals?.joins?.length || 0})</h3>
          {(approvals?.joins || []).length ? (
            approvals.joins.map((r) => (
              <div key={r.userId} className="psh-cman__row">
                <span>{r.name} · {r.at}</span>
                <span className="psh-cman__acts">
                  <button type="button" className="psh-btn psh-btn--sm psh-btn--primary" disabled={busy} onClick={() => reviewReq(r.userId, 'approved')} aria-label={`Kubali ${r.name}`}>
                    <IconCheck size={14} /> Kubali
                  </button>
                  <button type="button" className="psh-btn psh-btn--sm psh-btn--ghost" disabled={busy} onClick={() => reviewReq(r.userId, 'rejected')} aria-label={`Kataa ${r.name}`}>
                    <IconClose size={14} /> Kataa
                  </button>
                </span>
              </div>
            ))
          ) : (
            <p className="psh-sp__text">Hakuna maombi mapya.</p>
          )}
          <h3 className="psh-cman__sub">Machapisho yanayosubiri kaguzi ({approvals?.posts?.length || 0})</h3>
          {(approvals?.posts || []).length ? (
            approvals.posts.map((p) => (
              <div key={p.id} className="psh-cman__row">
                <span>{(p.text || '').slice(0, 70)}… <em>({p.author})</em></span>
                <span className="psh-cman__acts">
                  <button
                    type="button"
                    className="psh-btn psh-btn--sm psh-btn--primary"
                    disabled={busy}
                    onClick={() =>
                      act(async () => {
                        const res = await spacesService.reviewSpacePost(spaceId, p.id, 'published')
                        onToast?.(res?.changed
                          ? (res.auditLogged === false ? 'Chapisho limetangazwa, lakini kumbukumbu ya ukaguzi haikuhifadhiwa.' : 'Chapisho limetangazwa')
                          : 'Haikuweza')
                      })
                    }
                    aria-label="Kubali chapisho"
                  >
                    <IconCheck size={14} /> Kubali
                  </button>
                  <button
                    type="button"
                    className="psh-btn psh-btn--sm psh-btn--ghost"
                    disabled={busy}
                    onClick={() =>
                      act(async () => {
                        const res = await spacesService.reviewSpacePost(spaceId, p.id, 'rejected')
                        onToast?.(res?.changed
                          ? (res.auditLogged === false ? 'Chapisho limekataliwa, lakini kumbukumbu ya ukaguzi haikuhifadhiwa.' : 'Chapisho limekataliwa')
                          : 'Haikuweza')
                      })
                    }
                    aria-label="Kataa chapisho"
                  >
                    <IconClose size={14} /> Kataa
                  </button>
                </span>
              </div>
            ))
          ) : (
            <p className="psh-sp__text">Hakuna machapisho yanayosubiri.</p>
          )}
        </div>
      ) : null}

      {/* ── Kumbukumbu (audit log) ──────────────────────────── */}
      {section === 'audit' ? (
        <div className="psh-sp__card">
          <h2 className="psh-sp__h">Kumbukumbu za Vitendo</h2>
          <p className="psh-sp__text">Kila kitendo cha usimamizi kinaandikwa hapa (mmiliki · saa · kitendo). Hii ndiyo audit ya sasa.</p>
          {(auditLog || []).length ? (
            auditLog.slice(0, 40).map((a, i) => (
              <div key={`${a.at}-${i}`} className="psh-cman__row">
                <span>
                  <strong>{a.action}</strong> — {a.detail || '—'}
                </span>
                <span className="psh-sp__text">{new Date(a.at).toLocaleString('en-GB')}</span>
              </div>
            ))
          ) : (
            <p className="psh-sp__text">Bado hakuna kitendo kimeandikwa — hii inaanza na hatua yako ya kwanza.</p>
          )}
        </div>
      ) : null}

      {/* ── Migogoro (disputes) ─────────────────────────────── */}
      {section === 'disputes' ? (
        <div className="psh-sp__card">
          <h2 className="psh-sp__h">Migogoro</h2>
          <p className="psh-sp__text">
            Wanachama wanawasilisha mgogoro dhidi ya uamuzi/maudhui (kitufe “Mgogoro” kwenye Jumuiya).
            Mmiliki anatatua au kuondoa.
          </p>
          {(disputes || []).length ? (
            disputes.map((d) => (
              <div key={d.id} className="psh-cman__row">
                <span>
                  <strong>{d.status === 'open' ? 'Wazi' : d.status === 'resolved' ? 'Umetatuliwa' : 'Umeondolewa'}</strong> ·{' '}
                  {d.target} — “{d.reason}”
                  {d.note ? <em> · {d.note}</em> : null}
                  <br />
                  <small className="psh-sp__text">{new Date(d.at).toLocaleString('en-GB')} · {d.by}</small>
                </span>
                {d.status === 'open' && !ownerOnly ? (
                  <span className="psh-cman__acts">
                    <button
                      type="button"
                      className="psh-btn psh-btn--sm psh-btn--primary"
                      disabled={busy}
                      onClick={() =>
                        act(async () => {
                          const res = await spacesService.resolveDispute(spaceId, d.id, 'resolved', 'Uamuzi umefanyika')
                          onToast?.(res?.changed ? 'Mgogoro umetatuliwa' : res?.reason === 'owner-only' ? 'Ni Mmiliki pekee' : 'Haikuweza')
                        })
                      }
                      aria-label="Tatua mgogoro"
                    >
                      Tatua
                    </button>
                    <button
                      type="button"
                      className="psh-btn psh-btn--sm psh-btn--ghost"
                      disabled={busy}
                      onClick={() =>
                        act(async () => {
                          const res = await spacesService.resolveDispute(spaceId, d.id, 'dismissed', 'Umeondolewa bila hatua')
                          onToast?.(res?.changed ? 'Mgogoro umeondolewa' : res?.reason === 'owner-only' ? 'Ni Mmiliki pekee' : 'Haikuweza')
                        })
                      }
                      aria-label="Ondoa mgogoro"
                    >
                      Ondoa
                    </button>
                  </span>
                ) : null}
              </div>
            ))
          ) : (
            <p className="psh-sp__text">Hakuna migogoro bado.</p>
          )}
        </div>
      ) : null}

      {/* ── Dharura (emergency controls) ────────────────────── */}
      {section === 'emergency' ? (
        <div className="psh-sp__card">
          <h2 className="psh-sp__h">Hali ya Dharura</h2>
          <p className="psh-sp__text">
            Dharura inaathiri tabia halisi: lockdown inazuia kujiunga; postingPaused inazuia
            kuchapisha kwa wasimamizi wasio Owner/Admin (Moderator pia anasimamishwa). Banner
            inaonekana kwenye Nyumbani.
          </p>
          <div className="psh-stg__toggles">
            <Toggle
              label="Lockdown — simamia kujiunga"
              hint="Watu hawawezi kujiunga wala kujiunga tena"
              checked={config?.emergency?.lockdown === true}
              disabled={busy || ownerOnly}
              onChange={(v) => doEmergency({ lockdown: v })}
            />
            <Toggle
              label="Simamisha machapisho"
              hint="Mmiliki/Admin wanaendelea kuchapisha"
              checked={config?.emergency?.postingPaused === true}
              disabled={busy || ownerOnly}
              onChange={(v) => doEmergency({ postingPaused: v })}
            />
          </div>
          <label className="psh-swz__field" style={{ marginTop: 10 }}>
            <span className="psh-swz__label">Tangazo la dharura (hiari)</span>
            <input
              className="psh-swz__input"
              value={emergencyNote}
              disabled={busy || ownerOnly}
              placeholder="Mfano: Usajili umesimamishwa kwa sasa"
              aria-label="Tangazo la dharura"
              onChange={(e) => setEmergencyNote(e.target.value)}
              onBlur={() => doEmergency({ announcement: emergencyNote })}
            />
          </label>
          {config?.emergency?.at ? (
            <p className="psh-sp__text">Imebadilishwa: {new Date(config.emergency.at).toLocaleString('en-GB')}</p>
          ) : null}
          {ownerOnly ? <p className="psh-sp__text">Dharura ni kwa Mmiliki pekee.</p> : null}
        </div>
      ) : null}

      {/* ── Kuokoa (recovery) ───────────────────────────────── */}
      {section === 'recovery' ? (
        <div className="psh-sp__card">
          <h2 className="psh-sp__h">Kuokoa &amp; Kuhifadhi</h2>
          <p className="psh-sp__text">
            Pakua usanidi kama JSON · ondoka rasimu · rudisha sehemu za Nyumbani kuwa msingi.
            Uleolifu (toleo) upo kwenye Nyumbani.
          </p>
          <div className="psh-cman__acts">
            <button
              type="button"
              className="psh-btn psh-btn--sm psh-btn--ghost"
              disabled={ownerOnly}
              onClick={() => {
                try {
                  const blob = new Blob([JSON.stringify({ spaceId, name: space.name, config }, null, 2)], {
                    type: 'application/json',
                  })
                  const url = URL.createObjectURL(blob)
                  const a = document.createElement('a')
                  a.href = url
                  a.download = `jumuiya-${spaceId}-config.json`
                  a.click()
                  URL.revokeObjectURL(url)
                  onToast?.('Usanidi umepakuliwa (JSON)')
                } catch {
                  onToast?.('Upakuaji hauwezi kufanywa sasa')
                }
              }}
              aria-label="Pakua usanidi"
            >
              Pakua usanidi (JSON)
            </button>
            <button
              type="button"
              className="psh-btn psh-btn--sm psh-btn--ghost"
              disabled={busy || ownerOnly}
              onClick={() =>
                act(async () => {
                  const res = await spacesService.clearCommunityDraft(spaceId)
                  onToast?.(res?.cleared ? 'Rasimu imeondolewa' : 'Hakuna rasimu')
                })
              }
              aria-label="Ondoa rasimu"
            >
              Ondoa rasimu
            </button>
            <button
              type="button"
              className="psh-btn psh-btn--sm psh-btn--ghost"
              disabled={busy || ownerOnly}
              onClick={() =>
                act(async () => {
                  const res = await spacesService.setCommunityConfig(spaceId, {
                    home: {
                      sections: {
                        header: true, membership: true, stats: true, summary: true,
                        quickActions: true, featured: true, announcements: true,
                        recent: true, groups: true, events: true, activity: true,
                      },
                    },
                  })
                  onToast?.(res?.changed ? 'Sehemu za Nyumbani zimerudishwa kuwa msingi' : res?.reason || 'Haikuweza')
                })
              }
              aria-label="Rudisha Nyumbani"
            >
              Rudisha Nyumbani (msingi)
            </button>
          </div>
          {ownerOnly ? <p className="psh-sp__text">Vitendo vya kuokoa ni vya Mmiliki.</p> : null}
        </div>
      ) : null}

      {/* ── Takwimu (monitoring — namba halisi) ──────────────── */}
      {section === 'stats' ? (
        <div className="psh-sp__card">
          <h2 className="psh-sp__h">Takwimu za Ufuatiliaji</h2>
          {(() => {
            const items = posts?.items || []
            const byStatus = items.reduce((acc, p) => {
              const st = p.status || 'published'
              acc[st] = (acc[st] || 0) + 1
              return acc
            }, {})
            return (
              <dl className="psh-sp__dl">
                <div><dt>Wanachama</dt><dd>{space.members ?? '—'}</dd></div>
                <div><dt>Machapisho yote</dt><dd>{items.length}</dd></div>
                <div><dt>Yaliyochapishwa</dt><dd>{byStatus.published || 0}</dd></div>
                <div><dt> Yanayosubiri</dt><dd>{byStatus.pending || 0}</dd></div>
                <div><dt>Yamekataliwa</dt><dd>{byStatus.rejected || 0}</dd></div>
                <div><dt>Rasimu/Zilizopangwa</dt><dd>{(byStatus.draft || 0) + (byStatus.scheduled || 0)}</dd></div>
                <div><dt>Vilivyoteuliwa</dt><dd>{featured?.items?.length || 0}</dd></div>
                <div><dt>Migogoro wazi</dt><dd>{(disputes || []).filter((d) => d.status === 'open').length}</dd></div>
                <div><dt>Kumbukumbu</dt><dd>{(auditLog || []).length}</dd></div>
                <div><dt>Maombi wazi</dt><dd>{approvals?.joins?.length || 0}</dd></div>
              </dl>
            )
          })()}
          <p className="psh-sp__text">Takwimu zote ni halisi kutoka data ya Jumuiya hii — hakuna zilizokadiriwa.</p>
        </div>
      ) : null}

      {/* ── Nyumbani (M01: draft → preview → publish → uleolifu) ── */}
      {section === 'home' ? (
        <div className="psh-sp__card">
          <h2 className="psh-sp__h">Mipangilio ya Nyumbani</h2>
          <p className="psh-sp__text">
            Zima sehumu — hazifutwi, hazionekani tu. Hifadhi kama RASIMU, ONYESHA onyesho, kisha CHAPISHA.
          </p>
          <div className="psh-stg__toggles">
            {HOME_SECTIONS.map((h) => (
              <Toggle
                key={h.key}
                label={h.label}
                checked={homeSections[h.key] !== false}
                disabled={busy}
                onChange={(v) => setHomeSection(h.key, v)}
              />
            ))}
          </div>
          <div className="psh-cman__acts" style={{ marginTop: 12 }}>
            <button type="button" className="psh-btn psh-btn--sm psh-btn--ghost" disabled={busy} onClick={saveHomeDraft}>
              Hifadhi Rasimu
            </button>
            <button
              type="button"
              className="psh-btn psh-btn--sm psh-btn--ghost"
              disabled={busy}
              onClick={() => setHomePreview((v) => !v)}
              aria-pressed={homePreview}
            >
              {homePreview ? 'Ficha onyesho' : 'Onyesho (Preview)'}
            </button>
            <button type="button" className="psh-btn psh-btn--sm psh-btn--primary" disabled={busy} onClick={publishHome}>
              Chapisha
            </button>
          </div>
          {serverDraft?.home ? (
            <p className="psh-sp__text">Rasimu ipo ({new Date(serverDraft.savedAt || Date.now()).toLocaleString('en-GB')}) — haijachapishwa.</p>
          ) : null}
          {homePreview ? (
            <div className="psh-shome__banner" aria-label="Onyesho la Nyumbani" style={{ marginTop: 10 }}>
              <span>
                <strong>Onyesho:</strong>{' '}
                {HOME_SECTIONS.filter((h) => homeSections[h.key] !== false)
                  .map((h) => h.label)
                  .join(' · ') || 'Hakuna sehemu'}
              </span>
            </div>
          ) : null}
          <h3 className="psh-cman__sub">Uleolifu (versions)</h3>
          {(versions || []).length ? (
            [...versions].reverse().map((v) => (
              <div key={v.n} className="psh-cman__row">
                <span>Toleo {v.n} · {new Date(v.at).toLocaleString('en-GB')} · {v.by === 'me' ? 'Wewe' : v.by}</span>
                <button type="button" className="psh-btn psh-btn--sm psh-btn--ghost" disabled={busy} onClick={() => restoreVersion(v.n)}>
                  Rudisha
                </button>
              </div>
            ))
          ) : (
            <p className="psh-sp__text">Bado hakuna toleo — chapisha mara ya kwanza kuanza uleolifu.</p>
          )}
        </div>
      ) : null}

      {/* ── Uanachama ─────────────────────────────────────── */}
      {section === 'membership' ? (
        <div className="psh-sp__card">
          <h2 className="psh-sp__h">Maombi ya kujiunga</h2>
          {pendingReqs.length ? (
            pendingReqs.map((r) => (
              <div key={r.userId} className="psh-cman__row">
                <span>{r.name} · {r.at}</span>
                <span className="psh-cman__acts">
                  <button type="button" className="psh-btn psh-btn--sm psh-btn--primary" disabled={busy} onClick={() => reviewReq(r.userId, 'approved')} aria-label={`Kubali ${r.name}`}>
                    <IconCheck size={14} /> Kubali
                  </button>
                  <button type="button" className="psh-btn psh-btn--sm psh-btn--ghost" disabled={busy} onClick={() => reviewReq(r.userId, 'rejected')} aria-label={`Kataa ${r.name}`}>
                    <IconClose size={14} /> Kataa
                  </button>
                </span>
              </div>
            ))
          ) : (
            <p className="psh-sp__text">Hakuna maombi mapya sasa hivi. Ombi lolote la kujiunga litaonekana hapa.</p>
          )}
          <h3 className="psh-cman__sub">Sera ya kujiunga</h3>
          <p className="psh-sp__text">
            {config?.joinPolicy === 'invite'
              ? 'Mwaliko pekee — hakuna ombi wala kujiunga moja kwa moja.'
              : config?.joinPolicy === 'request' || config?.joinPolicy === 'approval'
                ? 'Wanachama wapya wanaingia kwa idhini ya wasimamizi.'
                : 'Kujiunga ni papo hapo kwa umma.'}
            {config?.membership?.capacity?.mode === 'limited'
              ? ` Kikomo: ${config.membership.capacity.value ?? '—'} wanachama.`
              : ' Kikomo: hautengenezwi.'}
          </p>
        </div>
      ) : null}

      {/* ── Timu & Ruhusa ─────────────────────────────────── */}
      {section === 'team' ? (
        <div className="psh-sp__card">
          <h2 className="psh-sp__h">Timu ya usimamizi</h2>
          {team.map((t) => (
            <div key={t.userId || t.id || t.name} className="psh-cman__row">
              <span>
                <strong>{(t.userId || t.id) === 'me' ? 'Wewe' : t.userId || t.id || t.name}</strong> —{' '}
                {/* Delegation: Owner hubadilisha Admin ↔ Member */}
                {t.role === 'Owner' ? (
                  'Owner'
                ) : (
                  <select
                    className="psh-swz__input psh-cman__role"
                    value={t.role}
                    disabled={busy}
                    aria-label={`Nafasi ya ${t.userId || t.id}`}
                    onChange={(e) =>
                      act(async () => {
                        const uid = t.userId || t.id
                        const res = await spacesService.setTeamRole(spaceId, uid, e.target.value)
                        onToast?.(res?.changed ? `Nafasi imekuwa ${res.role}` : res?.reason === 'owner-only' ? 'Ni Mmiliki pekee' : 'Haikuweza kubadilishwa')
                      })
                    }
                  >
                    <option value="Admin">Admin</option>
                    <option value="Moderator">Moderator</option>
                    <option value="Member">Member</option>
                  </select>
                )}
              </span>
              {t.role === 'Admin' ? (
                <span className="psh-cman__perms">
                  {['publish:posts', 'manage:posts', 'publish:announcements'].map((perm) => (
                    <label key={perm} className="psh-cman__perm">
                      <input
                        type="checkbox"
                        defaultChecked={
                          Array.isArray(t.perms) ? t.perms.includes(perm) : perm !== 'publish:announcements'
                        }
                        disabled={busy}
                        onChange={(e) => toggleAdminPerm(t.userId || t.id, perm, e.target.checked)}
                      />
                      {perm.replace('publish:', 'chapisha ').replace('manage:', 'simamia ').replace('posts', 'machapisho').replace('announcements', 'tangazo')}
                    </label>
                  ))}
                </span>
              ) : null}
            </div>
          ))}
          <p className="psh-sp__text">
            Ruhusa za Admin ni za kazi pekee — haziwi mamlaka ya Mmiliki. Mabadiliko yote hurekodiwa kwenye kikao hiki.
          </p>
        </div>
      ) : null}

      {/* ── Utambulisho ───────────────────────────────────── */}
      {section === 'identity' ? (
        <div className="psh-sp__card">
          <h2 className="psh-sp__h">Utambulisho wa Jumuiya</h2>
          <label className="psh-swz__field">
            <span className="psh-swz__label">Jina</span>
            <input
              className="psh-swz__input"
              value={identityVal.name}
              onChange={(e) => setIdent({ ...identityVal, name: e.target.value })}
              aria-label="Jina la Jumuiya"
            />
          </label>
          <label className="psh-swz__field">
            <span className="psh-swz__label">Tagline / maelezo mafupi</span>
            <input
              className="psh-swz__input"
              value={identityVal.tagline}
              onChange={(e) => setIdent({ ...identityVal, tagline: e.target.value })}
              aria-label="Tagline"
            />
          </label>
          <label className="psh-swz__field">
            <span className="psh-swz__label">Kategoria</span>
            <input
              className="psh-swz__input"
              value={identityVal.category}
              onChange={(e) => setIdent({ ...identityVal, category: e.target.value })}
              aria-label="Kategoria"
            />
          </label>
          <button type="button" className="psh-btn psh-btn--sm psh-btn--primary" disabled={busy} onClick={saveIdentity}>
            Hifadhi utambulisho
          </button>
        </div>
      ) : null}

      {/* ── Uchapishaji (CommunitySettings zilizopo) ──────── */}
      {section === 'publishing' ? <CommunitySettings spaceId={spaceId} onToast={onToast} onChanged={reload} /> : null}

      {/* ── Vipengele ─────────────────────────────────────── */}
      {section === 'features' ? (
        <div className="psh-sp__card">
          <h2 className="psh-sp__h">Vipengele vya Jumuiya</h2>
          <p className="psh-sp__text">Vipengele vilivyozimwa hivyo huondolewa kwenye menyu — content iliyopo haifutwi.</p>
          <div className="psh-stg__toggles">
            {FEATURE_ROWS.map((f) => (
              <Toggle
                key={f.key}
                label={f.label}
                checked={config?.features?.[f.key] !== false}
                disabled={busy}
                onChange={(on) => flipFeature(f.key, on)}
              />
            ))}
          </div>
          <h3 className="psh-cman__sub">Muundo wa machapisho (Stage 5)</h3>
          <div className="psh-stg__toggles">
            {FORMAT_ROWS.map((f) => (
              <Toggle
                key={f.key}
                label={f.label}
                checked={config?.publishing?.formats?.[f.key] !== false}
                disabled={busy}
                onChange={(on) => flipFormat(f.key, on)}
              />
            ))}
          </div>
          <h3 className="psh-cman__sub">Vilivyoteuliwa (Featured)</h3>
          {(featured?.items || []).length ? (
            featured.items.map((p) => (
              <div key={p.id} className="psh-cman__row">
                <span>{(p.text || '').slice(0, 60)}…</span>
                <button type="button" className="psh-btn psh-btn--sm psh-btn--ghost" disabled={busy} onClick={() => toggleFeatured(p.id, false)}>
                  Ondoa
                </button>
              </div>
            ))
          ) : (
            <p className="psh-sp__text">Hakuna kilichoteuliwa. Tumia “Teua” kwenye orodha hapa chini.</p>
          )}
          <div className="psh-cman__row">
            <span className="psh-sp__text">Chapisho lililoandikwa hivi karibuni:</span>
          </div>
          {(activity?.activity || []).filter((a) => (a.status || 'published') === 'published').slice(0, 3).map((p) => (
            <div key={p.id} className="psh-cman__row">
              <span>{(p.text || '').slice(0, 60)}…</span>
              <button type="button" className="psh-btn psh-btn--sm psh-btn--ghost" disabled={busy} onClick={() => toggleFeatured(p.id, true)}>
                Teua
              </button>
            </div>
          ))}
        </div>
      ) : null}

      {/* ── Faragha ───────────────────────────────────────── */}
      {section === 'privacy' ? (
        <div className="psh-sp__card">
          <h2 className="psh-sp__h">Faragha & Ufikivu</h2>
          <dl className="psh-sp__dl">
            <div><dt>Ufikivu</dt><dd>{space.visibilityLabel}</dd></div>
            <div><dt>Kujiunga</dt><dd>{space.joinLabel || '—'}</dd></div>
            <div><dt>Ugunduzi (Stage 3)</dt><dd>{config?.discover?.status === 'hidden' ? 'Fichwa' : 'Inaonekana'} · {config?.discover?.audience === 'everyone' ? 'Wote' : 'Maeneo yanayohusika'}</dd></div>
            <div><dt>Media ya umma</dt><dd>{config?.globalMedia ? 'Idhini imetolewa' : 'Imezimwa (msingi)'}</dd></div>
          </dl>
          <p className="psh-sp__text">
            Ufikivu wa Jumuiya hauwezi kubadilishwa kutoka hapa bila hatua za usalama — maombi yote hupimwa upya kwenye backend/RLS.
          </p>
        </div>
      ) : null}

      {/* ── Usalama & Moderation ──────────────────────────── */}
      {section === 'safety' ? (
        <div className="psh-sp__card">
          <h2 className="psh-sp__h">
            <IconShield size={15} aria-hidden="true" /> Usalama & Moderation
          </h2>
          <div className="psh-stg__toggles">
            {[
              { key: 'reporting', label: 'Ripoti za wanachama' },
              { key: 'spamProtection', label: 'Kinga dhidi ya spam' },
              { key: 'adminOversight', label: 'Usimamizi wa Admin' },
            ].map((m) => (
              <Toggle
                key={m.key}
                label={m.label}
                checked={config?.moderation?.[m.key] !== false}
                disabled={busy || ownerOnly}
                onChange={(v) =>
                  act(async () => {
                    const res = await spacesService.setCommunityConfig(spaceId, {
                      moderation: { ...(config?.moderation || {}), [m.key]: v },
                    })
                    onToast?.(res?.changed ? 'Sera ya usalama imehifadhiwa' : res?.reason || 'Haikuweza')
                  })
                }
              />
            ))}
          </div>
          <h3 className="psh-cman__sub">Machapisho yanayosubiri kaguzi ({pendingPosts.length})</h3>
          {pendingPosts.length ? (
            pendingPosts.map((p) => (
              <div key={p.id} className="psh-cman__row">
                <span>{(p.text || '').slice(0, 70)}… <em>({p.author})</em></span>
                <span className="psh-cman__acts">
                  <button
                    type="button"
                    className="psh-btn psh-btn--sm psh-btn--primary"
                    disabled={busy}
                    onClick={() =>
                      act(async () => {
                        const res = await spacesService.reviewSpacePost(spaceId, p.id, 'published')
                        onToast?.(res?.changed
                          ? (res.auditLogged === false ? 'Chapisho limetangazwa, lakini kumbukumbu ya ukaguzi haikuhifadhiwa.' : 'Chapisho limetangazwa')
                          : 'Haikuweza')
                      })
                    }
                    aria-label="Kubali chapisho"
                  >
                    <IconCheck size={14} /> Kubali
                  </button>
                  <button
                    type="button"
                    className="psh-btn psh-btn--sm psh-btn--ghost"
                    disabled={busy}
                    onClick={() =>
                      act(async () => {
                        const res = await spacesService.reviewSpacePost(spaceId, p.id, 'rejected')
                        onToast?.(res?.changed
                          ? (res.auditLogged === false ? 'Chapisho limekataliwa, lakini kumbukumbu ya ukaguzi haikuhifadhiwa.' : 'Chapisho limekataliwa')
                          : 'Haikuweza')
                      })
                    }
                    aria-label="Kataa chapisho"
                  >
                    <IconClose size={14} /> Kataa
                  </button>
                </span>
              </div>
            ))
          ) : (
            <p className="psh-sp__text">Hakuna chapisho yanayosubiri kaguzi.</p>
          )}
          <h3 className="psh-cman__sub">Ripoti zilizopokelewa ({reported?.length || 0})</h3>
          {(reported || []).length ? (
            reported.map((r) => (
              <div key={r.id} className="psh-cman__row">
                <span>{r.id} — {r.reason}</span>
              </div>
            ))
          ) : (
            <p className="psh-sp__text">Hakuna ripoti bado.</p>
          )}
          <h3 className="psh-cman__sub">Maneno yaliyozuiwa</h3>
          <p className="psh-sp__text">
            {(config?.moderation?.restrictedWords || []).length
              ? config.moderation.restrictedWords.join(', ')
              : 'Hakuna maneno yaliyowekwa — ongeza kutoka kwenye Community Creation (Stage 9).'}
          </p>
        </div>
      ) : null}

      {/* ── Uwazi ─────────────────────────────────────────── */}
      {section === 'transparency' ? (
        <div className="psh-sp__card">
          <h2 className="psh-sp__h">Uwazi kwa wanachama</h2>
          <h3 className="psh-cman__sub">Kanuni za Jumuiya</h3>
          <ul className="psh-sp__rules">
            {(space.rules || []).map((r) => (
              <li key={r}>{r}</li>
            ))}
          </ul>
          <h3 className="psh-cman__sub">Maelezo ya uanachama</h3>
          <p className="psh-sp__text">
            {config?.membership?.requirement === 'profile'
              ? 'Wasimamizi wanahitaji wasifu kamili.'
              : 'Hakuna mahitaji ya ziada — kila mtu anaweza kuomba kulingana na sera ya kujiunga.'}
            {config?.membership?.guidelinesAcknowledgement
              ? 'Wanachama wapya hukubali kanuni kabla ya kuingia.'
              : 'Kukubali kanuni si lazima (hiari).'}
          </p>
          <h3 className="psh-cman__sub">Timu inayoonekana</h3>
          <p className="psh-sp__text">
            {team.map((t) => `${t.userId === 'me' ? 'Wewe' : t.userId} (${t.role})`).join(' · ') || '—'}
          </p>
          <h3 className="psh-cman__sub">Sera zinazoonekana (umuza)</h3>
          <p className="psh-sp__text">
            Kujiunga: {config?.joinPolicy === 'invite' ? 'Mwaliko pekee' : config?.joinPolicy === 'request' || config?.joinPolicy === 'approval' ? 'Ombi + idhini' : 'Wazi'} ·
            Uchapishaji: {config?.publishing?.whoCanPublish === 'approval' ? 'Hati B (kukaguliwa)' : config?.publishing?.whoCanPublish === 'admins' ? 'Hati C (wenyeji)' : 'Hati A (wote)'} ·
            Dharura: {config?.emergency?.lockdown || config?.emergency?.postingPaused ? 'INAENDELEA' : 'Hakuna'} ·
            Kumbukumbu: {(auditLog || []).length} · Migogoro wazi: {(disputes || []).filter((d) => d.status === 'open').length}
          </p>
          <h3 className="psh-cman__sub">Historia ya hivi karibuni</h3>
          <ul className="psh-sp__rules">
            {(activity?.activity || []).slice(0, 5).map((a) => (
              <li key={a.id}>
                {(a.text || a.label || a.id).slice(0, 70)} — {a.status || 'published'}
              </li>
            ))}
          </ul>
          <h3 className="psh-cman__sub">Kumbukumbu za hivi karibuni (audit)</h3>
          <ul className="psh-sp__rules">
            {(auditLog || []).slice(0, 5).map((a, i) => (
              <li key={`${a.at}-${i}`}>
                {a.action} — {a.detail || '—'} ({new Date(a.at).toLocaleTimeString('en-GB')})
              </li>
            ))}
            {(auditLog || []).length === 0 ? <li>Bado hakuna kitendo</li> : null}
          </ul>
        </div>
      ) : null}
    </div>
  )
}
