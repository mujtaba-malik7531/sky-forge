import { AIRCRAFT, type AircraftId } from '../data/aircraft'
import { AIRPORTS, type AirportId } from '../data/airports'
import { WEATHER, type WeatherId } from '../data/weather'
import { getRoute } from '../data/routes'
import type { FlightMode, FlightTask } from '../sim/tasks'

export interface FlightPlan {
  aircraftId: AircraftId
  airportId: AirportId
  weatherId: WeatherId
  hour: number
  mode: FlightMode
  taskId: string | null
  /** Predefined simulator route id, or null for a local flight. */
  routeId: string | null
}

export const DEFAULT_PLAN: FlightPlan = {
  aircraftId: 'c172',
  airportId: 'VAID',
  weatherId: 'clear',
  hour: 13.5,
  mode: 'free',
  taskId: null,
  routeId: null,
}

export function planFromTask(task: FlightTask): FlightPlan {
  return {
    aircraftId: task.aircraftId,
    airportId: task.airportId,
    weatherId: task.weatherId,
    hour: task.hour,
    mode: task.mode,
    taskId: task.id,
    routeId: null,
  }
}

const KEY = 'skyforge.plan.v1'

export function loadPlan(): FlightPlan {
  try {
    const raw = localStorage.getItem(KEY)
    if (!raw) return { ...DEFAULT_PLAN }
    const p = JSON.parse(raw) as Partial<FlightPlan>
    return {
      aircraftId: AIRCRAFT.some((a) => a.id === p.aircraftId) ? (p.aircraftId as AircraftId) : DEFAULT_PLAN.aircraftId,
      airportId: AIRPORTS.some((a) => a.id === p.airportId) ? (p.airportId as AirportId) : DEFAULT_PLAN.airportId,
      weatherId: WEATHER.some((w) => w.id === p.weatherId) ? (p.weatherId as WeatherId) : DEFAULT_PLAN.weatherId,
      hour: typeof p.hour === 'number' && p.hour >= 0 && p.hour <= 24 ? p.hour : DEFAULT_PLAN.hour,
      mode: p.mode === 'training' || p.mode === 'challenge' || p.mode === 'mission' ? p.mode : 'free',
      taskId: typeof p.taskId === 'string' ? p.taskId : null,
      routeId: typeof p.routeId === 'string' && getRoute(p.routeId) ? p.routeId : null,
    }
  } catch {
    return { ...DEFAULT_PLAN }
  }
}

export function savePlan(plan: FlightPlan) {
  try {
    localStorage.setItem(KEY, JSON.stringify(plan))
  } catch {
    /* storage unavailable — plan stays in memory */
  }
}

export function formatHour(hour: number): string {
  const h = ((hour % 24) + 24) % 24
  const hh = Math.floor(h)
  const mm = Math.round((h - hh) * 60) % 60
  return `${hh.toString().padStart(2, '0')}:${mm.toString().padStart(2, '0')}`
}

export type Screen = 'home' | 'hangar' | 'planner' | 'sim'
