import { useEffect, useRef, useState } from 'react'
import { AIRCRAFT, getAircraft, type AircraftId } from '../data/aircraft'
import { AIRPORTS, FEATURED_AIRPORTS, type AirportId } from '../data/airports'
import { WEATHER } from '../data/weather'
import { TASKS } from '../sim/tasks'
import type { FlightPlan } from './plan'
import { RunwayDiagram } from './RunwayDiagram'
import {
  IconArrowRight,
  IconPlane,
  IconJet,
  IconFighter,
  IconCheck,
  IconStar,
  IconNavigation,
} from './Icons'

interface Props {
  aircraftId: AircraftId
  airportId: AirportId
  onSelectAircraft: (id: AircraftId) => void
  onHangar: (id?: AircraftId) => void
  onPlan: (patch?: Partial<FlightPlan>) => void
}

const PLANE_ICON: Record<AircraftId, typeof IconPlane> = {
  c172: IconPlane,
  b737: IconJet,
  f16: IconFighter,
}

type PlayMode = Exclude<FlightPlan['mode'], 'free'>

const WAYS: { mode: PlayMode; name: string; kicker: string; copy: string; action: string }[] = [
  {
    mode: 'training',
    name: 'Flight training',
    kicker: 'guided lessons',
    copy: 'Checklists watch your airspeed, attitude and altitude, then tick each objective off in real time.',
    action: 'Choose a lesson',
  },
  {
    mode: 'challenge',
    name: 'Landing challenges',
    kicker: 'scored challenges',
    copy: 'Weather, aircraft and airfield are set. Get airborne, fly a circuit and land above the target score for three stars.',
    action: 'Take a challenge',
  },
  {
    mode: 'mission',
    name: 'Flight missions',
    kicker: 'navigation missions',
    copy: 'Climb to altitude, track a waypoint on the moving map and bring it home for a full-stop landing.',
    action: 'Fly a mission',
  },
]

const MODE_ICON: Record<PlayMode, typeof IconCheck> = {
  training: IconCheck,
  challenge: IconStar,
  mission: IconNavigation,
}

function Centerline() {
  return (
    <span className="centerline" aria-hidden="true">
      <i />
      <i />
      <i />
    </span>
  )
}

/* --------------------------- Instrument schematic -------------------------- */

function InstrumentsArt() {
  return (
    <svg
      viewBox="0 0 220 124"
      className="craft-art"
      role="img"
      aria-label="Attitude and airspeed indicator schematic"
    >
      <defs>
        <clipPath id="craftAiClip">
          <circle cx="68" cy="56" r="34" />
        </clipPath>
      </defs>

      {/* Attitude indicator */}
      <circle cx="68" cy="56" r="40" fill="#07111f" stroke="rgba(183,202,219,0.28)" strokeWidth="1.2" />
      <circle cx="68" cy="56" r="34" fill="#0d1b2c" />
      <g clipPath="url(#craftAiClip)">
        <g transform="rotate(-10 68 56)">
          <rect x="0" y="-16" width="136" height="72" fill="#1b4a73" />
          <rect x="0" y="56" width="136" height="72" fill="#6b4b2e" />
          <line x1="0" y1="56" x2="136" y2="56" stroke="#f3f5f7" strokeWidth="1.2" />
          {[-14, -7, 7, 14].map((d) => (
            <line
              key={d}
              x1={68 - 9}
              y1={56 + d}
              x2={68 + 9}
              y2={56 + d}
              stroke="rgba(243,245,247,0.5)"
              strokeWidth="0.9"
            />
          ))}
        </g>
      </g>
      <path d="M38 58 H56 L58 61 M98 58 H80 L78 61" fill="none" stroke="#d9a766" strokeWidth="2" strokeLinecap="round" />
      <circle cx="68" cy="58" r="2" fill="#d9a766" />

      {/* Airspeed indicator */}
      <circle cx="152" cy="56" r="40" fill="#07111f" stroke="rgba(183,202,219,0.28)" strokeWidth="1.2" />
      <circle cx="152" cy="56" r="34" fill="#0d1b2c" />
      <g stroke="rgba(243,245,247,0.4)" strokeWidth="1.1">
        {Array.from({ length: 13 }, (_, i) => {
          const a = ((i / 13) * 250 - 125) * (Math.PI / 180)
          return (
            <line
              key={i}
              x1={152 + Math.sin(a) * 27}
              y1={56 - Math.cos(a) * 27}
              x2={152 + Math.sin(a) * (i % 3 === 0 ? 20 : 23)}
              y2={56 - Math.cos(a) * (i % 3 === 0 ? 20 : 23)}
            />
          )
        })}
      </g>
      <path d="M152 39 A 25 25 0 0 1 177 60" fill="none" stroke="#63c79a" strokeWidth="2.2" />
      <path d="M177 60 A 25 25 0 0 1 168 77" fill="none" stroke="#d9a766" strokeWidth="2.2" />
      <line x1="152" y1="56" x2="166" y2="37" stroke="#f3f5f7" strokeWidth="2" strokeLinecap="round" />
      <circle cx="152" cy="56" r="3.5" fill="#07111f" stroke="#f3f5f7" strokeWidth="1.4" />

      <g fill="#8799aa" fontSize="7.5" fontFamily="IBM Plex Mono, monospace" textAnchor="middle">
        <text x="68" y="116">
          attitude
        </text>
        <text x="152" y="116">
          airspeed
        </text>
      </g>
    </svg>
  )
}

