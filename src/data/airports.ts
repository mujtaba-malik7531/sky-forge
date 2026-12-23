import { REAL_AIRPORTS, type RealAirport } from './airportsReal'

export type AirportId =
  | 'VAID' | 'VABB' | 'VIDP' | 'OMDB' | 'EGLL'
  | 'VOBL' | 'VOHS' | 'VOMM' | 'OMAA' | 'WSSS'
  | 'KJFK' | 'KSFO' | 'KLAX' | 'VHHH'
  | 'RJTT' | 'LFPG' | 'EDDF' | 'EHAM' | 'LSZH' | 'KATL'
  | 'KDEN' | 'YSSY' | 'FAOR' | 'SBGR' | 'CYYZ' | 'VECC' | 'VAAH'

export type Biome = 'central-india' | 'coastal-tropical' | 'north-india' | 'desert' | 'temperate'

export interface AirportRunway {
  designator: [string, string]
  heading: number
  length: number
  width: number
  /** visual offset from the primary runway, metres (x east, z south) */
  offset: { x: number; z: number }
  primary?: boolean
}

export interface AirportSpec {
  id: AirportId
  icao: string
  iata: string
  name: string
  city: string
  country: string
  /** ISO 3166-2 subdivision code from the real dataset (for example IN-MP). */
  region: string
  elevation: number
  lat: number
  lon: number
  utcOffset: number
  biome: Biome
  seed: number
  seaLevel: number
  hasSea: boolean
  flatRadius: number
  runways: AirportRunway[]
  frequencies: { label: string; value: string }[]
  description: string
  longDescription: string
  terminalSide: 1 | -1
  treeDensity: number
  mountainHeight: number
  waterColor: string
  groundTint: string
  rockTint: string
  skyTint: string
  /** Bearing (deg) toward open sea, if any */
  coastDirection?: number
  coastDistance?: number
  /** Shown on the landing page's featured airfield index. */
  featured?: boolean
}

export const AIRPORT_DATA_NOTE =
  'Airport names, codes, elevation and runway layout come from OurAirports (public domain). Terrain, buildings and vegetation are procedural simulator scenery.'

