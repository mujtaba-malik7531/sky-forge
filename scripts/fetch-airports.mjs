// Builds src/data/airportsReal.ts from OurAirports open data (public domain).
// Run: node scripts/fetch-airports.mjs
// Real fields: name, ICAO/IATA, city, country, region, elevation, ARP coordinates,
// runway designators, headings, lengths, widths and threshold layout (up to 4
// longest open runways >= 1200 m). Scenery (terrain, buildings, vegetation) is
// procedural and is NOT part of this dataset.
import { mkdirSync, writeFileSync, existsSync, readFileSync } from 'node:fs'

const WANTED = [
  'VOBL', 'VOHS', 'VOMM', 'OMAA', 'WSSS', 'KJFK', 'KSFO', 'KLAX', 'VHHH',
  'RJTT', 'LFPG', 'EDDF', 'EHAM', 'LSZH', 'KATL', 'KDEN', 'YSSY', 'FAOR',
  'SBGR', 'CYYZ', 'VECC', 'VAAH', 'VAID', 'VABB', 'VIDP', 'OMDB', 'EGLL',
]
const UTC = {
  VOBL: 5.5, VOHS: 5.5, VOMM: 5.5, OMAA: 4, WSSS: 8, KJFK: -5, KSFO: -8, KLAX: -8,
  VHHH: 8, RJTT: 9, LFPG: 1, EDDF: 1, EHAM: 1, LSZH: 1, KATL: -5, KDEN: -7, YSSY: 10,
  FAOR: 2, SBGR: -3, CYYZ: -5, VECC: 5.5, VAAH: 5.5, VAID: 5.5, VABB: 5.5, VIDP: 5.5,
  OMDB: 4, EGLL: 0,
}
const CACHE = 'qa/_ourairports'
mkdirSync(CACHE, { recursive: true })

async function get(name) {
  const path = `${CACHE}/${name}`
  if (existsSync(path)) return readFileSync(path, 'utf8')
  const url = `https://davidmegginson.github.io/ourairports-data/${name}`
  const res = await fetch(url)
  if (!res.ok) throw new Error(`${url} -> ${res.status}`)
  const text = await res.text()
  writeFileSync(path, text)
  return text
}

function parseCsv(text) {
  const rows = []
  let row = []
  let field = ''
  let inQuotes = false
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') { field += '"'; i++ } else inQuotes = false
      } else field += ch
    } else if (ch === '"') inQuotes = true
    else if (ch === ',') { row.push(field); field = '' }
    else if (ch === '\n') { row.push(field); field = ''; if (row.length > 1) rows.push(row); row = [] }
    else if (ch !== '\r') field += ch
  }
  const header = rows.shift()
  return rows.map((r) => Object.fromEntries(header.map((h, i) => [h, r[i] ?? ''])))
}

const num = (v) => (v === '' || v === undefined || v === null ? NaN : Number(v))
const airports = parseCsv(await get('airports.csv'))
const runways = parseCsv(await get('runways.csv'))
const byIdent = new Map(airports.map((a) => [a.ident, a]))

