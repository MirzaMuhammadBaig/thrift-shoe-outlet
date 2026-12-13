import * as THREE from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js'

// The people are avatars from the Microsoft Rocketbox library (MIT licence), converted to
// compact GLB files: one skinned mesh in metres with three material slots (body, head, hair).
// Their motion is the library's own motion capture, repacked into one file every avatar shares.
const BASE = `${import.meta.env.BASE_URL}models/people/`

// gender picks the motion set, hair says whether the avatar ships a hair/lash texture
export const CAST = {
  w1: { gender: 'f', hair: true },
  w2: { gender: 'f', hair: true },
  w3: { gender: 'f', hair: true },
  w4: { gender: 'f', hair: true },
  m1: { gender: 'm' },
  m2: { gender: 'm', hair: true },
  m3: { gender: 'm', hair: true },
  m4: { gender: 'm' },
  g1: { gender: 'f', child: true },
  g2: { gender: 'f', child: true },
  b1: { gender: 'm', child: true },
  s1: { gender: 'm', staff: true },
  s2: { gender: 'f', hair: true, staff: true },
}

const ROOT_BONE = 'Bip01'

// ---- motion ------------------------------------------------------------------------------
// motion.bin holds, per clip, int16 quaternions for each bone (a single key for bones that do
// not move in that clip) followed by the float32 hip path in units of standing hip height.
async function fetchMotion() {
  const [meta, bin] = await Promise.all([
    fetch(`${BASE}motion.json`).then((r) => r.json()),
    fetch(`${BASE}motion.bin`).then((r) => r.arrayBuffer()),
  ])
  const byName = new Map(meta.clips.map((c) => [c.name, c]))
  const decoded = new Map()
  const built = new Map()
  const ONE = new Float32Array([0])

  const decode = (c) => {
    if (decoded.has(c.name)) return decoded.get(c.name)
    const keys = c.loop ? c.frames + 1 : c.frames
    const times = new Float32Array(keys)
    for (let i = 0; i < keys; i++) times[i] = i / c.fps
    const still = new Set(c.still)
    const total = meta.bones.reduce((n, _, b) => n + (still.has(b) ? 4 : c.frames * 4), 0)
    const src = new Int16Array(bin, c.quat, total)
    let at = 0
    const tracks = meta.bones.map((bone, b) => {
      const n = still.has(b) ? 1 : c.frames
      const values = new Float32Array((n === 1 ? 1 : keys) * 4)
      for (let f = 0; f < n; f++) {
        const x = src[at++]
        const y = src[at++]
        const z = src[at++]
        const w = src[at++]
        const inv = 1 / Math.hypot(x, y, z, w)
        values[f * 4] = x * inv
        values[f * 4 + 1] = y * inv
        values[f * 4 + 2] = z * inv
        values[f * 4 + 3] = w * inv
      }
      if (n > 1 && c.loop) values.copyWithin(c.frames * 4, 0, 4)
      return { name: `${bone}.quaternion`, times: n === 1 ? ONE : times, values }
    })
    const out = { keys, times, tracks, path: new Float32Array(bin, c.pos, c.frames * 3) }
    decoded.set(c.name, out)
    return out
  }

  return {
    has: (name) => byName.has(name),
    info: (name) => byName.get(name),
    duration: (name) => {
      const c = byName.get(name)
      return c.loop ? c.frames / c.fps : (c.frames - 1) / c.fps
    },
    // Distance covered by one walk cycle, for a person with the given hip height.
    stride: (name, hip) => {
      const c = byName.get(name)
      return c.speed * hip * (c.frames / c.fps)
    },
    // The hip path scales with leg length, so a clip is built once per hip height.
    clip(name, hip) {
      const key = `${name}@${hip.toFixed(3)}`
      if (built.has(key)) return built.get(key)
      const c = byName.get(name)
      if (!c) throw new Error(`Unknown motion clip: ${name}`)
      const d = decode(c)
      const path = new Float32Array(d.keys * 3)
      for (let i = 0; i < c.frames * 3; i++) path[i] = d.path[i] * hip
      if (c.loop) path.copyWithin(c.frames * 3, 0, 3)
      const tracks = d.tracks.map((t) => new THREE.QuaternionKeyframeTrack(t.name, t.times, t.values))
      tracks.push(new THREE.VectorKeyframeTrack(`${ROOT_BONE}.position`, d.times, path))
      const clip = new THREE.AnimationClip(name, (d.keys - 1) / c.fps, tracks)
      built.set(key, clip)
      return clip
    },
  }
}

