import { AIRCRAFT, type AircraftId } from '../data/aircraft'
import { AIRPORTS, AIRPORT_DATA_NOTE, FEATURED_AIRPORTS, searchAirports, type AirportId } from '../data/airports'
import { TIME_PRESETS, WEATHER, type WeatherId } from '../data/weather'
import { TASKS, type FlightMode, type FlightTask } from '../sim/tasks'
import { QUALITY_ORDER, QUALITY_PRESETS, type QualityLevel } from '../world/World'
import { formatHour, planFromTask, type FlightPlan } from './plan'
import { RunwayDiagram } from './RunwayDiagram'
import type { TaskRecord } from './Records'
import {
  IconArrowRight,
  IconPlane,
  IconJet,
  IconFighter,
  IconSun,
  IconMoon,
  IconCloud,
  IconCloudRain,
  IconStorm,
  IconFog,
  IconCap,
  IconTrophy,
  IconFlag,
  IconStar,
  IconCheck,
  IconClock,
  IconCloud as IconSky,
  IconWind,
  IconEye,
  IconThermo,
} from './Icons'
import { useState, type CSSProperties } from 'react'

interface Props {
  plan: FlightPlan
  records: Record<string, TaskRecord>
  quality: QualityLevel
  onChange: (patch: Partial<FlightPlan>) => void
  onChangeQuality: (q: QualityLevel) => void
  onLaunch: () => void
}

const PLANE_ICON: Record<AircraftId, typeof IconPlane> = { c172: IconPlane, b737: IconJet, f16: IconFighter }
const WEATHER_ICON: Record<WeatherId, typeof IconSun> = {
  clear: IconSun,
  partly: IconCloud,
  overcast: IconCloud,
  rain: IconCloudRain,
  storm: IconStorm,
  fog: IconFog,
}
const MODE_META: { id: FlightMode; label: string; icon: typeof IconCap; blurb: string }[] = [
  { id: 'free', label: 'Free flight', icon: IconPlane, blurb: 'Your aircraft, your sky. Spawn on the threshold and fly whatever you like.' },
  { id: 'training', label: 'Training', icon: IconCap, blurb: 'Guided lessons with live checklists.' },
  { id: 'challenge', label: 'Challenges', icon: IconTrophy, blurb: 'Set weather and aircraft. Beat the target landing score.' },
  { id: 'mission', label: 'Missions', icon: IconFlag, blurb: 'Climb, navigate to waypoints and recover at base.' },
]

function Stars({ n, size = 13 }: { n: number; size?: number }) {
  return (
    <span className="stars" aria-label={`${n} of 3 stars`}>
      {[0, 1, 2].map((i) => (
        <span key={i} className={i < n ? 'star on' : 'star'}>
          <IconStar size={size} filled={i < n} />
        </span>
      ))}
    </span>
  )
}

function Difficulty({ level }: { level: 1 | 2 | 3 }) {
  return (
    <span className={`difficulty d-${level}`} aria-label={`Difficulty ${level} of 3`}>
      {[1, 2, 3].map((i) => (
        <i key={i} className={i <= level ? 'on' : ''} />
      ))}
    </span>
  )
}

