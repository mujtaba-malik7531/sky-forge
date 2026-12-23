export type AircraftId = 'c172' | 'b737' | 'f16'

export type EngineKind = 'piston' | 'turbofan' | 'turbojet'

export interface AircraftSpec {
  id: AircraftId
  name: string
  shortName: string
  manufacturer: string
  category: string
  registration: string
  engine: string
  engineKind: EngineKind
  engines: number
  description: string
  blurb: string

  /* Mass & geometry */
  mass: number
  maxTakeoffMass: number
  wingArea: number
  wingSpan: number
  chord: number
  gearHeight: number
  wheelbase: number
  trackWidth: number

  /* Performance */
  maxThrust: number
  idleThrust: number
  thrustFalloff: number
  cruiseSpeed: number
  stallSpeed: number
  rotationSpeed: number
  vne: number
  serviceCeiling: number
  range: number
  maxRpm: number
  idleRpm: number
  fuelCapacity: number
  fuelBurn: number

  /* Inertia, body axes (x pitch, y yaw, z roll) */
  inertia: { x: number; y: number; z: number }

  /* Aerodynamics */
  CL0: number
  CLalpha: number
  alphaStall: number
  CD0: number
  inducedK: number
  flapCL: number
  flapDrag: number
  gearDrag: number
  airbrakeDrag: number
  CYbeta: number
  Cm0: number
  CmAlpha: number
  CmElev: number
  ClBeta: number
  ClAileron: number
  CnBeta: number
  CnRudder: number
  pitchDamp: number
  rollDamp: number
  yawDamp: number
  maxPitchRate: number
  maxRollRate: number
  maxYawRate: number
  trimAlpha: number

  /* Systems */
  flapSteps: number
  hasGear: boolean
  hasAirbrake: boolean
  hasAfterburner: boolean
  cockpitEye: { x: number; y: number; z: number }

  /* Presentation */
  accent: string
  accentDeep: string
  livery: {
    body: string
    trim: string
    trimDark: string
    interior: string
    glass: string
  }
  specs: { label: string; value: string }[]
  highlights: string[]
}

