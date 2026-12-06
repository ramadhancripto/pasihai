// ══════════════════════════════════════════════════════════════
// PASIHAI — HATUA 4: Channel Settings (sehemu ya workspace)
// Kadi moja sasa: ENGAGEMENT (ON-OFF) — Owner (manage:settings).
//   · Hisia · Maoni · Majibu · Kushiriki — kila kimoja ON/OFF halisi
//   · Enforcement: feed ya channel, kadi za workspace, fullscreen,
//     majibu ndani ya paneli ya maoni (hakuna engine mpya — config tu)
//   · Public channels: hazina rekodi → defaults ZOTE ON (haibadiliki)
// Stage 5 itaongeza utambulisho (Personal/Channel/Hidden) hapa.
// ══════════════════════════════════════════════════════════════

import { useEffect, useState } from 'react'

import { spacesService } from '../../services/spacesService.js'
import { IconInfo } from '../icons.jsx'

const ROWS = [
  { key: 'reactions', label: 'Hisia (Like)', desc: 'Wanachama wanaweza kupenda machapisho.' },
  { key: 'comments', label: 'Maoni', desc: 'Wanachama wanaweza kuandika maoni kwenye machapisho.' },
  { key: 'replies', label: 'Majibu (Replies)', desc: 'Kujibu maoni mengine ndani ya paneli ya maoni.' },
  { key: 'sharing', label: 'Kushiriki', desc: 'Kushirikisha upya na kutuma kiungo cha chapisho.' },
]

const IDENTITY = [
  { id: 'personal', label: 'Binafsi', desc: 'Jina na nembo yako ya kibinafsi.' },
  { id: 'channel', label: 'Chaneli', desc: 'Chapisho linaonekana kama channel hii.' },
  { id: 'hidden', label: 'Siri', desc: 'Bila jina — “Mwanachama wa kibinafsi”.' },
]

