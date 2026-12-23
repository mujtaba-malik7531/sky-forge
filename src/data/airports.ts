export type AirportId = 'VAID' | 'VABB' | 'VIDP' | 'OMDB' | 'EGLL'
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
}

export const AIRPORTS: AirportSpec[] = [
  {
    id: 'VAID',
    icao: 'VAID',
    iata: 'IDR',
    name: 'Devi Ahilya Bai Holkar Airport',
    city: 'Indore',
    country: 'India',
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
  },
  {
    id: 'VABB',
    icao: 'VABB',
    iata: 'BOM',
    name: 'Chhatrapati Shivaji Maharaj Intl.',
    city: 'Mumbai',
    country: 'India',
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
  },
  {
    id: 'VIDP',
    icao: 'VIDP',
    iata: 'DEL',
    name: 'Indira Gandhi International',
    city: 'Delhi',
    country: 'India',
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
  },
  {
    id: 'OMDB',
    icao: 'OMDB',
    iata: 'DXB',
    name: 'Dubai International',
    city: 'Dubai',
    country: 'UAE',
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
  },
  {
    id: 'EGLL',
    icao: 'EGLL',
    iata: 'LHR',
    name: 'London Heathrow',
    city: 'London',
    country: 'United Kingdom',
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
  },
]

export const getAirport = (id: AirportId): AirportSpec =>
  AIRPORTS.find((a) => a.id === id) ?? AIRPORTS[0]
