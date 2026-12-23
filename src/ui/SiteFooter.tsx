import { AIRCRAFT, type AircraftId } from '../data/aircraft'
import { AIRPORTS, type AirportId } from '../data/airports'
import { Logo } from './Brand'
import { PHOTO_CREDITS } from './photos'

interface Props {
  onHome: () => void
  onHangar: (aircraftId?: AircraftId) => void
  onPlanner: () => void
  onPlanFrom: (airportId: AirportId) => void
  onSelectAircraft: (aircraftId: AircraftId) => void
}

export function SiteFooter({ onHome, onHangar, onPlanner, onPlanFrom, onSelectAircraft }: Props) {
  const year = new Date().getFullYear()

  return (
    <footer className="site-footer">
      <div className="container footer-top">
        <div className="footer-brand">
          <Logo />
          <p className="footer-tagline">
            A complete flight simulator in your browser. Three aircraft, five airfields and a sky that answers back.
          </p>
          <p className="footer-note">Flight model, scenery and sound are all generated on your device.</p>
        </div>

        <nav className="footer-nav" aria-label="Footer">
          <div className="footer-col">
            <h3>Fly</h3>
            <button type="button" onClick={onPlanner}>
              Plan a flight
            </button>
            <button type="button" onClick={() => onHangar()}>
              Browse the hangar
            </button>
            <button type="button" onClick={onHome}>
              Overview
            </button>
          </div>
          <div className="footer-col">
            <h3>Aircraft</h3>
            {AIRCRAFT.map((a) => (
              <button key={a.id} type="button" onClick={() => onSelectAircraft(a.id)}>
                {a.shortName}
              </button>
            ))}
          </div>
          <div className="footer-col">
            <h3>Airfields</h3>
            {AIRPORTS.map((a) => (
              <button key={a.id} type="button" onClick={() => onPlanFrom(a.id)}>
                {a.city} <span>{a.icao}</span>
              </button>
            ))}
          </div>
        </nav>
      </div>

      <div className="container footer-credits">
        <span className="footer-credits-label">Photography</span>
        <div className="footer-credits-body">
          <ul>
            {PHOTO_CREDITS.map((c) => (
              <li key={c.file}>
                <a href={c.source} target="_blank" rel="noreferrer">
                  {c.subject}
                </a>{' '}
                by {c.author} ·{' '}
                <a href={c.licenseUrl} target="_blank" rel="noreferrer">
                  {c.license}
                </a>
              </li>
            ))}
          </ul>
          <p className="footer-credits-note">Sourced from Wikimedia Commons, resized and cropped for layout.</p>
        </div>
      </div>

      <div className="container footer-base">
        <span>© {year} SkyForge. Built with Three.js, React and Web Audio.</span>
        <span>Made for keyboard, gamepad and touch.</span>
      </div>
    </footer>
  )
}
