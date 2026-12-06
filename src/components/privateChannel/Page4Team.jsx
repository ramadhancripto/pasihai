// ══════════════════════════════════════════════════════════════
// PASIHAI — PRIVATE CHANNEL · PAGE 4: OWNER & ADMIN TEAM
//
//   · Owner = authenticated creator (hakuna kubadilisha owner)
//   · Team structure (3) → sections zinatokea kulingana nayo
//   · Admin/Moderator: user search HALISI (identityRepository
//     searchUsers) · ongeza · ondoa · kuzuia duplicate
//   · Admin permissions: NYEPO7 kila moja pekee (default za brief)
//   · Owner final control: LAZIMA (locked — hauzuiwi)
//
// Hakuna fake accounts. Hakuna channel inayoUNDWA hapa.
// Backend: role ops zinahitaji server-side authorization —
// hiyo ni sehemu ya delivery report (hakuna RLS changes hapa).
// ══════════════════════════════════════════════════════════════

import { useEffect, useRef, useState } from 'react'
import useAsyncData from '../../hooks/useAsyncData.js'
import { accountService } from '../../services/accountService.js'
import { Avatar } from '../ui.jsx'
import { IconCheck, IconLock, IconSearchSmall } from '../icons.jsx'
import {
  PC_ADMIN_PERM_CHOICES,
  PC_ADMIN_PERMISSIONS,
  PC_TEAM_STRUCTURES,
  adminsActive,
  modsActive,
} from './pcOptions.js'
import { PcOptions, PcSection, PcToggle } from './PcUi.jsx'

function UserSearchList({ draft, setDraft, kind }) {
  const listKey = kind === 'admin' ? 'adminIds' : 'modIds'
  const enabledKey = kind === 'admin' ? 'adminTeamEnabled' : 'modTeamEnabled'
  const roleLabel = kind === 'admin' ? 'Admin' : 'Moderator'
  const [q, setQ] = useState('')
  const [results, setResults] = useState(null) // null = idle, [] = hakuna, err string
  const [searching, setSearching] = useState(false)
  const seq = useRef(0)
  const selected = draft[listKey] || []

  useEffect(() => {
    const query = q.trim()
    const my = ++seq.current
    if (query.length < 2) {
      setResults(null)
      setSearching(false)
      return undefined
    }
    setSearching(true)
    const timer = setTimeout(() => {
      accountService
        .searchUsers(query, 6)
        .then((list) => {
          if (seq.current !== my) return
          setResults(list || [])
          setSearching(false)
        })
        .catch(() => {
          if (seq.current !== my) return
          setResults('error')
          setSearching(false)
        })
    }, 350)
    return () => clearTimeout(timer)
  }, [q])

  const selectedIds = new Set(selected.map((u) => u.id))
  const add = (u) => {
    if (selectedIds.has(u.id)) return
    setDraft({ [listKey]: [...selected, { id: u.id, name: u.name, handle: u.handle, avatarUrl: u.avatarUrl || '' }] })
    setQ('')
    setResults(null)
  }
  const remove = (id) => setDraft({ [listKey]: selected.filter((u) => u.id !== id) })

  return (
    <div className="psh-pcw__team">
      <div className="psh-pcw__searchRow">
        <span className="psh-pcw__searchIcon" aria-hidden="true">
          <IconSearchSmall size={15} />
        </span>
        <input
          className="psh-pcw__input psh-pcw__searchInput"
          type="search"
          value={q}
          disabled={!draft[enabledKey]}
          placeholder={`Search people to add as ${roleLabel.toLowerCase()}…`}
          aria-label={`Search people to add as ${roleLabel}`}
          onChange={(e) => setQ(e.target.value)}
        />
        {searching ? <span className="psh-pcw__searchState">Searching…</span> : null}
      </div>

      {results === 'error' ? (
        <p className="psh-pcw__err" role="alert">
          Couldn't search people — check your connection and try again.
        </p>
      ) : null}
      {Array.isArray(results) && results.length === 0 ? (
        <p className="psh-pcw__hint">No people match that search.</p>
      ) : null}
      {Array.isArray(results) && results.length > 0 ? (
        <ul className="psh-pcw__results">
          {results.map((u) => {
            const already = selectedIds.has(u.id)
            return (
              <li key={u.id} className="psh-pcw__resultRow">
                <Avatar user={u} size={30} />
                <span className="psh-pcw__resultText">
                  <span className="psh-pcw__resultName">{u.name}</span>
                  <span className="psh-pcw__resultHandle">{u.handle}</span>
                </span>
                <button
                  type="button"
                  className="psh-btn psh-btn--sm psh-btn--soft"
                  disabled={already || !draft[enabledKey]}
                  onClick={() => add(u)}
                >
                  {already ? 'Added' : 'Add'}
                </button>
              </li>
            )
          })}
        </ul>
      ) : null}

      <ul className="psh-pcw__picked" aria-label={`Selected ${roleLabel}s`}>
        {selected.map((u) => (
          <li key={u.id} className="psh-pcw__resultRow">
            <Avatar user={u} size={30} />
            <span className="psh-pcw__resultText">
              <span className="psh-pcw__resultName">{u.name}</span>
              <span className="psh-pcw__resultHandle">{u.handle}</span>
            </span>
            <span className={`psh-pcw__roleBadge ${kind === 'mod' ? 'is-mod' : ''}`}>{roleLabel}</span>
            <button
              type="button"
              className="psh-btn psh-btn--sm psh-btn--ghost"
              onClick={() => remove(u.id)}
              aria-label={`Remove ${u.name} from ${roleLabel}s`}
            >
              Remove
            </button>
          </li>
        ))}
        {selected.length === 0 ? (
          <li className="psh-pcw__hint">No {roleLabel.toLowerCase()}s selected yet.</li>
        ) : null}
      </ul>
      <p className="psh-pcw__hint">
        Selecting someone prepares the appointment — the backend must confirm the person is a
        valid PasiHai account and record the role assignment. {roleLabel}s cannot elevate
        themselves.
      </p>
    </div>
  )
}

