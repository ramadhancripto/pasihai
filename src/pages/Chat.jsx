// ══════════════════════════════════════════════════════════════
// PASIHAI — CHAT (ukurasa) — mfumo MMOJA wa mawasiliano
//
// · Inbox (Direct + Vikundi) — kichwa: Chat · Search · ⋮ (bila account icon)
// · Thread (Direct + Group) — composer mmoja
// · New Chat · New Group · Requests · Search · More/Settings
// · Desktop: panes mbili (orodha | mazungumzo) · Simu: moja kwa wakati
//
// Hali za mfumo zinatokana na safu ileile ya System (hakuna network layer mpya).
// ══════════════════════════════════════════════════════════════

import { useCallback, useEffect, useMemo, useState } from 'react'

import useAsyncData from '../hooks/useAsyncData.js'
import { chatService } from '../services/chatService.js'
import { isSupabaseLive } from '../lib/supabaseClient.js'
import { CHAT_MEDIA_MIME_TYPES } from '../utils/chatMedia.js'
import { systemService } from '../services/systemService.js'
import Sheet from '../components/Sheet.jsx'
import Thread from '../components/chat/Thread.jsx'
import GroupWizard from '../components/chat/GroupWizard.jsx'
import GroupGovernance from '../components/chat/GroupGovernance.jsx'
import { ChatAvatar } from '../components/chat/ChatBits.jsx'
import {
  NewChatPanel,
  RequestsPanel,
  SearchPanel,
  MorePanel,
  CallBody,
  SettingsBody,
  PrivacyBody,
  NotificationsBody,
  ArchivedBody,
  BlockedBody,
  StorageBody,
  MediaGuardBody,
} from '../components/chat/ChatPanels.jsx'
import {
  GroupInfoBody,
  GroupAddMembersBody,
  GroupMembersBody,
  GroupSettingsGroupBody,
  GroupEditInfoBody,
} from '../components/chat/GroupScreens.jsx'
import {
  IconInfo,
  IconMoreVertical,
  IconPlus,
  IconComment,
  IconRadar,
  IconSearchSmall,
  IconShield,
  IconSpaces,
  IconHub,
  IconArchive,
  IconChat,
  IconClose,
  IconMoreVertical as IconRowMore,
} from '../components/icons.jsx'
import '../styles/chat-direct.css'

/* ── Hali ya kifaa → rangi ya doa ───────────────────────────── */
const DOT = {
  ONLINE: 'ok',
  LOCAL: 'ok',
  SYNCING: 'blue',
  LIMITED: 'gold',
  WAITING_SYNC: 'gold',
  OFFLINE: 'off',
}

