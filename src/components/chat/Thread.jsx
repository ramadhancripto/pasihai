// ══════════════════════════════════════════════════════════════
// PASIHAI — THREAD (Direct + Group: mfumo MMOJA)
//
// · bubbles za aina zote (text · reply · audio · poll · location ·
//   shared · doc · announcement · video/media)
// · composer MOJA (text · attach · camera · mic · send)
// · vitendo vya ujumbe: long-press (vidole) / ⋯ (keyboard+mouse) →
//   sheet moja (reuse ya Sheet ileile ya app)
// · swipe → jibu
// · sera ya relay: media haipiti — inaonyeshwa njia mbadala, si kubadili kimya
// ══════════════════════════════════════════════════════════════

import { useEffect, useRef, useState } from 'react'

import Sheet from '../Sheet.jsx'
import { Waveform } from '../ui.jsx'
import { ChatAvatar, Ticks, DeliveryLine, ROUTES } from './ChatBits.jsx'
import { chatService } from '../../services/chatService.js'
import {
  IconArrowRight,
  IconBan,
  IconCheck,
  IconChecks,
  IconChevronLeft,
  IconHub,
  IconComment,
  IconDownload,
  IconFile,
  IconInfo,
  IconMapPin,
  IconPhone,
  IconMoreVertical,
  IconPaperclip,
  IconPhoto,
  IconPlay,
  IconPoll,
  IconRadar,
  IconRefresh,
  IconRelay,
  IconSend,
  IconShare,
  IconShield,
  IconSpaces,
  IconTimer,
  IconVideo,
  IconBolt,
} from '../icons.jsx'

/* ── Ujumbe mmoja ───────────────────────────────────────────── */

