export interface TaskRecord {
  score: number
  stars: number
  passed: boolean
  date: number
}

const KEY = 'skyforge.records.v1'
const PROGRESS_KEY = 'skyforge.progress.v1'

export function loadRecords(): Record<string, TaskRecord> {
  try {
    const raw = localStorage.getItem(KEY)
    if (!raw) return {}
    return JSON.parse(raw) as Record<string, TaskRecord>
  } catch {
    return {}
  }
}

export function storeRecord(id: string, rec: TaskRecord): Record<string, TaskRecord> {
  const all = loadRecords()
  const prev = all[id]
  if (!prev || rec.score > prev.score || rec.stars > prev.stars) {
    all[id] = {
      score: Math.max(rec.score, prev?.score ?? 0),
      stars: Math.max(rec.stars, prev?.stars ?? 0),
      passed: rec.passed || (prev?.passed ?? false),
      date: rec.date,
    }
    try {
      localStorage.setItem(KEY, JSON.stringify(all))
    } catch {
      /* storage unavailable */
    }
  }
  return all
}

/* ------------------------------------------------------------------ */
/* Single-player progression log (local only, no network)              */
/* ------------------------------------------------------------------ */

export interface FlightLogEntry {
  id: string
  date: number
  aircraftId: string
  from: string
  to: string | null
  routeId: string | null
  routeName: string | null
  mode: string
  durationSec: number
  distanceNm: number
  landings: number
  bestLanding: number
  routeComplete: boolean
}

export interface Progression {
  totalFlights: number
  totalHours: number
  totalDistanceNm: number
  airports: string[]
  aircraft: string[]
  routes: string[]
  tasks: string[]
  landings: number
  bestLanding: number
  achievements: string[]
  history: FlightLogEntry[]
}

export const EMPTY_PROGRESSION: Progression = {
  totalFlights: 0,
  totalHours: 0,
  totalDistanceNm: 0,
  airports: [],
  aircraft: [],
  routes: [],
  tasks: [],
  landings: 0,
  bestLanding: 0,
  achievements: [],
  history: [],
}

export interface AchievementDef {
  id: string
  title: string
  description: string
  goal: number
  unit: string
  measure: (p: Progression) => number
}

export const ACHIEVEMENTS: AchievementDef[] = [
  { id: 'first-flight', title: 'First flight', description: 'Complete and log a flight', goal: 1, unit: 'flight', measure: (p) => p.totalFlights },
  { id: 'first-landing', title: 'Back on the ground', description: 'Log a landing', goal: 1, unit: 'landing', measure: (p) => p.landings },
  { id: 'circuits', title: 'Circuit regular', description: 'Log 10 landings', goal: 10, unit: 'landings', measure: (p) => p.landings },
  { id: 'hour-1', title: 'One hour in the logbook', description: 'Log one hour of flight time', goal: 1, unit: 'hours', measure: (p) => p.totalHours },
  { id: 'hour-10', title: 'Ten hours logged', description: 'Log ten hours of flight time', goal: 10, unit: 'hours', measure: (p) => p.totalHours },
  { id: 'distance-500', title: 'Cross-country', description: 'Fly 500 nautical miles in total', goal: 500, unit: 'nm', measure: (p) => p.totalDistanceNm },
  { id: 'airports-10', title: 'Airfield collector', description: 'Fly from or to 10 different airfields', goal: 10, unit: 'airfields', measure: (p) => p.airports.length },
  { id: 'routes-3', title: 'Route runner', description: 'Complete 3 simulator routes', goal: 3, unit: 'routes', measure: (p) => p.routes.length },
  { id: 'tasks-3', title: 'Checked ride', description: 'Pass 3 lessons, challenges or missions', goal: 3, unit: 'tasks', measure: (p) => p.tasks.length },
  { id: 'greased', title: 'Greased on', description: 'Score 90 or more on a landing', goal: 90, unit: 'points', measure: (p) => p.bestLanding },
]

function achievementsFor(p: Progression): string[] {
  return ACHIEVEMENTS.filter((a) => a.measure(p) >= a.goal).map((a) => a.id)
}