let motionPromise
export const loadMotion = () => (motionPromise ||= fetchMotion())

// ---- people ------------------------------------------------------------------------------
const textures = new THREE.TextureLoader()
const texture = async (url) => {
  const t = await textures.loadAsync(url)
  t.colorSpace = THREE.SRGBColorSpace
  t.anisotropy = 4
  return t
}

async function fetchPerson(id) {
  const spec = CAST[id]
  const [gltf, body, head, hair] = await Promise.all([
    new GLTFLoader().loadAsync(`${BASE}${id}.glb`),
    texture(`${BASE}${id}-body.webp`),
    texture(`${BASE}${id}-head.webp`),
    spec.hair ? texture(`${BASE}${id}-hair.webp`) : null,
  ])
  const scene = gltf.scene
  const materials = {
    body: new THREE.MeshStandardMaterial({ map: body, roughness: 0.86 }),
    head: new THREE.MeshStandardMaterial({ map: head, roughness: 0.62 }),
    hair: new THREE.MeshStandardMaterial({ map: hair, roughness: 0.78, alphaTest: 0.45, side: THREE.DoubleSide }),
  }
  let height = 0
  scene.traverse((o) => {
    if (!o.isMesh) return
    o.material = materials[o.material.name] || materials.body
    o.castShadow = true
    o.geometry.computeBoundingBox()
    height = Math.max(height, o.geometry.boundingBox.max.y)
    // The rest pose has the arms out; a generous sphere keeps culling correct in every pose.
    o.geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.9, 0), 1.5)
  })
  return { id, ...spec, scene, height, hip: scene.getObjectByName(ROOT_BONE).position.y }
}

const people = new Map()
export const loadPerson = (id) => {
  if (!people.has(id)) people.set(id, fetchPerson(id))
  return people.get(id)
}

export const loadPeople = async (ids) => {
  const [motion, ...list] = await Promise.all([loadMotion(), ...ids.map(loadPerson)])
  return { motion, people: Object.fromEntries(list.map((p) => [p.id, p])) }
}

// ---- figures -----------------------------------------------------------------------------
// One person on stage. Poses are set directly each frame as weighted clip samples, which keeps
// the whole store deterministic: the same clock always gives the same picture.
export function makeFigure(person, motion, scale = 1) {
  const root = cloneSkinned(person.scene)
  root.scale.setScalar(scale)
  // The clone gives every mesh its own skeleton; share one so bones are uploaded once.
  let shared = null
  root.traverse((o) => {
    if (!o.isSkinnedMesh) return
    if (shared) o.bind(shared, o.bindMatrix)
    else shared = o.skeleton
  })
  const mixer = new THREE.AnimationMixer(root)
  const actions = new Map()
  let live = []
  const prefix = `${person.gender}_`

  const action = (name) => {
    let a = actions.get(name)
    if (!a) {
      a = mixer.clipAction(motion.clip(prefix + name, person.hip))
      a.play()
      a.setEffectiveWeight(0)
      actions.set(name, a)
    }
    return a
  }

  return {
    root,
    person,
    scale,
    bone: (name) => root.getObjectByName(name),
    duration: (name) => motion.duration(prefix + name),
    loops: (name) => motion.info(prefix + name).loop,
    stride: (name) => motion.stride(prefix + name, person.hip) * scale,
    // layers: flat list [name, time, weight, name, time, weight, ...]; weights should sum to 1
    pose(layers, count) {
      for (const a of live) a.setEffectiveWeight(0)
      live = []
      for (let i = 0; i < count; i += 3) {
        const weight = layers[i + 2]
        if (weight < 0.002) continue
        const a = action(layers[i])
        const d = a.getClip().duration
        const t = layers[i + 1]
        a.time = motion.info(prefix + layers[i]).loop ? ((t % d) + d) % d : Math.min(Math.max(t, 0), d - 1e-3)
        a.setEffectiveWeight(weight)
        live.push(a)
      }
      mixer.update(0)
    },
  }
}
