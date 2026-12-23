import {
  BoxGeometry,
  ConeGeometry,
  CylinderGeometry,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Object3D,
  SphereGeometry,
  type Material,
} from 'three'

export const TIRE_MAT = new MeshStandardMaterial({ color: '#16171a', roughness: 0.92, metalness: 0.0 })
export const HUB_MAT = new MeshStandardMaterial({ color: '#9a9c9f', roughness: 0.35, metalness: 0.75 })

/** Wheel with its axle along X. */
export function makeWheel(radius: number, width: number): Group {
  const group = new Group()
  const tire = new Mesh(new CylinderGeometry(radius, radius, width, 22), TIRE_MAT)
  tire.rotation.z = Math.PI / 2
  tire.castShadow = true
  group.add(tire)
  const hub = new Mesh(new CylinderGeometry(radius * 0.46, radius * 0.46, width * 1.06, 16), HUB_MAT)
  hub.rotation.z = Math.PI / 2
  group.add(hub)
  return group
}

export interface PropOptions {
  blades: number
  bladeLength: number
  bladeWidth: number
  pitch?: number
  bladeMat: Material
  spinnerColor?: string
  spinnerRadius?: number
  spinnerLength?: number
}

/** Propeller / fan spinning about the local Z axis. Origin at the hub. */
export function makePropeller(opts: PropOptions): Group {
  const group = new Group()
  const { blades, bladeLength, bladeWidth, pitch = 0.45, bladeMat } = opts
  for (let i = 0; i < blades; i++) {
    const bladePivot = new Group()
    bladePivot.rotation.z = (i / blades) * Math.PI * 2
    const blade = new Mesh(new BoxGeometry(bladeWidth, bladeLength, 0.028), bladeMat)
    blade.position.y = bladeLength / 2 + 0.06
    blade.rotation.y = pitch
    blade.castShadow = true
    // taper the tip slightly
    bladePivot.add(blade)
    const tip = new Mesh(new BoxGeometry(bladeWidth * 0.72, 0.16, 0.026), bladeMat)
    tip.position.set(0, bladeLength + 0.04, 0)
    tip.rotation.y = pitch
    // re-parent through a compensated wrapper is overkill; keep single blade silhouette
    tip.visible = false
    bladePivot.add(tip)
    group.add(bladePivot)
  }
  if (opts.spinnerColor) {
    const spinner = new Mesh(
      new ConeGeometry(opts.spinnerRadius ?? 0.24, opts.spinnerLength ?? 0.5, 20),
      new MeshStandardMaterial({ color: opts.spinnerColor, roughness: 0.32, metalness: 0.45 }),
    )
    spinner.rotation.x = -Math.PI / 2
    spinner.position.z = -(opts.spinnerLength ?? 0.5) / 2 + 0.04
    spinner.castShadow = true
    group.add(spinner)
  }
  return group
}

export function makeNavLight(color: string, x: number, y: number, z: number, size = 0.055): Mesh {
  const mesh = new Mesh(
    new SphereGeometry(size, 10, 8),
    new MeshBasicMaterial({ color, toneMapped: false }),
  )
  mesh.position.set(x, y, z)
  return mesh
}

/** Dispose every geometry and material under a root object. */
export function disposeTree(root: Object3D) {
  root.traverse((obj) => {
    const mesh = obj as Mesh
    if (mesh.geometry) mesh.geometry.dispose()
    const mat = mesh.material as Material | Material[] | undefined
    if (Array.isArray(mat)) mat.forEach((m) => disposeMaterial(m))
    else if (mat) disposeMaterial(mat)
  })
}

function disposeMaterial(mat: Material) {
  const m = mat as Material & { map?: { dispose?: () => void } | null; alphaMap?: { dispose?: () => void } | null }
  if (m.map) m.map.dispose?.()
  if (m.alphaMap) m.alphaMap.dispose?.()
  mat.dispose()
}