function MessageBubble({ m, group, onAction, onReplySwipe, onResolve, onReact, onPlay, onDownload, onToast }) {
  const [played, setPlayed] = useState(false)
  const ref = useRef(null)
  const touch = useRef({ x: 0, y: 0, active: false })
  const timer = useRef(null)
  const [shift, setShift] = useState(0)

  const mine = m.from === 'me'

  /* Long-press (vidole) — si njia PEKEE: kitufe cha ⋯ kinapatikana kila wakati */
  const onTouchStart = (e) => {
    const t = e.touches[0]
    touch.current = { x: t.clientX, y: t.clientY, active: true }
    timer.current = window.setTimeout(() => {
      if (touch.current.active) onAction(m)
    }, 480)
  }
  const onTouchMove = (e) => {
    if (!touch.current.active) return
    const t = e.touches[0]
    const dx = t.clientX - touch.current.x
    const dy = Math.abs(t.clientY - touch.current.y)
    if (dy > 18) {
      window.clearTimeout(timer.current)
      touch.current.active = false
      setShift(0)
      return
    }
    if (dx > 6) {
      window.clearTimeout(timer.current)
      setShift(Math.min(64, dx))
    }
  }
  const onTouchEnd = () => {
    window.clearTimeout(timer.current)
    if (shift > 52) onReplySwipe(m)
    setShift(0)
    touch.current.active = false
  }

  const pct = (v) => `${Math.max(4, Math.min(100, v))}%`

  return (
    <div className={`psh-msg ${mine ? 'psh-msg--me' : 'psh-msg--them'}`}>
      <button
        type="button"
        className="psh-msg__more"
        aria-label={`Vitendo vya ujumbe: ${m.text ? m.text.slice(0, 40) : m.kind}`}
        onClick={() => onAction(m)}
      >
        <IconMoreVertical size={16} />
      </button>

      <div className="psh-msg__col">
        {/* ALIYETUMA — inaonekana kwa Direct NA Vikundi (sio vikundi pekee) */}
        {!mine && m.from !== 'system' ? (
          <span className="psh-msg__sender">
            <b>{m.senderName || m.from}</b>
            {m.role ? (
              <span className={`psh-msg__role ${/Msimamizi|Kiongozi/.test(m.role) ? 'psh-msg__role--gold' : ''}`}>
                {m.role}
              </span>
            ) : null}
          </span>
        ) : null}

        <div
          ref={ref}
          className="psh-msg__bubble"
          style={shift ? { transform: `translateX(${shift}px)` } : undefined}
          onTouchStart={onTouchStart}
          onTouchMove={onTouchMove}
          onTouchEnd={onTouchEnd}
          onContextMenu={(e) => {
            e.preventDefault()
            onAction(m)
          }}
          onDoubleClick={() => onReplySwipe(m)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') onAction(m)
          }}
          tabIndex={0}
          role="group"
          aria-label={`Ujumbe kutoka ${mine ? 'wewe' : m.from}`}
        >
          {m.replyTo ? (
            <div className="psh-msg__quote">
              <span className="psh-msg__quoteby">{m.replyTo.by}</span>
              <span className="psh-msg__quotetext">{m.replyTo.text}</span>
            </div>
          ) : null}

          {/* ── Aina za ujumbe ───────────────────────────── */}

          {m.kind === 'announcement' && m.announcement ? (
            <div className="psh-msg__ann">
              <span className="psh-msg__eyebrow">📢 Tangazo kutoka {m.announcement.from}</span>
              <p className="psh-msg__text">{m.announcement.text}</p>
            </div>
          ) : null}

          {m.text && m.kind !== 'announcement' ? <p className="psh-msg__text">{m.text}</p> : null}

          {m.kind === 'audio' && m.audio ? (
            <div className="psh-msg__audio">
              <button
                type="button"
                className="psh-msg__play"
                aria-label={played ? 'Sauti imesikilizwa' : 'Sikiliza sauti'}
                aria-pressed={played}
                onClick={() => {
                  setPlayed((v) => !v)
                  onPlay?.(m, !played)
                }}
              >
                <IconPlay size={15} />
              </button>
              <span className="psh-msg__wave">
                <Waveform bars={Array.from({ length: m.audio.bars || 22 }, (_, i) => 6 + ((i * 7) % 14))} progress={played ? 1 : m.audio.progress || 0.3} />
              </span>
              <span className="psh-msg__dur">{m.audio.duration || '0:38'}</span>
            </div>
          ) : null}

          {/* Kiambatisho halisi (live): signed URL ya bucket ya PRIVATE. */}
          {m.mediaPath && !m.media ? (
            m.mediaUrl ? (
              <div className="psh-msg__attachment">
                {m.kind === 'image' ? <img src={m.mediaUrl} alt="Picha iliyotumwa" loading="lazy" style={{ maxWidth: '100%', borderRadius: 12, display: 'block' }} /> : null}
                {m.kind === 'video' ? <video src={m.mediaUrl} controls preload="metadata" style={{ maxWidth: '100%', borderRadius: 12, display: 'block' }} /> : null}
                {m.kind === 'audio' ? <audio src={m.mediaUrl} controls preload="metadata" /> : null}
                {m.kind === 'file' ? <a href={m.mediaUrl} target="_blank" rel="noopener noreferrer">Fungua faili (PDF)</a> : null}
              </div>
            ) : (
              <div className="psh-msg__attachment psh-msg__attachment--missing">Kiambatisho hakipatikani</div>
            )
          ) : null}

          {(m.kind === 'video' || m.kind === 'image') && m.media ? (
            <div className="psh-msg__guard">
              <div className="psh-msg__videoframe">
                {m.kind === 'image' ? <IconPhoto size={26} /> : <IconVideo size={26} />}
                <span>{m.media.label}</span>
                <span className="psh-msg__videobadge">{m.media.meta}</span>
              </div>
              {m.guard ? (
                <>
                  <div className="psh-msg__guardcard">
                    <span className="psh-msg__guardtitle">
                      <IconTimer size={15} />
                      {m.guard.title}
                    </span>
                    <span className="psh-msg__guardtext">{m.guard.text}</span>
                  </div>
                  <div className="psh-msg__guardactions">
                    <button
                      type="button"
                      className="psh-msg__guardbtn psh-msg__guardbtn--primary"
                      onClick={() => onResolve(m.id, 'data-now')}
                    >
                      <IconBolt size={15} />
                      {m.guard.primary}
                    </button>
                    <button
                      type="button"
                      className="psh-msg__guardbtn"
                      onClick={() => onResolve(m.id, 'wait-wifi')}
                    >
                      <IconRadar size={15} />
                      {m.guard.secondary}
                    </button>
                  </div>
                </>
              ) : null}
            </div>
          ) : null}

          {m.poll ? (
            <div className="psh-msg__poll">
              <span className="psh-msg__pollhead">
                <IconPoll size={12} /> Kura ya Haraka
              </span>
              <span className="psh-msg__pollq">{m.poll.title}</span>
              {m.poll.options.map((o) => (
                <span key={o.id} className={`psh-msg__opt ${o.chosen ? 'psh-msg__opt--chosen' : ''}`}>
                  <span className="psh-msg__optrow">
                    <span>{o.chosen ? '✅ ' : ''}{o.label}</span>
                    <span>{o.votes}%{o.count ? ` (${o.count} kura)` : ''}</span>
                  </span>
                  <span className="psh-msg__bar">
                    <span className="psh-msg__barfill" style={{ width: pct(o.votes) }} />
                  </span>
                </span>
              ))}
              <span className="psh-msg__pollfoot">
                Kura {m.poll.total} zilizopigwa · {m.poll.options.find((o) => o.chosen) ? 'Umeshashiriki' : 'Wazi'}
              </span>
            </div>
          ) : null}

          {m.location ? (
            <div className="psh-msg__loc">
              <span className="psh-msg__map">
                <span className="psh-msg__mapbadge">
                  <IconMapPin size={12} /> Eneo la Moja kwa Moja
                </span>
                <span className="psh-msg__mapeta">{m.location.badge}</span>
              </span>
              <span className="psh-msg__loctitle">{m.location.title}</span>
              <span className="psh-msg__sharedmeta">
                {m.location.who} · {m.location.sub}
              </span>
            </div>
          ) : null}

          {m.shared ? (
            <div className="psh-msg__shared">
              {m.shared.eyebrow ? <span className="psh-msg__eyebrow">{m.shared.eyebrow}</span> : null}
              <span className="psh-msg__sharedtitle">{m.shared.title}</span>
              <span className="psh-msg__sharedsub">{m.shared.sub}</span>
              {m.shared.meta ? <span className="psh-msg__sharedmeta">{m.shared.meta}</span> : null}
              {m.shared.cta ? (
                <button type="button" className="psh-msg__cta" onClick={() => onToast?.(m.shared.cta)}>
                  {m.shared.cta}
                </button>
              ) : null}
            </div>
          ) : null}

          {m.doc ? (
            <div className="psh-msg__doc">
              <span className="psh-msg__docicon">
                <IconFile size={18} />
              </span>
              <span className="psh-msg__doctext">
                <span className="psh-msg__docname">{m.doc.name}</span>
                <span className="psh-msg__docmeta">{m.doc.meta}</span>
              </span>
              <button
                type="button"
                className="psh-msg__play"
                aria-label={m.savedOffline ? `${m.doc.name} imehifadhiwa` : `Hifadhi ${m.doc.name} kwenye kifaa`}
                aria-pressed={!!m.savedOffline}
                onClick={() => onDownload?.(m)}
              >
                {m.savedOffline ? <IconCheck size={15} /> : <IconDownload size={15} />}
              </button>
            </div>
          ) : null}

          {m.audioNote ? <span className="psh-msg__sharedmeta">🎧 {m.audioNote}</span> : null}

          <span className="psh-msg__meta">
            {m.at}
            {mine ? <Ticks tick={m.tick} label={m.stateInfo?.label} /> : null}
          </span>
        </div>

        {/* NANI → NANI · hali · njia · jumla (vikundi) — mstari mmoja mwembamba */}
        <DeliveryLine
          mine={mine}
          sender={m.senderLabel}
          recipient={m.recipientLabel}
          showSender={mine || m.from === 'system'}
          stateInfo={m.stateInfo}
          tick={m.tick}
          route={m.route}
          receipt={m.receipt}
        />
        {m.note ? (
          <span
            className="psh-msg__ico psh-msg__ico--note"
            role="img"
            aria-label={m.note}
            title={m.note}
          >
            <IconInfo size={12} />
          </span>
        ) : null}

        {m.reactions ? (
          <span className="psh-msg__reactions">
            {m.reactions.heart ? <>❤ {m.reactions.heart}</> : null}
            {m.reactions.like ? <>👍 {m.reactions.like}</> : null}
            {m.reactions.laugh ? <>😂 {m.reactions.laugh}</> : null}
            {m.reactions.fire ? <>🔥 {m.reactions.fire}</> : null}
            {m.reactions.clap ? <>👏 {m.reactions.clap}</> : null}
            {m.reactions.sad ? <>😢 {m.reactions.sad}</> : null}
          </span>
        ) : null}
      </div>
    </div>
  )
}

