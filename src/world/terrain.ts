import { Color } from 'three'
import type { AirportSpec } from '../data/airports'
import { Noise2D, clamp, lerp, mulberry32, smoothstep } from './noise'

interface Lake {
  x: number
  z: number
  radius: number
}

/**
 * Procedural terrain field for an airport region.
 * Heights are in metres above mean sea level; x/z are world metres.
 */
export class Terrain {
  airport: AirportSpec
  noiseA: Noise2D
  noiseB: Noise2D
  noiseC: Noise2D
  lakes: Lake[] = []
  riverOffset = 0
  riverPhase = 0
  private colors: { ground: Color; rock: Color; sand: Color; snow: Color; mud: Color; water: Color }

  constructor(airport: AirportSpec) {
    this.airport = airport
    this.noiseA = new Noise2D(airport.seed)
    this.noiseB = new Noise2D(airport.seed + 77)
    this.noiseC = new Noise2D(airport.seed + 191)
    const rand = mulberry32(airport.seed * 13 + 7)

    this.riverOffset = airport.flatRadius + 1500
    this.riverPhase = rand() * Math.PI * 2

    // Scatter a few inland lakes away from the airport and away from the sea.
    const coastDir = airport.coastDirection !== undefined ? (airport.coastDirection * Math.PI) / 180 : null
    let attempts = 0
    while (this.lakes.length < 3 && attempts < 40) {
      attempts++
      const angle = rand() * Math.PI * 2
      const dist = 3600 + rand() * 3600
      const x = Math.sin(angle) * dist
      const z = -Math.cos(angle) * dist
      if (coastDir !== null) {
        const ux = Math.sin(coastDir)
        const uz = -Math.cos(coastDir)
        const t = x * ux + z * uz - airport.coastDistance!
        if (t > -900) continue
      }
      if (Math.abs(z - this.riverZ(x)) < 500) continue
      this.lakes.push({ x, z, radius: 260 + rand() * 360 })
    }

    this.colors = {
      ground: new Color(airport.groundTint),
      rock: new Color(airport.rockTint),
      sand: new Color(airport.biome === 'desert' ? '#d2b67c' : '#bfae7f'),
      snow: new Color('#f2f4f6'),
      mud: new Color('#4a4a3c'),
      water: new Color(airport.waterColor),
    }
  }

  private riverZ(x: number): number {
    const n = this.noiseB.fbm(x * 0.00045 + 10, 3.7, 3, 2, 0.55)
    return this.riverOffset + Math.sin((x + 900) * 0.00085 + this.riverPhase) * 620 + n * 520
  }