export default function Chat({ onToast, onOpenContacts }) {
  const [filter, setFilter] = useState('zote')
  const [activeId, setActiveId] = useState(null)
  const [key, setKey] = useState(0)
  const [panel, setPanel] = useState(null)
  const [stack, setStack] = useState([]) // mrundi wa panels — Back inarudi kwenye iliyotangulia
  const [guard, setGuard] = useState(null)
  const [busy, setBusy] = useState(false)
  const [rowMenuId, setRowMenuId] = useState(null)
  const [groupQ, setGroupQ] = useState('') // utafutaji wa papo hapo kwenye Groups Home

  const refresh = useCallback(() => setKey((k) => k + 1), [])

  /* Ujumbe mpya / risiti: orodha na thread zinajirefresh.
     Mock: notify ya ndani. Live: Realtime au polling ya akiba. */
  useEffect(() => chatService.subscribeAll(refresh), [refresh])

  /* Open Group Home kutoka GroupWizard (App panel): fungua kikundi
     kilichoundwa mara moja — bendera inafutwa mara moja (hakuna
     ufunguzi wa kimya wa kikundi kila ukurasa). */
  useEffect(() => {
    const open = (id) => {
      if (!id) return
      try { sessionStorage.removeItem('pasihai_open_group') } catch {}
      setActiveId(id)
    }
    try { open(sessionStorage.getItem('pasihai_open_group')) } catch {}
    const onEvt = (e) => open(e.detail?.id)
    window.addEventListener('pasihai-open-group', onEvt)
    return () => window.removeEventListener('pasihai-open-group', onEvt)
  }, [])

  /* Panel navigation: fungua (kwa mrundi) · rudi · funga */
  const go = (id) => {
    setStack((s) => (panel && panel !== id ? [...s, panel] : s))
    setPanel(id)
  }
  const back = () => {
    const next = [...stack]
    const prev = next.pop() || null
    setStack(next)
    setPanel(prev)
  }
  const close = () => {
    setStack([])
    setPanel(null)
    setGuard(null)
  }

  const inboxResult = useAsyncData(async () => {
    try {
      return { filter, view: await chatService.getInbox(filter) }
    } catch (error) {
      return { filter, error: error?.message || 'Orodha ya mazungumzo haikupakiwa.' }
    }
  }, [filter, key])
  const threadResult = useAsyncData(async () => {
    if (!activeId) return null
    try {
      const view = await chatService.getThread(activeId)
      return view ? { id: activeId, view } : { id: activeId, error: 'Mazungumzo hayapatikani.' }
    } catch (error) {
      return { id: activeId, error: error?.message || 'Mazungumzo hayakupakiwa.' }
    }
  }, [activeId, key])
  const matchingInbox = inboxResult?.filter === filter ? inboxResult : null
  const matchingThread = threadResult?.id === activeId ? threadResult : null
  const inbox = matchingInbox?.view
  const thread = matchingThread?.view
  const settings = useAsyncData(() => (panel === 'settings' || panel === 'privacy' || panel === 'notifications' ? chatService.getMore() : Promise.resolve(null)), [panel])
  /* Mapendeleo ya mwonekano: default kutoka chatSettings, override ya mtumiaji ikishinda */
  const chatPrefs = useAsyncData(() => chatService.getMore(), [panel])
  const paperDefault = chatPrefs?.settings?.appearance?.find((a) => a.id === 'paperView')?.on
  const paperOn = (chatPrefs?.settings?.overrides?.paperView ?? paperDefault) === true
  const dataSaved = useAsyncData(() => systemService.getDataSavedBrief(), [key])

  const conversations = inbox?.conversations || []
  const activeConv = thread?.conversation
  /* Groups Home: kichujio cha vikundi + utafutaji wa papo hapo (jina la kikundi) */
  const shown = filter === 'vikundi' && groupQ
    ? conversations.filter((c) => c.title.toLowerCase().includes(groupQ.trim().toLowerCase()))
    : conversations

  const openConversation = (id) => {
    setActiveId(id)
    close()
  }

  /* ── Vitendo vinavyobadilisha data ───────────────────────── */
  const send = async (payload) => {
    if (!activeId || activeConv?.id !== activeId) return
    setBusy(true)
    try {
      const res = await chatService.sendMessage(activeId, payload)
      const label = chatService.MESSAGE_STATES[res.message?.state]?.label
      onToast?.(label ? `Ujumbe: ${label}` : 'Ujumbe umetumwa')
    } catch (err) {
      onToast?.(`Ujumbe haujatumwa: ${err?.message || 'hitilafu isiyojulikana'}`)
    } finally {
      setBusy(false)
      refresh()
    }
  }

  const react = async (msgId, reaction) => {
    try {
      await chatService.reactToMessage(activeId, msgId, reaction)
      refresh()
    } catch (e) {
      onToast?.(e?.message || 'Hisia haikuwekwa. Jaribu tena.')
    }
  }

  const resolveMedia = async (msgId, choice) => {
    try {
      await chatService.resolveMedia(activeId, msgId, choice)
    } catch (e) {
      onToast?.(e?.message || 'Haikuwezekana kuchagua njia ya kutuma.')
      return
    }
    onToast?.(
      choice === 'data-now'
        ? 'Inatumwa kwa Data yako — uamuzi wako'
        : choice === 'mesh'
          ? 'Inatumwa kwa Local Mesh (bila data)'
          : 'Imehifadhiwa — inasubiri Wi-Fi',
    )
    refresh()
  }

  /* Live: chagua faili halisi → pakia (bucket PRIVATE) → ujumbe. Mock: mtiririko wa sera ya media. */
  const pickFile = () => new Promise((resolve) => {
    const input = document.createElement('input')
    input.type = 'file'
    input.accept = CHAT_MEDIA_MIME_TYPES.join(',')
    input.onchange = () => resolve(input.files?.[0] || null)
    input.addEventListener('cancel', () => resolve(null))
    input.click()
  })

  const attach = async (convId) => {
    if (isSupabaseLive) {
      const file = await pickFile()
      if (!file) return
      setBusy(true)
      try {
        await chatService.sendAttachment(convId, file)
        onToast?.('Faili limetumwa')
        refresh()
      } catch (e) {
        onToast?.(e?.message || 'Faili halikutumwa.')
      } finally {
        setBusy(false)
      }
      return
    }
    let g
    try {
      g = await chatService.attachMedia(convId)
    } catch (e) {
      onToast?.(e?.message || 'Faili halikuambatishwa.')
      return
    }
    setGuard(g)
    go('mediaguard')
    refresh() /* ujumbe mpya unaonekana kwenye thread (inasubiri chaguo) */
  }

  /* Sauti: hali inahifadhiwa kwenye kikao (hakuna kichezaji cha sauti bado). */
  const playAudio = (m, playing) => {
    onToast?.(playing ? 'Sauti inasikilizwa — hali imewekwa kwenye kikao hiki' : 'Umesimamisha sauti')
  }

  /* Faili/hifadhi kwenye kifaa — hali halisi ya ujumbe. */
  const saveOffline = async (m) => {
    if (m.savedOffline) {
      onToast?.(`${m.doc?.name || 'Faili'} tayari iko kwenye kifaa`)
      return
    }
    try {
      await chatService.saveMessageOffline(activeId, m.id)
    } catch (e) {
      onToast?.(e?.message || 'Haikuhifadhiwa kwenye kifaa.')
      return
    }
    onToast?.(`${m.doc?.name || 'Ujumbe'} umehifadhiwa kwenye kifaa hiki`)
    refresh()
  }

  /* Kufuta ujumbe: kwangu pekee. */
  const deleteMessage = async (msgId) => {
    try {
      await chatService.deleteMessage(activeId, msgId)
    } catch (e) {
      onToast?.(e?.message || 'Ujumbe haukufutwa.')
      return
    }
    onToast?.('Ujumbe umefutwa kwako pekee — mwenzako anaendelea kuuona')
    refresh()
  }

  const startDirect = async (accountId) => {
    try {
      const res = await chatService.startDirect(accountId)
      if (!res?.conversation?.id) {
        onToast?.('Mazungumzo halikuweza kuanzishwa')
        return
      }
      close()
      setActiveId(res.conversation.id)
      onToast?.(`Mazungumzo na ${res.conversation.title}`)
      refresh()
    } catch (err) {
      onToast?.(`Hitilafu: ${err?.message || 'Mazungumzo hayukuweza kuanzishwa'}`)
    }
  }

  /* Archive kutoka kwenye orodha: haifuti historia wala kumtoa mtu kwenye kikundi. */
  const archiveFromList = async (c) => {
    try {
      await chatService.archiveConversation(c.id, true)
    } catch (e) {
      onToast?.(e?.message || 'Mazungumzo hayakuhifadhiwa kwenye Archived.')
      return
    }
    close()
    if (activeId === c.id) setActiveId(null)
    onToast?.(`“${c.title}” imehifadhiwa kwenye Archived — haijafutwa`)
    refresh()
  }

  /* Uundaji wa kikundi — wizard (M1) inaita hii. Hitilafu HAIFICHWI:
     wizard inaonyesha ujumbe halisi wa backend (hakuna “success” ya uongo, §56). */
  /* HATUFUNGI session hapa: GroupWizard inaonyesha "Group Created!"
     (hatua 8) na View Group ndio unafungua kikundi (§56). */
  const createGroup = async (payload) => {
    /* files ndani ya payload (si opts) — dp/cover hupakiwa */
    const created = await chatService.createGroup(payload || {})
    const warn =
      Array.isArray(created?.warnings) && created.warnings.length ? ` — ${created.warnings.join('; ')}` : ''
    onToast?.(`Kikundi “${created.title}” kimeundwa — wanachama ${created.members}${warn}`)
    refresh()
    return created
  }

  /* ── Panel stack (Sheet ileile) ──────────────────────────── */
  const panelDef = useMemo(() => {
    switch (panel) {
      case 'newchat':
        return {
          title: 'New Chat',
          subtitle: 'Saved Friends · PASIHAI Friends · simu · namba',
          body: (
            <NewChatPanel
              onStart={startDirect}
              onInvite={() => refresh()}
              onNewGroup={() => go('newgroup')}
              onRequests={() => go('requests')}
              onToast={onToast}
              onOpenContacts={onOpenContacts}
            />
          ),
        }
      case 'call':
        return {
          title: 'Sauti na mwito',
          subtitle: 'Njia halisi zinazopatikana sasa',
          back: true,
          body: (
            <CallBody
              conv={activeConv}
              onVoiceMessage={(id) => attach(id)}
              onClose={close}
              onToast={onToast}
            />
          ),
        }
      case 'newgroup':
        return {
          title: 'Kikundi Kipya',
          back: true,
          body: (
            <GroupWizard
              onCreate={createGroup}
              onOpenGroup={(c) => {
                close()
                setActiveId(c.id)
              }}
              onClose={close}
              onToast={onToast}
            />
          ),
        }
      case 'requests':
        return {
          title: 'Maombi ya mazungumzo',
          subtitle: 'Ulinzi wa faragha — kubali · kataa · zuia',
          back: true,
          body: <RequestsPanel onToast={(m) => { onToast?.(m); refresh() }} />,
        }
      case 'search':
        return {
          title: 'Tafuta kwenye Chat',
          subtitle: 'Mazungumzo · ujumbe · watu (si Gundua)',
          body: (
            <SearchPanel
              onOpenConversation={openConversation}
              onStart={startDirect}
              onToast={onToast}
            />
          ),
        }
      case 'more':
        return {
          title: 'Chat — menyu zaidi',
          subtitle: 'Chat pekee: settings · faragha · taarifa · archives',
          body: (
            <div className="psh-panelstack">
              {activeConv?.type === 'group' ? (
                <button
                  type="button"
                  className="psh-btn psh-btn--primary psh-chat__rowaction"
                  aria-label="Taarifa za kikundi"
                  onClick={() => go('groupinfo')}
                >
                  <IconShield size={18} /> Taarifa za kikundi
                </button>
              ) : null}
              <MorePanel onOpen={(id) => go(id)} onToast={onToast} />
            </div>
          ),
        }
      case 'groupinfo':
        return {
          title: 'Taarifa za kikundi',
          back: true,
          body: (
            <GroupInfoBody
              conv={activeConv}
              convId={activeId}
              onOpen={(id) => go(id)}
              onToast={onToast}
              onRefresh={refresh}
              onLeft={() => {
                setActiveId(null)
                close()
                refresh()
              }}
            />
          ),
        }
      case 'groupadd':
        return {
          title: 'Ongeza wanachama',
          back: true,
          body: <GroupAddMembersBody convId={activeId} onToast={onToast} onRefresh={refresh} onDone={back} />,
        }
      case 'groupmembers':
        return {
          title: 'Wanachama & roles',
          back: true,
          body: (
            <GroupMembersBody
              convId={activeId}
              onToast={onToast}
              onRefresh={refresh}
              onAddMembers={() => go('groupadd')}
            />
          ),
        }
      case 'groupsettings':
        return {
          title: 'Mipangilio ya kikundi',
          back: true,
          body: <GroupSettingsGroupBody convId={activeId} onToast={onToast} onRefresh={refresh} />,
        }
      case 'governance':
        return {
          title: 'Uongozi wa kikundi',
          back: true,
          body: <GroupGovernance convId={activeId} onToast={onToast} />,
        }
      case 'groupedit':
        return {
          title: 'Hariri taarifa',
          back: true,
          body: <GroupEditInfoBody convId={activeId} onToast={onToast} onSaved={back} />,
        }
      case 'settings':
        return {
          title: 'Mipangilio ya Chat',
          subtitle: 'Sauti · storage · ulinzi',
          back: true,
          body: <SettingsBody view={settings} onToast={onToast} />,
        }
      case 'privacy':
        return {
          title: 'Faragha',
          subtitle: 'Nani anaweza kutuma ombi',
          back: true,
          body: <PrivacyBody view={settings} onToast={onToast} />,
        }
      case 'notifications':
        return {
          title: 'Taarifa za Chat',
          subtitle: 'Sauti na kimya',
          back: true,
          body: <NotificationsBody view={settings} onToast={onToast} />,
        }
      case 'rowmenu': {
        const target = conversations.find((c) => c.id === rowMenuId)
        return {
          title: target?.title || 'Mazungumzo',
          subtitle: 'Vitendo vya mazungumzo',
          body: (
            <div className="psh-panelstack">
              {target ? (
                <button
                  type="button"
                  className="psh-btn psh-btn--primary psh-chat__rowaction"
                  aria-label="Hifadhi (Archive)"
                  onClick={() => archiveFromList(target)}
                >
                  <IconArchive size={18} />
                </button>
              ) : null}
              <p className="psh-chat__rowhelp" title="Archive: historia inabaki"><IconArchive size={14} /></p>
              <button type="button" className="psh-btn psh-chat__rowaction" aria-label="Ghairi" onClick={close}>
                ✕
              </button>
            </div>
          ),
        }
      }
      case 'archived':
        return {
          title: 'Chats zilizohifadhiwa',
          subtitle: 'Archived — zimewekwa kando, hazijafutwa',
          back: true,
          body: <ArchivedBody onToast={onToast} onRefresh={refresh} />,
        }
      case 'blocked':
        return { title: 'Waliotiwa marufuku', subtitle: 'Blocked contacts', back: true, body: <BlockedBody onToast={onToast} /> }
      case 'storage':
        return { title: 'Storage na media', subtitle: 'Offline Vault · Data Saved', back: true, body: <StorageBody onToast={onToast} /> }
      case 'markall':
        return {
          title: 'Zote kama zimesomwa',
          subtitle: 'Vitendo',
          back: true,
          body: (
            <div className="psh-panelstack">
              <button
                type="button"
                className="psh-btn psh-btn--primary"
                aria-label="Weka zote kama zimesomwa"
                onClick={async () => {
                  try {
                    await chatService.markAllRead()
                  } catch (e) {
                    onToast?.(e?.message || 'Haikuwezekana kuweka zote kama zimesomwa.')
                    return
                  }
                  back()
                  refresh()
                }}
              >
                <IconCheck size={18} />
              </button>
            </div>
          ),
        }
      case 'mediaguard':
        return {
          title: 'Kutuma media',
          subtitle: 'Sera ya Internet Relay — hakuna kubadili kimya kimya',
          back: true,
          body: (
            <MediaGuardBody
              guard={guard}
              onChoose={(choice) => {
                const msg = guard?.message
                close()
                if (msg) resolveMedia(msg.id, choice)
                else onToast?.('Chagua njia kwenye ujumbe unaosubiri')
              }}
              onToast={onToast}
            />
          ),
        }
      default:
        return null
    }
  }, [panel, settings, guard, thread, onToast, rowMenuId, conversations, activeId]) // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="psh-col">
      <div
        className={`psh-chat ${paperOn ? 'psh-chat--paper' : ''}`}
        data-mobile-view={activeId ? 'thread' : 'list'}
      >
        {/* ══ PANE 1: Inbox ═══════════════════════════════════ */}
        <section className="psh-chat__pane psh-chat__pane--list" aria-label="Orodha ya mazungumzo">
          <header className="psh-chat__head">
            <div className="psh-chat__headleft">
              <h1 className="psh-chat__title">Chat</h1>
              {inbox ? (
                <span className="psh-chat__sync">
                  <span className={`psh-chat__syncdot psh-chat__syncdot--${DOT[inbox.system.state] || 'off'}`} aria-hidden="true" />
                  {inbox.system.state === 'LOCAL' ? 'Sync' : inbox.system.label}
                </span>
              ) : null}
            </div>
            <div className="psh-chat__headactions">
              <button type="button" className="psh-icobtn" aria-label="Tafuta kwenye Chat" onClick={() => go('search')}>
                <IconSearchSmall size={20} />
              </button>
              <button type="button" className="psh-icobtn" aria-label="Menyu zaidi za Chat" onClick={() => go('more')}>
                <IconMoreVertical size={20} />
              </button>
            </div>
          </header>

          {inbox ? (
            <div className="psh-chat__sysline" aria-label="Hali ya mfumo">
              {/* BUG FIX: this chip rendered the radar icon and NOTHING else, so
                  it showed as a lone 34x22 pill with no meaning ("(())" floating
                  under the header). A status chip must state the status; the
                  state string comes from the existing inbox data, so no
                  functionality is added or replaced. */}
              <span className={`psh-chat__syschip ${inbox.system.state === 'LOCAL' || inbox.system.state === 'ONLINE' ? 'psh-chat__syschip--ok' : ''}`}>
                <IconRadar size={12} />
                <span>{inbox.system.label}</span>
              </span>
            </div>
          ) : null}

          <button type="button" className="psh-chat__search" onClick={() => go('search')}>
            <IconSearchSmall size={17} />
          </button>

          <div className="psh-chat__filters" role="radiogroup" aria-label="Vichujio vya Chat">
            {(inbox?.filters || []).map((f) => (
              <button
                key={f.id}
                type="button"
                role="radio"
                aria-checked={filter === f.id}
                className={`psh-chat__filter ${filter === f.id ? 'is-active' : ''}`}
                onClick={() => setFilter(f.id)}
              >
                {f.label}
                {f.id === 'haijasomwa' && inbox?.counts.haijasomwa ? <span className="psh-chat__filterdot" /> : null}
                {inbox ? <span className="psh-chat__filtercount">{inbox.counts[f.id]}</span> : null}
              </button>
            ))}
          </div>

          {filter === 'vikundi' ? (
            <div className="psh-chat__grpbar">
              <label className="psh-chat__grpsearch" htmlFor="chat-group-q">
                <IconSearchSmall size={16} />
                <input
                  id="chat-group-q"
                  value={groupQ}
                  onChange={(e) => setGroupQ(e.target.value)}
                  placeholder="Tafuta kikundi…"
                  aria-label="Tafuta kikundi"
                />
                {groupQ ? (
                  <button type="button" className="psh-chat__grpclear" aria-label="Futa utafutaji" onClick={() => setGroupQ('')}>
                    <IconClose size={14} />
                  </button>
                ) : null}
              </label>
              <button
                type="button"
                className="psh-btn psh-btn--sm psh-btn--primary psh-chat__grpnew"
                aria-label="Kikundi Kipya"
                onClick={() => go('newgroup')}
              >
                <IconPlus size={15} /> Kikundi Kipya
              </button>
            </div>
          ) : null}

          <div className="psh-chat__list">
            {!inbox && (matchingInbox?.error ? (
              <div className="psh-empty">
                <p role="alert">{matchingInbox.error}</p>
                <button type="button" className="psh-btn psh-btn--sm" onClick={refresh}>Jaribu tena</button>
              </div>
            ) : <p role="status">Inapakia mazungumzo…</p>)}
            {shown.map((c) => (
              <div key={c.id} className="psh-chat__rowwrap">
                <button
                  type="button"
                  className={`psh-chat__row ${activeId === c.id ? 'is-active' : ''}`}
                  onClick={() => openConversation(c.id)}
                >
                  <ChatAvatar
                    tone={c.tone}
                    name={c.title}
                    icon={c.type === 'group' ? c.groupIcon : null}
                    src={c.type === 'group' ? c.dpUrl || null : null}
                  />
                  <span className="psh-chat__rowmain">
                    <span className="psh-chat__rowtop">
                      <span className="psh-chat__rowname">{c.title}</span>
                      {c.type === 'direct' && c.relationship === 'saved' ? (
                        <IconShield size={13} />
                      ) : c.type === 'direct' && c.relationship === 'friend' ? (
                        <IconRadar size={13} />
                      ) : c.type === 'group' ? (
                        <IconHub size={13} />
                      ) : null}
                    </span>
                    {c.parentContext ? (
                      <span className="psh-chat__context">
                        <IconSpaces size={12} />
                      </span>
                    ) : null}
                    <span className="psh-chat__rowtext">{c.last?.text}</span>
                  </span>
                  <span className="psh-chat__rowmeta">
                    <span className="psh-chat__rowtime">{c.last?.at || c.updatedAt}</span>
                    {c.type === 'group' && c.members ? (
                      <span className="psh-chat__rowcount">
                        <IconHub size={10} /> {c.members}
                      </span>
                    ) : null}
                    {c.unread ? <span className="psh-chat__unread">{c.unread}</span> : null}
                  </span>
                </button>
                <button
                  type="button"
                  className="psh-chat__rowmenu"
                  aria-label={`Vitendo vya ${c.title}`}
                  onClick={() => {
                    setRowMenuId(c.id)
                    go('rowmenu')
                  }}
                >
                  <IconRowMore size={18} />
                </button>
              </div>
            ))}

            {inbox && shown.length === 0 && filter === 'vikundi' && !groupQ ? (
              <div className="psh-empty">
                <IconHub size={26} />
                <p>Hakuna vikundi bado.</p>
                <button type="button" className="psh-btn psh-btn--sm psh-btn--primary" onClick={() => go('newgroup')}>
                  <IconPlus size={15} /> Unda kikundi
                </button>
              </div>
            ) : null}
            {inbox && shown.length === 0 && filter === 'vikundi' && groupQ ? (
              <div className="psh-empty">
                <IconSearchSmall size={24} />
                <p>Hakuna kikundi kinacholingana na “{groupQ}”.</p>
              </div>
            ) : null}
            {inbox && conversations.length === 0 && filter !== 'vikundi' ? (
              <div className="psh-empty">
                <IconSearchSmall size={24} />
                <p>Hakuna mazungumzo kwenye kichujio hiki.</p>
              </div>
            ) : null}
          </div>

          {filter === 'vikundi' ? (
            <button type="button" className="psh-chat__fab" onClick={() => go('newgroup')} aria-label="Kikundi Kipya">
              <IconPlus size={18} />
            </button>
          ) : (
            <button type="button" className="psh-chat__fab" onClick={() => go('newchat')} aria-label="New Chat">
              <IconComment size={18} />
            </button>
          )}

        </section>

        {/* ══ PANE 2: Thread ══════════════════════════════════ */}
        <section className="psh-chat__pane psh-chat__pane--thread" aria-label="Mazungumzo">
          {activeId && !thread ? (
            <div className="psh-empty">
              {matchingThread?.error ? (
                <>
                  <p role="alert">{matchingThread.error}</p>
                  <button type="button" className="psh-btn psh-btn--sm" onClick={refresh}>Jaribu tena</button>
                </>
              ) : <p role="status">Inapakia ujumbe…</p>}
              <button type="button" className="psh-btn psh-btn--sm" onClick={() => setActiveId(null)}>Rudi</button>
            </div>
          ) : <Thread
            key={activeId ?? 'empty'}
            view={thread}
            busy={busy}
            onBack={() => setActiveId(null)}
            onSend={send}
            onReact={react}
            onResolveMedia={resolveMedia}
            onAttach={attach}
            onMore={() => go('more')}
            onOpenGroupInfo={() => go('groupinfo')}
            onToast={onToast}
          />}
        </section>
      </div>

      {/* Panels — Sheet ileile ya app */}
      <Sheet
        open={!!panelDef}
        onClose={close}
        onBack={panelDef?.back ? back : undefined}
        title={panelDef?.title}
        subtitle={panelDef?.subtitle}
      >
        {panelDef?.body}
      </Sheet>
    </div>
  )
}
