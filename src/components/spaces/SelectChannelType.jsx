// ══════════════════════════════════════════════════════════════
// PASIHAI — SELECT CHANNEL TYPE (mlango wa Channel creation)
//
// Design: "Create a Channel" (picha ya muundo) — screen ya kwanza:
//   Public Channel  → PublicChannelWizard (Kurasa 1–7 za brief)
//   Private Channel → PrivateChannelWizard (hatua 8 kwa muundo wa brief)
//
// · Hakuna channel inaundwa hapa — uamuzi wa aina pekee.
// · Copy ni ya picha (English) kama ilivyo kwenye design.
// · Back = kufunga sheet (kama ilivyo kwenye paneli zingine).
// · CHANNEL_TYPE_OPTIONS ni chanzo kimoja cha data (pia hatua 1
//   ndani ya SpaceWizard hakuna nakala ya pili).
// ══════════════════════════════════════════════════════════════

import { useState } from 'react'
import { Button } from '../ui.jsx'
import { IconCheck, IconGlobe, IconMegaphone, IconShield } from '../icons.jsx'
import SpaceWizard, { CHANNEL_TYPE_OPTIONS } from './SpaceWizard.jsx'
import PublicChannelWizard from '../publicChannel/PublicChannelWizard.jsx'

export default function SelectChannelType({ onToast, onClose, onPrivate, onCreated }) {
  const [choice, setChoice] = useState(null)
  const [stage, setStage] = useState('pick') // 'pick' | 'public'

  /* Public → PublicChannelWizard (Kurasa 1–7 — mfumo wa brief) */
  if (stage === 'public') {
    return (
      <PublicChannelWizard
        onToast={onToast}
        onClose={onClose}
        onOpenChannel={onCreated}
      />
    )
  }

  const cont = () => {
    if (choice === 'private') return onPrivate?.()
    if (choice === 'public') return setStage('public')
    return undefined
  }

  return (
    <div className="psh-pct">
      <div className="psh-pct__hero">
        <span className="psh-pct__heroIc" aria-hidden="true">
          <IconMegaphone size={34} />
        </span>
        <h2 className="psh-pct__title">Create a Channel</h2>
        <p className="psh-pct__sub">Choose the type of channel you want to create.</p>
      </div>

      <div className="psh-pct__list" role="radiogroup" aria-label="Channel type">
        {CHANNEL_TYPE_OPTIONS.map((t) => {
          const on = choice === t.id
          const Icon = t.Icon
          return (
            <button
              key={t.id}
              type="button"
              role="radio"
              aria-checked={on}
              className={`psh-pct__card ${on ? 'is-on' : ''}`}
              onClick={() => setChoice(t.id)}
            >
              <span className="psh-pct__illus" aria-hidden="true">
                <Icon size={40} />
              </span>
              <span className="psh-pct__body">
                <span className="psh-pct__headRow">
                  <span className="psh-pct__name">{t.title}</span>
                  <span className={`psh-pct__badge psh-pct__badge--${t.id}`}>
                    {t.id === 'private' ? <IconShield size={13} /> : <IconGlobe size={13} />}
                    {t.badge}
                  </span>
                </span>
                <span className="psh-pct__desc">{t.desc}</span>
                <span className="psh-pct__rule" aria-hidden="true" />
                <span className="psh-pct__bullets">
                  {t.bullets.map((b) => (
                    <span key={b} className="psh-pct__bullet">
                      <IconCheck size={14} strokeWidth={2.4} />
                      {b}
                    </span>
                  ))}
                </span>
              </span>
              <span className={`psh-pct__tick ${on ? 'is-on' : ''}`} aria-hidden="true">
                {on ? <IconCheck size={16} strokeWidth={2.6} /> : null}
              </span>
            </button>
          )
        })}
      </div>

      <div className="psh-pct__foot">
        <Button variant="ghost" onClick={onClose}>
          Back
        </Button>
        <p className="psh-pct__hint">
          {choice ? 'Umechagua aina — endelea kuunda channel yako.' : 'Select one channel type to continue.'}
        </p>
        <Button variant="primary" onClick={cont} disabled={!choice}>
          Continue →
        </Button>
      </div>
    </div>
  )
}
