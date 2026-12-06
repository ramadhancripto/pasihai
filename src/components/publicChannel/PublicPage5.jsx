// ══════════════════════════════════════════════════════════════
// PASIHAI PUBLIC CHANNEL — PAGE 5 · ENGAGEMENT
//
//   · Reactions / Comments / Sharing:3-state (Everyone default ·
//     Followers Only · Disabled) — "followers" inahitaji
//     ufuatiliaji halisi kwenye seva (server-verified)
//   · Replies ON default + Threaded (default) / Flat — comments
//     OFF → replies INACTIVE (effective) lakini thamani
//     iliyohifadhiwi HAIFUTWI
//   · Bookmarks ON default (private — si maonyesho ya umma)
//   · View counts: Public (default) / Owner&Admin / Hidden
//   · Hakuna chat/messaging interface — comments = kwenye post
//   · Disabled interaction → history preserved, haifutwi
// ══════════════════════════════════════════════════════════════

import { IconInfo, IconShield } from '../icons.jsx'
import { PcOptions, PcSection, PcStatus, PcToggle } from '../privateChannel/PcUi.jsx'
import {
  PUB_COMMENT_DISPLAY,
  PUB_INTERACTION,
  PUB_VIEW_COUNTS,
  effectiveReplies,
  validatePage5,
} from './publicOptions.js'

export default function PublicPage5({ draft, setDraft }) {
  const set = (patch) => setDraft(patch)
  const v = validatePage5(draft)
  const commentsOff = draft.comments === 'disabled'
  const repliesEffective = effectiveReplies(draft)

  const interactionRow = (key, label, hint) => (
    <div className="psh-pcw__field" style={{ marginTop: '10px' }}>
      <span className="psh-pcw__label">{label}</span>
      <PcOptions
        name={key}
        value={draft[key]}
        onChange={(val) => set({ [key]: val })}
        options={PUB_INTERACTION}
      />
      <span className="psh-pcw__hint">{hint}</span>
    </div>
  )

  return (
    <div className="psh-pcw__page">
      <div className="psh-pcw__intro">
        <h2 className="psh-pcw__title">Engagement</h2>
        <p className="psh-pcw__sub">
          One permission path decides what viewers may do. Disabling an interaction hides new
          actions and preserves everything already shared.
        </p>
        <span className="psh-pcw__recRow">
          <span className={`psh-pcw__rec ${v.ok ? '' : 'is-warn'}`}>
            {v.ok ? 'Defaults · following never required' : 'Needs attention'}
          </span>
        </span>
      </div>

      <PcSection
        title="Reactions"
        hint="Who may react to publications in this channel."
      >
        <PcOptions
          name="reactions"
          value={draft.reactions}
          onChange={(reactions) => set({ reactions })}
          options={PUB_INTERACTION}
        />
        {draft.reactions === 'disabled' ? (
          <p className="psh-pcw__hint"><IconInfo size={12} /> Existing reactions stay visible — only new ones are blocked.</p>
        ) : null}
      </PcSection>

      <PcSection
        title="Comments"
        hint="Comments live on publications — this is not a chat or messaging interface."
      >
        <PcOptions
          name="comments"
          value={draft.comments}
          onChange={(comments) => set({ comments })}
          options={PUB_INTERACTION}
        />
        {commentsOff ? (
          <p className="psh-pcw__hint">
            <IconInfo size={12} /> Existing comments are preserved and remain visible; new
            comments are blocked backend-side.
          </p>
        ) : null}
      </PcSection>

      <PcSection
        title="Replies"
        hint="Threaded replies under each comment."
      >
        <PcToggle
          id="pub-replies"
          checked={repliesEffective}
          disabled={commentsOff}
          onChange={(repliesEnabled) => set({ repliesEnabled })}
          label="Enable replies"
          hint={
            commentsOff
              ? 'Unavailable while comments are disabled — your reply choice is kept and applies if comments are re-enabled.'
              : 'Replies to comments stay enabled.'
          }
        />
        <div style={{ marginTop: '10px' }}>
          <span className="psh-pcw__label">Display</span>
          <PcOptions
            name="commentDisplay"
            value={draft.commentDisplay}
            onChange={(commentDisplay) => set({ commentDisplay })}
            options={PUB_COMMENT_DISPLAY}
            disabled={!repliesEffective}
          />
        </div>
        {!repliesEffective && draft.repliesEnabled ? (
          <p className="psh-pcw__hint">
            Inactive while comments are disabled (dependency) — stored value preserved, not
            overwritten.
          </p>
        ) : null}
      </PcSection>

      <PcSection
        title="Sharing"
        hint="Sharing to PasiHai surfaces — public channels may be shared by design."
      >
        <PcOptions
          name="sharing"
          value={draft.sharing}
          onChange={(sharing) => set({ sharing })}
          options={PUB_INTERACTION}
        />
        {draft.sharing === 'disabled' ? (
          <p className="psh-pcw__hint"><IconInfo size={12} /> Existing shares remain; new shares are blocked.</p>
        ) : null}
      </PcSection>

      <PcSection title="Bookmarks" hint="Private per-user saving.">
        <PcToggle
          id="pub-bookmarks"
          checked={draft.bookmarksEnabled !== false}
          onChange={(bookmarksEnabled) => set({ bookmarksEnabled })}
          label="Allow bookmarks"
          hint="Bookmarks are private to each user — never shown publicly."
        />
      </PcSection>

      <PcSection title="View counts" hint="Who sees how many views a publication has.">
        <PcOptions
          name="viewCounts"
          value={draft.viewCounts}
          onChange={(viewCounts) => set({ viewCounts })}
          options={PUB_VIEW_COUNTS}
        />
      </PcSection>

      <p className="psh-pcw__privacy">
        <IconShield size={15} />
        <span>
          One evaluation path: every interaction is checked against these settings on the
          server — UI hiding is never the only control. No chat or direct-messaging surface is
          created for this channel.
        </span>
      </p>

      <PcStatus
        status={v.ok ? 'ready' : 'incomplete'}
        message={v.ok ? undefined : 'Review engagement settings.'}
      />
    </div>
  )
}
