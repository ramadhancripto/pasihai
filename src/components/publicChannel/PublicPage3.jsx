// ══════════════════════════════════════════════════════════════
// PASIHAI PUBLIC CHANNEL — PAGE 3 · OWNER & ADMIN TEAM
//
//   · Creator = Owner (locked — hakuna kitu cha kuchagua)
//   · Owner identity: Channel Identity (default) / Personal /
//     Hidden — hidden SI anonymous: seva hubaki na mmiliki
//   · Admin setup: Add Admins Later (default) / Now — lookup ya
//     watu halisi + responsibility preset (Content/Moderation/Full)
//     kama permission template — mwaliko hukaa PENDING hadi
//     apokee (hakuna role active kutoka draft)
//   · Hakuna ownership transfer, hakuna admin mwenye nguvu za
//     Owner.
// ══════════════════════════════════════════════════════════════

import { useRef, useState } from 'react'
import { IconCheck, IconClose, IconInfo, IconSearchSmall } from '../icons.jsx'
import { Button } from '../ui.jsx'
import { PcOptions, PcSection, PcStatus } from '../privateChannel/PcUi.jsx'
import { accountService } from '../../services/accountService.js'
import { activityRepository } from '../../data/repositories/index.js'
import {
  PUB_ADMIN_PRESETS,
  PUB_ADMIN_SETUP,
  PUB_OWNER_IDENTITY,
  validatePage3,
} from './publicOptions.js'

