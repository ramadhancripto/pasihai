import { plainText } from '../../utils/postContent.js'
// ══════════════════════════════════════════════════════════════
// PASIHAI — PANELS ZA CHAPISHO (Maoni · Kushiriki · Zaidi)
//
// Panels hizi ni sehemu za mazungumzo ya mkondo — SI ukurasa wa pili:
//   · Maoni: orodha halisi + kuongeza maoni yangu
//   · Kushiriki: nakili kiungo (clipboard) · tuma kwa Chat (halisi)
//   · Zaidi: ficha · ripoti · nakili kiungo · fuata mwandishi
//
// Kila kitu kinaenda kwa feedService → contentRepository (hali ya kikao).
// ══════════════════════════════════════════════════════════════

import { useEffect, useRef, useState } from 'react'

import { Avatar, Button } from '../ui.jsx'
import { feedService } from '../../services/feedService.js'
import { homeService } from '../../services/homeService.js'
import { chatService } from '../../services/chatService.js'
import { identityRepository } from '../../data/repositories/index.js'
import { ValidationError } from '../../utils/errors.js'
import { StatusConfigurationError, statusErrorMessage, validateStatusDraft, validateStatusFile } from '../../utils/statusMedia.js'
import {
  IconBan,
  IconCheck,
  IconChevronDown,
  IconComment,
  IconEye,
  IconHeart,
  IconImage,
  IconInfo,
  IconLink,
  IconReply,
  IconSend,
  IconShare,
  IconShield,
  IconSmile,
  IconTag,
} from '../icons.jsx'
import { isSupabaseLive } from '../../lib/supabaseClient.js'
import { followOutcome } from '../../utils/followResult.js'

/* ── 1. MAONI ─────────────────────────────────────────────── */

/* Emoji zinazoingizwa moja kwa moja kwenye maandishi (frontend tu). */
const COMMENT_EMOJIS = ['😀', '😂', '❤️', '🙏', '👏', '🔥', '💚', '🎉']

