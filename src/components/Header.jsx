// ══════════════════════════════════════════════════════════════
// PASIHAI — HEADER
// Pasihai                         🔔  👤  ⋮
// - Wordmark kushoto
// - Icons tatu: notifications, account, more (⋮)
// - Theme, DataSaved, System → ndani ya ⋮ (More menu)
// ══════════════════════════════════════════════════════════════

import Wordmark from './Wordmark.jsx'
import { IconBell, IconUser, IconMoreVertical, IconSwap } from './icons.jsx'
import { IconButton } from './ui.jsx'

export default function Header({ onNotifications, onAccount, onMore, onSystem, notificationCount = 0 }) {
  const countLabel = notificationCount > 99 ? '99+' : notificationCount > 0 ? String(notificationCount) : ''
  return (
    <header className="psh-header">
      <div className="psh-header__inner">
        <div className="psh-header__left">
          <a className="psh-header__brand" href="#/home" aria-label="Pasihai, mwanzo">
            <Wordmark size={30} />
          </a>
        </div>

        <div className="psh-header__right" role="group" aria-label="Vitendo vya juu">
          <IconButton
            label={countLabel ? `Taarifa (${notificationCount} mpya)` : 'Taarifa'}
            onClick={onNotifications}
            style={{ position: 'relative' }}
          >
            <IconBell size={22} />
            {countLabel ? (
              <span
                aria-hidden="true"
                style={{
                  position: 'absolute',
                  top: 2,
                  right: 2,
                  minWidth: 16,
                  height: 16,
                  padding: '0 4px',
                  borderRadius: 999,
                  background: 'var(--c-danger, #c62828)',
                  color: '#fff',
                  fontSize: 10,
                  fontWeight: 700,
                  lineHeight: '16px',
                  textAlign: 'center',
                  pointerEvents: 'none',
                }}
              >
                {countLabel}
              </span>
            ) : null}
          </IconButton>
          <IconButton label="Akaunti" onClick={onAccount}>
            <IconUser size={22} />
          </IconButton>
          <IconButton label="System" onClick={onSystem}>
            <IconSwap size={22} />
          </IconButton>
          <IconButton label="Menyu" onClick={onMore}>
            <IconMoreVertical size={22} />
          </IconButton>
        </div>
      </div>
    </header>
  )
}