export const AIRCRAFT: AircraftSpec[] = [
  {
    id: 'c172',
    name: 'Cessna 172S Skyhawk',
    shortName: 'Cessna 172',
    manufacturer: 'Textron Aviation',
    category: 'Single-engine piston',
    registration: 'VT-AFL',
    engine: 'Lycoming IO-360-L2A',
    engineKind: 'piston',
    engines: 1,
    description:
      'The most-flown aircraft in aviation history. Forgiving, mechanical and honest: a high-wing trainer that rewards smooth hands and teaches the fundamentals of flight.',
    blurb: 'The benchmark trainer. Gentle stall, superb visibility, and a panel you can learn by heart.',
    mass: 1043,
    maxTakeoffMass: 1157,
    wingArea: 16.2,
    wingSpan: 11.0,
    chord: 1.5,
    gearHeight: 1.32,
    wheelbase: 2.6,
    trackWidth: 2.4,
    maxThrust: 3300,
    idleThrust: 70,
    thrustFalloff: 160,
    cruiseSpeed: 63,
    stallSpeed: 24,
    rotationSpeed: 28,
    vne: 87,
    serviceCeiling: 4267,
    range: 1272,
    maxRpm: 2700,
    idleRpm: 650,
    fuelCapacity: 144,
    fuelBurn: 0.0135,
    inertia: { x: 1800, y: 2200, z: 1250 },
    CL0: 0.24,
    CLalpha: 5.15,
    alphaStall: 0.26,
    CD0: 0.031,
    inducedK: 0.048,
    flapCL: 0.42,
    flapDrag: 0.055,
    gearDrag: 0.022,
    airbrakeDrag: 0,
    CYbeta: 0.65,
    Cm0: 0.02,
    CmAlpha: -0.85,
    CmElev: 0.36,
    ClBeta: -0.07,
    ClAileron: 0.014,
    CnBeta: 0.09,
    CnRudder: 0.028,
    pitchDamp: 8500,
    rollDamp: 1350,
    yawDamp: 3200,
    maxPitchRate: 0.85,
    maxRollRate: 1.9,
    maxYawRate: 0.8,
    trimAlpha: 0.02,
    flapSteps: 4,
    hasGear: true,
    hasAirbrake: false,
    hasAfterburner: false,
    cockpitEye: { x: 0, y: 0.5, z: -0.95 },
    accent: '#d8a44a',
    accentDeep: '#8a5f1d',
    livery: {
      body: '#f1f0ea',
      trim: '#1e4f7a',
      trimDark: '#12344f',
      interior: '#2a2b2d',
      glass: '#17222b',
    },
    specs: [
      { label: 'Engine', value: '180 hp IO-360' },
      { label: 'Max cruise', value: '124 KTAS' },
      { label: 'Stall (Vso)', value: '40 KCAS' },
      { label: 'Service ceiling', value: '14,000 ft' },
      { label: 'Range', value: '687 nm' },
      { label: 'Seats', value: '4' },
    ],
    highlights: [
      'High-wing visibility and stable handling',
      'Interactive analogue cockpit with six-pack',
      'Full flap, trim and gear simulation',
    ],
  },
  {
    id: 'b737',
    name: 'Boeing 737-800',
    shortName: 'Boeing 737',
    manufacturer: 'Boeing Commercial',
    category: 'Twin-engine narrowbody',
    registration: 'VT-AFL',
    engine: '2 × CFM56-7B26',
    engineKind: 'turbofan',
    engines: 2,
    description:
      'The workhorse of short-haul aviation. Heavy, deliberate, and demanding of energy management: a jet that flies by the numbers and rewards disciplined approach planning.',
    blurb: 'A genuine airliner. Manage thrust, flap schedule and sink rate on a stabilised approach.',
    mass: 65000,
    maxTakeoffMass: 79000,
    wingArea: 124.6,
    wingSpan: 35.8,
    chord: 4.2,
    gearHeight: 3.6,
    wheelbase: 15.6,
    trackWidth: 5.7,
    maxThrust: 214000,
    idleThrust: 5200,
    thrustFalloff: 1200,
    cruiseSpeed: 230,
    stallSpeed: 62,
    rotationSpeed: 74,
    vne: 182,
    serviceCeiling: 12500,
    range: 2935,
    maxRpm: 100,
    idleRpm: 22,
    fuelCapacity: 20800,
    fuelBurn: 1.15,
    inertia: { x: 2600000, y: 3200000, z: 1900000 },
    CL0: 0.22,
    CLalpha: 4.8,
    alphaStall: 0.25,
    CD0: 0.021,
    inducedK: 0.041,
    flapCL: 0.72,
    flapDrag: 0.075,
    gearDrag: 0.03,
    airbrakeDrag: 0.06,
    CYbeta: 0.8,
    Cm0: 0.02,
    CmAlpha: -1.2,
    CmElev: 0.5,
    ClBeta: -0.06,
    ClAileron: 0.018,
    CnBeta: 0.1,
    CnRudder: 0.04,
    pitchDamp: 1500000,
    rollDamp: 260000,
    yawDamp: 620000,
    maxPitchRate: 0.42,
    maxRollRate: 0.75,
    maxYawRate: 0.35,
    trimAlpha: 0.03,
    flapSteps: 5,
    hasGear: true,
    hasAirbrake: true,
    hasAfterburner: false,
    cockpitEye: { x: 0, y: 2.0, z: -15.05 },
    accent: '#d8a44a',
    accentDeep: '#8a5f1d',
    livery: {
      body: '#e9e8e2',
      trim: '#1b3f63',
      trimDark: '#0e2a44',
      interior: '#24262a',
      glass: '#141d24',
    },
    specs: [
      { label: 'Engines', value: '2 × CFM56-7B' },
      { label: 'Max cruise', value: 'M 0.78' },
      { label: 'Vref', value: '140 KCAS' },
      { label: 'Service ceiling', value: '41,000 ft' },
      { label: 'Range', value: '2,935 nm' },
      { label: 'Seats', value: '189' },
    ],
    highlights: [
      'Twin-spool turbofan sound and spool response',
      'Autobrake-style ground friction and spoilers',
      'Five-detent flap system with speed limits',
    ],
  },
  {
    id: 'f16',
    name: 'F-16C Fighting Falcon',
    shortName: 'F-16 Falcon',
    manufacturer: 'Lockheed Martin',
    category: 'Multi-role fighter',
    registration: 'AF 88-0413',
    engine: 'General Electric F110-GE-129',
    engineKind: 'turbojet',
    engines: 1,
    description:
      'A relaxed-stability fly-by-wire fighter with enormous thrust and a bubble canopy. Fast, precise and unforgiving, built to explore the edges of the envelope.',
    blurb: 'Afterburner, 9G turns and a fighter-stick response. The opposite of the Skyhawk.',
    mass: 9200,
    maxTakeoffMass: 12000,
    wingArea: 27.9,
    wingSpan: 9.96,
    chord: 3.0,
    gearHeight: 1.9,
    wheelbase: 4.0,
    trackWidth: 2.4,
    maxThrust: 129000,
    idleThrust: 4200,
    thrustFalloff: 1500,
    cruiseSpeed: 260,
    stallSpeed: 58,
    rotationSpeed: 72,
    vne: 220,
    serviceCeiling: 15240,
    range: 1740,
    maxRpm: 100,
    idleRpm: 30,
    fuelCapacity: 3200,
    fuelBurn: 1.6,
    inertia: { x: 90000, y: 115000, z: 34000 },
    CL0: 0.18,
    CLalpha: 3.9,
    alphaStall: 0.36,
    CD0: 0.019,
    inducedK: 0.055,
    flapCL: 0.38,
    flapDrag: 0.05,
    gearDrag: 0.028,
    airbrakeDrag: 0.09,
    CYbeta: 0.7,
    Cm0: 0.01,
    CmAlpha: -0.7,
    CmElev: 0.42,
    ClBeta: -0.05,
    ClAileron: 0.02,
    CnBeta: 0.08,
    CnRudder: 0.035,
    pitchDamp: 68000,
    rollDamp: 9000,
    yawDamp: 26000,
    maxPitchRate: 1.15,
    maxRollRate: 3.4,
    maxYawRate: 0.9,
    trimAlpha: 0.025,
    flapSteps: 3,
    hasGear: true,
    hasAirbrake: true,
    hasAfterburner: true,
    cockpitEye: { x: 0, y: 0.95, z: -3.55 },
    accent: '#d8a44a',
    accentDeep: '#8a5f1d',
    livery: {
      body: '#8d949b',
      trim: '#3f4a52',
      trimDark: '#252c31',
      interior: '#1b1e21',
      glass: '#0e171c',
    },
    specs: [
      { label: 'Engine', value: 'F110-GE-129' },
      { label: 'Max speed', value: 'M 2.05' },
      { label: 'Thrust', value: '29,500 lbf AB' },
      { label: 'Service ceiling', value: '50,000 ft' },
      { label: 'Range', value: '940 nm' },
      { label: 'G limit', value: '+9.0 / −3.0' },
    ],
    highlights: [
      'Afterburner with visual and audio plume',
      'High roll-rate fighter handling',
      'Relaxed stability with stall departure',
    ],
  },
]

export const getAircraft = (id: AircraftId): AircraftSpec =>
  AIRCRAFT.find((a) => a.id === id) ?? AIRCRAFT[0]
