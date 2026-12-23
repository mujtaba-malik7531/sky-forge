import {
  BoxGeometry,
  BufferGeometry,
  CanvasTexture,
  CylinderGeometry,
  Float32BufferAttribute,
  Mesh,
  MeshStandardMaterial,
  PlaneGeometry,
  SRGBColorSpace,
  Vector3,
} from 'three'

export interface FuselageStation {
  z: number
  w: number
  h: number
  y: number
  /** superellipse exponent — 2 is elliptical, higher is boxier */
  p?: number
}

/** Lofts a smooth superelliptical fuselage through a set of stations along Z. */
export function loftFuselage(stations: FuselageStation[], radialSegments = 28): BufferGeometry {
  const positions: number[] = []
  const uvs: number[] = []
  const indices: number[] = []
  const n = stations.length
  const r = radialSegments

  for (let i = 0; i < n; i++) {
    const st = stations[i]
    const p = st.p ?? 2
    for (let j = 0; j < r; j++) {
      const a = (j / r) * Math.PI * 2
      const cx = Math.cos(a)
      const sy = Math.sin(a)
      const x = st.w * Math.sign(cx) * Math.pow(Math.abs(cx), 2 / p)
      const y = st.y + st.h * Math.sign(sy) * Math.pow(Math.abs(sy), 2 / p)
      positions.push(x, y, st.z)
      uvs.push(j / r, i / (n - 1))
    }
  }

  for (let i = 0; i < n - 1; i++) {
    for (let j = 0; j < r; j++) {
      const jn = (j + 1) % r
      const a = i * r + j
      const b = (i + 1) * r + j
      const c = (i + 1) * r + jn
      const d = i * r + jn
      indices.push(a, c, b, a, d, c)
    }
  }

  // Nose cap (front, z min)
  const nose = stations[0]
  const noseCenter = positions.length / 3
  positions.push(0, nose.y, nose.z - Math.min(0.08, nose.w * 0.2))
  uvs.push(0.5, 0)
  for (let j = 0; j < r; j++) {
    const jn = (j + 1) % r
    indices.push(noseCenter, jn, j)
  }
  // Tail cap
  const tail = stations[n - 1]
  const tailCenter = positions.length / 3
  positions.push(0, tail.y, tail.z + 0.02)
  uvs.push(0.5, 1)
  const base = (n - 1) * r
  for (let j = 0; j < r; j++) {
    const jn = (j + 1) % r
    indices.push(tailCenter, base + j, base + jn)
  }

  const geo = new BufferGeometry()
  geo.setAttribute('position', new Float32BufferAttribute(positions, 3))
  geo.setAttribute('uv', new Float32BufferAttribute(uvs, 2))
  geo.setIndex(indices)
  geo.computeVertexNormals()
  return geo
}

/** Half-width and vertical centre of a fuselage at a given station (linear interpolation). */
export function stationAt(stations: FuselageStation[], z: number): FuselageStation {
  if (z <= stations[0].z) return stations[0]
  if (z >= stations[stations.length - 1].z) return stations[stations.length - 1]
  for (let i = 0; i < stations.length - 1; i++) {
    const a = stations[i]
    const b = stations[i + 1]
    if (z >= a.z && z <= b.z) {
      const t = (z - a.z) / (b.z - a.z)
      return {
        z,
        w: a.w + (b.w - a.w) * t,
        h: a.h + (b.h - a.h) * t,
        y: a.y + (b.y - a.y) * t,
        p: a.p ?? 2,
      }
    }
  }
  return stations[stations.length - 1]
}

