import { BufferAttribute, BufferGeometry, Matrix4, Mesh, type Material, type Object3D } from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

interface Bucket {
  material: Material
  castShadow: boolean
  receiveShadow: boolean
  renderOrder: number
  indexed: boolean
  sources: Mesh[]
  geos: BufferGeometry[]
}

/**
 * Bakes every static mesh below `root` that shares a material (and shadow /
 * render-order flags) into a single mesh. Meshes inside `exclude` (or that
 * descend from it) are left untouched, which keeps animated lights, beacons
 * and windsocks independent. Returns the number of draw calls saved.
 */
export function mergeStaticMeshes(root: Object3D, exclude: Set<Object3D> = new Set()): number {
  root.updateMatrixWorld(true)
  const rootInv = new Matrix4().copy(root.matrixWorld).invert()
  const buckets = new Map<string, Bucket>()

  root.traverse((obj) => {
    if (!(obj as Mesh).isMesh) return
    const mesh = obj as Mesh
    if (Array.isArray(mesh.material)) return
    if (mesh.userData.noMerge) return
    let p: Object3D | null = obj
    while (p && p !== root) {
      if (exclude.has(p)) return
      p = p.parent
    }
    if (p !== root) return
    const g = mesh.geometry
    if (!g.getAttribute('position')) return
    const mat = mesh.material as Material
    const key = `${mat.uuid}|${mesh.castShadow ? 1 : 0}|${mesh.receiveShadow ? 1 : 0}|${mesh.renderOrder}|${g.index ? 'i' : 'n'}`
    let bucket = buckets.get(key)
    if (!bucket) {
      bucket = {
        material: mat,
        castShadow: mesh.castShadow,
        receiveShadow: mesh.receiveShadow,
        renderOrder: mesh.renderOrder,
        indexed: !!g.index,
        sources: [],
        geos: [],
      }
      buckets.set(key, bucket)
    }
    bucket.sources.push(mesh)
  })

  let saved = 0
  const rel = new Matrix4()
  for (const bucket of buckets.values()) {
    if (bucket.sources.length < 2) continue
    // Normalise attributes: mergeGeometries needs identical attribute sets.
    const geos: BufferGeometry[] = []
    for (const mesh of bucket.sources) {
      const g = mesh.geometry.clone()
      for (const name of Object.keys(g.attributes)) {
        if (name !== 'position' && name !== 'normal' && name !== 'uv') g.deleteAttribute(name)
      }
      if (!g.getAttribute('normal')) g.computeVertexNormals()
      if (!g.getAttribute('uv')) {
        const count = g.getAttribute('position').count
        g.setAttribute('uv', new BufferAttribute(new Float32Array(count * 2), 2))
      }
      rel.multiplyMatrices(rootInv, mesh.matrixWorld)
      g.applyMatrix4(rel)
      geos.push(g)
    }
    const merged = mergeGeometries(geos, false)
    if (!merged) {
      for (const g of geos) g.dispose()
      continue
    }
    for (const g of geos) g.dispose()
    for (const mesh of bucket.sources) {
      mesh.removeFromParent()
      mesh.geometry.dispose()
    }
    const mesh = new Mesh(merged, bucket.material)
    mesh.castShadow = bucket.castShadow
    mesh.receiveShadow = bucket.receiveShadow
    mesh.renderOrder = bucket.renderOrder
    mesh.name = `merged:${(bucket.material as { name?: string }).name || 'mat'}`
    root.add(mesh)
    saved += bucket.sources.length - 1
  }
  return saved
}
