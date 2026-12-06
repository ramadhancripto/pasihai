// ══════════════════════════════════════════════════════════════
// PASIHAI — SPACE PANELS (Sheet ileile ya app)
//
//   CreateSpacePanel — uundaji wa SEHEMU 9 (§40 + Muundo mpya):
//     1 Aina · 2 Jina · 3 Maelezo · 4 Kategoria · 5 Eneo ·
//     6 Ufikivu · 7 Wanachama · 8 Chaguzi (Uchapishaji A/B/C ·
//     Media ya umma) · 9 Muonekano → Unda
//
//   QUICK SETUP (msingi): jumlisha sehemu za lazima (aina · jina ·
//   ufikivu) kwenye UKURASA MMOJA; sehemu 7–8 ni za KINA (optional).
//   Chaguzi za hatua 8 hutumika baada ya kuunda (Mipangilio ya
//   Jumuiya) — hapa hubandikwa kwenye create kama zimebadilishwa.
//
//   Kitu kimoja kinachoundwa kutoka Home AU Spaces — panel hii ni
//   ILEILE (hakuna mchakato wa pili wa uundaji).
// ══════════════════════════════════════════════════════════════

import { useState } from 'react'

import useAsyncData from '../../hooks/useAsyncData.js'
import { spacesService } from '../../services/spacesService.js'
import { Button } from '../ui.jsx'
import { IconCheck, IconGlobe, IconInfo, IconMegaphone } from '../icons.jsx'

const TYPE_ICON = { community: IconGlobe, channel: IconMegaphone }

