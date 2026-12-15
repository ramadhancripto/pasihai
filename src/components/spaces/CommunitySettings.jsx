// ══════════════════════════════════════════════════════════════
// PASIHAI — JUMUIYA: Mipangilio ya Mmiliki (Owner)
//
// Kadi kuu mbili (hakuna mfumo mpya wa usalama — maamuzi hapa
// yanaingia kwenye service/yenye haki kama zingine):
//   1. UCHAPISHAJI WA WANACHAMA — Hati A (Wote) · B (Kukaguliwa)
//      · C (Wenyeji pekee) → contentRepository.publishing[spaceId]
//      → Composer inapima kabla ya kutuma; kaguzi iko WorkspacePosts.
//   2. MEDIA YA UMA (Global Media) — idhini ya mmiliki pekee;
//      hakuna kusambaza otomatiki; nafasi za binafsi hazizwi umma.
//      Ombi la kusambaza (request-to-distribute) kwa nafasi si umma.
// ══════════════════════════════════════════════════════════════

import { useEffect, useState } from 'react'

import { spacesService } from '../../services/spacesService.js'
import { IconInfo } from '../icons.jsx'

export default function CommunitySettings({ spaceId, onToast, onChanged }) {
  const [pub, setPub] = useState(null)
  const [media, setMedia] = useState(null)
  const [posts, setPosts] = useState(null)
  const [busy, setBusy] = useState(null)
  const [version, setVersion] = useState(0)

  useEffect(() => {
    if (!spaceId) return undefined
    let alive = true
    Promise.all([
      spacesService.getPublishing(spaceId),
      spacesService.getGlobalMedia(spaceId),
      spacesService.getCommunityPosts(spaceId),
    ])
      .then(([p, m, ps]) => {
        if (alive) {
          setPub(p)
          setMedia(m)
          setPosts(ps)
        }
      })
      .catch(() => {})
    return () => {
      alive = false
    }
  }, [spaceId, version])

  const reload = () => setVersion((v) => v + 1)

  const pickMode = async (mode) => {
    if (busy || !pub?.canEdit) return
    setBusy(`mode-${mode}`)
    try {
      const res = await spacesService.setPublishing(spaceId, mode)
      if (res?.changed) {
        setPub((p) => ({ ...p, mode }))
        const opt = pub.options.find((o) => o.id === mode)
        onToast?.(`Uchapishaji: ${opt?.label || mode} — umehifadhiwa`)
        onChanged?.()
      } else {
        onToast?.(res?.reason === 'owner-only' ? 'Mabadiliko ni ya mmiliki (Owner) pekee' : 'Haikuweza kubadilishwa')
      }
    } catch (error) {
      onToast?.(error?.message || 'Mabadiliko hayakuhifadhiwa. Jaribu tena.')
    } finally {
      setBusy(null)
    }
  }

  const flipMedia = async () => {
    if (busy || !media?.canEdit) return
    setBusy('media')
    try {
      const res = await spacesService.setGlobalMedia(spaceId, !media.on)
      if (res?.changed) {
        setMedia((m) => ({ ...m, on: res.on }))
        onToast?.(`Media ya Umma: ${res.on ? 'WASHWA' : 'IMEZWA'} — imehifadhiwa`)
        onChanged?.()
      } else {
        onToast?.(res?.reason === 'owner-only' ? 'Idhini ni ya mmiliki (Owner) pekee' : 'Haikuweza kubadilishwa')
      }
    } catch (error) {
      onToast?.(error?.message || 'Mabadiliko hayakuhifadhiwa. Jaribu tena.')
    } finally {
      setBusy(null)
    }
  }

  const reviewPost = async (item, decision) => {
    if (busy) return
    setBusy(`rev-${item.id}`)
    try {
      const res = await spacesService.reviewSpacePost(spaceId, item.id, decision)
      if (res?.changed) {
        onToast?.(res.auditLogged === false
          ? `Chapisho: ${res.label} — hali imebadilika, lakini kumbukumbu ya ukaguzi haikuhifadhiwa.`
          : `Chapisho: ${res.label} — ${decision === 'published' ? 'limeonekana kwenye jumuiya' : 'limekataliwa'}`)
        setVersion((v) => v + 1)
      } else {
        onToast?.(res?.reason === 'denied' ? 'Huna ruhusa ya kukagua' : 'Haikuweza kubadilishwa')
      }
    } catch (error) {
      onToast?.(error?.message || 'Ukaguzi haukukamilika. Jaribu tena.')
    } finally {
      setBusy(null)
    }
  }

  const requestDist = async () => {
    if (busy) return
    setBusy('request')
    try {
      const res = await spacesService.requestMediaDistribution(spaceId)
      if (res?.requested) {
        onToast?.(res.already ? 'Ombi tayari limewasilishwa kwa wenyewe' : 'Ombi limewasilishwa kwa wenyewe — litakaguliwa')
        reload()
      } else {
        onToast?.(res?.reason === 'already-public' ? 'Nafasi hili ni la umma — halihitaji ombi' : 'Haikuweza kutumwa')
      }
    } catch (error) {
      onToast?.(error?.message || 'Ombi halikuwasilishwa. Jaribu tena.')
    } finally {
      setBusy(null)
    }
  }

  if (!pub || !media || !posts) {
    return (
      <div className="psh-sp__pane" aria-busy="true">
        <p>Inapakia mipangilio ya jumuiya…</p>
      </div>
    )
  }

  return (
    <div className="psh-sp__pane psh-wsset" aria-label="Mipangilio ya jumuiya">
      <div className="psh-wsp__head">
        <h2 className="psh-wsp__h">Mipangilio ya Jumuiya</h2>
      </div>

      {/* ── 1. Uchapishaji wa wanachama (Hati A/B/C) ─────────── */}
      <section className="psh-wsset__card" aria-label="Uchapishaji wa wanachama">
        <h3 className="psh-wsset__h">Uchapishaji wa Wanachama</h3>
        <p className="psh-wsset__note">
          <IconInfo size={14} aria-hidden="true" /> Mmiliki anaunda sheria ya nani anaweza kuchapisha.
          Wote hutumia kisanduku kilekile — tofauti ni hatua ya kaguzi pekee.
        </p>
        <ul className="psh-wsset__list">
          {pub.options.map((o) => (
            <li key={o.id} className="psh-wsset__row">
              <span className="psh-wsset__id">
                <b>{o.label}</b>
                <span>{o.desc}</span>
              </span>
              <button
                type="button"
                role="radio"
                aria-checked={pub.mode === o.id}
                aria-label={`Uchapishaji: ${o.label}`}
                className={`psh-wsset__sw ${pub.mode === o.id ? 'is-on' : ''}`}
                disabled={!pub.canEdit || busy === `mode-${o.id}`}
                onClick={() => pickMode(o.id)}
              >
                <span className="psh-wsset__knob" aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
        <p className="psh-wsset__foot">
          {pub.canEdit
            ? 'Chaguo lako linaonekana kwa wanachama wote kwenye kisanduku cha kupost (onyo la kaguzi).'
            : 'Kuona tu — mabadiliko ni ya mmiliki (Owner) pekee.'}
        </p>
      </section>

      {/* ── 1b. KAGUZI: machapisho yanayosubiri ─────────────── */}
      <section className="psh-wsset__card" aria-label="Kaguzi ya machapisho">
        <h3 className="psh-wsset__h">Kaguzi ya Machapisho</h3>
        <p className="psh-wsset__note">
          <IconInfo size={14} aria-hidden="true" /> Hati B (Kukaguliwa): wanachama wanawasilisha —
          hapa unaona yaliyosubiri na kuyakubali/kuyakataa. Hali: {posts.pendingCount} zinasubiri.
        </p>
        {posts.items.filter((i) => i.status === 'pending').length === 0 ? (
          <p className="psh-wsset__foot">Hakuna chapisho kinachosubiri kaguzi — —</p>
        ) : (
          <ul className="psh-wsset__list">
            {posts.items
              .filter((i) => i.status === 'pending')
              .map((i) => (
                <li key={i.id} className="psh-wsset__row">
                  <span className="psh-wsset__id">
                    <b>{i.author}</b>
                    <span>{i.text.slice(0, 90)}{i.text.length > 90 ? '…' : ''}</span>
                  </span>
                  <span className="psh-wsp__acts">
                    <button
                      type="button"
                      className="psh-btn psh-btn--sm psh-btn--primary"
                      disabled={!posts.canReview || busy === `rev-${i.id}`}
                      onClick={() => reviewPost(i, 'published')}
                    >
                      Kubali
                    </button>
                    <button
                      type="button"
                      className="psh-btn psh-btn--sm psh-btn--ghost"
                      disabled={!posts.canReview || busy === `rev-${i.id}`}
                      onClick={() => reviewPost(i, 'rejected')}
                    >
                      Kataa
                    </button>
                  </span>
                </li>
              ))}
          </ul>
        )}
      </section>

      {/* ── 2. Media ya Umma (Global Media) ──────────────────── */}
      <section className="psh-wsset__card" aria-label="Media ya umma">
        <h3 className="psh-wsset__h">Media ya Umma (Global Media)</h3>
        <p className="psh-wsset__note">
          <IconInfo size={14} aria-hidden="true" /> Idhini ya mmiliki: picha/video za jumuiya
          zinaweza kuonekana kwenye ugunduzi wa umma. Hakuna kusambaza otomatiki — media ya
          jumuiya ya binafsi haiwezi kuwa umma bila idhini.
        </p>
        <ul className="psh-wsset__list">
          <li className="psh-wsset__row">
            <span className="psh-wsset__id">
              <b>Ruhusu media kuonekana ugunduzini</b>
              <span>
                {media.visibility === 'public'
                  ? 'Nafasi hili ni la umma — media tayari inaweza kuonekana kwenye ugunduzi.'
                  : 'Kwa nafasi si umma: haijumuishwi moja kwa moja — huhitaji ombi la kusambaza.'}
              </span>
            </span>
            <button
              type="button"
              role="switch"
              aria-checked={media.on}
              aria-label={`Media ya umma: ${media.on ? 'washwa' : 'imezwa'}`}
              className={`psh-wsset__sw ${media.on ? 'is-on' : ''}`}
              disabled={!media.canEdit || busy === 'media'}
              onClick={flipMedia}
            >
              <span className="psh-wsset__knob" aria-hidden="true" />
            </button>
          </li>
          {media.visibility !== 'public' ? (
            <li className="psh-wsset__row">
              <span className="psh-wsset__id">
                <b>Ombi la kusambaza media</b>
                <span>
                  {media.request?.state === 'pending'
                    ? 'Ombi limewasilishwa kwa wenyewe — linasubiri kaguzi.'
                    : 'Wasilisha ombi kwa wenyeji wa jumuiya kabla media ionekane ugunduzini.'}
                </span>
              </span>
              <button
                type="button"
                className="psh-btn psh-btn--sm psh-btn--ghost"
                disabled={media.request?.state === 'pending' || busy === 'request'}
                onClick={requestDist}
              >
                {media.request?.state === 'pending' ? 'Limewasilishwa' : 'Tuma ombi'}
              </button>
            </li>
          ) : null}
        </ul>
        <p className="psh-wsset__foot">
          Hali halisi: {media.on ? 'washwa' : 'imezwa'} · ufikivu wa nafasi: {media.visibility} ·
          ombi: {media.request?.state || '—'}
        </p>
      </section>

      {/* ── 3. Usalama — hadhi ya kusoma tu ──────────────────── */}
      <section className="psh-wsset__card" aria-label="Usalama na uhifadhi">
        <h3 className="psh-wsset__h">Usalama na Uhifadhi</h3>
        <p className="psh-wsset__note">
          <IconInfo size={14} aria-hidden="true" /> Uhifivu wa nafasi (wazi · binafsi) unadhibitiwa
          na DB/RLS — si kiolesura pekee. Maamuzi ya kiolesura hurudiwa kwenye service na
          repository; hakuna kuamini UI pekee.
        </p>
        <p className="psh-wsset__foot">
          Hadhi: ukurasa huu ni wa mmiliki/wenyeji pekee (role hupimwa kwenye getSpace).
        </p>
      </section>
    </div>
  )
}
