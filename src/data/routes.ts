import { AIRCRAFT, type AircraftId } from './aircraft'
import type { AirportId } from './airports'

/**
 * Simulator cross-country routes. Airport pairs and intermediate geographic
 * reference points are real places; the waypoints are placed along the route for
 * simulator navigation and are NOT surveyed airways, ATC fixes or an operational
 * flight plan. Distances are great-circle sums between the listed points and
 * durations/fuel are simple cruise estimates.
 */
export interface RouteWaypoint {
  name: string
  lat: number
  lon: number
  kind: 'airport' | 'enroute'
}

export interface SimulatorRoute {
  id: string
  name: string
  from: AirportId
  to: AirportId
  region: string
  description: string
  waypoints: RouteWaypoint[]
  distanceNm: number
  initialHeading: number
}

export const ROUTE_DATA_NOTE =
  'Simulator routes: real city pairs with geographic reference waypoints along the track. They are not real airways, ATC routes or operational flight plans. Distances are great-circle sums; times and fuel are cruise estimates.'

const R = 3440.065 // Earth radius in nautical miles
const rad = Math.PI / 180

function haversineNm(aLat: number, aLon: number, bLat: number, bLon: number): number {
  const dLat = (bLat - aLat) * rad
  const dLon = (bLon - aLon) * rad
  const s = Math.sin(dLat / 2) ** 2 + Math.cos(aLat * rad) * Math.cos(bLat * rad) * Math.sin(dLon / 2) ** 2
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(s)))
}

function bearingDeg(aLat: number, aLon: number, bLat: number, bLon: number): number {
  const y = Math.sin((bLon - aLon) * rad) * Math.cos(bLat * rad)
  const x = Math.cos(aLat * rad) * Math.sin(bLat * rad) - Math.sin(aLat * rad) * Math.cos(bLat * rad) * Math.cos((bLon - aLon) * rad)
  return ((Math.atan2(y, x) / rad) + 360) % 360
}

type RawRoute = Omit<SimulatorRoute, 'distanceNm' | 'initialHeading'>