export function CreateSpacePanel({ type, onToast, onClose, onCreated }) {
  const [mode, setMode] = useState('quick') // 'quick' | 'full'
  const [step, setStep] = useState(1)
  const [draft, setDraft] = useState({
    type: type || 'community',
    name: '',
    purpose: '',
    category: '',
    place: '',
    visibility: 'public',
    cover: 'green',
    publishMode: 'all',
    globalMedia: false,
  })
  const [busy, setBusy] = useState(false)
  const model = useAsyncData(() => spacesService.getCreateModel(), [])

  const set = (patch) => setDraft((d) => ({ ...d, ...patch }))
  const nameOk = draft.name.trim().length >= 3

  const create = async () => {
    if (!nameOk || busy) return
    setBusy(true)
    try {
      const space = await spacesService.createSpace(draft)
      /* Chaguzi za hatua 8 (Jumuiya pekee) — baada ya kuunda */
      if (space?.id && draft.type !== 'channel') {
        if (draft.publishMode !== 'all') await spacesService.setPublishing(space.id, draft.publishMode)
        if (draft.globalMedia) await spacesService.setGlobalMedia(space.id, true)
      }
      onToast?.(space.note)
      onCreated?.(space)
      onClose?.()
    } finally {
      setBusy(false)
    }
  }

  if (!model) return null

  const steps = model.steps // sehemu 9
  const current = steps[step - 1]
  const section = (id) => steps.findIndex((s) => s.id === id) + 1

  const TYPE_CARDS = (
    <ul className="psh-csp__types">
      {model.types.map((t) => {
        const Icon = TYPE_ICON[t.id] || IconGlobe
        const on = draft.type === t.id
        return (
          <li key={t.id}>
            <button
              type="button"
              className={`psh-csp__type ${on ? 'is-active' : ''}`}
              aria-pressed={on}
              onClick={() => set({ type: t.id })}
            >
              <span className="psh-csp__typeIc">
                <Icon size={20} />
              </span>
              <span className="psh-csp__typeText">
                <span className="psh-csp__typeName">{t.label}</span>
                <span className="psh-csp__typeHint">{t.hint}</span>
              </span>
              {on ? <IconCheck size={16} strokeWidth={2.2} /> : null}
            </button>
          </li>
        )
      })}
    </ul>
  )

  const NAME_FIELD = (
    <label className="psh-csp__field">
      <span className="psh-csp__label">Jina</span>
      <input
        className="psh-csp__input"
        value={draft.name}
        onChange={(e) => set({ name: e.target.value })}
        placeholder={draft.type === 'channel' ? 'k.m. Sauti Yetu' : 'k.m. Kariakoo Wajasiriamali'}
        autoComplete="off"
      />
    </label>
  )

  const VIS_FIELD = (
    <fieldset className="psh-csp__field">
      <legend className="psh-csp__label">Ufikivu</legend>
      <ul className="psh-csp__vis">
        {model.visibility.map((v) => {
          const on = draft.visibility === v.id
          return (
            <li key={v.id}>
              <button
                type="button"
                className={`psh-csp__visRow ${on ? 'is-active' : ''}`}
                aria-pressed={on}
                onClick={() => set({ visibility: v.id })}
              >
                <span className="psh-csp__radio" aria-hidden="true" />
                <span className="psh-csp__visText">
                  <span className="psh-csp__visName">{v.label}</span>
                  <span className="psh-csp__visHint">{v.hint}</span>
                </span>
              </button>
            </li>
          )
        })}
      </ul>
      <span className="psh-csp__hint">
        Public ≠ content public: kila chapisho huamua ugavi wake (Space · Home · Gundua · Profile ·
        Search).
      </span>
    </fieldset>
  )

  const COVER_SECTION = (
    <>
      <div className="psh-csp__field">
        <span className="psh-csp__label">Rangi ya msingi</span>
        <div className="psh-csp__chips">
          {model.covers.map((c) => (
            <button
              key={c.id}
              type="button"
              className={`psh-csp__chip psh-csp__chip--${c.id} ${draft.cover === c.id ? 'is-active' : ''}`}
              aria-pressed={draft.cover === c.id}
              onClick={() => set({ cover: c.id })}
            >
              {c.label}
            </button>
          ))}
        </div>
        <span className="psh-csp__hint">
          Rangi hizi ni za PASIHAI pekee. Hakuna fonts za nje, themes au wallpaper.
        </span>
      </div>

      <div className="psh-csp__preview" aria-label="Mapitio ya kadi">
        <span className="psh-csp__previewBand" data-tone={draft.cover} aria-hidden="true" />
        <div className="psh-csp__previewBody">
          <h4 className="psh-csp__previewName">{draft.name || 'Jina la nafasi yako'}</h4>
          <p className="psh-csp__previewText">
            {draft.purpose || 'Kusudi la nafasi yako litaonekana hapa.'}
          </p>
          <p className="psh-csp__previewMeta">
            {draft.category || 'Jumla'} · {model.visibility.find((v) => v.id === draft.visibility)?.label}
          </p>
        </div>
      </div>

      <p className="psh-csp__note">
        <IconInfo size={15} />
        {model.note}
      </p>
    </>
  )

  /* ── QUICK SETUP: lazima kwenye ukurasa mmoja ───────────── */
  const quickPane = (
    <div className="psh-csp__pane" data-pane="quick">
      {!type ? (
        <>
          <p className="psh-csp__label">Aina ya nafasi</p>
          {TYPE_CARDS}
        </>
      ) : null}
      {NAME_FIELD}
      {VIS_FIELD}
      <p className="psh-csp__note">
        <IconInfo size={15} />
        Quick Setup: jina + ufikivu pekee. Sehemu 7–8 (Wanachama · Chaguzi za uchapishaji na media
        ya umma) — chagua “Hatua 9” ukitaka kuzisimamia sasa; unaweza pia kuzibadilisha baadaye
        kwenye Mipangilio ya Jumuiya.
      </p>
    </div>
  )

  /* ── KINA: sehemu 1–9 ───────────────────────────────────── */
  const fullPane = (
    <div className="psh-csp__pane" data-section={current?.id} data-step={step}>
      {step === 1 ? (
        <>
          {TYPE_CARDS}
          <p className="psh-csp__note">
            <IconInfo size={15} />
            Hakuna “Private Space” kama aina ya kitu: ufikivu ni HALI (Wazi · Iliyoorodheshwa ·
            Fichwa) — unauchagua hatua inayofuata.
          </p>
        </>
      ) : null}

      {step === section('name') ? NAME_FIELD : null}

      {step === section('about') ? (
        <label className="psh-csp__field">
          <span className="psh-csp__label">Kusudi</span>
          <textarea
            className="psh-csp__input psh-csp__input--area"
            rows={3}
            value={draft.purpose}
            onChange={(e) => set({ purpose: e.target.value })}
            placeholder="Nafasi hii ni ya nini? Nani anakaribishwa?"
          />
        </label>
      ) : null}

      {step === section('category') ? (
        <div className="psh-csp__field">
          <span className="psh-csp__label">Kategoria</span>
          <div className="psh-csp__chips">
            {model.categories.map((c) => (
              <button
                key={c}
                type="button"
                className={`psh-csp__chip ${draft.category === c ? 'is-active' : ''}`}
                aria-pressed={draft.category === c}
                onClick={() => set({ category: c })}
              >
                {c}
              </button>
            ))}
          </div>
        </div>
      ) : null}

      {step === section('place') ? (
        <label className="psh-csp__field">
          <span className="psh-csp__label">Eneo (si lazima)</span>
          <input
            className="psh-csp__input"
            value={draft.place}
            onChange={(e) => set({ place: e.target.value })}
            placeholder="k.m. Dar es Salaam"
            autoComplete="off"
          />
          <span className="psh-csp__hint">
            Eneo linatumika kwa umuhimu (relevance) pekee — haliingii kwenye ruhusa wala ufikivu.
          </span>
        </label>
      ) : null}

      {step === section('access') ? VIS_FIELD : null}

      {step === section('people') ? (
        <div className="psh-csp__field">
          <span className="psh-csp__label">Wanachama</span>
          <p className="psh-csp__note">
            <IconInfo size={15} />
            Ongeza watu BAADA ya kuunda: ukurasa wa nafasi → Watu (maombi/karibisha). Hakuna
            namba za kubuni hapa — orodha halisi inaonekana ukurasa ukifunguka.
          </p>
        </div>
      ) : null}

      {step === section('options') ? (
        <>
          <fieldset className="psh-csp__field">
            <legend className="psh-csp__label">Uchapishaji wa wanachama</legend>
            <ul className="psh-csp__vis">
              {[
                { id: 'all', label: 'A · Wote', hint: 'Kila mwanachama anachapisha moja kwa moja.' },
                {
                  id: 'approval',
                  label: 'B · Kukaguliwa',
                  hint: 'Wanachama wanawasilisha; wenyeji wanakagua kabla ya kuonekana.',
                },
                { id: 'admins', label: 'C · Wenyeji pekee', hint: 'Wanachama hawachapishi.' },
              ].map((o) => {
                const on = draft.publishMode === o.id
                return (
                  <li key={o.id}>
                    <button
                      type="button"
                      className={`psh-csp__visRow ${on ? 'is-active' : ''}`}
                      aria-pressed={on}
                      aria-label={`Uchapishaji: ${o.label}`}
                      onClick={() => set({ publishMode: o.id })}
                    >
                      <span className="psh-csp__radio" aria-hidden="true" />
                      <span className="psh-csp__visText">
                        <span className="psh-csp__visName">{o.label}</span>
                        <span className="psh-csp__visHint">{o.hint}</span>
                      </span>
                    </button>
                  </li>
                )
              })}
            </ul>
            <span className="psh-csp__hint">
              {draft.type === 'channel'
                ? 'Chaguo hizi ni za Jumuiya; channel hutumia Mipangilio ya Channel.'
                : 'Hutumika mara moja; unaweza kubadilisha kwenye Mipangilio ya Jumuiya.'}
            </span>
          </fieldset>

          <div className="psh-csp__field">
            <span className="psh-csp__label">Media ya umma (hiari)</span>
            <div className="psh-csp__chips">
              <button
                type="button"
                className={`psh-csp__chip ${draft.globalMedia === false ? 'is-active' : ''}`}
                aria-pressed={draft.globalMedia === false}
                onClick={() => set({ globalMedia: false })}
              >
                Hapana (msingi)
              </button>
              <button
                type="button"
                className={`psh-csp__chip ${draft.globalMedia === true ? 'is-active' : ''}`}
                aria-pressed={draft.globalMedia === true}
                onClick={() => set({ globalMedia: true })}
              >
                Ndiyo — idhini ya mmiliki
              </button>
            </div>
            <span className="psh-csp__hint">
              Hakuna kusambaza otomatiki; media ya jumuiya ya binafsi haiwezi kuwa umma bila idhini
              (omba kusambaza kwenye Mipangilio).
            </span>
          </div>
        </>
      ) : null}

      {step === section('look') ? COVER_SECTION : null}
    </div>
  )

  const advanced = mode === 'full'
  const total = advanced ? steps.length : 1

  const goNext = () => {
    if (!advanced) return
    setStep((s) => Math.min(s + 1, steps.length))
  }
  const goBack = () => {
    if (!advanced || step === 1) {
      onClose?.()
      return
    }
    setStep((s) => s - 1)
  }

  return (
    <div className="psh-csp" data-mode={mode} data-step={advanced ? step : 0}>
      {/* Mzunguko: Quick Setup (msingi) · Hatua 9 (kina) */}
      <div className="psh-wsp__chips" role="group" aria-label="Mundo wa kuunda">
        <button
          type="button"
          className={`psh-spth__tab ${!advanced ? 'is-active' : ''}`}
          aria-pressed={!advanced}
          onClick={() => {
            setMode('quick')
            setStep(1)
          }}
        >
          Quick Setup
        </button>
        <button
          type="button"
          className={`psh-spth__tab ${advanced ? 'is-active' : ''}`}
          aria-pressed={advanced}
          onClick={() => {
            setMode('full')
            setStep(type ? section('name') : 1)
          }}
        >
          Hatua 9 (kina)
        </button>
      </div>

      {advanced ? (
        <ol className="psh-csp__steps" aria-label={`Sehemu za uundaji — ${steps.length}`}>
          {steps.map((s, i) => {
            const n = i + 1
            const state = n === step ? 'is-active' : n < step ? 'is-done' : ''
            return (
              <li key={s.id} className={`psh-csp__step ${state}`}>
                <span className="psh-csp__stepNo">
                  {n < step ? <IconCheck size={13} strokeWidth={2.2} /> : n}
                </span>
                <span className="psh-csp__stepText">
                  <span className="psh-csp__stepLabel">{s.label}</span>
                  <span className="psh-csp__stepHint">{s.hint}</span>
                </span>
              </li>
            )
          })}
        </ol>
      ) : null}

      {advanced ? fullPane : quickPane}

      <div className="psh-csp__foot">
        <Button variant="ghost" size="sm" onClick={goBack}>
          {!advanced || step === 1 ? 'Ghairi' : 'Nyuma'}
        </Button>
        {advanced && step < total ? (
          <Button size="sm" onClick={goNext} disabled={step === section('name') && !nameOk}>
            Endelea
          </Button>
        ) : (
          <Button size="sm" onClick={create} disabled={!nameOk || busy} loading={busy}>
            Unda {model.types.find((t) => t.id === draft.type)?.label?.toLowerCase() || 'nafasi'}
          </Button>
        )}
      </div>
    </div>
  )
}
