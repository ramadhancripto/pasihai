// ══════════════════════════════════════════════════════════════
// PASIHAI PUBLIC CHANNEL — PAGE 8 · CHANNEL CREATED
//
//   Inasoma record iliyohifadhiwa (saveCreatedPublicChannel) —
//   si data ya kubuni. Channel iko live; hakuna sample content
//   iliyoundwa. Vitendo: fungua channel · rudi nyuma.
// ══════════════════════════════════════════════════════════════

import { IconCheck, IconGlobe, IconInfo, IconMegaphone } from '../icons.jsx'
import { Button } from '../ui.jsx'
import { PcSection } from '../privateChannel/PcUi.jsx'
import { loadCreatedPublicChannel } from './publicChannelDraft.js'

export default function PublicPage8({ onOpenChannel, onToast }) {
  const record = loadCreatedPublicChannel()

  if (!record) {
    return (
      <div className="psh-pcw__page">
        <div className="psh-pcw__intro">
          <h2 className="psh-pcw__title">Channel record not found</h2>
          <p className="psh-pcw__sub">
            The created-channel record is not available on this device. Your channel still exists
            — open it from Spaces.
          </p>
        </div>
        <div className="psh-pcw__createRow">
          <Button variant="primary" onClick={() => onOpenChannel?.(record || { type: 'channel', id: '' })}>
            Go to Spaces
          </Button>
        </div>
      </div>
    )
  }

  const open = () => onOpenChannel?.(record)

  return (
    <div className="psh-pcw__page">
      <div className="psh-pcw__intro">
        <span className="psh-pcw__badge" style={{ marginBottom: '8px' }}>
          <IconCheck size={13} /> Created
        </span>
        <h2 className="psh-pcw__title">Your Public Channel is live</h2>
        <p className="psh-pcw__sub">
          {record.name} · @{record.username} — people can find it and view it according to the
          access rules you chose.
        </p>
      </div>

      <PcSection title="Channel">
        <div className="psh-pcw__revRows">
          <div className="psh-pcw__revRow">
            <span className="psh-pcw__revKey">Name</span>
            <span className="psh-pcw__revVal">{record.name}</span>
          </div>
          <div className="psh-pcw__revRow">
            <span className="psh-pcw__revKey">Handle</span>
            <span className="psh-pcw__revVal">@{record.username}</span>
          </div>
          <div className="psh-pcw__revRow">
            <span className="psh-pcw__revKey">Category</span>
            <span className="psh-pcw__revVal">{record.category || '—'}</span>
          </div>
          <div className="psh-pcw__revRow">
            <span className="psh-pcw__revKey">Visibility</span>
            <span className="psh-pcw__revVal">
              {record.viewerAccess === 'members' ? 'PasiHai Members' : 'Everyone (public)'}
            </span>
          </div>
          <div className="psh-pcw__revRow">
            <span className="psh-pcw__revKey">Following</span>
            <span className="psh-pcw__revVal">Optional — viewing never requires following</span>
          </div>
        </div>
        <div className="psh-pcw__createRow" style={{ marginTop: '12px' }}>
          <Button variant="primary" onClick={open} icon={<IconMegaphone size={14} />}>
            Open channel & members
          </Button>
          <Button variant="ghost" onClick={() => onToast?.('Draft imehifadhiwa — unaweza kuendelea wakati wowote.')}>
            Back to Home
          </Button>
        </div>
      </PcSection>

      <PcSection title="What happens next">
        <p className="psh-pcw__hint">
          <IconGlobe size={12} /> The channel appears in Spaces and (if discovery is on) in Home
          recommendations and search.
        </p>
        <p className="psh-pcw__hint">
          <IconInfo size={12} /> No sample content was created — your first publication starts
          the feed. Admin invitations remain pending until each person accepts.
        </p>
      </PcSection>
    </div>
  )
}