const RAW_ROUTES: RawRoute[] = [
  {
    id: 'vaid-vabb',
    name: 'Indore to Mumbai',
    from: 'VAID',
    to: 'VABB',
    region: 'Central India · Deccan crossing',
    description: 'Off the Malwa plateau, south-west over the Deccan trap country and the Western Ghats to the Arabian Sea coast.',
    waypoints: [
      { name: 'Indore VAID', lat: 22.7238, lon: 75.8011, kind: 'airport' },
      { name: 'Dhule', lat: 20.9042, lon: 74.7749, kind: 'enroute' },
      { name: 'Nashik', lat: 19.9975, lon: 73.7898, kind: 'enroute' },
      { name: 'Mumbai VABB', lat: 19.0887, lon: 72.8679, kind: 'airport' },
    ],
  },
  {
    id: 'vaid-vidp',
    name: 'Indore to Delhi',
    from: 'VAID',
    to: 'VIDP',
    region: 'Malwa plateau · North Indian plains',
    description: 'North past Ujjain and Kota, over the Chambal country and Rajasthan to the Yamuna plain.',
    waypoints: [
      { name: 'Indore VAID', lat: 22.7238, lon: 75.8011, kind: 'airport' },
      { name: 'Ujjain', lat: 23.1765, lon: 75.7885, kind: 'enroute' },
      { name: 'Kota', lat: 25.2138, lon: 75.8648, kind: 'enroute' },
      { name: 'Jaipur', lat: 26.9124, lon: 75.7873, kind: 'enroute' },
      { name: 'Delhi VIDP', lat: 28.5562, lon: 77.1, kind: 'airport' },
    ],
  },
  {
    id: 'vabb-vobl',
    name: 'Mumbai to Bengaluru',
    from: 'VABB',
    to: 'VOBL',
    region: 'West coast · Deccan plateau',
    description: 'South-east over the Sahyadri range, across the Deccan plateau via Hubballi to Bengaluru.',
    waypoints: [
      { name: 'Mumbai VABB', lat: 19.0887, lon: 72.8679, kind: 'airport' },
      { name: 'Pune', lat: 18.5204, lon: 73.8567, kind: 'enroute' },
      { name: 'Kolhapur', lat: 16.705, lon: 74.2433, kind: 'enroute' },
      { name: 'Hubballi', lat: 15.3647, lon: 75.124, kind: 'enroute' },
      { name: 'Bengaluru VOBL', lat: 13.1989, lon: 77.7068, kind: 'airport' },
    ],
  },
  {
    id: 'vidp-omdb',
    name: 'Delhi to Dubai',
    from: 'VIDP',
    to: 'OMDB',
    region: 'South Asia · Arabian Sea · Gulf',
    description: 'South-west across Rajasthan and Sindh, along the Makran coast and over the Gulf of Oman to the Gulf.',
    waypoints: [
      { name: 'Delhi VIDP', lat: 28.5562, lon: 77.1, kind: 'airport' },
      { name: 'Jaipur', lat: 26.9124, lon: 75.7873, kind: 'enroute' },
      { name: 'Ahmedabad', lat: 23.0225, lon: 72.5714, kind: 'enroute' },
      { name: 'Karachi', lat: 24.8607, lon: 67.0011, kind: 'enroute' },
      { name: 'Gwadar', lat: 25.1264, lon: 62.3225, kind: 'enroute' },
      { name: 'Dubai OMDB', lat: 25.2532, lon: 55.3657, kind: 'airport' },
    ],
  },
  {
    id: 'omdb-egll',
    name: 'Dubai to London',
    from: 'OMDB',
    to: 'EGLL',
    region: 'Gulf · Mesopotamia · Anatolia · Europe',
    description: 'North-west over the Gulf, through Mesopotamia and Anatolia, across central Europe to the Thames valley.',
    waypoints: [
      { name: 'Dubai OMDB', lat: 25.2532, lon: 55.3657, kind: 'airport' },
      { name: 'Kuwait City', lat: 29.3759, lon: 47.9774, kind: 'enroute' },
      { name: 'Baghdad', lat: 33.3152, lon: 44.3661, kind: 'enroute' },
      { name: 'Ankara', lat: 39.9334, lon: 32.8597, kind: 'enroute' },
      { name: 'Istanbul', lat: 41.0082, lon: 28.9784, kind: 'enroute' },
      { name: 'Vienna', lat: 48.2082, lon: 16.3738, kind: 'enroute' },
      { name: 'Frankfurt', lat: 50.1109, lon: 8.6821, kind: 'enroute' },
      { name: 'London EGLL', lat: 51.47, lon: -0.4543, kind: 'airport' },
    ],
  },
  {
    id: 'wsss-vhhh',
    name: 'Singapore to Hong Kong',
    from: 'WSSS',
    to: 'VHHH',
    region: 'South China Sea · Indochina coast',
    description: 'North-east across the South China Sea, tracking the Vietnamese coast via Da Nang and Hainan to Hong Kong.',
    waypoints: [
      { name: 'Singapore WSSS', lat: 1.3644, lon: 103.9915, kind: 'airport' },
      { name: 'Ho Chi Minh City', lat: 10.8231, lon: 106.6297, kind: 'enroute' },
      { name: 'Da Nang', lat: 16.0544, lon: 108.2022, kind: 'enroute' },
      { name: 'Sanya', lat: 18.2528, lon: 109.5119, kind: 'enroute' },
      { name: 'Hong Kong VHHH', lat: 22.308, lon: 113.9185, kind: 'airport' },
    ],
  },
  {
    id: 'kjfk-klax',
    name: 'New York to Los Angeles',
    from: 'KJFK',
    to: 'KLAX',
    region: 'Continental United States',
    description: 'Coast to coast: over the Midwest, the Great Plains and the Rockies, then across the Mojave to the Pacific.',
    waypoints: [
      { name: 'New York KJFK', lat: 40.6398, lon: -73.7789, kind: 'airport' },
      { name: 'Columbus', lat: 39.9612, lon: -82.9988, kind: 'enroute' },
      { name: 'Indianapolis', lat: 39.7684, lon: -86.1581, kind: 'enroute' },
      { name: 'St. Louis', lat: 38.627, lon: -90.1994, kind: 'enroute' },
      { name: 'Kansas City', lat: 39.0997, lon: -94.5786, kind: 'enroute' },
      { name: 'Denver', lat: 39.7392, lon: -104.9903, kind: 'enroute' },
      { name: 'Grand Junction', lat: 39.0639, lon: -108.5506, kind: 'enroute' },
      { name: 'Las Vegas', lat: 36.1699, lon: -115.1398, kind: 'enroute' },
      { name: 'Los Angeles KLAX', lat: 33.9425, lon: -118.4081, kind: 'airport' },
    ],
  },
]