const CURATED: AirportSpec[] = [
  {
    id: 'VAID',
    icao: 'VAID',
    iata: 'IDR',
    name: 'Devi Ahilya Bai Holkar Airport',
    city: 'Indore',
    country: 'India',
    region: 'IN-MP',
    elevation: 564,
    lat: 22.7238,
    lon: 75.8011,
    utcOffset: 5.5,
    biome: 'central-india',
    seed: 1341,
    seaLevel: 548,
    hasSea: false,
    flatRadius: 1450,
    runways: [{ designator: ['07', '25'], heading: 70, length: 2754, width: 45, offset: { x: 0, z: 0 }, primary: true }],
    frequencies: [
      { label: 'TWR', value: '118.100' },
      { label: 'GND', value: '121.700' },
      { label: 'ATIS', value: '127.250' },
    ],
    description: 'Malwa plateau · 1,850 ft',
    longDescription:
      'A single-runway regional field on the Malwa plateau. Warm, hazy afternoons, scattered cumulus over the Vindhyas and a long, forgiving 07 approach.',
    terminalSide: 1,
    treeDensity: 0.55,
    mountainHeight: 620,
    waterColor: '#4d6b63',
    groundTint: '#7c7a4e',
    rockTint: '#8a7c63',
    skyTint: '#c8b98f',
    featured: true,
  },
  {
    id: 'VABB',
    icao: 'VABB',
    iata: 'BOM',
    name: 'Chhatrapati Shivaji Maharaj Intl.',
    city: 'Mumbai',
    country: 'India',
    region: 'IN-MH',
    elevation: 12,
    lat: 19.0887,
    lon: 72.8679,
    utcOffset: 5.5,
    biome: 'coastal-tropical',
    seed: 2207,
    seaLevel: 0,
    hasSea: true,
    flatRadius: 1700,
    runways: [
      { designator: ['09', '27'], heading: 90, length: 3660, width: 45, offset: { x: 0, z: 0 }, primary: true },
      { designator: ['14', '32'], heading: 140, length: 2871, width: 45, offset: { x: -720, z: 540 } },
    ],
    frequencies: [
      { label: 'TWR', value: '118.100' },
      { label: 'GND', value: '121.900' },
      { label: 'ATIS', value: '126.400' },
    ],
    description: 'Arabian Sea coast · 40 ft',
    longDescription:
      'An island field hemmed by water and dense city. Crosswind off the Arabian Sea, monsoon haze and a demanding 27 threshold over the creek.',
    terminalSide: -1,
    treeDensity: 0.7,
    mountainHeight: 380,
    waterColor: '#2f5963',
    groundTint: '#5e7245',
    rockTint: '#776f5e',
    skyTint: '#b9c6c0',
    coastDirection: 265,
    coastDistance: 3100,
    featured: true,
  },
  {
    id: 'VIDP',
    icao: 'VIDP',
    iata: 'DEL',
    name: 'Indira Gandhi International',
    city: 'Delhi',
    country: 'India',
    region: 'IN-DL',
    elevation: 237,
    lat: 28.5562,
    lon: 77.1,
    utcOffset: 5.5,
    biome: 'north-india',
    seed: 3319,
    seaLevel: 214,
    hasSea: false,
    flatRadius: 2100,
    runways: [
      { designator: ['10', '28'], heading: 100, length: 4430, width: 60, offset: { x: 0, z: 0 }, primary: true },
      { designator: ['09', '27'], heading: 90, length: 3810, width: 60, offset: { x: 0, z: 2100 } },
    ],
    frequencies: [
      { label: 'TWR', value: '118.100' },
      { label: 'GND', value: '121.900' },
      { label: 'ATIS', value: '127.650' },
    ],
    description: 'Indo-Gangetic plain · 777 ft',
    longDescription:
      'One of the busiest airports in Asia. Vast concrete aprons, long 4,430 m runways and winter smog that compresses visibility to a few kilometres.',
    terminalSide: 1,
    treeDensity: 0.35,
    mountainHeight: 260,
    waterColor: '#4c6258',
    groundTint: '#87815c',
    rockTint: '#8e826c',
    skyTint: '#c5bda6',
    featured: true,
  },
  {
    id: 'OMDB',
    icao: 'OMDB',
    iata: 'DXB',
    name: 'Dubai International',
    city: 'Dubai',
    country: 'UAE',
    region: 'AE-DU',
    elevation: 19,
    lat: 25.2532,
    lon: 55.3657,
    utcOffset: 4,
    biome: 'desert',
    seed: 4817,
    seaLevel: 0,
    hasSea: true,
    flatRadius: 2400,
    runways: [
      { designator: ['12L', '30R'], heading: 120, length: 4000, width: 60, offset: { x: 0, z: 0 }, primary: true },
      { designator: ['12R', '30L'], heading: 120, length: 4000, width: 60, offset: { x: -760, z: 0 } },
    ],
    frequencies: [
      { label: 'TWR', value: '118.750' },
      { label: 'GND', value: '121.650' },
      { label: 'ATIS', value: '131.700' },
    ],
    description: 'Persian Gulf coast · 62 ft',
    longDescription:
      'A desert megahub on the Gulf. Blown sand, extreme heat and sea breeze convergence make density altitude and crosswinds part of every departure.',
    terminalSide: 1,
    treeDensity: 0.06,
    mountainHeight: 420,
    waterColor: '#2d6c78',
    groundTint: '#b39a6b',
    rockTint: '#9b7f58',
    skyTint: '#d8c49b',
    coastDirection: 320,
    coastDistance: 5200,
    featured: true,
  },
  {
    id: 'EGLL',
    icao: 'EGLL',
    iata: 'LHR',
    name: 'London Heathrow',
    city: 'London',
    country: 'United Kingdom',
    region: 'GB-ENG',
    elevation: 25,
    lat: 51.47,
    lon: -0.4543,
    utcOffset: 0,
    biome: 'temperate',
    seed: 5923,
    seaLevel: 0,
    hasSea: true,
    flatRadius: 1900,
    runways: [
      { designator: ['09L', '27R'], heading: 90, length: 3902, width: 50, offset: { x: 0, z: 0 }, primary: true },
      { designator: ['09R', '27L'], heading: 90, length: 3660, width: 50, offset: { x: 0, z: 1480 } },
    ],
    frequencies: [
      { label: 'TWR', value: '118.500' },
      { label: 'GND', value: '121.900' },
      { label: 'ATIS', value: '128.075' },
    ],
    description: 'Thames Valley · 83 ft',
    longDescription:
      'Low cloud, stiff westerlies and the busiest two-runway operation in Europe. A grey, textured sky and a 27R approach over west London.',
    terminalSide: -1,
    treeDensity: 0.75,
    mountainHeight: 300,
    waterColor: '#3f5a61',
    groundTint: '#5c7444',
    rockTint: '#79766b',
    skyTint: '#aeb8bd',
    coastDirection: 80,
    coastDistance: 10500,
    featured: true,
  },
]