export default function PublicPage3({ draft, setDraft, onToast }) {
  const [query, setQuery] = useState('')
  const [results, setResults] = useState([])
  const [searching, setSearching] = useState(false)
  const [picked, setPicked] = useState(null) // {id,name,handle}
  const [lookupErr, setLookupErr] = useState('')
  const seqRef = useRef(0)

  const set = (patch) => setDraft(patch)
  const v = validatePage3(draft)
  const pending = draft.pendingInvites || []

  async function doSearch(e) {
    e?.preventDefault?.()
    const q = query.trim()
    if (!q) return
    const seq = ++seqRef.current
    setSearching(true)
    setLookupErr('')
    try {
      const res = await accountService.searchUsers(q, 6)
      if (seq !== seqRef.current) return
      setResults(Array.isArray(res) ? res : [])
      if (!res?.length) setLookupErr('No PasiHai users matched that search.')
    } catch {
      if (seq !== seqRef.current) return
      setResults([])
      setLookupErr('Search failed — try again.')
    } finally {
      if (seq === seqRef.current) setSearching(false)
    }
  }

  function sendInvite(user) {
    if (!user?.id) return
    if (pending.some((p) => p.userId === user.id)) {
      setLookupErr('That user already has a pending invitation.')
      return
    }
    const invite = {
      identifier: user.handle || user.name,
      userId: user.id,
      name: user.name,
      preset: draft.adminPreset,
      status: 'pending', // INATOKA: hakuna role active hadi apokee
      at: new Date().toISOString(),
    }
    set({ pendingInvites: [...pending, invite] })
    /* Activity record (mock inbox) — mwaliko umetumwa, bado pending */
    activityRepository.pushNotification?.({
      id: `inv-${user.id}-${Date.now()}`,
      userId: user.id,
      type: 'channel',
      text: `Umeomba ${user.name} kuwa Admin — mwaliko unasubiri kibali`,
      time: 'sasa',
      unread: true,
      icon: 'megaphone',
    })
    setPicked(null)
    setQuery('')
    setResults([])
    onToast?.(`Mwaliko wa Admin umetumwa kwa ${user.name} (pending).`)
  }

  function removeInvite(userId) {
    set({ pendingInvites: pending.filter((p) => p.userId !== userId) })
  }

  const identityLabel =
    draft.ownerIdentity === 'hidden'
      ? 'Hidden on member-facing publications — ownership stays on the backend'
      : PUB_OWNER_IDENTITY.find((o) => o.id === draft.ownerIdentity)?.label || '—'

  return (
    <div className="psh-pcw__page">
      <div className="psh-pcw__intro">
        <h2 className="psh-pcw__title">Owner & Admin Team</h2>
        <p className="psh-pcw__sub">
          You are the channel Owner. Choose how your identity appears and whether to invite
          admins now — invitations stay pending until accepted.
        </p>
        <span className="psh-pcw__recRow">
          <span className={`psh-pcw__rec ${v.ok ? '' : 'is-warn'}`}>
            {v.ok ? 'Owner locked · admins pending until accepted' : 'Needs attention'}
          </span>
        </span>
      </div>

      <PcSection title="Owner" hint="The authenticated creator always owns this channel.">
        <div className="psh-pcw__revRows">
          <div className="psh-pcw__revRow">
            <span className="psh-pcw__revKey">Owner</span>
            <span className="psh-pcw__revVal">You (authenticated creator) — final control</span>
          </div>
          <div className="psh-pcw__revRow">
            <span className="psh-pcw__revKey">Ownership transfer</span>
            <span className="psh-pcw__revVal">Not available in this flow</span>
          </div>
        </div>
      </PcSection>

      <PcSection
        title="Owner display identity"
        hint="How your ownership appears on member-facing publications."
      >
        <PcOptions
          name="ownerIdentity"
          value={draft.ownerIdentity}
          onChange={(ownerIdentity) => set({ ownerIdentity })}
          options={PUB_OWNER_IDENTITY}
        />
        <p className="psh-pcw__hint">
          <IconInfo size={12} /> Hidden ≠ anonymous: the backend always keeps the authenticated
          owner for authority, audit and recovery.
        </p>
        <div className="psh-pcw__revRows">
          <div className="psh-pcw__revRow">
            <span className="psh-pcw__revKey">Current display</span>
            <span className="psh-pcw__revVal">{identityLabel}</span>
          </div>
        </div>
      </PcSection>

      <PcSection
        title="Administrators"
        hint="Admins receive a scoped permission template — never Owner powers."
      >
        <PcOptions
          name="adminSetup"
          value={draft.adminSetup}
          onChange={(adminSetup) => set({ adminSetup })}
          options={PUB_ADMIN_SETUP}
        />

        {draft.adminSetup === 'now' ? (
          <>
            <fieldset className="psh-pcw__field" style={{ marginTop: '12px' }}>
              <legend className="psh-pcw__label">Responsibility preset (permission template)</legend>
              <div className="psh-pcw__chips">
                {PUB_ADMIN_PRESETS.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    className={`psh-pcw__chip ${draft.adminPreset === p.id ? 'is-active' : ''}`}
                    aria-pressed={draft.adminPreset === p.id}
                    onClick={() => set({ adminPreset: p.id })}
                  >
                    {p.label}
                  </button>
                ))}
              </div>
              <span className="psh-pcw__hint">
                {PUB_ADMIN_PRESETS.find((p) => p.id === draft.adminPreset)?.hint}
              </span>
            </fieldset>

            <div className="psh-pcw__field">
              <label className="psh-pcw__label" htmlFor="pub-invite-q">
                Look up an existing PasiHai user
              </label>
              <form onSubmit={doSearch} style={{ display: 'flex', gap: '8px' }}>
                <input
                  id="pub-invite-q"
                  className="psh-pcw__input"
                  type="search"
                  value={query}
                  placeholder="Name or @handle"
                  autoComplete="off"
                  onChange={(e) => setQuery(e.target.value)}
                />
                <Button size="sm" variant="secondary" onClick={doSearch} disabled={searching} loading={searching} loadingLabel="Searching…">
                  <IconSearchSmall size={14} /> Search
                </Button>
              </form>
              {lookupErr ? (
                <span className="psh-pcw__err" role="alert">
                  {lookupErr}
                </span>
              ) : null}
            </div>

            {results.length ? (
              <div className="psh-pcw__revRows" role="list">
                {results.map((u) => {
                  const already = pending.some((p) => p.userId === u.id)
                  return (
                    <div key={u.id} className="psh-pcw__revRow" role="listitem">
                      <span className="psh-pcw__revKey">
                        {u.name} {u.handle ? <span className="psh-pcw__hint">{u.handle}</span> : null}
                      </span>
                      <span className="psh-pcw__revVal">
                        <Button
                          size="sm"
                          variant={already ? 'ghost' : 'primary'}
                          disabled={already}
                          onClick={() => sendInvite(u)}
                        >
                          {already ? 'Pending' : `Invite as ${PUB_ADMIN_PRESETS.find((p) => p.id === draft.adminPreset)?.label || 'Admin'}`}
                        </Button>
                      </span>
                    </div>
                  )
                })}
              </div>
            ) : null}
          </>
        ) : (
          <p className="psh-pcw__hint">
            Add admins later from the channel workspace — the recommended path. Nothing is
            pre-granted now.
          </p>
        )}
      </PcSection>

      {/* ── Pending invitations ──────────────────────────── */}
      <PcSection
        title="Pending invitations"
        hint="Invited admins receive access only after accepting. Until then they hold no team role."
      >
        {pending.length ? (
          <div className="psh-pcw__revRows">
            {pending.map((inv) => (
              <div key={inv.userId} className="psh-pcw__revRow">
                <span className="psh-pcw__revKey">
                  {inv.name || inv.identifier}{' '}
                  <span className="psh-pcw__hint">
                    {PUB_ADMIN_PRESETS.find((p) => p.id === inv.preset)?.label || 'Admin'}
                  </span>
                </span>
                <span className="psh-pcw__revVal">
                  <span className="psh-pcw__status is-busy">
                    <IconInfo size={12} /> Pending until accepted
                  </span>{' '}
                  <Button size="sm" variant="ghost" onClick={() => removeInvite(inv.userId)}>
                    <IconClose size={12} /> Remove
                  </Button>
                </span>
              </div>
            ))}
          </div>
        ) : (
          <p className="psh-pcw__hint">
            <IconCheck size={12} /> No pending invitations — the Owner alone manages the channel
            for now.
          </p>
        )}
      </PcSection>

      <PcStatus
        status={v.ok ? 'ready' : 'incomplete'}
        message={v.ok ? undefined : 'Review owner identity and admin setup.'}
      />
    </div>
  )
}