/** A livery stripe hugging one side of a lofted fuselage. */
export function fuselageStripe(
  stations: FuselageStation[],
  side: 1 | -1,
  yOffset: number,
  bandHeight: number,
  zMin?: number,
  zMax?: number,
): BufferGeometry {
  const positions: number[] = []
  const indices: number[] = []
  const filtered = stations.filter((s) => (zMin === undefined || s.z >= zMin) && (zMax === undefined || s.z <= zMax))
  // resample for smoothness
  const zs: number[] = []
  for (let i = 0; i < filtered.length - 1; i++) {
    for (let k = 0; k < 3; k++) zs.push(filtered[i].z + ((filtered[i + 1].z - filtered[i].z) * k) / 3)
  }
  zs.push(filtered[filtered.length - 1].z)

  for (const z of zs) {
    const st = stationAt(stations, z)
    for (const dy of [-bandHeight / 2, bandHeight / 2]) {
      const yy = yOffset + dy - st.y
      const ratio = Math.min(0.96, Math.abs(yy) / st.h)
      const wAt = st.w * Math.sqrt(Math.max(0, 1 - ratio * ratio))
      positions.push(side * (wAt + 0.018), st.y + yy, z)
    }
  }
  for (let i = 0; i < zs.length - 1; i++) {
    const a = i * 2
    const b = a + 1
    const c = a + 2
    const d = a + 3
    if (side > 0) indices.push(a, b, c, c, b, d)
    else indices.push(a, c, b, c, d, b)
  }
  const geo = new BufferGeometry()
  geo.setAttribute('position', new Float32BufferAttribute(positions, 3))
  geo.setIndex(indices)
  geo.computeVertexNormals()
  return geo
}

export interface WingOptions {
  span: number
  rootChord: number
  tipChord: number
  thickness?: number
  dihedral?: number
  sweep?: number
  zOffset?: number
  yOffset?: number
  chordSegments?: number
  spanSegments?: number
  /** Square off the tip slightly (tip chord multiplier at the last station). */
  tipRound?: number
}

/** Lofted NACA-style wing/fin with taper, sweep and dihedral. Span runs along X. */
export function wingGeometry(opts: WingOptions): BufferGeometry {
  const {
    span,
    rootChord,
    tipChord,
    thickness = 0.12,
    dihedral = 0,
    sweep = 0,
    zOffset = 0,
    yOffset = 0,
    chordSegments = 14,
    spanSegments = 12,
    tipRound = 0.55,
  } = opts

  const positions: number[] = []
  const uvs: number[] = []
  const indices: number[] = []
  const ring = chordSegments * 2 + 1
  const stations = spanSegments + 1

  // Half-thickness distribution (NACA 4-digit style)
  const halfThickness = (u: number): number => {
    return (
      5 *
      thickness *
      (0.2969 * Math.sqrt(Math.max(u, 0)) - 0.126 * u - 0.3516 * u * u + 0.2843 * u * u * u - 0.1015 * u ** 4)
    )
  }

  for (let i = 0; i <= spanSegments; i++) {
    const s = (i / spanSegments) * 2 - 1 // -1..1
    const a = Math.abs(s)
    let chord = rootChord + (tipChord - rootChord) * a
    // Rounded tip: last station shrinks slightly additional
    if (i === 0 || i === spanSegments) chord *= tipRound
    const x = s * (span / 2)
    const yBase = yOffset + a * dihedral
    const lead = zOffset - chord / 2 + a * sweep

    // Loop around airfoil: LE -> upper -> TE -> lower -> LE
    for (let k = 0; k < ring; k++) {
      const upper = k <= chordSegments
      const idx = upper ? k : ring - 1 - k // 0..chordSegments
      // cosine spacing concentrates resolution at the leading edge
      const u = (1 - Math.cos((idx / chordSegments) * Math.PI)) / 2
      const yt = halfThickness(u) * chord
      const y = yBase + (upper ? yt : -yt)
      const z = lead + u * chord
      positions.push(x, y, z)
      uvs.push(u, i / spanSegments)
    }
  }

  for (let i = 0; i < stations - 1; i++) {
    for (let k = 0; k < ring - 1; k++) {
      const a = i * ring + k
      const b = (i + 1) * ring + k
      const c = (i + 1) * ring + k + 1
      const d = i * ring + k + 1
      // orientation: outward normal. Along span +X, around ring LE->upper->TE...
      indices.push(a, d, b, b, d, c)
    }
  }

  // Tip caps
  for (const end of [0, spanSegments]) {
    const center = positions.length / 3
    const s = end === 0 ? -1 : 1
    const midChord = rootChord + (tipChord - rootChord) * 1
    positions.push(s * (span / 2) * (end === 0 ? 1 : 1), yOffset + dihedral, zOffset + sweep)
    uvs.push(0.5, end === 0 ? 0 : 1)
    for (let k = 0; k < ring - 1; k++) {
      const a = end * ring + k
      const b = end * ring + k + 1
      if (end === spanSegments) indices.push(center, b, a)
      else indices.push(center, a, b)
    }
    void midChord
  }

  const geo = new BufferGeometry()
  geo.setAttribute('position', new Float32BufferAttribute(positions, 3))
  geo.setAttribute('uv', new Float32BufferAttribute(uvs, 2))
  geo.setIndex(indices)
  geo.computeVertexNormals()
  return geo
}

