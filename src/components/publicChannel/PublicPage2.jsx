// ══════════════════════════════════════════════════════════════
// PASIHAI PUBLIC CHANNEL — PAGE 2 · PRIVACY & ACCESS (Discovery)
//
//   · Viewer access: Everyone (default) / PasiHai Members
//   · Follow policy: Follow Is Optional (default) — kufuata NI
//     option (hakuna required-follow)
//   · Discovery toggles:4 zote ON default (home · search ·
//     channel preview · external links)
//   · Guest access: View Only (default) / View and Interact
//   · Live preview: HAIWEZI kudai following inahitajika
// ══════════════════════════════════════════════════════════════

import { IconInfo, IconShield } from '../icons.jsx'
import { PcOptions, PcSection, PcStatus, PcToggle } from '../privateChannel/PcUi.jsx'
import {
  PUB_FOLLOW_POLICY,
  PUB_GUEST_ACCESS,
  PUB_VIEWER_ACCESS,
  validatePage2,
} from './publicOptions.js'

const labelOf = (list, id, fb = '—') => list.find((o) => o.id === id)?.label || fb

export default function PublicPage2({ draft, setDraft }) {
  const set = (patch) => setDraft(patch)
  const v = validatePage2(draft)

  return (
    <div className="psh-pcw__page">
      <div className="psh-pcw__intro">
        <h2 className="psh-pcw__title">Privacy & Access</h2>
        <p className="psh-pcw__sub">
          Choose who can view this channel and how it is discovered. Following is never
          required to view a public channel.
        </p>
        <span className="psh-pcw__recRow">
          <span className={`psh-pcw__rec ${v.ok ? '' : 'is-warn'}`}>
            {v.ok ? 'Defaults applied · following stays optional' : 'Needs attention'}
          </span>
        </span>
      </div>

      <PcSection
        title="Who can view this channel?"
        hint="Viewing rules are independent from following."
      >
        <PcOptions
          name="viewerAccess"
          value={draft.viewerAccess}
          onChange={(viewerAccess) => set({ viewerAccess })}
          options={PUB_VIEWER_ACCESS}
        />
      </PcSection>

      <PcSection
        title="Follow policy"
        hint="A public channel must never imply that following is required to view."
      >
        <PcOptions
          name="followPolicy"
          value={draft.followPolicy}
          onChange={(followPolicy) => set({ followPolicy })}
          options={PUB_FOLLOW_POLICY}
        />
        {draft.followPolicy === 'optional' ? (
          <p className="psh-pcw__hint">
            <IconShield size={12} /> Anyone who can view can open publications without following.
          </p>
        ) : (
          <p className="psh-pcw__hint">
            <IconInfo size={12} /> Viewing stays open — following is only required to receive
            updates, never to read publications.
          </p>
        )}
      </PcSection>

      <PcSection
        title="Discovery"
        hint="Where this channel may appear across PasiHai."
      >
        <PcToggle
          id="pub-disc-home"
          checked={draft.discoverHome}
          onChange={(discoverHome) => set({ discoverHome })}
          label="Show in Home recommendations"
          hint="Recommended channels section on Home."
        />
        <PcToggle
          id="pub-disc-search"
          checked={draft.discoverSearch}
          onChange={(discoverSearch) => set({ discoverSearch })}
          label="Allow search indexing"
          hint="Channel appears in PasiHai search results."
        />
        <PcToggle
          id="pub-disc-preview"
          checked={draft.channelPreview}
          onChange={(channelPreview) => set({ channelPreview })}
          label="Show channel preview cards"
          hint="Public preview card in listings and shares."
        />
        <PcToggle
          id="pub-disc-links"
          checked={draft.externalLinks}
          onChange={(externalLinks) => set({ externalLinks })}
          label="Allow safe external links"
          hint="Owner/admin publications may include permitted external URLs."
        />
      </PcSection>

      <PcSection
        title="Guest access"
        hint="What people without a PasiHai account can do."
      >
        <PcOptions
          name="guestAccess"
          value={draft.guestAccess}
          onChange={(guestAccess) => set({ guestAccess })}
          options={PUB_GUEST_ACCESS}
        />
      </PcSection>

      {/* ── Live preview (hakuna implication ya following) ── */}
      <PcSection title="Live preview" hint="How access rules appear to visitors.">
        <div className="psh-pcw__preview">
          <div className="psh-pcw__previewRow">
            <div>
              <strong>
                {draft.viewerAccess === 'everyone'
                  ? 'Anyone can view this channel.'
                  : 'PasiHai members can view this channel.'}
              </strong>
              <p className="psh-pcw__hint">
                {draft.followPolicy === 'optional'
                  ? 'Following is optional — open publications without following.'
                  : 'Follow to receive updates (viewing stays open).'}
              </p>
            </div>
          </div>
          <p className="psh-pcw__hint">
            Discovery: {draft.discoverHome ? 'Home · ' : ''}
            {draft.discoverSearch ? 'Search · ' : ''}
            {draft.channelPreview ? 'Preview cards · ' : ''}
            {draft.externalLinks ? 'External links' : ''}
            {!draft.discoverHome && !draft.discoverSearch && !draft.channelPreview && !draft.externalLinks
              ? 'Not listed anywhere'
              : ''}
          </p>
          <p className="psh-pcw__hint">
            Guests:{' '}
            {draft.guestAccess === 'view'
              ? 'View only — interactions prompt sign-in.'
              : 'View and interact within platform limits.'}
          </p>
        </div>
        <p className="psh-pcw__hint">
          Default access: {labelOf(PUB_VIEWER_ACCESS, 'everyone')} ·{' '}
          {labelOf(PUB_FOLLOW_POLICY, 'optional')} · {labelOf(PUB_GUEST_ACCESS, 'view')}
        </p>
      </PcSection>

      <PcStatus
        status={v.ok ? 'ready' : 'incomplete'}
        message={v.ok ? undefined : 'Review the access settings above.'}
      />
    </div>
  )
}