export default function WorkspaceSettings({ ws, onToast, onChanged }) {
  const [eng, setEng] = useState(() => ({
    reactions: true,
    comments: true,
    replies: true,
    sharing: true,
    ...(ws?.engagement || {}),
  }))
  const [identity, setIdentity] = useState('personal')
  const [busy, setBusy] = useState(null)

  /* Chaguo la mtumiaji kwa channel hii (session halisi) */
  useEffect(() => {
    if (!ws?.summary?.id) return
    let alive = true
    spacesService
      .getIdentity(ws.summary.id)
      .then((r) => {
        if (alive && r?.mode) setIdentity(r.mode)
      })
      .catch(() => {})
    return () => {
      alive = false
    }
  }, [ws?.summary?.id])

  const flip = async (key) => {
    if (busy) return
    const next = !eng[key]
    setBusy(key)
    try {
      const res = await spacesService.setChannelEngagement(ws.summary.id, { [key]: next })
      if (res?.changed) {
        setEng(res.engagement)
        onToast?.(`${ROWS.find((r) => r.key === key).label}: ${next ? 'WASHWA' : 'IMEZWA'} — imehifadhiwa`)
        onChanged?.()
      } else {
        onToast?.(res?.reason === 'no-permission' ? 'Huna ruhusa ya kubadilisha mipangilio' : 'Haikuweza kubadilishwa')
      }
    } finally {
      setBusy(null)
    }
  }

  const [pc, setPc] = useState(null)
  const [pcErr, setPcErr] = useState('')
  useEffect(() => {
    let alive = true
    spacesService.getPrivateConfig?.(ws.summary.id)
      .then((row) => { if (alive) setPc(row) })
      .catch(() => { if (alive) setPc(null) })
    return () => { alive = false }
  }, [ws?.summary?.id])

  return (
    <section className="psh-wsset" aria-label="Mipangilio ya channel">
      <div className="psh-wsp__head">
        <h2 className="psh-wsp__h">Mipangilio ya Channel</h2>
      </div>

      <section className="psh-wsset__card" aria-label="Engagement">
        <h3 className="psh-wsset__h">Usirikiano (Engagement)</h3>
        <p className="psh-wsset__note">
          <IconInfo size={14} aria-hidden="true" /> Vifungu vinavyodhibiti kile kinachoweza kufanywa na
          wanachama kwenye machapisho ya channel hii. Mabadiliko yanaonekana mara moja kwenye feed,
          kadi za workspace na paneli ya maoni.
        </p>
        <ul className="psh-wsset__list">
          {ROWS.map((r) => (
            <li key={r.key} className="psh-wsset__row">
              <span className="psh-wsset__id">
                <b>{r.label}</b>
                <span>{r.desc}</span>
              </span>
              <button
                type="button"
                role="switch"
                aria-checked={eng[r.key]}
                aria-label={`${r.label}: ${eng[r.key] ? 'washwa' : 'imezwa'}`}
                className={`psh-wsset__sw ${eng[r.key] ? 'is-on' : ''}`}
                disabled={busy === r.key}
                onClick={() => flip(r.key)}
              >
                <span className="psh-wsset__knob" aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
        <p className="psh-wsset__foot">
          Channel za umma (public) hazina rekodi hizi — zinabaki na ON zote. Hii ni mipangilio ya
          channel hii pekee.
        </p>
      </section>

      <section className="psh-wsset__card" aria-label="Utambulisho">
        <h3 className="psh-wsset__h">Utambulisho wa Kuchapisha</h3>
        <p className="psh-wsset__note">
          <IconInfo size={14} aria-hidden="true" /> Jinsi unavyoonekana unapochapisha kwenye channel
          hii. Chaguo lako hutumika kwenye kisanduku cha kupost (Composer).
        </p>
        <ul className="psh-wsset__list">
          {IDENTITY.map((m) => (
            <li key={m.id} className="psh-wsset__row">
              <span className="psh-wsset__id">
                <b>{m.label}</b>
                <span>{m.desc}</span>
              </span>
              <button
                type="button"
                role="radio"
                aria-checked={identity === m.id}
                aria-label={`Utambulisho: ${m.label}`}
                className={`psh-wsset__sw ${identity === m.id ? 'is-on' : ''}`}
                onClick={async () => {
                  const res = await spacesService.setIdentity(ws.summary.id, m.id)
                  if (res?.changed) {
                    setIdentity(res.mode)
                    onToast?.(`Utambulisho: ${m.label} — imehifadhiwa`)
                  }
                }}
              >
                <span className="psh-wsset__knob" aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
      </section>
      {pc?.config ? (
        <section className="psh-wsset__card" aria-label="Sera ya channel binafsi">
          <h3 className="psh-wsset__h">Sera inayotekelezwa</h3>
          <p className="psh-wsset__note">
            <IconInfo size={14} /> Thamani hizi zinatoka kwenye hifadhi, si rasimu ya wizard.
            Owner anabaki na mamlaka ya mwisho. Ratiba haina worker — haichapishwi yenyewe.
          </p>
          <label className="psh-wsset__note">Faragha
            <select className="psh-gw-input" value={pc.config.privacyMode} onChange={(e) => setPc((cur) => ({ ...cur, config: { ...cur.config, privacyMode: e.target.value } }))}>
              <option value="hidden">Hidden</option>
              <option value="discoverable">Discoverable — utambulisho tu</option>
            </select>
          </label>
          <label className="psh-wsset__note">Kujiunga
            <select className="psh-gw-input" value={pc.config.accessPolicy} onChange={(e) => setPc((cur) => ({ ...cur, config: { ...cur.config, accessPolicy: e.target.value } }))}>
              <option value="request">Ombi</option>
              <option value="invitation">Mwaliko</option>
              <option value="link">Kiungo</option>
            </select>
          </label>
          <label className="psh-wsset__note">Kuchapisha
            <select className="psh-gw-input" value={pc.config.publishAuthority} onChange={(e) => setPc((cur) => ({ ...cur, config: { ...cur.config, publishAuthority: e.target.value } }))}>
              <option value="owner_only">Owner</option>
              <option value="owner_admins">Owner na Admin</option>
              <option value="owner_admins_mods">Owner, Admin, Moderator</option>
              <option value="all_members">Wanachama</option>
            </select>
          </label>
          <label className="psh-wsset__note">Maoni
            <select className="psh-gw-input" value={pc.config.commentPerms} onChange={(e) => setPc((cur) => ({ ...cur, config: { ...cur.config, commentPerms: e.target.value, commentsEnabled: e.target.value !== 'disabled' } }))}>
              <option value="all">Wanachama</option>
              <option value="owner_admins">Owner na Admin</option>
              <option value="disabled">Zimezimwa</option>
            </select>
          </label>
          {pcErr ? <p className="psh-wsset__note">{pcErr}</p> : null}
          <button
            type="button"
            className="psh-btn psh-btn--sm psh-btn--primary"
            onClick={async () => {
              setPcErr('')
              try {
                const next = await spacesService.updatePrivateConfig(ws.summary.id, {
                  privacyMode: pc.config.privacyMode,
                  accessPolicy: pc.config.accessPolicy,
                  publishAuthority: pc.config.publishAuthority,
                  commentPerms: pc.config.commentPerms,
                  commentsEnabled: pc.config.commentPerms !== 'disabled',
                  directoryEnabled: pc.config.privacyMode === 'discoverable',
                })
                if (!next?.accessPolicy) throw new Error('Hifadhi haikurudisha sera.')
                setPc((cur) => ({ ...cur, config: next }))
                onToast?.('Sera imehifadhiwa na inatekelezwa.')
              } catch (err) {
                setPcErr(err?.message || 'Hifadhi imeshindwa. Hakuna kilichothibitishwa.')
              }
            }}
          >
            Hifadhi sera
          </button>
        </section>
      ) : null}
    </section>
  )
}