export const ROUTES: SimulatorRoute[] = RAW_ROUTES.map((r) => {
  let distanceNm = 0
  for (let i = 1; i < r.waypoints.length; i++) {
    const a = r.waypoints[i - 1]
    const b = r.waypoints[i]
    distanceNm += haversineNm(a.lat, a.lon, b.lat, b.lon)
  }
  const a = r.waypoints[0]
  const b = r.waypoints[1]
  return {
    ...r,
    distanceNm: Math.round(distanceNm),
    initialHeading: Math.round(bearingDeg(a.lat, a.lon, b.lat, b.lon)),
  }
})

export function getRoute(id: string | null | undefined): SimulatorRoute | null {
  if (!id) return null
  return ROUTES.find((r) => r.id === id) ?? null
}

export interface RouteEstimate {
  hours: number
  fuelUnits: number
  fuelPct: number
  withinRange: boolean
  /** Total fuel capacity is less than the cruise estimate. */
  needsFuelStop: boolean
}

/** Simple cruise estimate for the selected aircraft. */
export function routeEstimate(route: SimulatorRoute, aircraftId: AircraftId): RouteEstimate {
  const spec = AIRCRAFT.find((a) => a.id === aircraftId) ?? AIRCRAFT[0]
  const cruiseMs = Math.max(20, spec.cruiseSpeed)
  const hours = route.distanceNm / (cruiseMs * 1.94384)
  const fuelUnits = Math.round(spec.fuelBurn * hours * 3600)
  const fuelPct = spec.fuelCapacity > 0 ? (fuelUnits / spec.fuelCapacity) * 100 : 0
  return {
    hours,
    fuelUnits,
    fuelPct,
    withinRange: route.distanceNm <= spec.range,
    needsFuelStop: fuelUnits > spec.fuelCapacity,
  }
}

/** Aircraft with enough range for the route (for suggestions in the planner). */
export function aircraftForRoute(route: SimulatorRoute): AircraftId[] {
  return AIRCRAFT.filter((a) => routeEstimate(route, a.id).withinRange).map((a) => a.id)
}

export function formatDuration(hours: number): string {
  const totalMin = Math.round(hours * 60)
  if (totalMin < 60) return `${totalMin} min`
  const h = Math.floor(totalMin / 60)
  const m = totalMin % 60
  return m ? `${h} h ${m} min` : `${h} h`
}

/**
 * Convert route waypoints to local simulator metres relative to the departure
 * airport (x east, z south) on a flat tangent plane. Good enough at these scales
 * for moving-map guidance and autopilot NAV tracking.
 */
export function routeToLocal(
  route: SimulatorRoute,
  originLat: number,
  originLon: number,
): { name: string; kind: 'airport' | 'enroute'; x: number; z: number; lat: number; lon: number }[] {
  const mPerLat = 111320
  const mPerLon = 111320 * Math.cos((originLat * rad))
  return route.waypoints.map((w) => ({
    name: w.name,
    kind: w.kind,
    lat: w.lat,
    lon: w.lon,
    x: (w.lon - originLon) * mPerLon,
    z: -(w.lat - originLat) * mPerLat,
  }))
}
