import { AIRCRAFT, getAircraft, type AircraftId } from '../data/aircraft'
import { ShowroomCanvas } from './ShowroomCanvas'
import { IconArrowRight, IconCheck, IconPlane, IconJet, IconFighter } from './Icons'

interface Props {
  aircraftId: AircraftId
  onSelect: (id: AircraftId) => void
  onPlan: (id: AircraftId) => void
}

const PLANE_ICON: Record<AircraftId, typeof IconPlane> = {
  c172: IconPlane,
  b737: IconJet,
  f16: IconFighter,
}

const clamp01 = (v: number) => Math.max(0.06, Math.min(1, v))

const COMPARE_ROWS: { label: string; get: (id: AircraftId) => string }[] = [
  { label: 'Powerplant', get: (id) => getAircraft(id).engine },
  { label: 'Class', get: (id) => getAircraft(id).category },
  { label: 'Wingspan', get: (id) => `${getAircraft(id).wingSpan.toFixed(1)} m` },
  { label: 'Max cruise', get: (id) => getAircraft(id).specs[1]?.value ?? 'n/a' },
  { label: 'Stall speed', get: (id) => `${Math.round(getAircraft(id).stallSpeed * 1.94384)} KCAS` },
  { label: 'Service ceiling', get: (id) => getAircraft(id).specs[3]?.value ?? 'n/a' },
  { label: 'Range', get: (id) => getAircraft(id).specs[4]?.value ?? 'n/a' },
  { label: 'Flap detents', get: (id) => `${getAircraft(id).flapSteps}` },
  { label: 'Speedbrake', get: (id) => (getAircraft(id).hasAirbrake ? 'Fitted' : 'n/a') },
  { label: 'Afterburner', get: (id) => (getAircraft(id).hasAfterburner ? 'Fitted' : 'n/a') },
]

export function HangarScreen({ aircraftId, onSelect, onPlan }: Props) {
  const spec = getAircraft(aircraftId)
  const Icon = PLANE_ICON[aircraftId]

  const bars = [
    { label: 'Cruise speed', value: clamp01(spec.cruiseSpeed / 260), note: spec.specs[1]?.value ?? '' },
    { label: 'Roll agility', value: clamp01(spec.maxRollRate / 3.4), note: `${spec.maxRollRate.toFixed(2)} rad/s` },
    { label: 'Thrust-to-weight', value: clamp01(spec.maxThrust / spec.mass / 14), note: `${(spec.maxThrust / spec.mass).toFixed(1)} N/kg` },
    { label: 'Range', value: clamp01(spec.range / 3000), note: spec.specs[4]?.value ?? '' },
  ]

  return (
    <div className="screen hangar">
      <div className="container hangar-head">
        <div>
          <span className="eyebrow">Fleet selection</span>
          <h1>The hangar.</h1>
        </div>
        <p>
          Three machines, three philosophies. Drag the aircraft to rotate it on the pad. Every model is built from code,
          right down to the control surfaces, landing gear and spinning propellers.
        </p>
      </div>

      <div className="container hangar-grid">
        <aside className="hangar-list" aria-label="Aircraft">
          {AIRCRAFT.map((a, i) => {
            const A = PLANE_ICON[a.id]
            const active = a.id === aircraftId
            return (
              <button
                key={a.id}
                type="button"
                className={`hangar-item ${active ? 'is-active' : ''}`}
                onClick={() => onSelect(a.id)}
                aria-pressed={active}
              >
                <span className="hangar-item-n">0{i + 1}</span>
                <span className="hangar-item-icon">
                  <A size={30} />
                </span>
                <span className="hangar-item-text">
                  <strong>{a.name}</strong>
                  <small>
                    {a.category} · {a.specs[1]?.value}
                  </small>
                </span>
                <IconArrowRight size={16} className="hangar-item-arrow" />
              </button>
            )
          })}
          <div className="hangar-note">
            <span className="eyebrow">Built from code</span>
            <p>Lofted fuselages, animated control surfaces, retractable gear and night lighting, generated in real time with Three.js.</p>
          </div>
        </aside>

        <section className="hangar-stage" aria-label={`${spec.name} 3D preview`}>
          <div className="hangar-stage-bg" aria-hidden="true" />
          <ShowroomCanvas aircraftId={aircraftId} className="showroom-canvas hangar-canvas" />
          <div className="hangar-plate">
            <span className="eyebrow">Registration</span>
            <strong>{spec.registration}</strong>
          </div>
          <div className="hangar-badges">
            <span>{spec.category}</span>
            <span>Drag to orbit</span>
          </div>
          <div className="hangar-stage-foot">
            <div className="hangar-silhouette">
              <Icon size={58} strokeWidth={1} />
            </div>
            <div>
              <span className="eyebrow">{spec.manufacturer}</span>
              <h2>{spec.name}</h2>
            </div>
          </div>
        </section>

        <aside className="hangar-detail">
          <div className="detail-head">
            <span className="eyebrow">Selected aircraft</span>
            <h2>{spec.name}</h2>
            <p className="detail-engine">{spec.engine}</p>
          </div>
          <p className="detail-desc">{spec.description}</p>

          <div className="detail-bars">
            {bars.map((b) => (
              <div className="bar-row" key={b.label}>
                <div className="bar-head">
                  <span>{b.label}</span>
                  <b>{b.note}</b>
                </div>
                <div className="bar-track">
                  <i style={{ width: `${b.value * 100}%` }} />
                </div>
              </div>
            ))}
          </div>

          <ul className="detail-highlights">
            {spec.highlights.map((h) => (
              <li key={h}>
                <IconCheck size={15} /> {h}
              </li>
            ))}
          </ul>

          <dl className="detail-specs">
            {spec.specs.map((s) => (
              <div key={s.label}>
                <dt>{s.label.replace('Service ceiling', 'Ceiling').replace('Max cruise', 'Cruise')}</dt>
                <dd title={s.value}>{s.value}</dd>
              </div>
            ))}
          </dl>

          <div className="detail-actions">
            <button type="button" className="btn btn-primary" onClick={() => onPlan(aircraftId)}>
              Continue to flight planner <IconArrowRight size={17} />
            </button>
            <span className="detail-hint">Aircraft selected. Next, choose your airfield and sky.</span>
          </div>
        </aside>
      </div>

      <div className="container compare-wrap">
        <div className="compare-head">
          <span className="eyebrow">Side by side</span>
          <h2>Compare the fleet</h2>
        </div>
        <div className="compare-scroll">
          <table className="compare-table">
            <thead>
              <tr>
                <th scope="col">Specification</th>
                {AIRCRAFT.map((a) => (
                  <th key={a.id} scope="col" className={a.id === aircraftId ? 'is-active' : ''}>
                    <button type="button" onClick={() => onSelect(a.id)}>
                      {a.shortName}
                    </button>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {COMPARE_ROWS.map((row) => (
                <tr key={row.label}>
                  <th scope="row">{row.label}</th>
                  {AIRCRAFT.map((a) => (
                    <td key={a.id} className={a.id === aircraftId ? 'is-active' : ''}>
                      {row.get(a.id)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  )
}