function addUnique(list: string[], value: string) {
  if (value && !list.includes(value)) list.push(value)
}

function sanitize(raw: unknown): Progression {
  if (!raw || typeof raw !== 'object') return { ...EMPTY_PROGRESSION }
  const r = raw as Partial<Progression>
  const strArr = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [])
  const num = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : 0)
  const p: Progression = {
    totalFlights: Math.floor(num(r.totalFlights)),
    totalHours: num(r.totalHours),
    totalDistanceNm: num(r.totalDistanceNm),
    airports: strArr(r.airports),
    aircraft: strArr(r.aircraft),
    routes: strArr(r.routes),
    tasks: strArr(r.tasks),
    landings: Math.floor(num(r.landings)),
    bestLanding: num(r.bestLanding),
    achievements: [],
    history: Array.isArray(r.history) ? (r.history as FlightLogEntry[]).slice(0, 50) : [],
  }
  p.achievements = achievementsFor(p)
  return p
}

export function loadProgression(): Progression {
  try {
    const raw = localStorage.getItem(PROGRESS_KEY)
    if (!raw) return { ...EMPTY_PROGRESSION, airports: [], aircraft: [], routes: [], tasks: [], achievements: [], history: [] }
    return sanitize(JSON.parse(raw))
  } catch {
    return { ...EMPTY_PROGRESSION, airports: [], aircraft: [], routes: [], tasks: [], achievements: [], history: [] }
  }
}

function saveProgression(p: Progression) {
  try {
    localStorage.setItem(PROGRESS_KEY, JSON.stringify(p))
  } catch {
    /* storage unavailable */
  }
}

export interface RecordFlightInput {
  aircraftId: string
  from: string
  to: string | null
  routeId: string | null
  routeName: string | null
  mode: string
  durationSec: number
  distanceNm: number
  landings: number
  bestLanding: number
  routeComplete: boolean
}

/** Adds one finished simulator session to the local log and unlocks achievements. */
export function recordFlight(input: RecordFlightInput): { progression: Progression; unlocked: string[] } {
  const p = loadProgression()
  const prevUnlocked = new Set(p.achievements)
  p.totalFlights += 1
  p.totalHours += Math.max(0, input.durationSec) / 3600
  p.totalDistanceNm += Math.max(0, input.distanceNm)
  p.landings += Math.max(0, Math.floor(input.landings))
  if (input.bestLanding > p.bestLanding) p.bestLanding = Math.round(input.bestLanding)
  addUnique(p.airports, input.from.toUpperCase())
  if (input.to) addUnique(p.airports, input.to.toUpperCase())
  addUnique(p.aircraft, input.aircraftId)
  if (input.routeId && input.routeComplete) addUnique(p.routes, input.routeId)
  p.history.unshift({
    id: `f${Date.now()}-${Math.floor(Math.random() * 1e4)}`,
    date: Date.now(),
    aircraftId: input.aircraftId,
    from: input.from,
    to: input.to,
    routeId: input.routeId,
    routeName: input.routeName,
    mode: input.mode,
    durationSec: Math.round(input.durationSec),
    distanceNm: Math.round(input.distanceNm * 10) / 10,
    landings: Math.max(0, Math.floor(input.landings)),
    bestLanding: Math.round(input.bestLanding),
    routeComplete: input.routeComplete,
  })
  p.history = p.history.slice(0, 50)
  p.achievements = achievementsFor(p)
  const unlocked = p.achievements.filter((id) => !prevUnlocked.has(id))
  saveProgression(p)
  return { progression: p, unlocked }
}

/** Marks a lesson, challenge or mission as passed at least once. */
export function recordTaskPass(taskId: string): { progression: Progression; unlocked: string[] } {
  const p = loadProgression()
  const prevUnlocked = new Set(p.achievements)
  addUnique(p.tasks, taskId)
  p.achievements = achievementsFor(p)
  const unlocked = p.achievements.filter((id) => !prevUnlocked.has(id))
  saveProgression(p)
  return { progression: p, unlocked }
}
