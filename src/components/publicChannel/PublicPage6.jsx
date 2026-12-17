// ══════════════════════════════════════════════════════════════
// PASIHAI PUBLIC CHANNEL — PAGE 6 · SAFETY & MODERATION
//
//   · Moderator access: Owner + authorized Admins (default —
//     permission template, hakuna system mpya)
//   · Content filtering · Spam protection · Reporting · Blocking
//     — zote ON default
//   · Blocking scope: CHANNEL ONLY (locked) — platform-wide
//     blocking ni PasiHai setting tofauti
//   · Publication moderation: publish immediately + moderate
//     after (default) / review before publishing (advanced)
//   · Comments moderation: automatic + reports + moderators
//     (default) — haisababishi kuondoa Page5 "Everyone"
//   · Hakuna safety system mpya; platform reporting baseline
//     inabaki.
// ══════════════════════════════════════════════════════════════

import { IconInfo, IconShield } from '../icons.jsx'
import { PcOptions, PcSection, PcStatus, PcToggle } from '../privateChannel/PcUi.jsx'
import {
  PUB_BLOCKING_SCOPE,
  PUB_COMMENTS_MODERATION,
  PUB_MODERATION_ACCESS,
  PUB_PUBLICATION_MODERATION,
  validatePage6,
} from './publicOptions.js'

export default function PublicPage6({ draft, setDraft }) {
  const set = (patch) => setDraft(patch)
  const v = validatePage6(draft)

  const toggleRow = (key, label, hint) => (
    <PcToggle
      id={`pub-safe-${key}`}
      checked={Boolean(draft[key])}
      onChange={(val) => set({ [key]: val })}
      label={label}
      hint={hint}
    />
  )

  return (
    <div className="psh-pcw__page">
      <div className="psh-pcw__intro">
        <h2 className="psh-pcw__title">Safety & Moderation</h2>
        <p className="psh-pcw__sub">
          Baseline protections for a public channel: filtering, spam defense, reporting and
          channel-only blocking — moderated by the Owner and authorized Admins.
        </p>
        <span className="psh-pcw__recRow">
          <span className={`psh-pcw__rec ${v.ok ? '' : 'is-warn'}`}>
            {v.ok ? 'Recommended protections applied' : 'Needs attention'}
          </span>
        </span>
      </div>

      <PcSection
        title="Moderator access"
        hint="Who can moderate publications, comments and reports in this channel."
      >
        <PcOptions
          name="moderationAccess"
          value={draft.moderationAccess || 'owner_admins'}
          options={PUB_MODERATION_ACCESS}
          locked
          describedBy="pub-mod-access-hint"
        />
        <p className="psh-pcw__hint" id="pub-mod-access-hint">
          <IconInfo size={12} /> Admins moderate only within their granted permissions — the
          Owner retains ultimate authority. Adjust admin permissions from the channel
          workspace after creation.
        </p>
      </PcSection>

      <PcSection title="Protections" hint="Recommended defaults for a public channel.">
        {toggleRow('contentFiltering', 'Content filtering', 'Automatic checks on new publications and comments.')}
        {toggleRow('spamProtection', 'Spam protection', 'Rate limits and abuse signals on repetitive actions.')}
        {toggleRow('userReporting', 'User reporting', 'Members can report content to channel moderators and PasiHai.')}
        {toggleRow('blockingEnabled', 'Blocking', 'Moderators can block users from interacting with this channel.')}
        <div className="psh-pcw__field" style={{ marginTop: '10px' }}>
          <span className="psh-pcw__label">Blocking scope</span>
          <PcOptions
            name="blockingScope"
            value={draft.blockingScope || 'channel'}
            options={PUB_BLOCKING_SCOPE}
            disabled={!draft.blockingEnabled}
            locked={Boolean(draft.blockingEnabled)}
            describedBy="pub-blocking-scope-hint"
          />
          <span className="psh-pcw__hint" id="pub-blocking-scope-hint">
            {draft.blockingEnabled
              ? 'Locked to channel scope. Platform-wide blocking remains a separate PasiHai account setting.'
              : 'Enable blocking to see its scope.'}
          </span>
        </div>
      </PcSection>

      <PcSection
        title="Publication moderation"
        hint="How new publications reach the channel."
      >
        <PcOptions
          name="publicationModeration"
          value={draft.publicationModeration}
          onChange={(publicationModeration) => set({ publicationModeration })}
          options={PUB_PUBLICATION_MODERATION}
        />
        <p className="psh-pcw__hint">
          Filtering, reports and moderator actions apply either way — “publish immediately”
          never means unmoderated.
        </p>
      </PcSection>

      <PcSection
        title="Comments moderation"
        hint="How comments and replies are supervised."
      >
        <PcOptions
          name="commentsModeration"
          value={draft.commentsModeration}
          onChange={(commentsModeration) => set({ commentsModeration })}
          options={PUB_COMMENTS_MODERATION}
        />
        <p className="psh-pcw__hint">
          Does not change Page 5 access (default: Everyone) — moderation is a separate layer.
        </p>
      </PcSection>

      <p className="psh-pcw__privacy">
        <IconShield size={15} />
        <span>
          No new safety system is invented here: platform-wide reporting and abuse baselines
          stay in force for every PasiHai surface.
        </span>
      </p>

      <PcStatus
        status={v.ok ? 'ready' : 'incomplete'}
        message={v.ok ? undefined : 'Review safety settings.'}
      />
    </div>
  )
}
