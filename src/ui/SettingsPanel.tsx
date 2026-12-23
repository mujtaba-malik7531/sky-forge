import { useEffect, type CSSProperties } from 'react'
import { QUALITY_ORDER, QUALITY_PRESETS } from '../world/World'
import type { GameSettings } from '../settings'
import { IconClose, IconMonitor, IconVolume, IconGauge, IconReset } from './Icons'

interface Props {
  settings: GameSettings
  onChange: (patch: Partial<GameSettings>) => void
  onClose?: () => void
  inSim?: boolean
}

export function Slider({
  label,
  value,
  min,
  max,
  step,
  display,
  onChange,
}: {
  label: string
  value: number
  min: number
  max: number
  step: number
  display: string
  onChange: (v: number) => void
}) {
  const pct = ((value - min) / (max - min)) * 100
  return (
    <label className="slider-row">
      <span className="slider-label">
        {label}
        <b>{display}</b>
      </span>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        style={{ '--fill': `${pct}%` } as CSSProperties}
        onChange={(e) => onChange(Number(e.target.value))}
      />
    </label>
  )
}

export function Toggle({ label, hint, checked, onChange }: { label: string; hint?: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <button type="button" className={`toggle-row ${checked ? 'is-on' : ''}`} onClick={() => onChange(!checked)} role="switch" aria-checked={checked}>
      <span className="toggle-text">
        <span>{label}</span>
        {hint && <small>{hint}</small>}
      </span>
      <span className="toggle-pill" aria-hidden="true">
        <i />
      </span>
    </button>
  )
}

export function SettingsPanel({ settings, onChange, onClose, inSim = false }: Props) {
  useEffect(() => {
    if (!onClose) return
    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  return (
    <div className={onClose ? 'modal-backdrop' : 'settings-inline'} onMouseDown={onClose ? (e) => e.target === e.currentTarget && onClose() : undefined}>
      <div className={onClose ? 'modal-card settings-modal' : 'settings-panel'} role="dialog" aria-label="Settings">
        {onClose && (
          <div className="modal-head">
            <div>
              <span className="eyebrow">System</span>
              <h2>Settings</h2>
            </div>
            <button type="button" className="icon-btn" onClick={onClose} aria-label="Close settings">
              <IconClose size={18} />
            </button>
          </div>
        )}

        <div className="settings-grid">
          <section className="settings-section">
            <h3 className="settings-h">
              <IconMonitor size={16} /> Graphics
            </h3>
            {!inSim && (
              <div className="segmented quality-seg" role="radiogroup" aria-label="Graphics quality">
                {QUALITY_ORDER.map((q) => (
                  <button
                    key={q}
                    type="button"
                    role="radio"
                    aria-checked={settings.quality === q}
                    className={settings.quality === q ? 'is-active' : ''}
                    onClick={() => onChange({ quality: q })}
                  >
                    <b>{QUALITY_PRESETS[q].label}</b>
                    <small>{QUALITY_PRESETS[q].description.split(' · ')[1] ?? ''}</small>
                  </button>
                ))}
              </div>
            )}
            {inSim && (
              <p className="settings-note">
                Quality is set in the flight planner. Current renderer: <b>{QUALITY_PRESETS[settings.quality].label}</b>.
              </p>
            )}
            <Toggle
              label="Adaptive resolution"
              hint="Scales render resolution to hold frame rate"
              checked={settings.adaptiveResolution}
              onChange={(v) => onChange({ adaptiveResolution: v })}
            />
            <Toggle label="Show HUD strip" hint="Speed, altitude and heading readout (H)" checked={settings.showHud} onChange={(v) => onChange({ showHud: v })} />
          </section>

          <section className="settings-section">
            <h3 className="settings-h">
              <IconGauge size={16} /> Flight controls
            </h3>
            <Slider
              label="Control sensitivity"
              value={settings.sensitivity}
              min={0.4}
              max={1.8}
              step={0.05}
              display={`${settings.sensitivity.toFixed(2)}×`}
              onChange={(v) => onChange({ sensitivity: v })}
            />
            <div className="invert-grid">
              <Toggle label="Invert pitch" hint="W nose up" checked={settings.invertPitch} onChange={(v) => onChange({ invertPitch: v })} />
              <Toggle label="Invert roll" checked={settings.invertRoll} onChange={(v) => onChange({ invertRoll: v })} />
              <Toggle label="Invert yaw" checked={settings.invertYaw} onChange={(v) => onChange({ invertYaw: v })} />
            </div>
            <div className="settings-tip">
              <IconReset size={14} />
              <span>
                Keyboard axes ramp smoothly so digital keys feel analogue. A gamepad or joystick is detected automatically.
              </span>
            </div>
          </section>

          <section className="settings-section">
            <h3 className="settings-h">
              <IconVolume size={16} /> Audio
            </h3>
            <Slider
              label="Master volume"
              value={settings.masterVolume}
              min={0}
              max={1}
              step={0.02}
              display={`${Math.round(settings.masterVolume * 100)}%`}
              onChange={(v) => onChange({ masterVolume: v })}
            />
            <Slider
              label="Engine"
              value={settings.engineVolume}
              min={0}
              max={1}
              step={0.02}
              display={`${Math.round(settings.engineVolume * 100)}%`}
              onChange={(v) => onChange({ engineVolume: v })}
            />
            <Slider
              label="Environment (wind, rain)"
              value={settings.environmentVolume}
              min={0}
              max={1}
              step={0.02}
              display={`${Math.round(settings.environmentVolume * 100)}%`}
              onChange={(v) => onChange({ environmentVolume: v })}
            />
            <Slider
              label="Cockpit ambience"
              value={settings.cockpitVolume}
              min={0}
              max={1}
              step={0.02}
              display={`${Math.round(settings.cockpitVolume * 100)}%`}
              onChange={(v) => onChange({ cockpitVolume: v })}
            />
            <Slider
              label="Effects (gear, flaps, touchdown)"
              value={settings.effectsVolume}
              min={0}
              max={1}
              step={0.02}
              display={`${Math.round(settings.effectsVolume * 100)}%`}
              onChange={(v) => onChange({ effectsVolume: v })}
            />
            <Slider
              label="Warnings & alerts"
              value={settings.warningVolume}
              min={0}
              max={1}
              step={0.02}
              display={`${Math.round(settings.warningVolume * 100)}%`}
              onChange={(v) => onChange({ warningVolume: v })}
            />
            <p className="settings-note">
              All sounds are synthesised live in your browser. Engine layers, wind and rain, cockpit ambience, mechanical effects and
              warnings each have their own mix bus.
            </p>
          </section>
        </div>
      </div>
    </div>
  )
}