interface SceneryProfile {
  biome: Biome
  hasSea: boolean
  coastDirection?: number
  coastDistance?: number
  seaOffset?: number
  terminalSide: 1 | -1
  treeDensity: number
  mountainHeight: number
  waterColor: string
  groundTint: string
  rockTint: string
  skyTint: string
  description: string
  longDescription: string
}

const COASTAL_INDIA = {
  biome: 'coastal-tropical' as Biome,
  waterColor: '#2f5963',
  groundTint: '#5b7343',
  rockTint: '#776f5e',
  skyTint: '#b7c7c4',
}

const PLATEAU_INDIA = {
  biome: 'central-india' as Biome,
  waterColor: '#4d6b63',
  groundTint: '#6d7a4c',
  rockTint: '#8a7c63',
  skyTint: '#c6bda6',
}

const TEMPERATE = {
  biome: 'temperate' as Biome,
  waterColor: '#3d5861',
  groundTint: '#5c7445',
  rockTint: '#787a70',
  skyTint: '#aab5bd',
}

const SCENERY: Record<string, SceneryProfile> = {
  VOBL: {
    ...PLATEAU_INDIA,
    hasSea: false,
    seaOffset: -22,
    terminalSide: 1,
    treeDensity: 0.45,
    mountainHeight: 460,
    description: 'Deccan plateau · 3,000 ft',
    longDescription:
      'Two parallel 4,000 m runways on the Deccan plateau above Bengaluru. Warm days, a long 09L approach and scattered afternoon build-ups. Terrain and buildings are procedural.',
  },
  VOHS: {
    ...PLATEAU_INDIA,
    biome: 'north-india',
    groundTint: '#7d7f55',
    rockTint: '#8c806a',
    skyTint: '#c8c0a8',
    hasSea: false,
    seaOffset: -18,
    terminalSide: 1,
    treeDensity: 0.3,
    mountainHeight: 380,
    description: 'Telangana plateau · 2,000 ft',
    longDescription:
      'Parallel north and south runways serving Hyderabad, with dry scrubland, granite outcrops on the horizon and hot afternoon thermals. Terrain and buildings are procedural.',
  },
  VOMM: {
    ...COASTAL_INDIA,
    hasSea: true,
    coastDirection: 90,
    coastDistance: 1500,
    terminalSide: 1,
    treeDensity: 0.55,
    mountainHeight: 220,
    description: 'Coromandel coast · 52 ft',
    longDescription:
      'A cross-runway pair on the Bay of Bengal. Humid sea air, monsoon rain and a 07 threshold that reaches out toward the water. Terrain and buildings are procedural.',
  },
  OMAA: {
    ...COASTAL_INDIA,
    biome: 'desert',
    waterColor: '#2d6c78',
    groundTint: '#b59c6c',
    rockTint: '#9b7f58',
    skyTint: '#d8c49b',
    hasSea: true,
    coastDirection: 330,
    coastDistance: 2800,
    terminalSide: -1,
    treeDensity: 0.05,
    mountainHeight: 380,
    description: 'Abu Dhabi coast · 88 ft',
    longDescription:
      'Twin 4,100 m runways beside the Gulf, surrounded by pale sand and coastal flats. Heat haze and blown sand are the signature conditions. Terrain and buildings are procedural.',
  },
  WSSS: {
    ...COASTAL_INDIA,
    groundTint: '#4f7042',
    skyTint: '#b3c8c8',
    hasSea: true,
    coastDirection: 120,
    coastDistance: 1600,
    terminalSide: 1,
    treeDensity: 0.85,
    mountainHeight: 180,
    description: 'Strait of Singapore · 22 ft',
    longDescription:
      'Three parallel 4,000 m runways on the eastern tip of Singapore. Dense equatorial rain, sea breeze convergence and very low visibility in monsoon squalls. Terrain and buildings are procedural.',
  },
  KJFK: {
    ...TEMPERATE,
    waterColor: '#37525d',
    skyTint: '#afbcc4',
    hasSea: true,
    coastDirection: 190,
    coastDistance: 1500,
    terminalSide: -1,
    treeDensity: 0.5,
    mountainHeight: 120,
    description: 'Jamaica Bay · 13 ft',
    longDescription:
      'Four intersecting runways on the edge of Jamaica Bay. Atlantic crosswinds, winter nor\u2019easters and a busy 13R/31L departure corridor. Terrain and buildings are procedural.',
  },
  KSFO: {
    ...TEMPERATE,
    waterColor: '#315b67',
    skyTint: '#b6c2c8',
    groundTint: '#7c7f58',
    hasSea: true,
    coastDirection: 80,
    coastDistance: 1200,
    terminalSide: 1,
    treeDensity: 0.35,
    mountainHeight: 280,
    description: 'San Francisco Bay · 13 ft',
    longDescription:
      'Parallel 28 runways built out over the bay, with coastal fog rolling in through the Golden Gate and brisk afternoon sea breezes. Terrain and buildings are procedural.',
  },
  KLAX: {
    ...TEMPERATE,
    waterColor: '#2f5f6e',
    groundTint: '#83805a',
    rockTint: '#8b806c',
    skyTint: '#c2c6c2',
    hasSea: true,
    coastDirection: 250,
    coastDistance: 1100,
    terminalSide: 1,
    treeDensity: 0.22,
    mountainHeight: 320,
    description: 'Pacific coast · 125 ft',
    longDescription:
      'Four runways on a coastal shelf west of Los Angeles, framed by hills and the Pacific. Marine layer mornings and warm Santa Ana crosswinds. Terrain and buildings are procedural.',
  },
  VHHH: {
    ...COASTAL_INDIA,
    groundTint: '#55704a',
    skyTint: '#b9c7c7',
    hasSea: true,
    coastDirection: 250,
    coastDistance: 1700,
    terminalSide: 1,
    treeDensity: 0.55,
    mountainHeight: 760,
    description: 'Lantau Island · 28 ft',
    longDescription:
      'Three parallel 3,800 m runways on reclaimed land between Lantau and the New Territories. Typhoon-season squalls, heavy rain and steep green ridges behind the field. Terrain and buildings are procedural.',
  },
  RJTT: {
    ...TEMPERATE,
    waterColor: '#335c68',
    skyTint: '#b4c1c9',
    hasSea: true,
    coastDirection: 110,
    coastDistance: 1000,
    terminalSide: 1,
    treeDensity: 0.5,
    mountainHeight: 520,
    description: 'Tokyo Bay · 21 ft',
    longDescription:
      'Four runways along the western shore of Tokyo Bay. Humid summers, clear winter visibility and a striking view of the bay at night. Terrain and buildings are procedural.',
  },
  LFPG: {
    ...TEMPERATE,
    hasSea: false,
    seaOffset: -24,
    terminalSide: 1,
    treeDensity: 0.6,
    mountainHeight: 220,
    description: 'Picardy plain · 392 ft',
    longDescription:
      'Four long runway pairs spread across the flat Paris basin. Layered cloud, westerly winds and wide grassy clearways between the strips. Terrain and buildings are procedural.',
  },
  EDDF: {
    ...TEMPERATE,
    hasSea: false,
    seaOffset: -22,
    terminalSide: -1,
    treeDensity: 0.65,
    mountainHeight: 360,
    description: 'Rhine-Main plain · 364 ft',
    longDescription:
      'Three parallel east-west runways plus the north-south strip, set between the Taunus hills and the Rhine forest. Changeable weather in every season. Terrain and buildings are procedural.',
  },
  EHAM: {
    ...TEMPERATE,
    waterColor: '#405c66',
    skyTint: '#a8b6bf',
    hasSea: true,
    coastDirection: 290,
    coastDistance: 9000,
    terminalSide: 1,
    treeDensity: 0.6,
    mountainHeight: 90,
    description: 'North Sea lowlands · -11 ft',
    longDescription:
      'Six runways scattered across reclaimed polder land, with strong North Sea winds and fast-moving showers off the coast. Terrain and buildings are procedural.',
  },
  LSZH: {
    ...TEMPERATE,
    groundTint: '#566f45',
    rockTint: '#7d7b72',
    skyTint: '#b3c0c9',
    hasSea: false,
    seaOffset: -24,
    terminalSide: 1,
    treeDensity: 0.62,
    mountainHeight: 1900,
    description: 'Swiss plateau · 1,416 ft',
    longDescription:
      'Three runways in the valley between the Alps and the Jura. Snow-capped ridges ring the horizon and cold air drains down the slopes at night. Terrain and buildings are procedural.',
  },
  KATL: {
    ...TEMPERATE,
    waterColor: '#3d5c5a',
    groundTint: '#5c7449',
    skyTint: '#b2bcbc',
    hasSea: false,
    seaOffset: -30,
    terminalSide: 1,
    treeDensity: 0.8,
    mountainHeight: 220,
    description: 'Piedmont · 1,026 ft',
    longDescription:
      'Five parallel runways in two east-west pairs plus a crosswind strip, surrounded by dense Georgia pine forest. Terrain and buildings are procedural.',
  },
  KDEN: {
    ...TEMPERATE,
    skyTint: '#c9c4b0',
    groundTint: '#9a8b5f',
    rockTint: '#94836b',
    hasSea: false,
    seaOffset: -26,
    terminalSide: 1,
    treeDensity: 0.18,
    mountainHeight: 2100,
    description: 'High plains · 5,434 ft',
    longDescription:
      'Wide-spaced runways on the Colorado high plains with the Front Range rising to the west. Thin air, long takeoff rolls and sudden wind shifts. Terrain and buildings are procedural.',
  },
  YSSY: {
    ...TEMPERATE,
    waterColor: '#2e6270',
    groundTint: '#737a4c',
    skyTint: '#b9c9cf',
    hasSea: true,
    coastDirection: 110,
    coastDistance: 1300,
    terminalSide: 1,
    treeDensity: 0.32,
    mountainHeight: 180,
    description: 'Botany Bay · 21 ft',
    longDescription:
      'Three runways reaching into Botany Bay, with the 16R threshold built over the water. Bright southern light and a brisk nor\u2019easter in summer. Terrain and buildings are procedural.',
  },
  FAOR: {
    ...TEMPERATE,
    skyTint: '#c3c3b4',
    groundTint: '#8a8257',
    rockTint: '#837766',
    waterColor: '#4a6460',
    hasSea: false,
    seaOffset: -30,
    terminalSide: 1,
    treeDensity: 0.32,
    mountainHeight: 260,
    description: 'Highveld · 5,558 ft',
    longDescription:
      'Two long parallel north-south runways on the open Highveld. High density altitude, dry winter air and fast-moving afternoon thunderstorms in summer. Terrain and buildings are procedural.',
  },
  SBGR: {
    ...COASTAL_INDIA,
    biome: 'coastal-tropical',
    groundTint: '#55704a',
    skyTint: '#b9c6c4',
    hasSea: false,
    seaOffset: -26,
    terminalSide: 1,
    treeDensity: 0.62,
    mountainHeight: 640,
    description: 'Atlantic plateau · 2,459 ft',
    longDescription:
      'Parallel east-west runways on the plateau above São Paulo, with green hills inland and Atlantic weather systems sweeping in from the coast. Terrain and buildings are procedural.',
  },
  CYYZ: {
    ...TEMPERATE,
    skyTint: '#adb8c0',
    hasSea: false,
    seaOffset: -28,
    terminalSide: 1,
    treeDensity: 0.55,
    mountainHeight: 160,
    description: 'Lake Ontario · 569 ft',
    longDescription:
      'Five runways in two intersecting directions on the northwestern shore of Lake Ontario. Cold winters, lake-effect snow and gusty autumn winds. Terrain and buildings are procedural.',
  },
  VECC: {
    ...COASTAL_INDIA,
    groundTint: '#597548',
    skyTint: '#bec7c2',
    hasSea: false,
    seaOffset: -16,
    terminalSide: 1,
    treeDensity: 0.65,
    mountainHeight: 120,
    description: 'Ganges delta · 9 ft',
    longDescription:
      'Twin north-south runways beside the Hooghly in the Ganges delta. Dense monsoon cloud, heat and humidity, with winter fog patches at dawn. Terrain and buildings are procedural.',
  },
  VAAH: {
    ...PLATEAU_INDIA,
    biome: 'desert',
    groundTint: '#a8946a',
    rockTint: '#98825f',
    skyTint: '#d0c5a8',
    waterColor: '#557066',
    hasSea: false,
    seaOffset: -15,
    terminalSide: 1,
    treeDensity: 0.18,
    mountainHeight: 180,
    description: 'Sabarmati plains · 189 ft',
    longDescription:
      'A single 3,505 m runway in the dry plains of Gujarat. Hot, dusty afternoons and hazy mornings with low crosswind turbulence. Terrain and buildings are procedural.',
  },
}

