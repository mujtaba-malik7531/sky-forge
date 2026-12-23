import type { QualityLevel } from './world/World'

export interface GameSettings {
  quality: QualityLevel
  sensitivity: number
  invertPitch: boolean
  invertRoll: boolean
  invertYaw: boolean
  masterVolume: number
  engineVolume: number
  windVolume: number
  warningVolume: number
  showHud: boolean
  adaptiveResolution: boolean
}

export const DEFAULT_SETTINGS: GameSettings = {
  quality: 'medium',
  sensitivity: 1,
  invertPitch: false,
  invertRoll: false,
  invertYaw: false,
  masterVolume: 0.8,
  engineVolume: 0.8,
  windVolume: 0.7,
  warningVolume: 0.8,
  showHud: true,
  adaptiveResolution: true,
}

const KEY = 'skyforge.settings.v1'

export function loadSettings(): GameSettings {
  try {
    const raw = localStorage.getItem(KEY)
    if (!raw) return { ...DEFAULT_SETTINGS }
    const parsed = JSON.parse(raw) as Partial<GameSettings>
    return { ...DEFAULT_SETTINGS, ...parsed }
  } catch {
    return { ...DEFAULT_SETTINGS }
  }
}

export function saveSettings(settings: GameSettings) {
  try {
    localStorage.setItem(KEY, JSON.stringify(settings))
  } catch {
    /* storage may be unavailable in private mode — settings stay in memory */
  }
}