export default function Page4Team({ draft, setDraft }) {
  const owner = useAsyncData(() => accountService.getCurrentUser(), [])
  const set = (patch) => setDraft(patch)

  const structure = draft.teamStructure
  const showAdmins = structure !== 'owner_only'
  const showMods = structure === 'owner_admins_mods'
  const adminsOn = adminsActive(draft)
  const permsActive = adminsOn
  const setPerm = (id, value) => set({ permissions: { ...draft.permissions, [id]: value } })

  return (
    <div className="psh-pcw__page">
      {/* ── A. Channel Owner ─────────────────────────────── */}
      <PcSection
        title="Channel owner"
        hint="The authenticated creator is established as Owner. Ownership cannot be replaced, removed or transferred through this page."
      >
        <div className="psh-pcw__ownerCard">
          {owner ? (
            <Avatar user={owner} size={44} />
          ) : (
            <span className="psh-pcw__thumb" aria-hidden="true" />
          )}
          <span className="psh-pcw__resultText">
            <span className="psh-pcw__resultName">{owner?.name || '…'}</span>
            <span className="psh-pcw__resultHandle">{owner?.handle || ''}</span>
          </span>
          <span className="psh-pcw__roleBadge is-owner">
            <IconLock size={11} /> Owner
          </span>
        </div>
        <p className="psh-pcw__hint">
          The Owner retains final control over ownership, appointments, role changes,
          ownership transfer, deletion and critical security settings.
        </p>
      </PcSection>

      {/* ── B. Team structure ────────────────────────────── */}
      <PcSection title="Team structure" hint="Determines which team sections apply.">
        <PcOptions
          name="Team structure"
          value={structure}
          onChange={(id) =>
            set({
              teamStructure: id,
              // Sekta zinazohusika zinafaa kufungwa waziwi
              adminTeamEnabled: id === 'owner_only' ? false : draft.adminTeamEnabled,
              modTeamEnabled: id === 'owner_admins_mods' ? draft.modTeamEnabled : false,
            })
          }
          options={PC_TEAM_STRUCTURES}
        />
      </PcSection>

      {/* ── C. Admin team ────────────────────────────────── */}
      {showAdmins ? (
        <PcSection title="Admin team">
          <PcToggle
            id="pcw-admin-team"
            label="Enable admin team"
            hint="Admins manage the channel under the Owner within the permissions below."
            checked={draft.adminTeamEnabled}
            onChange={(on) => set({ adminTeamEnabled: on })}
          />
          {draft.adminTeamEnabled ? <UserSearchList draft={draft} setDraft={set} kind="admin" /> : (
            <p className="psh-pcw__note is-warn">
              Admin team is disabled — no Admin permissions are effective.
            </p>
          )}
        </PcSection>
      ) : null}

      {/* ── D. Moderator team ────────────────────────────── */}
      {showMods ? (
        <PcSection title="Moderator team">
          <PcToggle
            id="pcw-mod-team"
            label="Enable moderator team"
            hint="Moderators handle moderation only — they do not automatically inherit Admin permissions."
            checked={draft.modTeamEnabled}
            onChange={(on) => set({ modTeamEnabled: on })}
          />
          {draft.modTeamEnabled ? <UserSearchList draft={draft} setDraft={set} kind="mod" /> : (
            <p className="psh-pcw__hint">Moderator team is disabled for this structure.</p>
          )}
        </PcSection>
      ) : null}

      {/* ── Admin permissions (7 — independent) ──────────── */}
      <PcSection
        title="Admin permissions"
        hint="Each permission is stored independently — changing one never changes another."
      >
        {!permsActive ? (
          <p className="psh-pcw__note is-warn">
            {structure === 'owner_only'
              ? 'Owner Only structure — Admin permissions are not active.'
              : 'Admin team is disabled — Admin permissions are not effective.'}
          </p>
        ) : null}
        <div className={`psh-pcw__permTable ${permsActive ? '' : 'is-inactive'}`}>
          {PC_ADMIN_PERMISSIONS.map((p) => (
            <div key={p.id} className="psh-pcw__permRow">
              <span className="psh-pcw__permLabel">{p.label}</span>
              <div className="psh-pcw__permChoices" role="radiogroup" aria-label={p.label}>
                {PC_ADMIN_PERM_CHOICES.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    role="radio"
                    aria-checked={(draft.permissions?.[p.id] ?? p.def) === c.id}
                    disabled={!permsActive}
                    className={`psh-pcw__permChip ${
                      (draft.permissions?.[p.id] ?? p.def) === c.id ? 'is-active' : ''
                    }`}
                    onClick={() => setPerm(p.id, c.id)}
                  >
                    {c.label}
                  </button>
                ))}
              </div>
            </div>
          ))}
        </div>
        <p className="psh-pcw__hint">
          Defaults: publish/manage/rules/invite/analytics = Owner + Admins · approve/remove =
          Owner only.
        </p>
      </PcSection>

      {/* ── Owner final control (mandatory) ──────────────── */}
      <PcSection title="Owner protection">
        <PcToggle
          id="pcw-owner-control"
          label="Owner retains final control"
          hint="Ownership transfer and channel deletion are Owner-only actions (not available on this page). Admins and Moderators cannot promote themselves, replace or remove the Owner."
          checked
          locked
          onChange={() => {}}
        />
        <p className="psh-pcw__hint">
          <IconCheck size={12} /> This setting is mandatory and cannot be disabled.
        </p>
      </PcSection>
    </div>
  )
}