/* --------------------------------- Screen ---------------------------------- */

export function HomeScreen({ aircraftId, airportId, onSelectAircraft, onHangar, onPlan }: Props) {
  const rootRef = useRef<HTMLDivElement>(null)
  const [fieldId, setFieldId] = useState<AirportId>(airportId)

  const spec = getAircraft(aircraftId)
  const PlaneArt = PLANE_ICON[spec.id]
  const field = FEATURED_AIRPORTS.find((a) => a.id === fieldId) ?? FEATURED_AIRPORTS[0]
  const fieldLongest = Math.max(...field.runways.map((r) => r.length))
  const totalTasks = TASKS.length

  /* Motion: reveal on entry (via Web Animations API so content never stays
     hidden in screenshots or when scripts are interrupted) and a slow parallax
     drift on the large photography. Both are skipped for reduced motion. */
  useEffect(() => {
    const root = rootRef.current
    if (!root) return
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return

    const revealEls = Array.from(root.querySelectorAll<HTMLElement>('[data-reveal]'))
    const io = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue
          const node = entry.target as HTMLElement
          io.unobserve(node)
          const delay = Math.max(0, Number(node.dataset.revealDelay ?? 0))
          node.animate(
            [
              { opacity: 0, transform: 'translateY(22px)' },
              { opacity: 1, transform: 'translateY(0)' },
            ],
            { duration: 760, delay, easing: 'cubic-bezier(0.22, 1, 0.36, 1)', fill: 'backwards' },
          )
        }
      },
      { rootMargin: '0px 0px -6% 0px', threshold: 0.04 },
    )
    revealEls.forEach((node) => io.observe(node))

    const media = Array.from(root.querySelectorAll<HTMLElement>('[data-parallax]'))
    let raf = 0
    const update = () => {
      raf = 0
      const vh = window.innerHeight || 1
      for (const node of media) {
        const scene = node.closest<HTMLElement>('.scene')
        if (!scene) continue
        const rect = scene.getBoundingClientRect()
        if (rect.bottom < -120 || rect.top > vh + 120) continue
        const strength = Number(node.dataset.parallax ?? 0.1)
        const raw = (rect.top + rect.height / 2 - vh / 2) / (vh / 2 + rect.height / 2)
        const progress = Math.max(-1, Math.min(1, raw))
        const shift = -(progress * strength * rect.height)
        node.style.transform = `translate3d(0, ${shift.toFixed(2)}px, 0) scale(1.06)`
      }
    }
    const onScroll = () => {
      if (!raf) raf = window.requestAnimationFrame(update)
    }
    update()
    window.addEventListener('scroll', onScroll, { passive: true })
    window.addEventListener('resize', onScroll)

    return () => {
      io.disconnect()
      window.removeEventListener('scroll', onScroll)
      window.removeEventListener('resize', onScroll)
      if (raf) window.cancelAnimationFrame(raf)
    }
  }, [])

  return (
    <div className="screen home" ref={rootRef}>
      {/* ------------------------------- Hero ------------------------------- */}
      <section className="hero" aria-labelledby="hero-title">
        <div className="hero-scene scene" aria-hidden="true">
          <div className="scene-media" data-parallax="0.08">
            <img
              src="/images/777-clouds.jpg"
              alt=""
              width={2200}
              height={1473}
              decoding="async"
              fetchPriority="high"
            />
          </div>
        </div>
        <div className="hero-scrim" aria-hidden="true" />

        <div className="container hero-inner">
          <div className="hero-copy">
            <p className="hero-kicker hero-rise">
              <Centerline />
              SkyForge flight simulator
            </p>
            <h1 id="hero-title" className="hero-title hero-rise">
              The sky,
              <br />
              within reach.
            </h1>
            <p className="hero-lede hero-rise">
              A six-degree-of-freedom flight simulator that runs in your browser. Learn the fundamentals in a Cessna 172,
              fly the numbers in a 737, or take an F-16 through weather you can feel.
            </p>
            <div className="hero-actions hero-rise">
              <button type="button" className="btn btn-primary btn-lg" onClick={() => onPlan()}>
                Open flight planner
                <IconArrowRight size={17} />
              </button>
              <button type="button" className="hero-alt-link" onClick={() => onHangar(aircraftId)}>
                Explore the hangar
                <IconArrowRight size={16} />
              </button>
            </div>
          </div>
        </div>

        <div className="hero-rail hero-rise">
          <div className="container hero-rail-inner">
            <dl className="hero-stats">
              <div>
                <dt>{AIRCRAFT.length}</dt>
                <dd>Aircraft</dd>
              </div>
              <div>
                <dt>{AIRPORTS.length}</dt>
                <dd>Airfields</dd>
              </div>
              <div>
                <dt>{WEATHER.length}</dt>
                <dd>Weather systems</dd>
              </div>
              <div>
                <dt>{totalTasks}</dt>
                <dd>Lessons and missions</dd>
              </div>
            </dl>
            <div className="hero-rail-aside">
              <span className="hero-scroll">
                <span className="hero-scroll-line" aria-hidden="true" />
                Scroll
              </span>
              <span className="hero-credit">
                Boeing 777 on descent into San Francisco
                <small>Photo: Bill Abbott · CC BY-SA 2.0</small>
              </span>
            </div>
          </div>
        </div>
      </section>

      {/* ---------------------------- Introduction --------------------------- */}
      <section className="chapter chapter-intro" aria-labelledby="intro-title">
        <div className="container intro-grid">
          <div className="intro-lead" data-reveal>
            <p className="eyebrow">
              <Centerline />
              Why SkyForge
            </p>
            <h2 id="intro-title" className="intro-statement">
              No installs. No cutscenes.
              <span> Just a real flight model and a sky that answers back.</span>
            </h2>
          </div>
          <div className="intro-side">
            <p className="intro-body" data-reveal data-reveal-delay="80">
              SkyForge is a complete flight simulator written for the browser. The wing responds to angle of attack, the
              gear changes drag, the airframe burns fuel, and the weather moves the air around you. Nothing here is
              scripted; every flight starts on the runway threshold.
            </p>
            <dl className="intro-ledger" data-reveal data-reveal-delay="160">
              <div>
                <dt>Flight model</dt>
                <dd>Six degrees of freedom, integrated at 120 Hz</dd>
              </div>
              <div>
                <dt>Scenery</dt>
                <dd>Five airfields and their weather, built in code</dd>
              </div>
              <div>
                <dt>Sound</dt>
                <dd>Engine, wind and airframe, synthesised live</dd>
              </div>
            </dl>
          </div>
        </div>
      </section>

      {/* -------------------------------- Fleet ------------------------------ */}
      <section className="chapter chapter-fleet" id="fleet" aria-labelledby="fleet-title">
        <div className="container">
          <header className="chapter-head">
            <div data-reveal>
              <p className="eyebrow">
                <Centerline />
                The fleet
              </p>
              <h2 id="fleet-title" className="chapter-title">
                Three machines.
                <br />
                Three philosophies.
              </h2>
            </div>
            <p className="chapter-lede" data-reveal data-reveal-delay="80">
              Each aircraft is modelled from the fuselage up: control surfaces, gear, propellers or turbines, and its own
              handling, engine note and instrument range. Pick one to see how it flies.
            </p>
          </header>

          <div className="fleet-picker" data-reveal>
            <div className="fleet-index" role="group" aria-label="Choose an aircraft">
              {AIRCRAFT.map((a, i) => {
                const active = a.id === spec.id
                return (
                  <button
                    key={a.id}
                    type="button"
                    className={`fleet-tab ${active ? 'is-active' : ''}`}
                    aria-pressed={active}
                    onClick={() => onSelectAircraft(a.id)}
                  >
                    <span className="fleet-tab-num">0{i + 1}</span>
                    <span className="fleet-tab-body">
                      <strong>{a.name}</strong>
                      <small>{a.category}</small>
                    </span>
                    <IconArrowRight size={15} />
                  </button>
                )
              })}
            </div>

            <div className="fleet-plate" key={spec.id} aria-live="polite">
              <div className="fleet-plate-top">
                <div>
                  <p className="fleet-plate-cat">
                    {spec.manufacturer} · {spec.category}
                  </p>
                  <h3 className="fleet-plate-name">{spec.name}</h3>
                </div>
                <div className="fleet-plate-reg">
                  <span>Registration</span>
                  <strong>{spec.registration}</strong>
                </div>
              </div>

              <div className="fleet-plate-art" aria-hidden="true">
                <PlaneArt size={520} strokeWidth={0.12} />
              </div>

              <p className="fleet-plate-blurb">{spec.description}</p>

              <dl className="fleet-plate-specs">
                {spec.specs.map((s) => (
                  <div key={s.label}>
                    <dt>{s.label}</dt>
                    <dd>{s.value}</dd>
                  </div>
                ))}
              </dl>

              <div className="fleet-plate-actions">
                <button type="button" className="btn btn-primary" onClick={() => onHangar(spec.id)}>
                  Inspect in hangar
                  <IconArrowRight size={16} />
                </button>
                <button
                  type="button"
                  className="btn btn-ghost"
                  onClick={() => onPlan({ aircraftId: spec.id, mode: 'free', taskId: null })}
                >
                  Plan a flight
                </button>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* --------------------------- Weather chapter -------------------------- */}
      <section className="chapter-night" aria-labelledby="night-title">
        <div className="scene night-scene" aria-hidden="true">
          <div className="scene-media" data-parallax="0.1">
            <img
              src="/images/fog-approach.jpg"
              alt=""
              width={1800}
              height={1200}
              loading="lazy"
              decoding="async"
            />
          </div>
        </div>
        <div className="night-scrim" aria-hidden="true" />

        <div className="container night-inner">
          <div className="night-copy" data-reveal>
            <p className="eyebrow">
              <Centerline />
              Weather and light
            </p>
            <h2 id="night-title" className="chapter-title">
              The sky does not hold still.
              <br />
              Neither should you.
            </h2>
            <p className="night-lede">
              Six weather systems move the air around the aircraft. Gusts rock the wings on final, rain softens the runway
              lights and fog hides the field until you commit. None of it is painted on; every gust feeds the same forces
              acting on the wing.
            </p>
            <ul className="night-points">
              <li>
                <strong>Six weather presets</strong>
                <span>Clear, partly cloudy, overcast, rain, thunderstorm and fog.</span>
              </li>
              <li>
                <strong>Wind you can correct for</strong>
                <span>Crosswind pushes the nose off centreline; rudder and aileron hold it true.</span>
              </li>
              <li>
                <strong>Day into night</strong>
                <span>Runway lights, approach lighting and a lit instrument panel take over after dusk.</span>
              </li>
            </ul>
            <div className="night-actions">
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => onPlan({ weatherId: 'fog', hour: 21, mode: 'free', taskId: null })}
              >
                Plan a night flight
                <IconArrowRight size={16} />
              </button>
              <button
                type="button"
                className="hero-alt-link"
                onClick={() => onPlan({ mode: 'challenge', taskId: null })}
              >
                Browse challenges
                <IconArrowRight size={15} />
              </button>
            </div>
          </div>
          <p className="night-credit" data-reveal data-reveal-delay="140">
            JetBlue A321 on approach to Boston in fog
            <small>Photo: 4300streetcar · CC BY 4.0</small>
          </p>
        </div>
      </section>

      {/* ------------------------------ Airfields ---------------------------- */}
      <section className="chapter chapter-airfields" id="airfields" aria-labelledby="airfields-title">
        <div className="container">
          <header className="chapter-head">
            <div data-reveal>
              <p className="eyebrow">
                <Centerline />
                Where you fly
              </p>
              <h2 id="airfields-title" className="chapter-title">
                Five fields.
                <br />
                Five moods.
              </h2>
            </div>
            <p className="chapter-lede" data-reveal data-reveal-delay="80">
              A Malwa plateau strip, an island field on the Arabian Sea, Delhi&apos;s vast concrete, Dubai&apos;s desert heat
              and a grey Thames Valley morning. Each layout is inspired by the real place and simplified for play.
            </p>
          </header>

          <div className="fields-layout">
            <figure className="fields-figure" data-reveal>
              <div className="fields-photo">
                <img
                  src="/images/a350-dusk.jpg"
                  alt="A Singapore Airlines Airbus A350 taxiing after landing in golden evening light at Sydney"
                  width={1800}
                  height={1200}
                  loading="lazy"
                  decoding="async"
                />
              </div>
              <figcaption>
                Singapore Airlines A350 taxiing after landing at Sydney
                <small>Photo: Benlisquare · CC BY-SA 4.0</small>
              </figcaption>
            </figure>

            <div className="fields-index" role="group" aria-label="Choose an airfield" data-reveal data-reveal-delay="100">
              {FEATURED_AIRPORTS.map((a, i) => {
                const active = a.id === field.id
                const rw = a.runways[0]
                return (
                  <button
                    key={a.id}
                    type="button"
                    className={`field-row ${active ? 'is-active' : ''}`}
                    aria-pressed={active}
                    onClick={() => setFieldId(a.id)}
                  >
                    <span className="field-row-num">0{i + 1}</span>
                    <span className="field-row-main">
                      <strong>{a.icao}</strong>
                      <span className="field-row-name">{a.name}</span>
                      <span className="field-row-place">
                        {a.city}, {a.country} · {a.description}
                      </span>
                    </span>
                    <span className="field-row-meta">
                      <span>
                        Runway {rw.designator[0]}/{rw.designator[1]}
                      </span>
                      <span>{rw.length.toLocaleString('en-US')} m</span>
                    </span>
                    <IconArrowRight size={16} className="field-row-arrow" />
                  </button>
                )
              })}
            </div>

            <article className="field-detail" key={field.id} aria-live="polite" data-reveal data-reveal-delay="160">
              <div className="field-detail-head">
                <div>
                  <p className="field-detail-kicker">
                    {field.icao} / {field.iata} · {field.city}
                  </p>
                  <h3>{field.name}</h3>
                </div>
                <span className="field-detail-elev">
                  Elevation {field.elevation.toLocaleString('en-US')} m · {Math.round(field.elevation * 3.28084).toLocaleString('en-US')} ft
                </span>
              </div>
              <p className="field-detail-copy">{field.longDescription}</p>
              <div className="field-detail-body">
                <div className="field-map">
                  <RunwayDiagram airport={field} />
                </div>
                <dl className="field-facts">
                  <div>
                    <dt>Runways</dt>
                    <dd>{field.runways.map((r) => `${r.designator[0]}/${r.designator[1]}`).join(' · ')}</dd>
                  </div>
                  <div>
                    <dt>Longest runway</dt>
                    <dd>{fieldLongest.toLocaleString('en-US')} m</dd>
                  </div>
                  {field.frequencies.slice(0, 2).map((f) => (
                    <div key={f.label}>
                      <dt>{f.label}</dt>
                      <dd>{f.value}</dd>
                    </div>
                  ))}
                </dl>
              </div>
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => onPlan({ airportId: field.id, mode: 'free', taskId: null })}
              >
                Plan from {field.city}
                <IconArrowRight size={16} />
              </button>
            </article>
          </div>
        </div>
      </section>

      {/* -------------------------------- Craft ------------------------------ */}
      <section className="chapter chapter-craft" id="simulation" aria-labelledby="craft-title">
        <div className="container craft-grid">
          <div className="craft-copy">
            <p className="eyebrow" data-reveal>
              <Centerline />
              Under the skin
            </p>
            <h2 id="craft-title" className="chapter-title" data-reveal data-reveal-delay="60">
              Every dial is wired
              <br />
              to the wing.
            </h2>
            <p className="craft-lede" data-reveal data-reveal-delay="100">
              There are no video loops and no canned replays. A custom flight model, a procedural world and a synthesised
              soundscape all react to the same stick in your hand.
            </p>

            <ol className="craft-list">
              <li data-reveal>
                <span className="craft-num">01</span>
                <div>
                  <h3>Flight model</h3>
                  <p>
                    Lift, drag, thrust and inertia are integrated in full 3D at 120 Hz. Energy bleeds in a steep turn, the
                    wing drops in a stall, and ground effect cushions the flare.
                  </p>
                </div>
              </li>
              <li data-reveal data-reveal-delay="70">
                <span className="craft-num">02</span>
                <div>
                  <h3>Instruments</h3>
                  <p>
                    A working analogue six-pack, engine and fuel gauges are wired straight into the flight model. The moving
                    map tracks your waypoints, the wind and the runway threshold.
                  </p>
                </div>
              </li>
              <li data-reveal data-reveal-delay="140">
                <span className="craft-num">03</span>
                <div>
                  <h3>Sound</h3>
                  <p>
                    Engine note, wind, rain, the stall horn and gear clunks are synthesised live in the browser. There are no
                    audio samples to load.
                  </p>
                </div>
              </li>
            </ol>
          </div>

          <aside className="craft-figure" data-reveal data-reveal-delay="120">
            <InstrumentsArt />
            <p className="craft-caption">Attitude and airspeed, read live from the flight model.</p>
            <dl className="craft-specs">
              <div>
                <dt>Integrated</dt>
                <dd>120 Hz</dd>
              </div>
              <div>
                <dt>Axes</dt>
                <dd>Six degrees of freedom</dd>
              </div>
              <div>
                <dt>Audio</dt>
                <dd>Web Audio, synthesised live</dd>
              </div>
            </dl>
          </aside>
        </div>
      </section>

      {/* ------------------------------ Ways to fly -------------------------- */}
      <section className="chapter chapter-ways" id="ways" aria-labelledby="ways-title">
        <div className="container">
          <header className="chapter-head">
            <div data-reveal>
              <p className="eyebrow">
                <Centerline />
                Ways to fly
              </p>
              <h2 id="ways-title" className="chapter-title">
                From your first lesson
                <br />
                to a night arrival.
              </h2>
            </div>
            <p className="chapter-lede" data-reveal data-reveal-delay="80">
              Take the controls with a checklist that ticks off as you fly, or set your own terms and chase a greaser on the
              debrief. Every mode is scored, logged and waiting on the apron.
            </p>
          </header>

          <div className="ways-list">
            {WAYS.map((w, i) => {
              const tasks = TASKS.filter((t) => t.mode === w.mode)
              const ModeIcon = MODE_ICON[w.mode]
              return (
                <article className="way-row" key={w.mode} data-reveal data-reveal-delay={i * 70}>
                  <div className="way-id">
                    <span className="way-num">0{i + 1}</span>
                    <span className="way-count">
                      {tasks.length} {w.kicker}
                    </span>
                  </div>
                  <div className="way-main">
                    <h3>{w.name}</h3>
                    <p>{w.copy}</p>
                  </div>
                  <ul className="way-tasks">
                    {tasks.map((t) => (
                      <li key={t.id}>
                        <ModeIcon size={14} />
                        {t.title}
                      </li>
                    ))}
                  </ul>
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm way-btn"
                    onClick={() => onPlan({ mode: w.mode, taskId: null })}
                  >
                    {w.action}
                    <IconArrowRight size={15} />
                  </button>
                </article>
              )
            })}
          </div>
        </div>
      </section>

      {/* --------------------------------- CTA ------------------------------- */}
      <section className="cta" aria-labelledby="cta-title">
        <div className="cta-scene scene" aria-hidden="true">
          <div className="scene-media" data-parallax="0.1">
            <img src="/images/hero-777-sun.jpg" alt="" width={1920} height={1124} loading="lazy" decoding="async" />
          </div>
        </div>
        <div className="cta-scrim" aria-hidden="true" />

        <div className="container cta-inner">
          <div className="cta-copy" data-reveal>
            <p className="eyebrow">
              <Centerline />
              Pre-flight complete
            </p>
            <h2 id="cta-title">Cleared for takeoff.</h2>
            <p>
              Pick an aircraft, an airfield and the sky you want. Your aircraft is already holding on the threshold, engine
              running.
            </p>
            <div className="cta-actions">
              <button type="button" className="btn btn-primary btn-lg" onClick={() => onPlan()}>
                Open flight planner
                <IconArrowRight size={17} />
              </button>
              <button type="button" className="hero-alt-link" onClick={() => onHangar()}>
                Open the hangar
                <IconArrowRight size={16} />
              </button>
            </div>
          </div>

          <p className="cta-credit" data-reveal data-reveal-delay="140">
            Boeing 777 crossing the sun
            <small>Photo: sebastien lebrigand · CC BY-SA 2.0</small>
          </p>

          <ul className="cta-conditions" data-reveal data-reveal-delay="100">
            <li>{AIRCRAFT.length} aircraft</li>
            <li>{AIRPORTS.length} airfields</li>
            <li>{WEATHER.length} weather systems</li>
            <li>Day and night lighting</li>
            <li>Keyboard, gamepad and touch</li>
          </ul>
        </div>
      </section>
    </div>
  )
}
