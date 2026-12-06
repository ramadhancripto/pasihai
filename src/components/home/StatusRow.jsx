// ═══════════════════════════════════════════════════════════════
// PASIHAI — STATUS / STORIES
// Safu ya mlalo; kila akaunti ina entry moja, Status zake ziko kwenye viewer.
// Media preview kubwa, avatar + jina, horizontal scroll.
// ═══════════════════════════════════════════════════════════════

import { useEffect, useState, useRef } from 'react'

import { homeService } from '../../services/homeService.js'
import { statusErrorMessage } from '../../utils/statusMedia.js'
import { Avatar } from '../ui.jsx'
import { IconArrowRight, IconPlay, IconPlus } from '../icons.jsx'

// ── Data ya maonekeo (demo) tu — hii haitumi data halisi za mtumiaji.
// Inatumika pekee ili row ya Status uone sawa wakati data halisi ni ngumu.
const MOCK_STATUSES = [
  {
    id: 'mock-status-pasihai',
    userId: 'pasihai-official',
    own: false,
    label: 'PasiHai Official',
    user: { id: 'pasihai-official', name: 'PasiHai Official', handle: '@pasihai', verified: true, type: 'channel' },
    mediaUrl: 'https://images.unsplash.com/photo-1506905925346-21bda4d32df4?w=400&q=80',
    mediaType: 'image',
    media: { url: 'https://images.unsplash.com/photo-1506905925346-21bda4d32df4?w=400&q=80', type: 'image' },
    createdAt: new Date(Date.now() - 600000).toISOString(),
    expiresAt: new Date(Date.now() + 86400000).toISOString(),
    ring: 'creator',
    live: false,
    viewed: false,
    statusCount: 1,
  },
  {
    id: 'mock-status-daniel',
    userId: 'daniel-mollel',
    own: false,
    label: 'Daniel Mollel',
    user: { id: 'daniel-mollel', name: 'Daniel Mollel', handle: '@daniel', verified: false, type: 'person' },
    mediaUrl: 'https://images.unsplash.com/photo-1529626455594-4ff0802cfb7e?w=400&q=80',
    mediaType: 'image',
    media: { url: 'https://images.unsplash.com/photo-1529626455594-4ff0802cfb7e?w=400&q=80', type: 'image' },
    createdAt: new Date(Date.now() - 1800000).toISOString(),
    expiresAt: new Date(Date.now() + 86400000).toISOString(),
    ring: 'green',
    live: false,
    viewed: false,
    statusCount: 1,
  },
  {
    id: 'mock-status-amina',
    userId: 'amina-said',
    own: false,
    label: 'Amina Said',
    user: { id: 'amina-said', name: 'Amina Said', handle: '@amina', verified: false, type: 'person' },
    mediaUrl: 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=400&q=80',
    mediaType: 'image',
    media: { url: 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=400&q=80', type: 'image' },
    createdAt: new Date(Date.now() - 3600000).toISOString(),
    expiresAt: new Date(Date.now() + 86400000).toISOString(),
    ring: 'blue',
    live: false,
    viewed: true,
    statusCount: 1,
  },
]

const CREATE_STATUS_SLOT = {
  id: 'status-create-slot',
  userId: 'me',
  own: true,
  isCreateSlot: true,
  label: 'Unda Hadithi',
  statuses: [],
}

export default function StatusRow({ onOpenStatus, onOpenAll, version = 0 }) {
  const [items, setItems] = useState(null)
  const [error, setError] = useState(null)
  const [loading, setLoading] = useState(true)
  const [retryKey, setRetryKey] = useState(0)
  const [useMock, setUseMock] = useState(false)
  const scrollRef = useRef(null)

  useEffect(() => {
    let active = true
    setLoading(true)
    setError(null)
    setItems(null)

    homeService.getStatusStrip()
      .then((nextItems) => {
        if (!active) return
        const liveItems = nextItems.filter((i) => i.statuses && i.statuses.length > 0)
        // 2026-11-28: hakuna status za kubuni tena. Bila status halisi row
        // inaonyesha kitufe cha kuunda pekee (hali tupu ya kweli).
        if (liveItems.length === 0) {
          setUseMock(false)
          setItems(liveItems)
          setLoading(false)
          return
        }
        setItems(liveItems)
        setLoading(false)
      })
      .catch((loadError) => {
        if (active) {
          // Kosa halisi linaonyeshwa (na kitufe cha kujaribu tena) badala ya
          // kuficha kushindwa nyuma ya status za maonekeo.
          setUseMock(false)
          setError(loadError)
          setItems([])
          setLoading(false)
        }
      })

    return () => { active = false }
  }, [version, retryKey])

  const handleWheel = (e) => {
    const el = scrollRef.current
    if (!el) return
    if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
      e.preventDefault()
      el.scrollLeft += e.deltaY
    }
  }

  const displayItems = useMock ? MOCK_STATUSES : (items || [])

  if (loading) {
    return (
      <section className="psh-status" aria-label="Status">
        <div className="psh-status__row psh-status__row--skeleton">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="psh-status__item psh-status__item--skel" />
          ))}
        </div>
      </section>
    )
  }

  if (error) {
    return (
      <section className="psh-status" aria-label="Status">
        <button
          type="button"
          className="psh-status__retry"
          onClick={() => setRetryKey((key) => key + 1)}
          aria-label="Jaribu tena"
        >
          <IconPlay size={16} />
        </button>
      </section>
    )
  }

  const hasOwnGroup = displayItems.some((item) => item.own)
  const rowItems = hasOwnGroup ? displayItems : [CREATE_STATUS_SLOT, ...displayItems]

  return (
    <section className="psh-status" aria-label="Status">
      <ul className="psh-status__row" ref={scrollRef} onWheel={handleWheel} dir="ltr">
        {rowItems.map((item) => {
          const user = item.user
          const ringTone = item.own ? 'own' : ringForUser(user, item)
          const name = item.own ? '' : item.label || user?.name || ''
          const viewed = !item.own && item.viewed

          return (
            <li
              key={item.id}
              className={`psh-status__item ${viewed ? 'psh-status__item--viewed' : ''}`}
              data-status-own={item.own ? 'true' : 'false'}
              data-status-id={item.id}
            >
              <button
                type="button"
                className="psh-status__btn"
                onClick={() => (item.isCreateSlot ? onOpenStatus?.('me') : onOpenStatus?.(item))}
                aria-label={item.isCreateSlot ? 'Unda Hadithi' : `Status ya ${name}`}
              >
                <span className={`psh-status__card psh-status__card--tone-${ringTone}`}>
                  {item.isCreateSlot ? (
                    <span className="psh-status__createcard" aria-hidden="true">
                      <IconPlus size={24} />
                    </span>
                  ) : item.mediaUrl ? (
                    <img className="psh-status__thumb" src={item.mediaUrl} alt="" loading="lazy" />
                  ) : (
                    <span className={`psh-status__gradient psh-status__gradient--${ringTone}`} aria-hidden="true">
                      <Avatar user={user} size={40} shape="circle" badge={false} />
                    </span>
                  )}
                  {item.hasVideo ? (
                    <span className="psh-status__video" aria-hidden="true"><IconPlay size={14} /></span>
                  ) : null}
                  {!item.own && item.live ? (
                    <span className="psh-status__live" aria-hidden="true">
                      <span className="psh-status__livedot" />
                    </span>
                  ) : null}
                </span>

                <span className={`psh-status__name ${viewed ? 'is-viewed' : ''}`}>
                  {item.isCreateSlot ? 'Unda Hadithi' : name}
                </span>
              </button>
            </li>
          )
        })}

        <li className="psh-status__item psh-status__item--more">
          <button type="button" className="psh-status__btn" onClick={onOpenAll} aria-label="Status zote">
            <span className="psh-status__card psh-status__card--more">
              <span className="psh-status__moreicon"><IconArrowRight size={18} /></span>
            </span>
          </button>
        </li>
      </ul>
    </section>
  )
}

function ringForUser(user = {}, item) {
  if (item?.ring === 'creator' || user.type === 'creator') return 'gold'
  if (user.type === 'channel') return 'blue'
  return 'green'
}