export function CommentsPanel({ item, onToast, onCommentAdded }) {
  const [list, setList] = useState(null)
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [myId, setMyId] = useState(null)
  const [me, setMe] = useState(null)
  const [emojiOpen, setEmojiOpen] = useState(false)
  const [likedByMe, setLikedByMe] = useState({})
  const [heartedByMe, setHeartedByMe] = useState({})
  const inputRef = useRef(null)
  const [version, setVersion] = useState(0)
  useEffect(() => {
    if (!isSupabaseLive) return undefined
    const refresh = () => setVersion((n) => n + 1)
    window.addEventListener('online', refresh)
    window.addEventListener('pasihai-outbox-updated', refresh)
    return () => {
      window.removeEventListener('online', refresh)
      window.removeEventListener('pasihai-outbox-updated', refresh)
    }
  }, [])

  useEffect(() => {
    let live = true
    identityRepository.getCurrentUser().then((u) => {
      if (!live || !u) return
      setMe(u)
      setMyId(u.id)
    }).catch(() => {})
    setListError(null)
    feedService.listComments(item.id, { myId: myId || undefined })
      .then((c) => { if (live) setList(c) })
      .catch((error) => {
        if (!live) return
        setList([])
        setListError(error?.message || 'Maoni hayapatikani')
      })
    return () => { live = false }
  }, [item.id, myId, version])

  const [expanded, setExpanded] = useState(false)
  const [replyTo, setReplyTo] = useState(null)
  const [formState, setFormState] = useState(null)
  const [listError, setListError] = useState(null)
  const stored = list?.length || 0
  const showMore = stored > 3 && !expanded
  const visible = expanded ? (list || []) : (list || []).slice(0, 3)

  const send = async (e) => {
    e?.preventDefault?.()
    const t = text.trim()
    if (!t || busy) return
    setBusy(true)
    setFormState(null)
    try {
      const c = await feedService.addComment(item.id, t, { myId, spaceId: item.spaceId, parentId: replyTo })
      if (!c?.id) throw new Error('Maoni hayajaongezwa')
      setList((l) => [...(l || []).filter((entry) => entry.id !== c.id && (!c.clientKey || c.clientKey !== entry.clientKey)), c])
      setListError(null)
      setText('')
      setReplyTo(null)
      if (c.queued) {
        setExpanded(true)
        setFormState('pending')
        onToast?.('Maoni yamehifadhiwa kwenye kifaa; bado hayajatumwa.')
      } else {
        setFormState('ok')
        onCommentAdded?.(1)
        onToast?.('Maoni yako yameongezwa')
      }
    } catch (error) {
      const message = error?.message || 'Maoni hayajaongezwa'
      setFormState({ error: message })
      onToast?.(message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="psh-cmts">
      {/* Kichwa "Maoni (N)" + X kiko kwenye Sheet — pill ya pili ya hesabu
          hapa chini ilijirudia tu ("22" chini ya "Maoni (22)"). */}
      {item.text ? <p className="psh-cmts__post">{plainText(item.text)}</p> : null}

      {!list ? (
        <p className="psh-cmts__empty">Inapakia maoni…</p>
      ) : listError ? (
        <p className="psh-cmts__empty" role="alert">{listError}</p>
      ) : list.length === 0 ? (
        <div className="psh-cmts__empty-state">
          <span className="psh-cmts__empty-ico" aria-hidden="true">
            <IconComment size={20} />
          </span>
          <p className="psh-cmts__empty-title">Bado hakuna maoni</p>
          <p className="psh-cmts__empty-sub">Kuwa wa kwanza kuchangia mawazo yako.</p>
        </div>
      ) : (
        <>
          <ul className="psh-cmts__list">
            {visible.map((c) => {
              const likedNow = Boolean(likedByMe[c.id])
              const heartedNow = Boolean(heartedByMe[c.id])
              const baseReacts = c.reactions?.count || 0
              const reactTotal = baseReacts + (heartedNow ? 1 : 0)
              return (
                <li key={c.id} className={c.mine ? 'is-mine' : ''}>
                  <span className={`psh-gu-ava psh-gu-ava--${c.tone || 'green'}`} aria-hidden="true">
                    {String(c.author).split(' ').slice(0, 2).map((w) => w[0]).join('').toUpperCase()}
                  </span>
                  <div className="psh-cmts__col">
                    {/* Bubu kama FB: jina ndani ya bubu, maandishi chini yake */}
                    <div className="psh-cmts__bubble">
                      <p className="psh-cmts__name">
                        {c.author}
                        {c.mine ? <span className="psh-cmts__you">Wewe</span> : null}
                      </p>
                      <p className="psh-cmts__text">{c.text}</p>
                    </div>
                    {/* Meta: mchwa · Like · Jibu …… (moyo + hesabu kulia) */}
                    <div className="psh-cmts__meta">
                      <span className="psh-cmts__at">{c.queued ? (c.syncState === 'failed' ? 'Hayajasawazishwa' : 'Inasubiri kusawazishwa') : c.at}</span>
                      {!isSupabaseLive && (
                      <button
                        type="button"
                        className={`psh-cmts__act ${likedNow ? 'is-on' : ''}`}
                        aria-pressed={likedNow}
                        aria-label={likedNow ? 'Ondoa kupenda maoni hili' : 'Penda maoni hili'}
                        title="Like"
                        onClick={() => setLikedByMe((m) => ({ ...m, [c.id]: !m[c.id] }))}
                      >
                        <IconHeart size={15} filled={likedNow} />
                      </button>
                      )}
                      {!c.queued && item?.engagement?.replies !== false ? (
                      <button
                        type="button"
                        className="psh-cmts__act"
                        aria-label="Jibu maoni hili"
                        title="Reply"
                        onClick={() => {
                          setReplyTo(c.id)
                          setText((t) => t || `@${c.author} `)
                          inputRef.current?.focus()
                        }}
                      >
                        <IconReply size={15} />
                      </button>
                      ) : null}
                      {reactTotal > 0 ? (
                        <span className="psh-cmts__reactions">
                          {!isSupabaseLive && (
                          <button
                            type="button"
                            className="psh-cmts__react"
                            aria-pressed={heartedNow}
                            aria-label={heartedNow ? 'Ondoa moyo' : 'Penda kwa moyo'}
                            onClick={() => setHeartedByMe((m) => ({ ...m, [c.id]: !m[c.id] }))}
                          >
                            <span aria-hidden="true">❤️</span>
                          </button>
                          )}
                          <span className="psh-cmts__react-count">{reactTotal}</span>
                        </span>
                      ) : null}
                    </div>
                  </div>
                </li>
              )
            })}
          </ul>
          {showMore ? (
            <button type="button" className="psh-cmts__more" onClick={() => setExpanded(true)}>
              Ona maoni zaidi ({stored - 3})
              <IconChevronDown size={14} />
            </button>
          ) : null}
        </>
      )}

      {/* Composer kama FB: avatar · input · emoji · picha · tuma (mviringo) */}
      {formState?.error ? <p className="psh-cmts__empty" role="alert">{formState.error}</p> : null}
      {formState === 'ok' ? <p className="psh-cmts__empty">Maoni yamehifadhiwa.</p> : null}
      {replyTo ? <p className="psh-cmts__empty">Unajibu maoni. <button type="button" onClick={() => setReplyTo(null)}>Ghairi</button></p> : null}
      <form className="psh-cmts__form" onSubmit={send}>
        {me ? <Avatar user={me} size={32} shape="circle" badge={false} className="psh-cmts__me" /> : null}
        <input
          ref={inputRef}
          className="psh-cmts__input"
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="Andika maoni yako…"
          aria-label="Andika maoni"
        />
        <button
          type="button"
          className="psh-cmts__emoji"
          aria-expanded={emojiOpen}
          aria-label={emojiOpen ? 'Ficha emoji' : 'Ongeza emoji'}
          onClick={() => setEmojiOpen((o) => !o)}
        >
          <IconSmile size={18} />
        </button>
        <button
          type="button"
          className="psh-cmts__image"
          aria-label="Picha kwenye maoni"
          onClick={() => onToast?.('Kuweka picha kwenye maoni kunakuja hivi karibuni')}
        >
          <IconImage size={18} />
        </button>
        <button
          type="submit"
          className="psh-cmts__send"
          disabled={!text.trim() || busy}
          aria-label="Tuma maoni"
        >
          <IconSend size={16} />
        </button>
      </form>
      {emojiOpen ? (
        <div className="psh-cmts__emojis" role="group" aria-label="Emoji">
          {COMMENT_EMOJIS.map((e) => (
            <button
              key={e}
              type="button"
              className="psh-cmts__emojibtn"
              aria-label={`Ongeza emoji ${e}`}
              onClick={() => setText((t) => t + e)}
            >
              {e}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  )
}

/* ── 2. KUSHIRIKI ─────────────────────────────────────────── */

export function SharePanel({ item, onToast, onOpenChat }) {
  const [conversations, setConversations] = useState(null)
  const [busyId, setBusyId] = useState(null)
  const [sentTo, setSentTo] = useState([])
  const [saved, setSaved] = useState(Boolean(item?.saved))

  useEffect(() => {
    let live = true
    chatService.getInbox('zote').then((res) => live && setConversations((res?.conversations || []).slice(0, 5)))
    return () => { live = false }
  }, [])

  useEffect(() => setSaved(Boolean(item?.saved)), [item?.id, item?.saved])

  const isPrivate = item.visibility === 'private' || !!item.spaceId
  const link = isPrivate ? 'channel-binafsi' : `pasihai.app/p/${item.id}`

  const allowShare = async () => {
    if (!isPrivate) return true
    try {
      await feedService.preparePrivateShare(item)
      return true
    } catch (error) {
      onToast?.(error?.message || 'Huna ruhusa ya kushiriki chapisho hili')
      return false
    }
  }

  const copy = async () => {
    if (!(await allowShare())) return
    if (isPrivate) {
      onToast?.('Kiungo cha umma hakitolewi. Kushiriki hakumpi mpokeaji ufikivu.')
      return
    }
    try {
      await navigator.clipboard?.writeText(`https://${link}`)
      onToast?.('Kiungo kimenakiliwa')
    } catch {
      onToast?.('Kiungo: ' + link)
    }
  }

  const sendToChat = async (convo) => {
    if (!(await allowShare())) return
    setBusyId(convo.id)
    const text = isPrivate
      ? 'Nimekushirikia channel binafsi. Kiungo hiki hakufungui maudhui. Lazima uwe mwanachama.'
      : `Nimekushirikia chapisho: ${link}`
    const res = await chatService.sendMessage(convo.id, { text })
    setBusyId(null)
    if (!res?.message) {
      onToast?.('Ujumbe haujatumwa — angalia hali ya mtandao')
      return
    }
    setSentTo((s) => [...s, convo.id])
    onToast?.(`Kimeshirikiwa kwenye ${convo.title || convo.name}`)
  }

  return (
    <div className="psh-share">
      <p className="psh-share__lead">
        <IconShare size={15} /> Kushiriki kunatuma <b>kiungo</b>, si faili — hakuna media inayopita Internet Relay.
      </p>

      <ul className="psh-share__quick">
        <li>
          <button type="button" className="psh-share__row" onClick={copy}>
            <span className="psh-share__icon"><IconLink size={18} /></span>
            <span className="psh-share__text">
              <b>Nakili kiungo</b>
              <span>{link}</span>
            </span>
          </button>
        </li>
        <li>
          <button
            type="button"
            className="psh-share__row"
            disabled={busyId === 'save'}
            onClick={async () => {
              const desired = !saved
              setBusyId('save')
              try {
                const res = await feedService.toggleSaved(item, { desired })
                setSaved(Boolean(res?.saved ?? desired))
                onToast?.(res?.queued
                  ? (desired ? 'Bookmark imehifadhiwa kwenye foleni ya kifaa.' : 'Kuondoa bookmark kumehifadhiwa kwenye foleni ya kifaa.')
                  : (res?.saved ? 'Kimehifadhiwa — kinaonekana kwenye Zilizohifadhiwa' : 'Kimeondolewa kwenye zilizohifadhiwa'))
              } catch (error) {
                onToast?.(error?.message || 'Hali ya bookmark haikubadilika. Jaribu tena.')
              } finally {
                setBusyId(null)
              }
            }}
          >
            <span className="psh-share__icon"><IconTag size={18} /></span>
            <span className="psh-share__text">
              <b>{saved ? 'Ondoa kwenye Zilizohifadhiwa' : 'Hifadhi kwenye Zilizohifadhiwa'}</b>
              <span>{saved ? 'Chapisho hili litaondolewa kwenye vilivyohifadhiwa.' : 'Chapisho hili litaonekana kwenye paneli ya Zilizohifadhiwa.'}</span>
            </span>
          </button>
        </li>
      </ul>

      <h3 className="psh-share__h"><IconShare size={14} /> kwenye Chat</h3>
      {!conversations ? (
        <p className="psh-cmts__empty">Inapakia mazungumzo…</p>
      ) : (
        <ul className="psh-share__list">
          {conversations.map((c) => {
            const done = sentTo.includes(c.id)
            return (
              <li key={c.id}>
                <span className="psh-share__who">
                  <b>{c.title || c.name}</b>
                  <span>{c.type === 'group' ? 'Kikundi' : 'Direct'} · {c.last?.text?.slice(0, 30) || '—'}</span>
                </span>
                <Button
                  size="sm"
                  variant={done ? 'done' : 'soft'}
                  loading={busyId === c.id}
                  onClick={() => sendToChat(c)}
                  icon={done ? <IconCheck size={15} /> : null}
                >
                  {done ? 'Imetumwa' : '<IconShare size={14} />'}
                </Button>
              </li>
            )
          })}
        </ul>
      )}

      <p className="psh-share__note">
        <IconShield size={14} /> Chat inaendelea kuwa mfumo mmoja — kushiriki hakuundi mazungumzo mapya
        bila wewe kuamua.
      </p>
    </div>
  )
}

/* ── 3. ZAIDI (muktadha) ──────────────────────────────────── */

export function PostMenuPanel({ item, onToast, onHidden, onOpenProfile }) {
  const [state, setState] = useState({ hidden: false, reported: false, following: false, saved: Boolean(item?.saved) })
  const [busy, setBusy] = useState('')

  useEffect(() => {
    let live = true
    Promise.all([
      feedService.listFollowed(),
    ]).then(([followed]) => live && setState((s) => ({ ...s, following: followed.includes(item.userId) })))
    return () => { live = false }
  }, [item.userId])

  const run = async (key, fn, msg) => {
    setBusy(key)
    try {
      const res = await fn()
      // Matokeo ya kufuata yana `state`: usionyeshe mafanikio ikiwa ombi linasubiri au limeshindwa.
      if (res && typeof res === 'object' && 'state' in res && 'following' in res) {
        const out = followOutcome(res, item?.entity?.name)
        if (out.following) setState((s) => ({ ...s, [key]: true }))
        onToast?.(out.message)
        return
      }
      setState((s) => ({ ...s, [key]: true }))
      onToast?.(msg)
    } catch (error) {
      onToast?.(error?.message || 'Kitendo hakijakamilika')
    } finally {
      setBusy('')
    }
  }

  const toggleSave = async () => {
    const desired = !state.saved
    setBusy('saved')
    try {
      const result = await feedService.toggleSaved(item, { desired })
      if (result?.queued) {
        setState((current) => ({ ...current, saved: desired }))
        onToast?.(desired ? 'Bookmark imehifadhiwa kwenye foleni ya kifaa.' : 'Kuondoa bookmark kumehifadhiwa kwenye foleni ya kifaa.')
        return
      }
      if (typeof result?.saved !== 'boolean' || result.saved !== desired) {
        throw new Error('Server haikuthibitisha mabadiliko ya bookmark.')
      }
      setState((current) => ({ ...current, saved: result.saved }))
      onToast?.(result.saved ? 'Kimehifadhiwa kwenye Zilizohifadhiwa' : 'Kimeondolewa kwenye Zilizohifadhiwa')
    } catch (error) {
      onToast?.(error?.message || 'Bookmark haikubadilika. Jaribu tena.')
    } finally {
      setBusy('')
    }
  }

  return (
    <div className="psh-postmenu">
      <p className="psh-postmenu__item">
        <b>{item.entity?.name}</b>
        <span>{item.entity?.handle} · {item.kind}</span>
      </p>

      <ul className="psh-menu">
        <li>
          <button
            type="button"
            className="psh-menu__row"
            onClick={() => run('following', () => feedService.toggleFollow(item.userId, true), `Unafuata ${item.entity?.name}`)}
          >
            <span className="psh-menu__icon"><IconCheck size={18} /></span>
            <span className="psh-menu__text">
              <span className="psh-menu__label">{state.following ? 'Unafuata' : 'Fuata mwandishi'}</span>
              <span className="psh-menu__hint">{state.following ? 'Hali ipo kwenye wasifu na Gundua' : 'Chapisho lake litaonekana zaidi'}</span>
            </span>
          </button>
        </li>
        <li>
          <button
            type="button"
            className="psh-menu__row"
            onClick={() => run('hidden', () => feedService.hidePost(item.id), 'Chapisho kimefichwa kutoka mkondo')}
          >
            <span className="psh-menu__icon"><IconEye size={18} /></span>
            <span className="psh-menu__text">
              <span className="psh-menu__label">{state.hidden ? 'Kimefichwa' : 'Ficha chapisho'}</span>
              <span className="psh-menu__hint">Hakuna taarifa kwa mwandishi</span>
            </span>
          </button>
        </li>
        <li>
          <button
            type="button"
            className="psh-menu__row"
            disabled={busy === 'saved'}
            onClick={toggleSave}
          >
            <span className="psh-menu__icon"><IconTag size={18} /></span>
            <span className="psh-menu__text">
              <span className="psh-menu__label">{state.saved ? 'Ondoa kwenye Zilizohifadhiwa' : 'Hifadhi'}</span>
            </span>
          </button>
        </li>
        <li>
          <button
            type="button"
            className="psh-menu__row"
            onClick={() => onOpenProfile?.(item.entity?.id)}
          >
            <span className="psh-menu__icon"><IconHeart size={18} /></span>
            <span className="psh-menu__text">
              <span className="psh-menu__label">Fungua wasifu</span>
              <span className="psh-menu__hint">Taarifa za umma za mwandishi</span>
            </span>
          </button>
        </li>
        <li>
          <button
            type="button"
            className="psh-menu__row psh-menu__row--danger"
            disabled={state.reported || busy === 'reported'}
            onClick={() => run('reported', () => feedService.reportPost(item.id, 'other', { spaceId: item.spaceId }), 'Ripoti imetumwa kwa ukaguzi')}
          >
            <span className="psh-menu__icon"><IconBan size={18} /></span>
            <span className="psh-menu__text">
              <span className="psh-menu__label">{state.reported ? 'Umeripoti' : 'Ripoti chapisho'}</span>
              <span className="psh-menu__hint">Ukaguzi wa PASIHAI — hakuna taarifa kwa mwandishi</span>
            </span>
          </button>
        </li>
      </ul>

      <p className="psh-note">
        <IconInfo size={15} /> Vitendo hivi ni vya muktadha wa chapisho hiki pekee. Ficha na ripoti
        haziathiri urafiki au ufuataji wako.
      </p>
    </div>
  )
}

/* ── 4. KIKAO CHA MOJA KWA MOJA (Live) ────────────────────────
   Kikao ni cha kweli: kuanza · kujiunga · kukumbuka · kumaliza —
   kila kitu kinahifadhiwa kwenye hali ya kikao (contentRepository). */

export function LivePanel({ item, onToast, onChanged, onOpenProfile }) {
  const live = item?.live || {}
  const mine = !!item?.mine
  const [busy, setBusy] = useState(null)
  const [joined, setJoined] = useState(false)
  const [reminded, setReminded] = useState(false)

  if (!item) return null

  const run = async (id, fn, msg) => {
    setBusy(id)
    try {
      await fn()
      onToast?.(msg)
      onChanged?.()
    } catch (error) {
      onToast?.(error?.message || 'Kitendo cha Live hakikufanikiwa. Jaribu tena.')
    } finally {
      setBusy(null)
    }
  }

  const stateLabel =
    live.state === 'live' ? 'Inaendelea' : live.state === 'upcoming' ? 'Imepangwa' : 'Iliyopita'

  return (
    <div className="psh-livepanel">
      <div className="psh-livepanel__head">
        <span className={`psh-live__badge psh-live__badge--${live.state === 'live' ? 'live' : live.state === 'upcoming' ? 'upcoming' : 'replay'}`}>
          {live.state === 'live' ? <span className="psh-live__dot" aria-hidden="true" /> : null}
          {stateLabel}
        </span>
        <span className="psh-live__mode">{live.mode}</span>
        {item.liveRunning ? <span className="psh-live__cat">Kikao chako</span> : null}
      </div>

      <h3 className="psh-livepanel__title">{live.title || item.text}</h3>
      <p className="psh-livepanel__meta">
        Mwenyeji: <b>{live.host}</b>
        {live.viewers ? <> · {live.viewers.toLocaleString('en-US')} wanaoshiriki</> : null}
        {live.when ? <> · {live.when}</> : null}
      </p>

      <ul className="psh-livepanel__facts">
        <li>
          <IconEye size={16} />
          <span>
            {live.state === 'live'
              ? 'Kikao kinaendelea sasa'
              : live.state === 'upcoming'
                ? 'Kikao bado hakijaanza'
                : 'Kikao kimekwisha — unaweza kukitazama tena'}
          </span>
        </li>
        <li>
          <IconShield size={16} />
          <span>Vikao ni vya kikao hiki — hakuna kurekodiwa kwa siri.</span>
        </li>
      </ul>

      <div className="psh-livepanel__actions">
        {item.liveRunning ? (
          <Button
            variant="danger"
            loading={busy === 'end'}
            loadingLabel="Inamaliza…"
            onClick={() =>
              run('end', () => feedService.endLive(item.id), 'Kikao kimekamilika — kimehamia Zilizopita')
            }
          >
            Maliza kikao
          </Button>
        ) : live.state === 'upcoming' ? (
          <Button
            variant={reminded ? 'done' : 'primary'}
            loading={busy === 'rem'}
            onClick={() => {
              setReminded(true)
              run('rem', () => Promise.resolve(), 'Tutakukumbusha kikao hiki kianzapo')
            }}
          >
            {reminded ? 'Tutakukumbusha' : 'Kumbusha'}
          </Button>
        ) : (
          <Button
            variant={joined ? 'done' : 'primary'}
            loading={busy === 'join'}
            onClick={() => {
              setJoined(true)
              run('join', () => Promise.resolve(), 'Umejiunga na kikao — unatazama sasa')
            }}
          >
            {joined ? 'Unatazama' : live.state === 'replay' ? 'Tazama tena' : 'Jiunge'}
          </Button>
        )}
        {!mine ? (
          <Button variant="ghost" onClick={() => onOpenProfile?.(item.userId)}>
            Wasifu wa mwenyeji
          </Button>
        ) : (
          <Button variant="ghost" onClick={() => onChanged?.()} loading={busy === 'refresh'}>
            Sasisha hali
          </Button>
        )}
      </div>

      <p className="psh-note">
        <IconInfo size={15} /> Kikao cha moja kwa moja ni tofauti na Live Activity — hiki ni kikao,
        kile ni shughuli kwenye mkondo.
      </p>
    </div>
  )
}

/* ── 5. STATUS / STORIES ─────────────────────────────────────
   Panel za Status zimehamishwa kwenye faili yao (muonekano MMOJA wa
   story: composer · preview · viewer). Hapa zinaunganishwa tena ili
   App iendelee kuzitumia kwa njia ileile.                              */

export { StatusComposerPanel, StatusViewerPanel } from './StatusPanels.jsx'

export function StatusAllPanel({ onOpenStatus, onOpenMine }) {
  const [items, setItems] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [retryKey, setRetryKey] = useState(0)

  useEffect(() => {
    let active = true
    setLoading(true)
    setError('')
    setItems(null)

    homeService.getStatusStrip()
      .then((nextItems) => {
        if (!active) return
        if (nextItems.some((item) => !item.user)) {
          throw new Error('Taarifa za mwandishi wa status hazikupatikana.')
        }
        setItems(nextItems)
      })
      .catch((loadError) => {
        if (active) setError(statusErrorMessage(loadError))
      })
      .finally(() => {
        if (active) setLoading(false)
      })

    return () => { active = false }
  }, [retryKey])

  if (loading) {
    return <p className="psh-statusall__state" role="status" aria-live="polite">Inapakia status…</p>
  }

  if (error) {
    return (
      <div className="psh-statusall__state psh-statusall__state--error" role="alert">
        <span>{error}</span>
        <Button variant="ghost" size="sm" onClick={() => setRetryKey((key) => key + 1)}>
          <IconSwap size={14} />
        </Button>
      </div>
    )
  }

  if (!items?.length) {
    return (
      <div className="psh-panelstack">
        <p className="psh-panelstack__lead">Hakuna Status hai kutoka akaunti unazofuata kwa sasa.</p>
        <div className="psh-statusall__empty">
          <p>Hakuna Status ya majaribio inayoonyeshwa. Status itatokea baada ya Supabase kuihifadhi.</p>
          <Button variant="primary" onClick={onOpenMine}>Unda status</Button>
        </div>
      </div>
    )
  }

  return (
    <div className="psh-panelstack">
      <p className="psh-panelstack__lead">
        Akaunti moja ina entry moja; Status zake zinafunguka pamoja ndani ya Story viewer.
      </p>
      <ul className="psh-statusall">
        {items.map((item) => {
          const latest = item.latestStatus
          const name = item.own ? 'Status yako' : item.user.name
          const handle = item.user.handle || item.user.type || 'Mtumiaji'
          const mediaLabel = latest?.mediaType === 'video'
            ? 'Video'
            : latest?.mediaType === 'image'
              ? 'Picha'
              : 'Maandishi'
          const countLabel = `${item.statusCount} ${item.statusCount === 1 ? 'Status' : 'Status'} · ${mediaLabel}`
          const createdAt = latest?.createdAt
          const createdLabel = latest?.ago || latest?.createdAtLabel || ''

          return (
            <li key={item.id} className="psh-statusall__item" data-status-own={item.own ? 'true' : 'false'}>
              <article className="psh-statusall__card">
                <header className="psh-statusall__head">
                  <button
                    type="button"
                    className="psh-statusall__identity"
                    onClick={() => onOpenStatus?.(item)}
                    aria-label={`Tazama ${name}, ${countLabel}`}
                  >
                    <Avatar user={item.user} size={42} shape="circle" badge={false} />
                    <span className="psh-statusall__text">
                      <b>{name}</b>
                      <span>{handle}</span>
                    </span>
                  </button>
                  <span className="psh-statusall__count">{item.statusCount}</span>
                </header>
                <p className="psh-statusall__meta">{countLabel}</p>
                <p className="psh-statusall__time">
                  {createdAt ? <time dateTime={createdAt}>{createdLabel || 'Imechapishwa'}</time> : createdLabel}
                  {latest?.expiresAtLabel ? ` · Inaisha ${latest.expiresAtLabel}` : ''}
                </p>
                <Button variant="soft" size="sm" onClick={() => onOpenStatus?.(item)}>
                  Tazama Story
                </Button>
              </article>
            </li>
          )
        })}
      </ul>
      <p className="psh-note">
        <IconInfo size={15} /> Maelezo na media huonekana ndani ya Story viewer; majibu ya Status yanatumwa kwenye Chat.
      </p>
    </div>
  )
}
