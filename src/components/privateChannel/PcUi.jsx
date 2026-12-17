// ══════════════════════════════════════════════════════════════
// PASIHAI — PRIVATE CHANNEL · UI SHARED (Pages 2–7)
//
//   PcSection   — kadi ya sehemu (round · compact)
//   PcOptions   — radio options (label · hint · disabled)
//   PcToggle    — switch row (label · hint · locked)
//   PcTabs      — preview mode tabs (member/admin/…)
//   PcStatus    — Ready / Needs attention / Incomplete / Conflict
//
// Hakuna design system mpya — tokens za PASIHAI pekee.
// ══════════════════════════════════════════════════════════════

import { IconCheck, IconClose, IconInfo, IconLock } from '../icons.jsx'

export function PcSection({ title, hint, children, id }) {
  return (
    <section className="psh-pcw__section" id={id} aria-label={title}>
      <div className="psh-pcw__sectionHead">
        <h3 className="psh-pcw__sectionTitle">{title}</h3>
        {hint ? <p className="psh-pcw__sectionHint">{hint}</p> : null}
      </div>
      {children}
    </section>
  )
}

export function PcOptions({ name, value, onChange, options, disabled = false, locked = false, describedBy }) {
  return (
    <div className="psh-pcw__opts" role="radiogroup" aria-label={name} aria-describedby={describedBy}>
      {options.map((o) => {
        const on = value === o.id
        const off = disabled || locked || o.disabled
        return (
          <button
            key={o.id}
            type="button"
            role="radio"
            aria-checked={on}
            className={`psh-pcw__opt ${on ? 'is-active' : ''}`}
            disabled={off}
            onClick={() => !off && onChange?.(o.id)}
          >
            <span className="psh-pcw__radio" aria-hidden="true" />
            <span className="psh-pcw__optText">
              <span className="psh-pcw__optLabel">
                {o.label}
                {o.recommended ? <span className="psh-pcw__rec">Recommended</span> : null}
                {locked && on ? (
                  <span className="psh-pcw__locked">
                    <IconLock size={11} /> Locked
                  </span>
                ) : null}
              </span>
              {o.hint ? <span className="psh-pcw__optHint">{o.hint}</span> : null}
            </span>
          </button>
        )
      })}
    </div>
  )
}

export function PcToggle({ checked, onChange, label, hint, disabled = false, locked = false, id }) {
  return (
    <div className={`psh-pcw__toggle ${disabled ? 'is-disabled' : ''}`}>
      <div className="psh-pcw__toggleText">
        <label className="psh-pcw__toggleLabel" htmlFor={id}>
          {label}
          {locked ? (
            <span className="psh-pcw__locked">
              <IconLock size={11} /> Mandatory
            </span>
          ) : null}
        </label>
        {hint ? <p className="psh-pcw__toggleHint">{hint}</p> : null}
      </div>
      <button
        type="button"
        id={id}
        role="switch"
        aria-checked={checked}
        aria-label={label}
        disabled={disabled || locked}
        className={`psh-pcw__switch ${checked ? 'is-on' : ''}`}
        onClick={() => !disabled && !locked && onChange?.(!checked)}
      >
        <span className="psh-pcw__knob" aria-hidden="true" />
      </button>
    </div>
  )
}

export function PcTabs({ value, onChange, options, label }) {
  return (
    <div className="psh-pcw__tabs" role="tablist" aria-label={label}>
      {options.map((o) => (
        <button
          key={o.id}
          type="button"
          role="tab"
          aria-selected={value === o.id}
          className={`psh-pcw__tab ${value === o.id ? 'is-active' : ''}`}
          onClick={() => onChange(o.id)}
        >
          {o.label}
        </button>
      ))}
    </div>
  )
}

const STATUS_META = {
  ready: { label: 'Ready', cls: 'is-ready', Icon: IconCheck },
  needs_attention: { label: 'Needs attention', cls: 'is-warn', Icon: IconInfo },
  incomplete: { label: 'Incomplete', cls: 'is-bad', Icon: IconClose },
  conflict: { label: 'Configuration conflict', cls: 'is-bad', Icon: IconClose },
}

export function PcStatus({ status, message }) {
  const meta = STATUS_META[status] || STATUS_META.ready
  const { Icon } = meta
  return (
    <div className={`psh-pcw__statusCard ${meta.cls}`} role="status">
      <Icon size={14} />
      <span className="psh-pcw__statusLabel">{meta.label}</span>
      {message ? <span className="psh-pcw__statusMsg">{message}</span> : null}
    </div>
  )
}