/** A slim tapered control surface, hinged at z=0 and extending to +Z (trailing edge). */
export function controlSurfaceGeometry(span: number, chord: number, thickness = 0.05): BufferGeometry {
  const geo = new BoxGeometry(span, Math.max(0.02, chord * thickness), chord)
  geo.translate(0, 0, chord / 2)
  return geo
}

/** Cylinder spanning two points (for struts, gear legs, antennas). */
export function strutMesh(a: Vector3, b: Vector3, radius: number, material: MeshStandardMaterial, radial = 8): Mesh {
  const dir = new Vector3().subVectors(b, a)
  const len = dir.length()
  const geo = new CylinderGeometry(radius, radius, len, radial)
  const mesh = new Mesh(geo, material)
  mesh.position.copy(a).addScaledVector(dir, 0.5)
  mesh.quaternion.setFromUnitVectors(new Vector3(0, 1, 0), dir.normalize())
  return mesh
}

/** Transparent text/registration decal. */
export function makeTextTexture(
  text: string,
  color = '#20262d',
  fontSize = 64,
  font = '700',
  letterSpacing = 2,
): CanvasTexture {
  const canvas = document.createElement('canvas')
  canvas.width = 512
  canvas.height = 160
  const ctx = canvas.getContext('2d')!
  ctx.clearRect(0, 0, canvas.width, canvas.height)
  ctx.font = `${font} ${fontSize}px Rajdhani, Arial, sans-serif`
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillStyle = color
  ctx.shadowColor = color
  ctx.shadowBlur = 0
  const chars = [...text]
  const spacing = letterSpacing
  const widths = chars.map((c) => ctx.measureText(c).width)
  const total = widths.reduce((a, b) => a + b, 0) + spacing * (chars.length - 1)
  let x = (canvas.width - total) / 2
  for (let i = 0; i < chars.length; i++) {
    ctx.fillText(chars[i], x + widths[i] / 2, canvas.height / 2 + 2)
    x += widths[i] + spacing
  }
  const tex = new CanvasTexture(canvas)
  tex.colorSpace = SRGBColorSpace
  tex.anisotropy = 4
  return tex
}

export function decalMesh(
  text: string,
  width: number,
  height: number,
  color = '#20262d',
  fontSize = 84,
): Mesh {
  const tex = makeTextTexture(text, color, fontSize)
  const mat = new MeshStandardMaterial({
    map: tex,
    transparent: true,
    roughness: 0.7,
    metalness: 0.0,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    depthWrite: false,
  })
  return new Mesh(new PlaneGeometry(width, height), mat)
}

/** Asymmetric rounded winglet / fin shape used for wingtips. */
export function triangleWinglet(span: number, chord: number, height: number): BufferGeometry {
  const shape = wingGeometry({
    span: span,
    rootChord: chord,
    tipChord: chord * 0.45,
    thickness: 0.08,
    sweep: height * 0.55,
    tipRound: 0.7,
    chordSegments: 8,
    spanSegments: 4,
  })
  // rotate so span goes upward, keeping chord along Z
  shape.rotateZ(Math.PI / 2)
  return shape
}
