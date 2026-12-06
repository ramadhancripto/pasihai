// ══════════════════════════════════════════════════════════════
// PASIHAI — WORKSPACE OVERVIEW (default landing · Owner na Admin)
// Data yote kutoka `spacesService.getWorkspace` (aggregation halisi):
//   summary · stats (zilizoruhusiwa pekee) · quick actions (kwa ruhusa)
//   activity (imepigwa ruhusa) · tasks (zilizo na data pekee) · recent
// Hakuna namba za kubuni: zisizopatikana = hali tupu ("—").
// ══════════════════════════════════════════════════════════════

import { IconInfo, IconLock, IconMegaphone, IconPersonAdd, IconPlus, IconShield, IconFile, IconGauge, IconSettings, IconStar } from '../icons.jsx'

const ACTION_ICON = {
  createPost: IconPlus,
  announce: IconMegaphone,
  members: IconPersonAdd,
  requests: IconPersonAdd,
  resources: IconFile,
  moderation: IconShield,
  analytics: IconGauge,
  settings: IconSettings,
}

export default function WorkspaceOverview({ ws, q = '', onNavigate, onBack, onShare, onCompose }) {
  const query = q.trim().toLowerCase()
  const hit = (t) => !query || String(t || '').toLowerCase().includes(query)
  const s = ws.summary

  const activity = ws.activity.filter((a) => hit(a.desc) || hit(a.actor))
  const recent = ws.recent.filter((r) => hit(r.title) || hit(r.author) || hit(r.typeLabel))
  const latest = ws.activity[0]

  return (
    <div className="psh-wso">
      {/* ── A. Channel Summary ──────────────────────────────── */}
      <section className="psh-wso__card psh-wso__summary" aria-label="Muhtasari wa channel">
        <div className="psh-wso__sumTop">
          <span className="psh-wso__sumAva" data-tone={s.tone} aria-hidden="true">
            {s.img ? <img src={s.img} alt="" /> : null}
          </span>
          <div className="psh-wso__sumId">
            <h2 className="psh-wso__sumName">{s.name}</h2>
            <p className="psh-wso__sumHandle">
              {s.handle}
              {s.isPrivate ? <span className="psh-wso__lock"><IconLock size={11} /> Kibinafsi</span> : null}
            </p>
          </div>
          <span className="psh-wso__sumRole" data-role={ws.access.role}>{ws.access.role}</span>
        </div>
        <dl className="psh-wso__sumFacts">
          <div><dt>Wanachama</dt><dd>{s.members ?? '—'}</dd></div>
          <div><dt>Machapisho</dt><dd>{s.posts ?? '—'}</dd></div>
          <div><dt>Hali</dt><dd>{s.status || '—'}</dd></div>
          <div><dt>Ruhusa yangu</dt><dd>{ws.access.role}</dd></div>
        </dl>
        <p className="psh-wso__sumLatest">
          <IconStar size={13} aria-hidden="true" />
          {latest
            ? `Shughuli ya hivi karibuni: ${latest.actor} — ${latest.desc.slice(0, 70)}${latest.at ? ` (${latest.at})` : ''}`
            : 'Hakuna shughuli ya hivi karibuni kwenye channel hii bado.'}
        </p>
      </section>

      {/* ── B. Key Statistics (kwa ruhusa pekee) ─────────────── */}
      {ws.statsCards.length ? (
        <section aria-label="Takwimu muhimu">
          <h2 className="psh-wso__h">Takwimu Muhimu</h2>
          <div className="psh-wso__stats">
            {ws.statsCards.map((c) => (
              <article key={c.key} className="psh-wso__stat">
                <span className="psh-wso__statLabel">{c.label}</span>
                <strong className={`psh-wso__statVal ${c.value == null ? 'is-na' : ''}`}>
                  {c.value != null ? c.value : '—'}
                </strong>
                <span className="psh-wso__statNote">{c.note || (c.value != null ? 'Kutoka rekodi halisi' : 'Hakuna data katika kikao hiki')}</span>
              </article>
            ))}
          </div>
        </section>
      ) : null}

      {/* ── C. Quick Actions (kwa ruhusa pekee) ──────────────── */}
      {ws.quickActions.length ? (
        <section aria-label="Vitendo vya haraka">
          <h2 className="psh-wso__h">Vitendo vya Haraka</h2>
          <div className="psh-wso__actions">
            {ws.quickActions.map((a) => {
              const Icon = ACTION_ICON[a.id] || IconPlus
              return (
                <button
                  key={a.id}
                  type="button"
                  className="psh-wso__action"
                  onClick={() => {
                    /* C1: vitendo halisi — si viungo tu */
                    if (a.kind === 'channel') { onBack?.(); return }
                    if (a.kind === 'share') { onShare?.(); return }
                    if (a.kind === 'compose') { onCompose?.('text', a.intent); return }
                    if (a.id === 'createPost' && onCompose) { onCompose('text'); return }
                    if (a.section) onNavigate(a.section)
                  }}
                >
                  <span className="psh-wso__actionIc" aria-hidden="true"><Icon size={17} /></span>
                  {a.label}
                </button>
              )
            })}
          </div>
        </section>
      ) : null}

      {/* ── D. Recent Activity (imepigwa ruhusa + utafutaji) ─── */}
      <section aria-label="Shughuli za hivi karibuni">
        <h2 className="psh-wso__h">Shughuli za Hivi Karibuni</h2>
        {activity.length ? (
          <ul className="psh-wso__feed">
            {activity.map((a) => (
              <li key={a.id}>
                <span className="psh-wso__feedDot" data-kind={a.kind} aria-hidden="true" />
                <div>
                  <p className="psh-wso__feedDesc">{a.desc}</p>
                  <p className="psh-wso__feedMeta">
                    <b>{a.actor}</b>{a.role ? ` · ${a.role}` : ''}{a.at ? ` · ${a.at}` : ''}
                  </p>
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <p className="psh-wso__empty"><IconInfo size={15} /> {query ? 'Hakuna shughuli inayolingana na utafutaji wako.' : 'Hakuna shughuli iliyorekodiwa bado.'}</p>
        )}
      </section>

      {/* ── E. Pending Tasks (section hufichwa bila kazi halisi) */}
      {ws.tasks?.length ? (
        <section aria-label="Kazi zinazosubiri">
          <h2 className="psh-wso__h">Kazi Zinazosubiri</h2>
          <ul className="psh-wso__tasks">
            {ws.tasks.map((t) => (
              <li key={t.id}>
                <b>{t.label}</b>
                <span>{t.note}</span>
                <button type="button" className="psh-btn psh-btn--sm psh-btn--primary" onClick={() => onNavigate(t.section)}>
                  Fungua
                </button>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {/* ── F. Recent Channel Content ────────────────────────── */}
      <section aria-label="Maudhui ya hivi karibuni">
        <h2 className="psh-wso__h">Maudhui ya Hivi Karibuni</h2>
        {recent.length ? (
          <div className="psh-wso__recent">
            {recent.map((r) => (
              <article key={r.id} className="psh-wso__post">
                <p className="psh-wso__postTop">
                  <span className="psh-wso__postType">{r.typeLabel}</span>
                  <span className="psh-wso__postAt">{r.at}</span>
                </p>
                <p className="psh-wso__postTitle">{r.title}</p>
                <p className="psh-wso__postMeta">
                  <b>{r.author}</b>{r.authorRole ? ` · ${r.authorRole}` : ''}
                  {r.reactions != null ? ` · ${r.reactions} hisia` : ''}
                  {r.comments != null ? ` · ${r.comments} maoni` : ''}
                </p>
              </article>
            ))}
          </div>
        ) : (
          <div className="psh-wso__emptyBox">
            <IconInfo size={18} />
            <p>{query ? 'Hakuna machapisho yanayolingana na utafutaji wako.' : 'Channel hii bado hajaposta chochote.'}</p>
            {ws.access.canPublish ? (
              <button
                type="button"
                className="psh-btn psh-btn--primary psh-btn--sm"
                onClick={() => (onCompose ? onCompose('text') : onNavigate('posts'))}
              >
                Tengeneza Chapisho
              </button>
            ) : null}
          </div>
        )}
      </section>
    </div>
  )
}