/* ── Thread kamili ──────────────────────────────────────────── */

export default function Thread({
  view,
  onBack,
  onSend,
  onReact,
  onResolveMedia,
  onAttach,
  onMore,
  onOpenGroupInfo,
  onCall,
  onPlayAudio,
  onSaveOffline,
  onForward,
  onDelete,
  onOpenConversation,
  onToast,
  busy,
}) {
  const [draft, setDraft] = useState('')
  const [reply, setReply] = useState(null)
  const [action, setAction] = useState(null)
  const [details, setDetails] = useState(null)
  const [forward, setForward] = useState(false)
  const [forwardList, setForwardList] = useState(null)
  const [forwardBusy, setForwardBusy] = useState(null)
  const listRef = useRef(null)

  /* Orodha ya kusambaza inatoka kwenye inbox ileile (mfumo mmoja wa Chat). */
  useEffect(() => {
    if (!forward || forwardList) return
    let live = true
    chatService.getInbox('zote').then((res) => {
      if (live) setForwardList((res?.conversations || []).filter((c) => c.id !== view?.conversation?.id).slice(0, 6))
    })
    return () => {
      live = false
    }
  }, [forward, forwardList, view?.conversation?.id])

  const conv = view?.conversation
  const msgs = view?.messages || []

  useEffect(() => {
    const el = listRef.current
    if (el) el.scrollTop = el.scrollHeight
  }, [msgs.length, conv?.id])

  useEffect(() => {
    setDraft('')
    setReply(null)
  }, [conv?.id])

  if (!conv) {
    return (
      <div className="psh-chat__thread">
        <div className="psh-empty">
          <IconComment size={26} />
          <p>Chagua mazungumzo</p>
        </div>
      </div>
    )
  }

  const group = conv.type === 'group'
  const withNames = msgs.map((m) => {
    const mine = m.from === 'me'
    const senderName = mine
      ? 'Wewe'
      : m.from === 'them'
        ? conv.title
        : m.from === 'system'
          ? 'PASIHAI'
          : (conv.memberPreview || []).find((p) => p.id === m.from)?.name || m.from
    /* Mpokeaji: Direct → mwenzangu; Kikundi → kikundi (jumla inaonyeshwa
       kwenye receipt). Kwa ujumbe wa kuingia, mpokeaji ni Wewe. */
    const recipientLabel = mine ? (group ? `Kikundi “${conv.title}”` : conv.title) : 'Wewe'
    return { ...m, senderName, senderLabel: senderName, recipientLabel }
  })

  const send = async () => {
    const text = draft.trim()
    if (!text) return
    await onSend({ kind: 'text', text, replyTo: reply })
    setDraft('')
    setReply(null)
  }

  const systemBanner = (() => {
    const s = view.system
    if (s.state === 'OFFLINE') return { tone: '', icon: IconTimer, title: 'Offline · Waiting for sync', text: 'Ujumbe unahifadhiwa kwenye simu yako na kuingia kwenye foleni ya kutuma.' }
    if (s.state === 'LOCAL' && s.localMeshUp) return { tone: 'mesh', icon: IconRadar, title: 'Local Mesh inatumika (bila data)', text: 'Ujumbe unapisishwa kwa ukaribu. Media nzito (video/picha) itasubiri uwasilishaji kamili.' }
    if (s.relayReached) return { tone: '', icon: IconTimer, title: 'Internet Relay paused', text: `${s.relayDetail}` }
    if (s.state === 'WAITING_SYNC') return { tone: '', icon: IconRefresh, title: 'Waiting for sync', text: 'Ujumbe mfupi unaweza kupita Internet Relay; mengine yanasubiri mtandao.' }
    return null
  })()

  return (
    <div className="psh-chat__thread">
      <header className="psh-chat__thead">
        <button type="button" className="psh-icobtn psh-chat__back" aria-label="Rudi kwenye orodha ya Chat" onClick={onBack}>
          <IconChevronLeft size={20} />
        </button>
        {/* Presence (online/last seen) haionyeshwi: hakuna chanzo halisi cha presence bado.
            Kikundi: kichwa (avatar + jina + wanachama) KINAGUSA → Taarifa za kikundi. */}
        {group ? (
          <button
            type="button"
            className="psh-chat__theadmain"
            aria-label={`Taarifa za kikundi ${conv.title}`}
            onClick={onOpenGroupInfo}
          >
            <ChatAvatar tone={conv.tone} name={conv.title} icon={conv.groupIcon} src={conv.dpUrl || null} />
            <span className="psh-chat__theadtext">
              <span className="psh-chat__theadname">{conv.title}</span>
              <span className="psh-chat__theadsub">
                <IconHub size={10} /> {conv.members || (conv.memberIds || []).length}
              </span>
            </span>
          </button>
        ) : (
          <>
            <ChatAvatar tone={conv.tone} name={conv.title} icon={null} src={null} />
            <span className="psh-chat__theadtext">
              <span className="psh-chat__theadname">{conv.title}</span>
            </span>
          </>
        )}
        {/* Simu/video hazipo bado: vitufe havionyeshwi (hakuna utendaji halisi). */}
        <button type="button" className="psh-icobtn" aria-label="Menyu zaidi za mazungumzo" onClick={onMore}>
          <IconMoreVertical size={19} />
        </button>
      </header>

      {systemBanner ? (
        <div
          className={`psh-chat__banner psh-chat__banner--compact ${systemBanner.tone === 'mesh' ? 'psh-chat__banner--mesh' : ''}`}
          title={systemBanner.title}
          role="status"
        >
          <systemBanner.icon size={14} />
          <span className="psh-sr-only">{systemBanner.title}</span>
        </div>
      ) : null}

      <div className="psh-chat__messages" ref={listRef}>
        {withNames.map((m) => (
          <MessageBubble
            key={m.id}
            m={m}
            group={group}
            onAction={(m) => {
              setForward(false)
              setAction(m)
            }}
            onReplySwipe={(msg) => {
              setReply({ id: msg.id, by: msg.from === 'me' ? 'Wewe' : msg.senderName, text: msg.text || msg.doc?.name || msg.media?.label || 'Ujumbe' })
              onToast?.('Jibu — andika ujumbe wako')
            }}
            onResolve={onResolveMedia}
            onReact={onReact}
            onPlay={onPlayAudio}
            onDownload={onSaveOffline}
            onToast={onToast}
          />
        ))}

      </div>

      {reply ? (
        <div className="psh-chat__reply">
          <IconComment size={14} />
          <span>
            Unajibu <b>{reply.by}</b> — {reply.text.slice(0, 48)}
          </span>
          <button type="button" onClick={() => setReply(null)} aria-label="Ondoa jibu">
            ✕
          </button>
        </div>
      ) : null}

      <div className="psh-chat__composer">
        <button
          type="button"
          className="psh-chat__cbtn"
          aria-label="Ambatisha faili (media haipiti Internet Relay)"
          onClick={() => onAttach(conv.id)}
        >
          <IconPaperclip size={20} />
        </button>
        <button type="button" className="psh-chat__cbtn" aria-label="Picha au kamera" onClick={() => onAttach(conv.id)}>
          <IconPhoto size={20} />
        </button>
        <textarea
          className="psh-chat__input"
          rows={1}
          placeholder={view.system.state === 'OFFLINE' ? 'Andika ujumbe (utahifadhiwa kwa foleni)' : 'Andika ujumbe'}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault()
              send()
            }
          }}
          aria-label="Andika ujumbe"
        />
        {/* Kurekodi sauti bado hakuna: kitufe cha maikrofoni kimeondolewa (kilituma ujumbe wa kubuni). */}
        <button
          type="button"
          className="psh-chat__cbtn psh-chat__cbtn--send"
          aria-label="Tuma ujumbe"
          onClick={send}
          disabled={busy || !draft.trim()}
        >
          <IconSend size={19} />
        </button>
      </div>

      <div className="psh-chat__footnotes">
        <span
          className={`psh-chat__fnote ${view.system.localMeshUp ? 'is-on' : 'is-off'}`}
          role="img"
          aria-label={`Local Mesh ${view.system.localMeshUp ? 'inapatikana' : 'haipo'}`}
          title={`Local Mesh ${view.system.localMeshUp ? 'inapatikana' : 'haipo'}`}
        >
          <IconRadar size={13} />
          <i className="psh-chat__fnodedot" />
        </span>
        <span
          className={`psh-chat__fnote ${view.system.relayEnabled ? 'is-on' : 'is-off'}`}
          role="img"
          aria-label={`Internet Relay ${view.system.relayEnabled ? 'imewashwa' : 'imezimwa'}`}
          title={`Internet Relay ${view.system.relayEnabled ? 'imewashwa' : 'imezimwa'}`}
        >
          <IconRelay size={13} />
          <i className="psh-chat__fnodedot" />
        </span>
      </div>

      {/* ── Vitendo vya ujumbe (Sheet ileile ya app) ────────── */}
      <Sheet
        open={!!action}
        onClose={() => setAction(null)}
        title="Vitendo vya ujumbe"
        subtitle={action?.text ? action.text.slice(0, 60) : action?.kind}
      >
        {action ? (
          <div className="psh-msgact">
            <div className="psh-msgact__quote">
              <b>{action.from === 'me' ? 'Wewe' : action.senderName || action.from}</b> · {action.at}
              <br />
              {action.text || action.doc?.name || action.media?.label || action.kind}
            </div>

            <ul className="psh-msgact__reactions" aria-label="Itikia ujumbe">
              {[
                { emoji: '❤', key: 'heart', label: 'Penda' },
                { emoji: '👍', key: 'like', label: 'Nzuri' },
                { emoji: '😂', key: 'laugh', label: 'Kicheko' },
                { emoji: '🔥', key: 'fire', label: 'Moto' },
                { emoji: '👏', key: 'clap', label: 'Makofi' },
                { emoji: '😢', key: 'sad', label: 'Huzuni' },
              ].map(({ emoji, key, label }) => (
                <li key={key}>
                  <button
                    type="button"
                    className="psh-msgact__reaction"
                    aria-label={label}
                    onClick={() => {
                      onReact(action.id, key)
                      setAction(null)
                    }}
                  >
                    {emoji}
                  </button>
                </li>
              ))}
            </ul>

            <ul className="psh-menu">
              <li>
                <button
                  type="button"
                  className="psh-menu__row"
                  onClick={() => {
                    setReply({ id: action.id, by: action.from === 'me' ? 'Wewe' : action.senderName || action.from, text: action.text || 'Ujumbe' })
                    setAction(null)
                  }}
                >
                  <span className="psh-menu__icon">
                    <IconComment size={19} />
                  </span>
                  <span className="psh-menu__text">
                    <span className="psh-menu__label">Jibu</span>
                    <span className="psh-menu__hint">Au swipe ujumbe → kulia</span>
                  </span>
                </button>
              </li>
              <li>
                <button
                  type="button"
                  className="psh-menu__row"
                  onClick={async () => {
                    const text = action.text || action.doc?.name || ''
                    try {
                      await navigator.clipboard?.writeText(text)
                      onToast?.('Maandishi yamenakiliwa')
                    } catch {
                      onToast?.(`Maandishi: ${text.slice(0, 60)}`)
                    }
                    setAction(null)
                  }}
                >
                  <span className="psh-menu__icon">
                    <IconFile size={19} />
                  </span>
                  <span className="psh-menu__text">
                    <span className="psh-menu__label">Nakili maandishi</span>
                  </span>
                </button>
              </li>
              <li>
                <button
                  type="button"
                  className="psh-menu__row"
                  onClick={() => setForward(true)}
                >
                  <span className="psh-menu__icon">
                    <IconShare size={19} />
                  </span>
                  <span className="psh-menu__text">
                    <span className="psh-menu__label">Sambaza</span>
                  </span>
                </button>
              </li>
              <li>
                <button
                  type="button"
                  className="psh-menu__row"
                  onClick={() => {
                    setDetails(action)
                    setAction(null)
                  }}
                >
                  <span className="psh-menu__icon">
                    <IconInfo size={19} />
                  </span>
                  <span className="psh-menu__text">
                    <span className="psh-menu__label">Taarifa za uwasilishaji</span>
                    <span className="psh-menu__hint">{action.stateInfo?.short || action.stateInfo?.label}</span>
                  </span>
                </button>
              </li>
            </ul>

            {forward ? (
              <div className="psh-fwd">
                <h3 className="psh-panelstack__h">Sambaza kwa</h3>
                {!forwardList ? (
                  <p className="psh-cmts__empty">Inapakia mazungumzo…</p>
                ) : (
                  <ul className="psh-menu">
                    {forwardList.map((c) => (
                      <li key={c.id}>
                        <button
                          type="button"
                          className="psh-menu__row"
                          disabled={forwardBusy === c.id}
                          onClick={async () => {
                            setForwardBusy(c.id)
                            let res = null
                            try {
                              res = await chatService.sendMessage(c.id, {
                                text: action.text || action.doc?.name || 'Ujumbe uliosambazwa',
                              })
                            } catch (err) {
                              res = null
                              onToast?.(`Haikutumwa: ${err?.message || 'hitilafu'}`)
                            }
                            setForwardBusy(null)
                            if (!res?.message) {
                              onToast?.('Haikutumwa — angalia hali ya mtandao')
                              return
                            }
                            onToast?.(`Umesambaza kwenye “${c.title}”`)
                            onForward?.(c.id)
                            setForward(false)
                            setAction(null)
                          }}
                        >
                          <span className="psh-menu__icon">
                            <IconShare size={18} />
                          </span>
                          <span className="psh-menu__text">
                            <span className="psh-menu__label">{c.title}</span>
                            <span className="psh-menu__hint">
                              {forwardBusy === c.id ? 'Inatuma…' : c.type === 'group' ? 'Kikundi' : 'Mazungumzo'}
                            </span>
                          </span>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            ) : null}

            {!forward ? (
              <>
                <ul className="psh-menu">
                  <li>
                    <button
                      type="button"
                      className="psh-menu__row psh-menu__row--danger"
                      onClick={async () => {
                        await onDelete?.(action.id)
                        setAction(null)
                      }}
                    >
                      <span className="psh-menu__icon">
                        <IconBan size={19} />
                      </span>
                      <span className="psh-menu__text">
                        <span className="psh-menu__label">Futa ujumbe (kwangu)</span>
                        <span className="psh-menu__hint">Hauondolewi kwa mwenzako</span>
                      </span>
                    </button>
                  </li>
                </ul>
              </>
            ) : null}

            <p className="psh-note">
              <IconChecks size={16} /> Vitendo hivi ni vya muktadha wa ujumbe huu pekee. Kufuta ni
              kwa upande wako — mwenzako anaendelea kuuona.
            </p>
          </div>
        ) : null}
      </Sheet>

      {/* ── Taarifa za uwasilishaji: NANI → NANI · hali · njia · risiti ──
          Hapa ndipo namba/mabadiliko yote yanaishi. Chat inabaki safi. */}
      <Sheet
        open={!!details}
        onClose={() => setDetails(null)}
        title="Taarifa za uwasilishaji"
        subtitle={details?.text ? details.text.slice(0, 60) : details?.kind}
      >
        {details ? (
          <div className="psh-delivery">
            <div className="psh-delivery__kv">
              <span>Imetumwa na</span>
              <b>{details.senderLabel || (details.from === 'me' ? 'Wewe' : details.from)}</b>
            </div>
            <div className="psh-delivery__kv">
              <span>Imepokelewa na</span>
              <b>{details.receipt?.audience ? `Kikundi · wanachama ${details.receipt.audience}` : details.recipientLabel || '—'}</b>
            </div>
            <div className="psh-delivery__kv">
              <span>Hali ya uwasilishaji</span>
              <b className="psh-delivery__state">
                <Ticks tick={details.tick} label={details.stateInfo?.label} />
                {details.stateInfo?.label || details.state}
              </b>
            </div>
            <div className="psh-delivery__kv">
              <span>Njia (transport)</span>
              <b>{(ROUTES[details.route] || {}).hint || 'Internet'}</b>
            </div>
            <div className="psh-delivery__kv">
              <span>Muda</span>
              <b>{details.at}</b>
            </div>
            {details.note ? (
              <div className="psh-delivery__kv">
                <span>Maelezo</span>
                <b>{details.note}</b>
              </div>
            ) : null}
            {details.receipt?.audience ? (
              <div className="psh-delivery__kv">
                <span>Jumla (kikundi)</span>
                <b>
                  {Number.isFinite(details.receipt.delivered) ? `Imefika ${details.receipt.delivered}/${details.receipt.audience}` : 'Haijathibitishwa'}
                  {Number.isFinite(details.receipt.read) && details.receipt.read > 0 ? ` · Imesomwa ${details.receipt.read}/${details.receipt.audience}` : ''}
                </b>
              </div>
            ) : null}
            {details.receipt?.deliveredAt ? (
              <div className="psh-delivery__kv">
                <span>Ilifika kifaa cha mpokeaji</span>
                <b>{details.receipt.deliveredAt}</b>
              </div>
            ) : null}
            {details.receipt?.readAt ? (
              <div className="psh-delivery__kv">
                <span>Ilisomwa</span>
                <b>{details.receipt.readAt}</b>
              </div>
            ) : null}
            {Number.isFinite(details.receipt?.retries) ? (
              <div className="psh-delivery__kv">
                <span>Majaribio</span>
                <b>
                  {details.receipt.retries}/{details.receipt.maxRetries || 5}
                  {details.receipt.nextRetryAt ? ` · anajaribu tena ${details.receipt.nextRetryAt}` : ''}
                </b>
              </div>
            ) : null}
            {details.receipt?.lastError ? (
              <div className="psh-delivery__kv">
                <span>Kosa la mwisho</span>
                <b>{details.receipt.lastError}</b>
              </div>
            ) : null}
            {details.doc?.kb || details.media?.kb ? (
              <div className="psh-delivery__kv">
                <span>Bytes</span>
                <b>
                  {details.doc?.kb ? `${details.doc.kb} KB` : ''}
                  {details.media?.kb ? `${(details.media.kb / 1024).toFixed(1)} MB` : ''}
                </b>
              </div>
            ) : null}

            {/* Uaminifu: kila kikomo kinaandikwa wazi — hakuna madai ya uongo */}
            <div className="psh-delivery__notes">
              <p>
                <IconChecks size={15} /> <b>Imefika</b> (✓✓ grey) = kifaa cha mpokeaji kimethibitisha kupokea.{" "}
                <b>Imesomwa</b> (✓✓ blue) = mpokeaji amesoma. Moja (✓) = imekubaliwa na mfumo wangu
                <b> pekee</b> — si uthibitisho wa mpokeaji.
              </p>
              <p>
                <IconRelay size={15} /> <b>Imesawazishwa/Relay</b> ni hali ya safu na njia, si risiti —
                ujumbe unaweza kuwa umehifadhiwa bila mpokeaji kupokea.
              </p>
              {details.receipt?.audience ? (
                <p>
                  <IconSpaces size={15} /> Kikundi: tunaonyesha <b>hesabu ya jumla pekee</b> — kamwe
                  hatusemi “kila mtu amefika/amesoma”.
                </p>
              ) : null}
              {details.receipt?.simulated ? (
                <p className="psh-delivery__demo">
                  <IconTimer size={15} /> Risiti hii ni ya <b>majaribio</b> (mock) — mfumo halisi wa
                  PASIHAI bado hauna risiti za mpokeaji.
                </p>
              ) : (
                <p>
                  <IconTimer size={15} /> Mfumo halisi wa PASIHAI bado hauna risiti za mpokeaji kwa
                  ujumbe huu — kwa hiyo alama ni ✓ moja tu.
                </p>
              )}
            </div>
          </div>
        ) : null}
      </Sheet>
    </div>
  )
}