  /** Smoothed raw height including airport flattening, sea, river and lakes. */
  height(x: number, z: number): number {
    const a = this.airport
    const elev = a.elevation
    const seaLevel = a.seaLevel
    const dist = Math.hypot(x, z)

    /* Natural terrain */
    const broad = this.noiseA.fbm(x * 0.00028, z * 0.00028, 4, 2, 0.5)
    const detail = this.noiseB.fbm(x * 0.0012 + 4.2, z * 0.0012 - 1.7, 4, 2, 0.5)
    const ridge = this.noiseC.ridged(x * 0.00024 + 3.1, z * 0.00024 + 8.4, 5, 2.05, 0.52)
    const mountainStart = a.flatRadius + 1400
    const mountainMask = smoothstep(mountainStart, mountainStart + 5200, dist)
    const mountain = Math.pow(Math.max(0, ridge), 2.1) * a.mountainHeight * mountainMask
    const rolling = detail * (26 + 36 * smoothstep(0, 4000, dist))
    let h = elev + 14 + broad * 55 + rolling + mountain

    /* Inland basins: keep terrain above the water plane except carved features */
    if (!a.hasSea) {
      const minLand = seaLevel + 5 + Math.max(0, detail) * 8
      h = Math.max(h, minLand)
    }

    /* Coastal shelf sloping into the sea */
    if (a.coastDirection !== undefined && a.coastDistance !== undefined) {
      const dir = (a.coastDirection * Math.PI) / 180
      const ux = Math.sin(dir)
      const uz = -Math.cos(dir)
      const coastNoise = this.noiseA.fbm(x * 0.0006 + 20, z * 0.0006 - 5, 3) * 600
      const t = x * ux + z * uz - a.coastDistance + coastNoise
      if (t > -1200) {
        const sea = smoothstep(-400, 1500, t)
        h = lerp(h, seaLevel - 26, sea)
      }
    }

    /* Airport flattening */
    let flatten = 1 - smoothstep(a.flatRadius * 0.72, a.flatRadius * 1.5, dist)
    for (const rw of a.runways) {
      const heading = (rw.heading * Math.PI) / 180
      const dx = x - rw.offset.x
      const dz = z - rw.offset.z
      const along = dx * Math.sin(heading) - dz * Math.cos(heading)
      const across = dx * Math.cos(heading) + dz * Math.sin(heading)
      const halfLen = rw.length / 2 + 260
      const alongF = 1 - smoothstep(halfLen, halfLen + 520, Math.abs(along))
      const acrossF = 1 - smoothstep(300, 720, Math.abs(across))
      flatten = Math.max(flatten, alongF * acrossF)
    }
    if (flatten > 0) h = lerp(h, elev - 0.18, flatten)

    /* River channel */
    if (!a.hasSea || dist > 0) {
      const rz = this.riverZ(x)
      const rw = 75 + 32 * this.noiseC.noise(x * 0.001, 8.2)
      const rd = Math.abs(z - rz)
      if (rd < rw * 2.4) {
        const f = 1 - smoothstep(rw * 0.35, rw * 2.4, rd)
        h = lerp(h, Math.min(h, seaLevel - 3.5), f * 0.94)
      }
    }

    /* Lakes */
    for (const lake of this.lakes) {
      const d = Math.hypot(x - lake.x, z - lake.z)
      const noise = this.noiseB.fbm(x * 0.003, z * 0.003, 2) * lake.radius * 0.28
      const r = lake.radius + noise
      if (d < r * 1.4) {
        const f = 1 - smoothstep(r * 0.55, r * 1.35, d)
        h = lerp(h, Math.min(h, seaLevel - 3), f * 0.96)
      }
    }

    return h
  }

  /** Approximate slope magnitude (0 flat, 1 = 45 deg). */
  slope(x: number, z: number): number {
    const e = 12
    const hx = this.height(x + e, z) - this.height(x - e, z)
    const hz = this.height(x, z + e) - this.height(x, z - e)
    return Math.min(3, Math.hypot(hx, hz) / (2 * e))
  }

  /** Surface colour (linear-ish sRGB triple) for vertex shading. */
  vertexColor(x: number, z: number, h: number, slope: number, out: Color): Color {
    const a = this.airport
    const c = this.colors
    const rel = h - a.seaLevel
    const variation = this.noiseC.fbm(x * 0.0016 + 12, z * 0.0016 - 7, 3) * 0.5 + 0.5
    const fine = this.noiseA.noise(x * 0.008, z * 0.008) * 0.5

    // Grass / sand base
    out.copy(c.ground)
    if (a.biome === 'desert') {
      out.lerp(c.sand, 0.35 + variation * 0.35)
    } else {
      out.multiplyScalar(0.82 + variation * 0.38 + fine * 0.06)
    }

    // High altitude dry ground and rock
    const rockStart = 360 + variation * 180
    const rockF = smoothstep(rockStart, rockStart + 380, rel) + smoothstep(0.55, 1.05, slope) * 0.9
    out.lerp(c.rock, clamp(rockF, 0, 1) * 0.9)

    // Snow caps
    const snowF = smoothstep(1050 + variation * 200, 1300 + variation * 200, rel) * (1 - smoothstep(1.2, 1.8, slope) * 0.5)
    out.lerp(c.snow, clamp(snowF, 0, 1))

    // Shoreline sand / mud
    const shore = 1 - smoothstep(0.5, 9, rel)
    out.lerp(a.biome === 'desert' ? c.sand : c.mud, shore * 0.7)

    // Underwater
    if (rel < 0) out.lerp(c.water, 0.65)

    // Faint large-scale tint drift to break repetition
    const drift = this.noiseA.noise(x * 0.00045 + 40, z * 0.00045) * 0.06
    out.r = clamp(out.r + drift, 0, 1)
    out.g = clamp(out.g + drift * 0.8, 0, 1)
    out.b = clamp(out.b + drift * 0.4, 0, 1)
    return out
  }

  lakeAt(x: number, z: number): boolean {
    return this.lakes.some((l) => Math.hypot(x - l.x, z - l.z) < l.radius * 1.25)
  }
}
