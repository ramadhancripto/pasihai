// ══════════════════════════════════════════════════════════════
// PASIHAI PUBLIC CHANNEL — PAGE 4 · PUBLISHING & CONTENT
//
//   · Who can publish: Owner Only (default) / Owner & Authorized
//     Admins (permission template — hakuna auto-grant)
//   · Content formats:7 (Polls OFF default) — backend inazuia
//     format zilizozuiwa; content iliyopo haipotei
//   · Scheduled publishing ON default (trusted backend timing)
//   · Feed presentation: Mixed (default) / Organized Sections —
//     UI PEKEE (hakuna schema/permissions mpya)
// ══════════════════════════════════════════════════════════════

import { IconInfo, IconLock, IconShield } from '../icons.jsx'
import { PcOptions, PcSection, PcStatus, PcToggle } from '../privateChannel/PcUi.jsx'
import {
  PUB_FEED_LAYOUT,
  PUB_FORMATS,
  PUB_PUBLISHER_POLICY,
  enabledFormats,
  validatePage4,
} from './publicOptions.js'

export default function PublicPage4({ draft, setDraft }) {
  const set = (patch) => setDraft(patch)
  const v = validatePage4(draft)
  const enabled = enabledFormats(draft)

  const toggleFormat = (id) => {
    set({ formats: { ...draft.formats, [id]: !draft.formats?.[id] } })
  }

  return (
    <div className="psh-pcw__page">
      <div className="psh-pcw__intro">
        <h2 className="psh-pcw__title">Publishing & Content</h2>
        <p className="psh-pcw__sub">
          Decide who may publish and which formats this channel supports. The backend enforces
          disabled formats — existing content is always preserved.
        </p>
        <span className="psh-pcw__recRow">
          <span className={`psh-pcw__rec ${v.ok ? '' : 'is-warn'}`}>
            {v.ok ? `${enabled.length} format${enabled.length === 1 ? '' : 's'} enabled` : 'Needs attention'}
          </span>
        </span>
      </div>

      <PcSection
        title="Who can publish?"
        hint="Publishing rights are permission templates — enforced when posting, not hidden UI."
      >
        <PcOptions
          name="publisherPolicy"
          value={draft.publisherPolicy}
          onChange={(publisherPolicy) => set({publisherPolicy})}
          options={PUB_PUBLISHER_POLICY}
        />
        {draft.publisherPolicy === 'owner_admins' ? (
          <p className="psh-pcw__hint">
            <IconInfo size={12} /> Authorized Admins publish only with granted permission —
            future admins are not automatically granted publishing access.
          </p>
        ) : null}
      </PcSection>

      <PcSection
        title="Content formats"
        hint="Disabled formats are rejected by the backend for new publications; existing content stays visible."
      >
        {PUB_FORMATS.map((f) => (
          <PcToggle
            key={f.id}
            id={`pub-fmt-${f.id}`}
            checked={Boolean(draft.formats?.[f.id])}
            onChange={() => toggleFormat(f.id)}
            label={f.label}
            hint={f.hint}
          />
        ))}
        {!enabled.length ? (
          <p className="psh-pcw__err" role="alert">
            Enable at least one content format.
          </p>
        ) : null}
      </PcSection>

      <PcSection
        title="Scheduled publishing"
        hint="Trusted backend timing — schedules run on the server even while you are offline."
      >
        <PcToggle
          id="pub-sched"
          checked={draft.scheduledPublishing !== false}
          onChange={(scheduledPublishing) => set({ scheduledPublishing })}
          label="Enable scheduled publishing"
          hint="Recommended — publish at a chosen date and time via the server."
        />
        {draft.scheduledPublishing !== false ? (
          <p className="psh-pcw__hint">
            <IconLock size={12} /> Scheduling uses the existing PasiHai publishing service —
            no separate scheduler is created.
          </p>
        ) : null}
      </PcSection>

      <PcSection
        title="Feed presentation"
        hint="Presentation only — this does not change schemas, access, or permissions."
      >
        <PcOptions
          name="feedLayout"
          value={draft.feedLayout}
          onChange={(feedLayout) => set({ feedLayout })}
          options={PUB_FEED_LAYOUT}
        />
        {draft.feedLayout === 'sections' ? (
          <p className="psh-pcw__hint">
            Sections: Updates · Photos · Videos · Articles · Resources — same publications,
            grouped by type.
          </p>
        ) : null}
      </PcSection>

      <p className="psh-pcw__privacy">
        <IconShield size={15} />
        <span>
          Backend enforcement: a disabled format cannot be posted to this channel, while
          publications that already exist remain readable and editable by their authors.
        </span>
      </p>

      <PcStatus
        status={v.ok ? 'ready' : draft.formats && !enabled.length ? 'conflict' : 'incomplete'}
        message={v.ok ? undefined : draft.formats && !enabled.length ? 'Enable at least one format.' : 'Review publishing settings.'}
      />
    </div>
  )
}
