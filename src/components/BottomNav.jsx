// ══════════════════════════════════════════════════════════════
// PASIHAI — BOTTOM NAVIGATION (Hatua 1)
// Destinations TANO pekee:
//   Home → Consume     · Chat → Communicate · Gundua → Discover
//   Spaces → Participate · Business → Operate
// Hakuna ya sita. Hakuna duplication na Home tabs.
// ══════════════════════════════════════════════════════════════

import {
  IconHome,
  IconChat,
  IconGundua,
  IconSpaces,
  IconBusiness,
} from './icons.jsx'
import { supabaseConfig } from '../lib/supabaseConfig.js'

const IS_LIVE = supabaseConfig.isLive
const STATUS_LABEL = IS_LIVE ? 'Live' : 'Demo'
const STATUS_DESC = IS_LIVE
  ? 'Imeunganishwa na Supabase live.'
  : 'Preview ya ndani (mock); unganisha Supabase live kwa data halisi.'
const BUSINESS_DESC = IS_LIVE
  ? 'Simamia bidhaa, hifadhi, oda na wateja kupitia Supabase live (migration 082).'
  : 'Moduli ya Business katika hali ya demo (localStorage); unganisha Supabase live kwa matumizi halisi.'

export const NAV_ITEMS = [
  {
    id: 'home', label: 'Home', Icon: IconHome, purpose: 'Kutazama',
    statusLabel: STATUS_LABEL, statusDescription: STATUS_DESC,
  },
  {
    id: 'chat', label: 'Chat', Icon: IconChat, purpose: 'Mawasiliano',
    statusLabel: STATUS_LABEL, statusDescription: STATUS_DESC,
  },
  {
    id: 'gundua', label: 'Gundua', Icon: IconGundua, purpose: 'Kugundua',
    statusLabel: STATUS_LABEL, statusDescription: STATUS_DESC,
  },
  {
    id: 'spaces', label: 'Spaces', Icon: IconSpaces, purpose: 'Kushiriki',
    statusLabel: STATUS_LABEL, statusDescription: STATUS_DESC,
  },
  {
    id: 'business',
    label: 'Business',
    Icon: IconBusiness,
    purpose: 'Kuendesha',
    statusLabel: STATUS_LABEL,
    statusDescription: BUSINESS_DESC,
  },
]

export default function BottomNav({ active, onChange }) {
  return (
    <nav className="psh-nav" aria-label="Urambazaji mkuu">
      <ul className="psh-nav__list">
        {NAV_ITEMS.map(({ id, label, Icon, statusDescription }) => {
          const isActive = active === id
          return (
            <li key={id} className="psh-nav__item">
              <button
                type="button"
                className={`psh-nav__btn ${isActive ? 'is-active' : ''}`}
                aria-label={label}
                aria-description={statusDescription}
                aria-current={isActive ? 'page' : undefined}
                title={`${label}: ${statusDescription}`}
                onClick={() => onChange(id)}
              >
                <span className="psh-nav__icon">
                  <Icon size={23} strokeWidth={isActive ? 1.9 : 1.7} />
                </span>
                <span className="psh-nav__meta">
                  <span className="psh-nav__label">{label}</span>
                </span>
              </button>
            </li>
          )
        })}
      </ul>
    </nav>
  )
}
