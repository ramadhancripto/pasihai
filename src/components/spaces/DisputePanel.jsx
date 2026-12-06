// ══════════════════════════════════════════════════════════════
// PASIHAI — DISPUTE PANEL (Control System: Migogoro)
//
// Mwanachama anawasilisha mgogoro dhidi ya uamuzi/maudhui (mmiliki
// anatua kwenye Mipangilio ▸ Migogoro). Hakuna engine mpya: data
// huingia kwenye spacesService.fileDispute (session audit trail).
// ══════════════════════════════════════════════════════════════

import { useState } from 'react'
import { spacesService } from '../../services/spacesService.js'
import { IconShield } from '../icons.jsx'

export default function DisputePanel({ spaceId, spaceName, onToast, onClose }) {
  const [target, setTarget] = useState(spaceName || '')
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState(false)

  const submit = async () => {
    if (busy) return
    if (!reason.trim()) {
      onToast?.('Eleza mgogoro wako kwanza')
      return
    }
    setBusy(true)
    try {
      const res = await spacesService.fileDispute(spaceId, { target, reason })
      if (res?.filed) {
        onToast?.('Mgogoro umewasilishwa — mmiliki ataupitia')
        onClose?.()
      } else {
        onToast?.(res?.reason === 'reason-required' ? 'Eleza mgogoro wako' : 'Uwasilishaji umeshindwa')
      }
    } catch (e) {
      onToast?.(`Hitilafu: ${e?.message || 'mgogoro haukuwasilishwa'}`)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="psh-sp__card" aria-label="Wasilisha mgogoro">
      <h2 className="psh-sp__h">
        <IconShield size={15} aria-hidden="true" /> Mgogoro — {spaceName}
      </h2>
      <p className="psh-sp__text">
        Tumia hii kupinga uamuzi au maudhui. Mmiliki ataona mgogoro kwenye
        Mipangilio ▸ Migogoro na kutatua au kuondoa.
      </p>
      <label className="psh-swz__field">
        <span className="psh-swz__label">Nini kinagomiwa?</span>
        <input
          className="psh-swz__input"
          value={target}
          onChange={(e) => setTarget(e.target.value)}
          placeholder="Mfano: chapisho lililokataliwa / uamuzi wa mwanachama"
          aria-label="Lengo la mgogoro"
        />
      </label>
      <label className="psh-swz__field">
        <span className="psh-swz__label">Maelezo</span>
        <textarea
          className="psh-swz__input"
          rows={4}
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          placeholder="Eleza kwa nini…"
          aria-label="Maelezo ya mgogoro"
        />
      </label>
      <div className="psh-cman__acts">
        <button type="button" className="psh-btn psh-btn--sm psh-btn--primary" disabled={busy} onClick={submit} aria-label="Tuma mgogoro">
          Tuma mgogoro
        </button>
        <button type="button" className="psh-btn psh-btn--sm psh-btn--ghost" disabled={busy} onClick={() => onClose?.()}>
          Ghairi
        </button>
      </div>
    </div>
  )
}