export function PlannerScreen({ plan, records, quality, onChange, onChangeQuality, onLaunch }: Props) {
  const spec = AIRCRAFT.find((a) => a.id === plan.aircraftId) ?? AIRCRAFT[0]
  const airport = AIRPORTS.find((a) => a.id === plan.airportId) ?? AIRPORTS[0]
  const weather = WEATHER.find((w) => w.id === plan.weatherId) ?? WEATHER[0]
  const task = plan.taskId ? TASKS.find((t) => t.id === plan.taskId) ?? null : null
  const modeTasks = TASKS.filter((t) => t.mode === plan.mode)
  const activeMode = MODE_META.find((m) => m.id === plan.mode) ?? MODE_META[0]
  const canLaunch = plan.mode === 'free' || !!task
  const localTimeNote = TIME_PRESETS.find((t) => Math.abs(t.hour - plan.hour) < 0.05)
  const [airportQuery, setAirportQuery] = useState('')
  const [showAllAirports, setShowAllAirports] = useState(false)
  const airportResults = airportQuery.trim() ? searchAirports(airportQuery) : showAllAirports ? AIRPORTS : FEATURED_AIRPORTS

  const manual = (patch: Partial<FlightPlan>) => onChange({ ...patch, mode: 'free', taskId: null })

  const selectMode = (mode: FlightMode) => {
    if (mode === 'free') {
      onChange({ mode: 'free', taskId: null })
      return
    }
    if (plan.mode === mode && task) return
    const first = TASKS.find((t) => t.mode === mode)
    if (first) onChange(planFromTask(first))
  }

  const selectTask = (t: FlightTask) => onChange(planFromTask(t))

  const launchLabel = plan.mode === 'free' ? 'Start free flight' : task ? `Start ${task.mode}` : 'Select a task to launch'

  return (
    <div className="screen planner">
      <div className="container planner-head">
        <div className="planner-title">
          <span className="eyebrow">Flight planner</span>
          <h1>Plan your flight.</h1>
          <p>Aircraft, airfield, weather and mission, then launch straight onto the runway. Everything here can be changed in the air.</p>
        </div>
        <div className="plan-strip" aria-label="Current flight plan">
          <div className="strip-cell">
            <span>01 · Aircraft</span>
            <b>{spec.shortName}</b>
            <i>{spec.registration}</i>
          </div>
          <div className="strip-cell">
            <span>02 · Departure</span>
            <b>
              {airport.icao} · Runway {airport.runways[0].designator[0]}
            </b>
            <i>{airport.city}</i>
          </div>
          <div className="strip-cell">
            <span>03 · Conditions</span>
            <b>
              {weather.name} · {formatHour(plan.hour)}
            </b>
            <i>
              {weather.windSpeed} kt wind · {weather.visibility} km
            </i>
          </div>
          <div className="strip-cell">
            <span>04 · Mode</span>
            <b>{activeMode.label}</b>
            <i>{task ? task.title : 'Free flight, no task'}</i>
          </div>
        </div>
      </div>

      <div className="container planner-layout">
        <div className="planner-main">
          {/* 01 Aircraft */}
          <section className="panel" aria-labelledby="p-aircraft">
            <div className="panel-head">
              <span className="panel-num">01</span>
              <div>
                <h2 id="p-aircraft">Choose your aircraft</h2>
                <p>Handling, sound and instruments all change with your pick.</p>
              </div>
            </div>
            <div className="pick-fleet">
              {AIRCRAFT.map((a) => {
                const A = PLANE_ICON[a.id]
                const active = a.id === plan.aircraftId
                return (
                  <button
                    key={a.id}
                    type="button"
                    className={`pick-card ${active ? 'is-active' : ''}`}
                    onClick={() => onChange({ aircraftId: a.id, weatherId: plan.weatherId, mode: 'free', taskId: null })}
                    aria-pressed={active}
                  >
                    <span className="pick-icon">
                      <A size={30} />
                    </span>
                    <span className="pick-text">
                      <strong>{a.name}</strong>
                      <small>{a.category}</small>
                    </span>
                    <span className="pick-meta">
                      {a.specs[1]?.value} · {a.engine.split(' ').slice(0, 2).join(' ')}
                    </span>
                    <span className="pick-check">
                      <IconCheck size={13} />
                    </span>
                  </button>
                )
              })}
            </div>
          </section>

          {/* 02 Airport */}
          <section className="panel" aria-labelledby="p-airport">
            <div className="panel-head">
              <span className="panel-num">02</span>
              <div>
                <h2 id="p-airport">Departure airfield</h2>
                <p>You will start on the primary runway threshold, lined up and ready for power.</p>
              </div>
            </div>
            <div className="airport-search">
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">
                <circle cx="11" cy="11" r="6.5" />
                <path d="M16 16l4.5 4.5" />
              </svg>
              <input
                type="search"
                value={airportQuery}
                onChange={(e) => setAirportQuery(e.target.value)}
                placeholder={`Search ${AIRPORTS.length} airfields by ICAO, IATA, city or country`}
                aria-label="Search airports"
                autoComplete="off"
                spellCheck={false}
              />
              {airportQuery && (
                <button type="button" className="airport-search-clear" onClick={() => setAirportQuery('')}>
                  Clear
                </button>
              )}
            </div>
            <div className="pick-airports">
              {airportResults.map((a) => {
                const active = a.id === plan.airportId
                return (
                  <button
                    key={a.id}
                    type="button"
                    className={`airport-pick ${active ? 'is-active' : ''}`}
                    onClick={() => manual({ airportId: a.id as AirportId })}
                    aria-pressed={active}
                  >
                    <RunwayDiagram airport={a} />
                    <span className="airport-pick-head">
                      <strong>{a.icao}</strong>
                      <small>{a.iata}</small>
                      <em>
                        {a.city}, {a.country}
                      </em>
                    </span>
                    <span className="airport-pick-name">{a.name}</span>
                    <span className="airport-pick-meta">
                      {a.runways.length} runway{a.runways.length === 1 ? '' : 's'} · longest {a.runways[0].designator[0]}/
                      {a.runways[0].designator[1]} {Math.round(a.runways[0].length)} m · {a.elevation} m
                    </span>
                    {active && <span className="pick-ribbon">Departure</span>}
                  </button>
                )
              })}
            </div>
            {airportQuery.trim() && airportResults.length === 0 && (
              <p className="airport-empty">No airfield matches &ldquo;{airportQuery.trim()}&rdquo;. Try an ICAO code, city or country.</p>
            )}
            {!airportQuery.trim() && (
              <button type="button" className="airport-more" onClick={() => setShowAllAirports((v) => !v)}>
                {showAllAirports ? 'Show featured airfields only' : `Show all ${AIRPORTS.length} airfields`}
              </button>
            )}
            <p className="data-note">
              <strong>Data:</strong> {AIRPORT_DATA_NOTE}
            </p>
          </section>

          {/* 03 Weather & time */}
          <section className="panel" aria-labelledby="p-conditions">
            <div className="panel-head">
              <span className="panel-num">03</span>
              <div>
                <h2 id="p-conditions">Sky &amp; time</h2>
                <p>Weather drives wind, gusts, turbulence, cloud, rain, lightning, fog and lighting.</p>
              </div>
            </div>

            <div className="pick-weather">
              {WEATHER.map((w) => {
                const W = WEATHER_ICON[w.id]
                const active = w.id === plan.weatherId
                return (
                  <button
                    key={w.id}
                    type="button"
                    className={`weather-pick w-${w.id} ${active ? 'is-active' : ''}`}
                    onClick={() => manual({ weatherId: w.id as WeatherId })}
                    aria-pressed={active}
                  >
                    <span className="weather-ico">
                      <W size={24} />
                    </span>
                    <strong>{w.name}</strong>
                    <small>{w.label}</small>
                    <span className="weather-wind">
                      <IconWind size={12} /> {w.windSpeed} kt
                    </span>
                  </button>
                )
              })}
            </div>

            <div className="weather-readout">
              <span className="metar-tag">METAR</span>
              <code>
                {airport.icao} {weather.metar}
              </code>
              <span className="readout-item">
                <IconEye size={13} /> {weather.visibility} km
              </span>
              <span className="readout-item">
                <IconSky size={13} /> {weather.ceiling}
              </span>
              <span className="readout-item">
                <IconThermo size={13} /> Turbulence {(weather.turbulence * 100).toFixed(0)}%
              </span>
            </div>
            <p className="weather-desc">{weather.description}</p>

            <div className="time-block">
              <div className="time-head">
                <div>
                  <h3>Time of day</h3>
                  <p>Watch the sun move, shadows swing and the airfield light up at dusk.</p>
                </div>
                <div className="time-display">
                  <IconClock size={15} />
                  <b>{formatHour(plan.hour)}</b>
                  <span>{localTimeNote ? localTimeNote.name : 'Local time'}</span>
                </div>
              </div>
              <div className="time-presets">
                {TIME_PRESETS.map((t) => {
                  const active = Math.abs(t.hour - plan.hour) < 0.05
                  return (
                    <button
                      key={t.id}
                      type="button"
                      className={`time-pick ${active ? 'is-active' : ''}`}
                      onClick={() => manual({ hour: t.hour })}
                      aria-pressed={active}
                    >
                      {t.id === 'night' ? <IconMoon size={16} /> : <IconSun size={16} />}
                      <span>
                        <strong>{t.name}</strong>
                        <small>{t.description}</small>
                      </span>
                    </button>
                  )
                })}
              </div>
              <label className="hour-range">
                <span>00:00</span>
                <input
                  type="range"
                  min={0}
                  max={24}
                  step={0.25}
                  value={plan.hour}
                  aria-label="Local time of day"
                  style={{ '--fill': `${(plan.hour / 24) * 100}%` } as CSSProperties}
                  onChange={(e) => manual({ hour: Number(e.target.value) })}
                />
                <span>24:00</span>
              </label>
            </div>
          </section>
        </div>

        {/* 04 Mode + tasks */}
        <aside className="planner-side">
          <section className="panel mode-panel" aria-labelledby="p-mode">
            <div className="panel-head">
              <span className="panel-num">04</span>
              <div>
                <h2 id="p-mode">Flight mode</h2>
                <p>{activeMode.blurb}</p>
              </div>
            </div>

            <div className="mode-tabs" role="tablist" aria-label="Flight mode">
              {MODE_META.map((m) => {
                const M = m.icon
                const active = m.id === plan.mode
                return (
                  <button
                    key={m.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    className={`mode-tab ${active ? 'is-active' : ''}`}
                    onClick={() => selectMode(m.id)}
                  >
                    <M size={16} />
                    <span>{m.label}</span>
                  </button>
                )
              })}
            </div>

            {plan.mode === 'free' ? (
              <div className="free-brief">
                <div className="free-brief-head">
                  <span className="free-brief-icon" aria-hidden="true">
                    <IconPlane size={18} strokeWidth={1.5} />
                  </span>
                  <h3>Free flight</h3>
                </div>
                <p>
                  {spec.shortName} at {airport.icao}, runway {airport.runways[0].designator[0]}, {weather.name.toLowerCase()},{' '}
                  {formatHour(plan.hour)} local time. No script, no scoreboard. The sky is yours.
                </p>
                <ul className="free-tips">
                  <li>
                    <kbd>Shift</kbd> / <kbd>Ctrl</kbd> throttle · <kbd>W</kbd>/<kbd>S</kbd> pitch · <kbd>A</kbd>/<kbd>D</kbd> roll
                  </li>
                  <li>
                    <kbd>C</kbd> cycles cockpit, chase, orbit and free cameras
                  </li>
                  <li>
                    <kbd>G</kbd> gear · <kbd>F</kbd>/<kbd>V</kbd> flaps · <kbd>B</kbd> speedbrake
                  </li>
                </ul>
              </div>
            ) : (
              <>
                <div className="task-list" role="listbox" aria-label={`${activeMode.label} tasks`}>
                  {modeTasks.map((t) => {
                    const active = t.id === plan.taskId
                    const rec = records[t.id]
                    return (
                      <button
                        key={t.id}
                        type="button"
                        role="option"
                        aria-selected={active}
                        className={`task-card ${active ? 'is-active' : ''}`}
                        onClick={() => selectTask(t)}
                      >
                        <span className="task-card-top">
                          <span className="task-badge">{t.badge}</span>
                          <Difficulty level={t.difficulty} />
                          <span className="task-dur">{t.duration}</span>
                        </span>
                        <strong>{t.title}</strong>
                        <small>{t.tagline}</small>
                        <span className="task-card-foot">
                          <span className="task-ac">
                            {AIRCRAFT.find((a) => a.id === t.aircraftId)?.shortName ?? t.aircraftId} · {t.airportId}
                          </span>
                          {rec && (
                            <span className="task-rec">
                              <Stars n={rec.stars} size={11} /> {rec.score}
                            </span>
                          )}
                        </span>
                      </button>
                    )
                  })}
                </div>

                {task && (
                  <div className="briefing">
                    <div className="briefing-head">
                      <span className="eyebrow">Mission brief</span>
                      <h3>{task.title}</h3>
                    </div>
                    <p className="briefing-desc">{task.description}</p>
                    <div className="briefing-chips">
                      <span>
                        <IconPlane size={13} /> {AIRCRAFT.find((a) => a.id === task.aircraftId)?.shortName}
                      </span>
                      <span>
                        {task.airportId} · {formatHour(task.hour)}
                      </span>
                      {task.targetScore && (
                        <span>
                          <IconTrophy size={13} /> Target {task.targetScore}/100
                        </span>
                      )}
                      {task.airborne && (
                        <span>
                          <IconArrowRight size={13} /> Starts airborne · {task.airborne.aglFt.toLocaleString()} ft
                        </span>
                      )}
                    </div>
                    <ol className="briefing-steps">
                      {(task.steps ?? []).map((s) => (
                        <li key={s}>{s}</li>
                      ))}
                    </ol>
                    <div className="briefing-brief">
                      <span className="eyebrow">Flight notes</span>
                      <ul>
                        {task.brief.map((b) => (
                          <li key={b}>{b}</li>
                        ))}
                      </ul>
                    </div>
                    <p className="briefing-note">
                      Selecting a task loads its aircraft, airfield, weather and time. Changing any of them switches you back to
                      free flight.
                    </p>
                  </div>
                )}
              </>
            )}
          </section>
        </aside>
      </div>

      {/* Launch bar */}
      <div className="launch-bar">
        <div className="container launch-inner">
          <div className="launch-summary">
            <span className="launch-route">
              {spec.shortName} <i>·</i> {airport.icao} Runway {airport.runways[0].designator[0]} <i>·</i> {weather.name}{' '}
              <i>·</i> {formatHour(plan.hour)}
            </span>
            <span className="launch-sub">
              {plan.mode === 'free' ? 'Free flight' : task ? `${activeMode.label} · ${task.title}` : `${activeMode.label} · no task selected`}
            </span>
          </div>
          <div className="launch-quality" role="radiogroup" aria-label="Graphics quality">
            <span className="launch-q-label">Graphics</span>
            {QUALITY_ORDER.map((q) => (
              <button
                key={q}
                type="button"
                role="radio"
                aria-checked={quality === q}
                className={quality === q ? 'is-active' : ''}
                onClick={() => onChangeQuality(q)}
                title={QUALITY_PRESETS[q].description}
              >
                {QUALITY_PRESETS[q].label}
              </button>
            ))}
          </div>
          <button type="button" className="btn btn-primary btn-lg launch-btn" disabled={!canLaunch} onClick={onLaunch}>
            {launchLabel}
            <IconArrowRight size={18} />
          </button>
        </div>
      </div>
    </div>
  )
}