function seedFromIcao(icao: string): number {
  let h = 17
  for (let i = 0; i < icao.length; i++) h = (h * 31 + icao.charCodeAt(i)) >>> 0
  return 1000 + (h % 8000)
}

function fromReal(real: RealAirport, p: SceneryProfile): AirportSpec {
  const seaOffset = p.seaOffset ?? -18
  return {
    id: real.icao as AirportId,
    icao: real.icao,
    iata: real.iata,
    name: real.name,
    city: real.city.split(',')[0].split(' (')[0],
    country: real.country,
    region: real.region,
    elevation: real.elevation,
    lat: real.lat,
    lon: real.lon,
    utcOffset: real.utcOffset,
    biome: p.biome,
    seed: seedFromIcao(real.icao),
    seaLevel: p.hasSea ? 0 : real.elevation + seaOffset,
    hasSea: p.hasSea,
    flatRadius: real.flatRadius,
    runways: real.runways.map((r) => ({
      designator: [r.designator[0], r.designator[1]] as [string, string],
      heading: r.heading,
      length: r.length,
      width: r.width,
      offset: { x: r.offset.x, z: r.offset.z },
      primary: r.primary,
    })),
    frequencies: [],
    description: p.description,
    longDescription: p.longDescription,
    terminalSide: p.terminalSide,
    treeDensity: p.treeDensity,
    mountainHeight: p.mountainHeight,
    waterColor: p.waterColor,
    groundTint: p.groundTint,
    rockTint: p.rockTint,
    skyTint: p.skyTint,
    coastDirection: p.coastDirection,
    coastDistance: p.coastDistance,
  }
}

const curatedIds = new Set(CURATED.map((a) => a.id))
const generated: AirportSpec[] = []
for (const real of REAL_AIRPORTS) {
  if (curatedIds.has(real.icao as AirportId)) continue
  const profile = SCENERY[real.icao]
  if (!profile) continue
  generated.push(fromReal(real, profile))
}

export const AIRPORTS: AirportSpec[] = [...CURATED, ...generated]

/** Featured airfields shown on the landing page index. */
export const FEATURED_AIRPORTS: AirportSpec[] = AIRPORTS.filter((a) => a.featured)

export const getAirport = (id: AirportId): AirportSpec =>
  AIRPORTS.find((a) => a.id === id) ?? AIRPORTS[0]

/** Case-insensitive search across ICAO, IATA, name, city, country and region. */
export function searchAirports(query: string): AirportSpec[] {
  const q = query.trim().toLowerCase()
  if (!q) return AIRPORTS
  return AIRPORTS.filter((a) =>
    [a.icao, a.iata, a.name, a.city, a.country, a.region].some((v) => v.toLowerCase().includes(q)),
  )
}
