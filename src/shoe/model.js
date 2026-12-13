import { use } from 'react'
import * as THREE from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { finishes } from '../content'

// The real shoe: Khronos "Materials Variants Shoe" (c) Shopify, CC BY 4.0.
// It ships three material variants; the other finishes are tints of the lightest one.
const URL = `${import.meta.env.BASE_URL}models/shoe.glb`
const LENGTH = 3 // scene units, heel to toe, matching the choreography in sequence.js

async function load() {
  const gltf = await new GLTFLoader().loadAsync(URL)
  const names = (gltf.parser.json.extensions?.KHR_materials_variants?.variants || []).map((v) => v.name)
  gltf.scene.updateMatrixWorld(true)

  const meshes = []
  gltf.scene.traverse((o) => o.isMesh && meshes.push(o))

  // Bake every mesh into one frame: toe toward +x, sole on y = 0, centred, LENGTH long.
  const box = new THREE.Box3()
  for (const m of meshes) {
    m.geometry = m.geometry.clone().applyMatrix4(m.matrixWorld)
    m.geometry.computeBoundingBox()
    box.union(m.geometry.boundingBox)
  }
  const size = box.getSize(new THREE.Vector3())
  const centre = box.getCenter(new THREE.Vector3())
  const fix = new THREE.Matrix4()
    .makeScale(LENGTH / size.x, LENGTH / size.x, LENGTH / size.x)
    .multiply(new THREE.Matrix4().makeTranslation(-centre.x, -box.min.y, -centre.z))

  const parts = []
  for (const m of meshes) {
    m.geometry.applyMatrix4(fix)
    m.geometry.computeBoundingSphere()
    const byVariant = {}
    const mappings = m.userData.gltfExtensions?.KHR_materials_variants?.mappings || []
    await Promise.all(
      mappings.map(async (map) => {
        const mat = await gltf.parser.getDependency('material', map.material)
        for (const v of map.variants) byVariant[names[v]] = mat
      }),
    )
    const base = byVariant.street || m.material
    const materials = {}
    for (const f of finishes) {
      let mat = byVariant[f.variant]
      if (!mat || f.tint) {
        mat = (byVariant[f.variant] || base).clone()
        if (f.tint) mat.color.set(f.tint)
      }
      mat.fog = false
      mat.envMapIntensity = 1.1
      materials[f.id] = mat
    }
    parts.push({ geometry: m.geometry, materials })
  }
  const s = LENGTH / size.x
  return { parts, height: size.y * s, width: size.z * s }
}

let promise
export const loadShoe = () => (promise ||= load())

// Suspends until the model is ready.
export const useShoe = () => use(loadShoe())