const out = []
for (const icao of WANTED) {
  const a = byIdent.get(icao)
  if (!a) { console.log('MISSING', icao); continue }
  const lat0 = Number(a.latitude_deg)
  const lon0 = Number(a.longitude_deg)
  const toLocal = (lat, lon) => ({
    x: (lon - lon0) * Math.cos((lat0 * Math.PI) / 180) * 111320,
    z: -(lat - lat0) * 110540,
  })
  const list = []
  for (const r of runways) {
    if (r.airport_ident !== icao || r.closed === '1') continue
    const len = num(r.length_ft) * 0.3048
    if (!Number.isFinite(len) || len < 1200) continue
    const width = Number.isFinite(num(r.width_ft)) ? num(r.width_ft) * 0.3048 : 45
    let pLe, pHe, heading
    const leLat = num(r.le_latitude_deg), leLon = num(r.le_longitude_deg)
    const heLat = num(r.he_latitude_deg), heLon = num(r.he_longitude_deg)
    if (Number.isFinite(leLat) && Number.isFinite(leLon) && Number.isFinite(heLat) && Number.isFinite(heLon)) {
      pLe = toLocal(leLat, leLon)
      pHe = toLocal(heLat, heLon)
      const dx = pHe.x - pLe.x
      const dz = pHe.z - pLe.z
      const realLen = Math.hypot(dx, dz)
      heading = (Math.atan2(dx, -dz) * 180) / Math.PI
      if (realLen > 800) {
        // Keep the surveyed threshold layout but scale to the published length.
        pHe = { x: pLe.x + (dx / realLen) * len, z: pLe.z + (dz / realLen) * len }
      }
    } else {
      // No threshold coordinates: centre on the ARP along the published heading.
      let h = num(r.le_heading_degT)
      if (!Number.isFinite(h)) h = (parseInt(r.le_ident, 10) || 0) * 10
      heading = h
      const hr = (h * Math.PI) / 180
      const fx = Math.sin(hr), fz = -Math.cos(hr)
      pLe = { x: (-fx * len) / 2, z: (-fz * len) / 2 }
      pHe = { x: (fx * len) / 2, z: (fz * len) / 2 }
    }
    // Re-order ends so end 0 is the lower-numbered designator (matches "07" primary convention).
    let le = r.le_ident, he = r.he_ident
    if ((parseInt(he, 10) || 0) < (parseInt(le, 10) || 0)) {
      ;[le, he] = [he, le]
      ;[pLe, pHe] = [pHe, pLe]
      heading = (heading + 180) % 360
    }
    heading = ((heading % 360) + 360) % 360
    list.push({
      le, he, heading: Math.round(heading * 10) / 10,
      length: Math.round(len), width: Math.round(width),
      cx: (pLe.x + pHe.x) / 2, cz: (pLe.z + pHe.z) / 2,
      surface: r.surface || 'UNK',
    })
  }
  list.sort((x, y) => y.length - x.length)
  const chosen = list.slice(0, 4)
  if (!chosen.length) { console.log('NO RUNWAYS', icao); continue }
  const p0 = chosen[0]
  const rws = chosen.map((r, i) => ({
    designator: [r.le, r.he],
    heading: r.heading,
    length: r.length,
    width: r.width,
    offset: i === 0 ? { x: 0, z: 0 } : { x: Math.round(r.cx - p0.cx), z: Math.round(r.cz - p0.cz) },
    surface: r.surface,
    primary: i === 0,
  }))
  let maxExtent = 0
  for (const r of chosen) {
    const hr = (r.heading * Math.PI) / 180
    const fx = Math.sin(hr), fz = -Math.cos(hr)
    for (const s of [-1, 1]) {
      const ex = r.cx - p0.cx + fx * (s * r.length) / 2
      const ez = r.cz - p0.cz + fz * (s * r.length) / 2
      maxExtent = Math.max(maxExtent, Math.hypot(ex, ez))
    }
  }
  const elevation = Math.round(num(a.elevation_ft) * 0.3048)
  out.push({
    icao,
    iata: a.iata_code || '',
    name: a.name,
    city: a.municipality || '',
    country: a.iso_country || '',
    region: a.iso_region || '',
    elevation,
    lat: +lat0.toFixed(4),
    lon: +lon0.toFixed(4),
    utcOffset: UTC[icao] ?? 0,
    flatRadius: Math.min(3400, Math.max(1700, Math.round(maxExtent + 700))),
    runways: rws,
  })
  console.log(icao, rws.length, 'rw', rws.map((r) => `${r.designator.join('/')} ${r.length}x${r.width} h${r.heading} o(${r.offset.x},${r.offset.z})`).join(' ; '), 'flatR', out.at(-1).flatRadius)
}

const header = `// AUTO-GENERATED by scripts/fetch-airports.mjs. Do not edit by hand.
// Real airport identifiers and runway layout: OurAirports open data (public domain),
// https://ourairports.com/data/ — retrieved ${new Date().toISOString().slice(0, 10)}.
// Only the ${out.length} longest open runways >= 1200 m per airport are listed (max 4 per airport).
// Terrain, buildings, lighting and vegetation in the simulator are procedural, not surveyed.

export interface RealRunway {
  designator: [string, string]
  heading: number
  length: number
  width: number
  offset: { x: number; z: number }
  surface: string
  primary?: boolean
}

export interface RealAirport {
  icao: string
  iata: string
  name: string
  city: string
  country: string
  region: string
  elevation: number
  lat: number
  lon: number
  utcOffset: number
  flatRadius: number
  runways: RealRunway[]
}

export const REAL_AIRPORT_SOURCE = 'OurAirports (public domain) airport + runway data; procedural scenery'

export const REAL_AIRPORTS: RealAirport[] = ${JSON.stringify(out, null, 2)}
`
writeFileSync('src/data/airportsReal.ts', header)
console.log('wrote src/data/airportsReal.ts with', out.length, 'airports')
