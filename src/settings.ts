import { QUALITY_ORDER, type QualityLevel } from './world/World'

export interface GameSettings {
  quality: QualityLevel
  sensitivity: number
  invertPitch: boolean
  invertRoll: boolean
  invertYaw: boolean
  masterVolume: number
  engineVolume: number
  /** Wind, rain and outside air noise. Migrated from the legacy windVolume key. */
  environmentVolume: number
  cockpitVolume: number
  effectsVolume: number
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
  environmentVolume: 0.7,
  cockpitVolume: 0.6,
  effectsVolume: 0.8,
  warningVolume: 0.8,
  showHud: true,
  adaptiveResolution: true,
}

const KEY = 'skyforge.settings.v1'

/**
 * First-run graphics default from coarse hardware signals (CPU threads, device
 * memory and the WebGL renderer string). Users can always override it in the
 * planner; the manual choice is persisted and never overwritten.
 */
export function detectHardwareQuality(): QualityLevel {
  try {
    const nav = navigator as Navigator & { deviceMemory?: number }
    const cores = nav.hardwareConcurrency || 4
    const mem = nav.deviceMemory || 4
    let renderer = ''
    try {
      const c = document.createElement('canvas')
      const gl = (c.getContext('webgl2') || c.getContext('webgl')) as WebGLRenderingContext | null
      if (gl) {
        const ext = gl.getExtension('WEBGL_debug_renderer_info')
        renderer = String(ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER) || '')
        gl.getExtension('WEBGL_lose_context')?.loseContext()
      }
    } catch {
      /* no WebGL probe available */
    }
    const r = renderer.toLowerCase()
    if (/swiftshader|llvmpipe|software|basic render|microsoft basic/.test(r)) return 'low'
    const discrete = /nvidia|geforce|rtx|gtx|radeon (rx|pro|vii)|quadro|arc a/.test(r)
    const appleSilicon = /apple m\d/.test(r)
    if (discrete && cores >= 10 && mem >= 8) return 'very-high'
    if ((discrete || appleSilicon) && cores >= 6) return 'high'
    if (cores >= 10 && mem >= 8) return 'high'
    if (cores >= 4 && mem >= 4) return 'medium'
    return 'low'
  } catch {
    return 'medium'
  }
}

export function loadSettings(): GameSettings {
  try {
    const raw = localStorage.getItem(KEY)
    if (!raw) return { ...DEFAULT_SETTINGS, quality: detectHardwareQuality() }
    const parsed = JSON.parse(raw) as Partial<GameSettings> & { windVolume?: number }
    const merged: GameSettings = { ...DEFAULT_SETTINGS, ...parsed }
    // Reject unknown/legacy quality ids so a bad save cannot break preset lookup.
    if (!QUALITY_ORDER.includes(merged.quality)) merged.quality = detectHardwareQuality()
    // Backwards compatibility: older saves only stored a single windVolume.
    if (parsed.environmentVolume === undefined && typeof parsed.windVolume === 'number') {
      merged.environmentVolume = parsed.windVolume
    }
    return merged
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
