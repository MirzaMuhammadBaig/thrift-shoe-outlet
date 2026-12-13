import { useLayoutEffect, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { MeshReflectorMaterial, Text, useTexture } from '@react-three/drei'
import * as THREE from 'three'
import { PIVOT_Y } from '../shoe/shape'
import { CINE, LAYOUT, ROOM, cineCloseness, cineLocal, sceneTime, smooth } from '../sequence'
import { COLORWAYS, EMBER, useSite } from '../store'
import { brand, hero, product } from '../content'
import { GLOWS } from '../quality'
import { TAU, angleDelta, mulberry32 } from '../hooks'
import { Shoe, ShoeStock } from './Shoe'

// The store. Surfaces use photographed materials (wood, plaster, leather: Poly Haven, CC0) and
// the soft pools of light on the floor and walls are painted into light maps, which is how a
// lit room is usually faked cheaply: the picture stays the same at any frame rate.

const BASE = import.meta.env.BASE_URL
const FONT = `${BASE}fonts/Anton-Regular.ttf`
const LIGHTBOX_LINE = hero.title.replace(/[.!]+$/, '').toUpperCase()

const { x0, x1, z0, z1, height: H } = ROOM
const WIDTH = x1 - x0
const DEPTH = z1 - z0
const MID_Z = (z0 + z1) / 2
const WALL = 0.3 // wall thickness

const BOARDS = [1.0, 1.65, 2.3] // shelf heights
const BAYS = [
  { cx: -3.5, len: 4.8 },
  { cx: 1.8, len: 2.6 },
]
const SIDE_SHELF = { from: -4.7, to: 4.7 }
const STOCK_SCALE = 0.15
const LAMP_ROWS = [-3.4, 0.4, 3.7]
const LAMP_COLS = [-4.5, -1.5, 1.5, 4.5]

// Colours of the unlit emitters. Meshes tagged layers={GLOWS} also feed the glow pass.
const LIT = { sign: EMBER, signSub: '#e9e5db', led: '#ffd9b0', lightBox: '#e6e1d5', lamp: '#fff0dc' }
const INK = '#131316'
const METAL = '#141417'

// ---- painted light -----------------------------------------------------------------------

function paint(w, h, draw) {
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  draw(canvas.getContext('2d'), w, h)
  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.channel = 0
  return tex
}

const rgba = ([r, g, b], a) => `rgba(${r},${g},${b},${a})`
const WARM = [255, 232, 206]
const COOL = [214, 226, 255]
const GLOW = [255, 110, 60]

// Soft elliptical pool of light, added on top of what is already there.
function pool(g, x, y, rx, ry, colour, alpha) {
  g.save()
  g.globalCompositeOperation = 'lighter'
  g.translate(x, y)
  g.scale(rx, ry)
  const grd = g.createRadialGradient(0, 0, 0, 0, 0, 1)
  grd.addColorStop(0, rgba(colour, alpha))
  grd.addColorStop(0.55, rgba(colour, alpha * 0.42))
  grd.addColorStop(1, rgba(colour, 0))
  g.fillStyle = grd
  g.fillRect(-1, -1, 2, 2)
  g.restore()
}

// Band of light fading away from one edge (LED strip under a shelf, spill along a wall).
function wash(g, x, y, w, h, colour, alpha, down = true) {
  g.save()
  g.globalCompositeOperation = 'lighter'
  const grd = g.createLinearGradient(0, down ? y : y + h, 0, down ? y + h : y)
  grd.addColorStop(0, rgba(colour, alpha))
  grd.addColorStop(1, rgba(colour, 0))
  g.fillStyle = grd
  g.fillRect(x, y, w, h)
  g.restore()
}

// Soft dark patch: where furniture meets the floor, where walls meet.
function shade(g, x, y, w, h, alpha, blur) {
  g.save()
  g.filter = `blur(${blur}px)`
  g.fillStyle = `rgba(0,0,0,${alpha})`
  g.fillRect(x, y, w, h)
  g.restore()
}

function useLightMaps() {
  return useMemo(() => {
    const S = 40 // pixels per metre
    // Floor: x across, z down the canvas (back wall at the top).
    const fw = WIDTH + WALL
    const fd = DEPTH + WALL
    const fx = (x) => (x - (x0 - WALL / 2)) * S
    const fz = (z) => (z - (z0 - WALL / 2)) * S
    const floor = paint(Math.round(fw * S), Math.round(fd * S), (g, w, h) => {
      g.fillStyle = 'rgb(60,57,54)'
      g.fillRect(0, 0, w, h)
      for (const z of LAMP_ROWS) for (const x of LAMP_COLS) pool(g, fx(x), fz(z), 2.6 * S, 2.6 * S, WARM, 0.36)
      pool(g, fx(LAYOUT.pedestal[0]), fz(LAYOUT.pedestal[1]), 2.1 * S, 2.1 * S, WARM, 0.5)
      // shelf lighting spilling onto the floor, daylight through the door
      wash(g, fx(-6.6), fz(z0), 5.8 * S, 1.5 * S, WARM, 0.3)
      wash(g, fx(0.2), fz(z0), 3.2 * S, 1.5 * S, WARM, 0.3)
      g.save()
      g.translate(fx(x0), 0)
      g.rotate(-Math.PI / 2)
      wash(g, -fz(SIDE_SHELF.to), 0, (SIDE_SHELF.to - SIDE_SHELF.from) * S, 1.5 * S, WARM, 0.3)
      g.restore()
      pool(g, fx(x1 - 0.2), fz(LAYOUT.door[1]), 2.6 * S, 2.0 * S, COOL, 0.3)
      pool(g, fx(0), fz(z0 + 0.2), 4.5 * S, 1.6 * S, GLOW, 0.16)
      // contact shade under furniture and along the walls
      const [cx, cz] = LAYOUT.counter
      const [cw, cl] = LAYOUT.counterSize
      shade(g, fx(cx - cw / 2 - 0.1), fz(cz - cl / 2 - 0.1), (cw + 0.2) * S, (cl + 0.2) * S, 0.55, 7)
      for (const [sx, sz] of LAYOUT.seats) shade(g, fx(sx - 0.72), fz(sz - 0.32), 1.44 * S, 0.64 * S, 0.5, 6)
      shade(g, fx(LAYOUT.pedestal[0] - 0.75), fz(LAYOUT.pedestal[1] - 0.75), 1.5 * S, 1.5 * S, 0.5, 9)
      shade(g, 0, 0, w, 0.5 * S, 0.5, 8)
      shade(g, 0, 0, 0.5 * S, h, 0.5, 8)
      shade(g, fx(3.6), fz(z0), 3.4 * S, 0.9 * S, 0.45, 8)
    })

    // Walls: across the wall, floor at the bottom of the canvas.
    const wy = (y) => (H - y) * S
    const wallBase = (g, w, h) => {
      g.fillStyle = 'rgb(66,63,60)'
      g.fillRect(0, 0, w, h)
      wash(g, 0, h - 1.4 * S, w, 1.4 * S, WARM, 0.1, false) // light bounced off the floor
    }
    const scallops = (g, from, to, px) => {
      for (let x = from; x <= to; x += 1.5) pool(g, px(x), wy(H - 0.15), 1.25 * S, 3.4 * S, WARM, 0.36)
    }
    const underShelf = (g, a, b) => {
      for (const y of BOARDS) wash(g, a, wy(y - 0.05), b - a, 0.5 * S, WARM, 0.5)
    }
    const bx = (x) => (x - x0) * S
    const back = paint(Math.round(WIDTH * S), Math.round(H * S), (g, w, h) => {
      wallBase(g, w, h)
      scallops(g, x0 + 0.8, x1 - 0.8, bx)
      for (const bay of BAYS) underShelf(g, bx(bay.cx - bay.len / 2), bx(bay.cx + bay.len / 2))
      pool(g, bx(0), wy(4.0), 4.2 * S, 1.5 * S, GLOW, 0.5)
      shade(g, 0, 0, 0.35 * S, h, 0.45, 7)
      shade(g, 0, 0, w, 0.3 * S, 0.4, 6)
    })
    // Left wall, seen from inside: canvas x runs from the shop front to the back wall.
    const lx = (z) => (z1 - z) * S
    const left = paint(Math.round(DEPTH * S), Math.round(H * S), (g, w, h) => {
      wallBase(g, w, h)
      scallops(g, z0 + 0.8, z1 - 0.8, (z) => lx(z))
      underShelf(g, lx(SIDE_SHELF.to), lx(SIDE_SHELF.from))
      shade(g, w - 0.35 * S, 0, 0.35 * S, h, 0.45, 7)
      shade(g, 0, 0, w, 0.3 * S, 0.4, 6)
    })
    return { floor, back, left }
  }, [])
}

// ---- photographed surfaces ---------------------------------------------------------------

function useSurfaces() {
  const t = useTexture({
    floor: `${BASE}textures/floor-planks.webp`,
    floorN: `${BASE}textures/floor-planks-n.webp`,
    plaster: `${BASE}textures/plaster.webp`,
    plasterN: `${BASE}textures/plaster-n.webp`,
    oak: `${BASE}textures/oak.webp`,
    oakN: `${BASE}textures/oak-n.webp`,
    leather: `${BASE}textures/leather.webp`,
    leatherN: `${BASE}textures/leather-n.webp`,
  })
  return useMemo(() => {
    const tile = (tex, u, v, colour) => {
      const c = tex.clone()
      c.wrapS = c.wrapT = THREE.RepeatWrapping
      c.repeat.set(u, v)
      c.colorSpace = colour ? THREE.SRGBColorSpace : THREE.NoColorSpace
      c.anisotropy = 8
      c.needsUpdate = true
      return c
    }
    // The floor gets its own flat, dim surroundings to reflect. Left to mirror the studio light
    // boxes it brightens and darkens in bands along the planks as the camera moves; its sheen
    // comes from the planar reflection of the room instead.
    const dim = new THREE.DataTexture(new Uint8Array(64 * 32 * 4).map((_, i) => [46, 44, 42, 255][i % 4]), 64, 32)
    dim.mapping = THREE.EquirectangularReflectionMapping
    dim.colorSpace = THREE.SRGBColorSpace
    dim.needsUpdate = true
    const floor = { map: tile(t.floor, 6.4, 5.2, true), normalMap: tile(t.floorN, 6.4, 5.2), normalScale: new THREE.Vector2(0.6, 0.6), envMap: dim }
    const plaster = (u, v) => ({ map: tile(t.plaster, u, v, true), normalMap: tile(t.plasterN, u, v) })
    const oak = (u, v) => new THREE.MeshStandardMaterial({ map: tile(t.oak, u, v, true), normalMap: tile(t.oakN, u, v), roughness: 0.62, color: '#d8c7ae' })
    return {
      floor,
      backWall: plaster(4.6, 1.7),
      sideWall: plaster(3.8, 1.7),
      board: oak(4, 1),
      boardShort: oak(1.4, 1),
      panel: oak(1.2, 1.2),
      leather: new THREE.MeshStandardMaterial({ map: tile(t.leather, 2, 1, true), normalMap: tile(t.leatherN, 2, 1), roughness: 0.55, color: '#e9e2d6' }),
      metal: new THREE.MeshStandardMaterial({ color: METAL, roughness: 0.45, metalness: 0.6 }),
      dark: new THREE.MeshStandardMaterial({ color: '#19191c', roughness: 0.9 }),
      section: new THREE.MeshStandardMaterial({ color: '#0e0e10', roughness: 1 }),
    }
  }, [t])
}

// ---- architecture ------------------------------------------------------------------------

function Architecture({ low, look, light }) {
  const fw = WIDTH + WALL
  const fd = DEPTH + WALL
  return (
    <group>
      {/* the dark stage the shop stands on, and the pavement outside the door */}
      <mesh rotation-x={-Math.PI / 2} position={[0, -0.16, 0]}>
        <planeGeometry args={[90, 90]} />
        <meshStandardMaterial color="#08080a" roughness={1} />
      </mesh>
      <mesh position={[x1 + 3.56, -0.08, MID_Z]} receiveShadow>
        <boxGeometry args={[6.5, 0.16, fd + 0.6]} />
        <meshStandardMaterial color="#1a1a1d" roughness={0.95} />
      </mesh>
      {/* the slab stops short of the floor surface: two faces at one height would shimmer */}
      <mesh position={[0, -0.1, MID_Z]} material={look.section}>
        <boxGeometry args={[fw + 0.3, 0.16, fd + 0.3]} />
      </mesh>

      {/* floor */}
      <mesh rotation-x={-Math.PI / 2} position={[0, 0, MID_Z]} receiveShadow>
        <planeGeometry args={[fw, fd]} />
        {low ? (
          <meshStandardMaterial {...look.floor} color="#efe6d6" roughness={0.82} lightMap={light.floor} lightMapIntensity={5.2} />
        ) : (
          <MeshReflectorMaterial
            {...look.floor}
            color="#efe6d6"
            roughness={0.82}
            metalness={0}
            lightMap={light.floor}
            lightMapIntensity={5.2}
            blur={[420, 140]}
            resolution={512}
            mixBlur={1}
            mixStrength={1.0}
            depthScale={1}
            minDepthThreshold={0.4}
            maxDepthThreshold={1.3}
            mirror={0.25}
          />
        )}
      </mesh>

      {/* back wall: plaster below, a dark band for the sign above */}
      <mesh position={[0, H / 2, z0]} receiveShadow>
        <planeGeometry args={[WIDTH, H]} />
        <meshStandardMaterial {...look.backWall} color="#d6d1c8" roughness={0.92} lightMap={light.back} lightMapIntensity={4.6} />
      </mesh>
      <mesh position={[0, 4.12, z0 + 0.012]}>
        <planeGeometry args={[WIDTH, 2.16]} />
        <meshStandardMaterial color="#1e1e22" roughness={0.9} />
      </mesh>
      <mesh position={[0, 3.03, z0 + 0.02]} material={look.metal}>
        <boxGeometry args={[WIDTH, 0.03, 0.03]} />
      </mesh>
      <mesh position={[0, H / 2, z0 - WALL / 2 - 0.005]} material={look.section}>
        <boxGeometry args={[fw + WALL, H, WALL]} />
      </mesh>

      {/* left wall */}
      <mesh position={[x0, H / 2, MID_Z]} rotation-y={Math.PI / 2} receiveShadow>
        <planeGeometry args={[DEPTH, H]} />
        <meshStandardMaterial {...look.sideWall} color="#d6d1c8" roughness={0.92} lightMap={light.left} lightMapIntensity={4.6} />
      </mesh>
      <mesh position={[x0 - WALL / 2 - 0.005, H / 2, MID_Z]} material={look.section}>
        <boxGeometry args={[WALL, H, fd]} />
      </mesh>

      {/* skirting */}
      <mesh position={[0, 0.05, z0 + 0.012]} material={look.dark}>
        <boxGeometry args={[WIDTH, 0.1, 0.02]} />
      </mesh>
      <mesh position={[x0 + 0.012, 0.05, MID_Z]} material={look.dark}>
        <boxGeometry args={[0.02, 0.1, DEPTH]} />
      </mesh>

      {/* ceiling and roof */}
      <mesh rotation-x={Math.PI / 2} position={[0, H, MID_Z]}>
        <planeGeometry args={[fw, fd]} />
        <meshStandardMaterial color="#303036" roughness={0.95} />
      </mesh>
      <mesh position={[0, H + 0.11, MID_Z]} material={look.section}>
        <boxGeometry args={[fw + 0.3, 0.2, fd + 0.3]} />
      </mesh>

      {/* storefront: glazing, mullions, doorway */}
      <group position={[x1 + 0.15, 0, 0]}>
        <mesh position={[0, 2.6, -1.6]}>
          <boxGeometry args={[0.04, 4.2, 7.8]} />
          <meshStandardMaterial color="#a9bccb" roughness={0.08} metalness={0.3} transparent opacity={0.1} depthWrite={false} />
        </mesh>
        {[-5.5, -2.9, -0.3, 2.3].map((z) => (
          <mesh key={z} position={[0, 2.6, z]} material={look.metal}>
            <boxGeometry args={[0.12, 4.2, 0.12]} />
          </mesh>
        ))}
        <mesh position={[0, 0.25, -1.6]} material={look.dark}>
          <boxGeometry args={[0.3, 0.5, 7.9]} />
        </mesh>
        <mesh position={[0, 4.95, -1.6]} material={look.dark}>
          <boxGeometry args={[0.3, 0.5, 7.9]} />
        </mesh>
        <mesh position={[0, 3.95, 3.45]} material={look.dark}>
          <boxGeometry args={[0.3, 2.5, 2.3]} />
        </mesh>
        <mesh position={[0, H / 2, 5.275]} material={look.dark}>
          <boxGeometry args={[0.3, H, 1.35]} />
        </mesh>
        <mesh position={[-0.17, 2.68, 3.45]} layers={GLOWS}>
          <boxGeometry args={[0.04, 0.05, 2.2]} />
          <meshBasicMaterial color={EMBER} toneMapped={false} />
        </mesh>
      </group>
      <mesh position={[x1 - 0.75, 0.008, LAYOUT.door[1]]} receiveShadow>
        <boxGeometry args={[1.3, 0.016, 1.9]} />
        <meshStandardMaterial color="#202024" roughness={1} />
      </mesh>

      {/* lighting tracks */}
      {LAMP_ROWS.map((z) => (
        <group key={z} position={[0, H - 0.2, z]}>
          <mesh material={look.metal}>
            <boxGeometry args={[12.5, 0.05, 0.05]} />
          </mesh>
          {LAMP_COLS.map((x) => (
            <group key={x} position={[x, -0.14, 0]}>
              <mesh material={look.metal}>
                <cylinderGeometry args={[0.07, 0.09, 0.2, 16]} />
              </mesh>
              <mesh position={[0, -0.105, 0]} rotation-x={Math.PI / 2} layers={GLOWS}>
                <circleGeometry args={[0.075, 16]} />
                <meshBasicMaterial color={LIT.lamp} toneMapped={false} />
              </mesh>
            </group>
          ))}
        </group>
      ))}
    </group>
  )
}

// ---- shelving and stock ------------------------------------------------------------------

const STOCK = (() => {
  const rnd = mulberry32(7)
  const jitter = () => (rnd() - 0.5) * 0.2
  const items = []
  for (const y of BOARDS) {
    for (let i = 0; i < 13; i++) items.push({ p: [-6.74, y + 0.025, -4.2 + i * 0.7], r: -Math.PI / 2 + 0.22 + jitter() })
    for (let i = 0; i < 7; i++) items.push({ p: [-5.55 + i * 0.68, y + 0.025, -5.26], r: -0.22 + jitter() })
    for (let i = 0; i < 4; i++) items.push({ p: [0.85 + i * 0.63, y + 0.025, -5.26], r: -0.22 + jitter() })
  }
  return items
})()

function Stock({ low }) {
  // Phones only dress the back wall: every pair is the full-detail model.
  const items = useMemo(() => (low ? STOCK.filter((it) => it.p[2] < -5) : STOCK), [low])
  return <ShoeStock items={items} scale={STOCK_SCALE} />
}

function Shelving({ look }) {
  const sideLen = SIDE_SHELF.to - SIDE_SHELF.from
  const sideMid = (SIDE_SHELF.to + SIDE_SHELF.from) / 2
  const posts = useMemo(() => {
    const out = []
    for (let z = SIDE_SHELF.from; z <= SIDE_SHELF.to + 0.01; z += sideLen / 6) out.push([x0 + 0.03, z])
    for (const bay of BAYS) for (let i = 0; i <= Math.round(bay.len / 1.3); i++) out.push([bay.cx - bay.len / 2 + (i * bay.len) / Math.round(bay.len / 1.3), z0 + 0.03])
    return out
  }, [sideLen])
  return (
    <group>
      {posts.map(([x, z], i) => (
        <mesh key={i} position={[x, 1.35, z]} material={look.metal}>
          <boxGeometry args={[0.035, 2.7, 0.035]} />
        </mesh>
      ))}
      {BOARDS.map((y) => (
        <group key={y}>
          <mesh position={[x0 + 0.25, y, sideMid]} rotation-y={Math.PI / 2} castShadow receiveShadow material={look.board}>
            <boxGeometry args={[sideLen, 0.05, 0.5]} />
          </mesh>
          <mesh position={[x0 + 0.49, y - 0.04, sideMid]} layers={GLOWS}>
            <boxGeometry args={[0.02, 0.02, sideLen]} />
            <meshBasicMaterial color={LIT.led} toneMapped={false} />
          </mesh>
          {BAYS.map((bay) => (
            <group key={bay.cx}>
              <mesh position={[bay.cx, y, z0 + 0.25]} castShadow receiveShadow material={bay.len > 3 ? look.board : look.boardShort}>
                <boxGeometry args={[bay.len, 0.05, 0.5]} />
              </mesh>
              <mesh position={[bay.cx, y - 0.04, z0 + 0.49]} layers={GLOWS}>
                <boxGeometry args={[bay.len, 0.02, 0.02]} />
                <meshBasicMaterial color={LIT.led} toneMapped={false} />
              </mesh>
            </group>
          ))}
        </group>
      ))}
    </group>
  )
}

// Boxed pairs, drawn as one instanced mesh however many there are.
const BOX = [0.34, 0.13, 0.22]
const BOX_TONES = ['#e9e5db', EMBER, '#26262b', '#e9e5db', '#d8d3c6', EMBER]
function Boxes({ items }) {
  const ref = useRef()
  useLayoutEffect(() => {
    const mesh = ref.current
    const dummy = new THREE.Object3D()
    const colour = new THREE.Color()
    items.forEach((it, i) => {
      dummy.position.set(it.p[0], it.p[1], it.p[2])
      dummy.rotation.set(0, it.r || 0, 0)
      dummy.updateMatrix()
      mesh.setMatrixAt(i, dummy.matrix)
      mesh.setColorAt(i, colour.set(it.c))
    })
    mesh.instanceMatrix.needsUpdate = true
    mesh.instanceColor.needsUpdate = true
    mesh.computeBoundingSphere()
  }, [items])
  return (
    <instancedMesh ref={ref} args={[null, null, items.length]} castShadow receiveShadow>
      <boxGeometry args={BOX} />
      <meshStandardMaterial roughness={0.78} />
    </instancedMesh>
  )
}

const BOX_ITEMS = (() => {
  const rnd = mulberry32(21)
  const tone = () => BOX_TONES[(rnd() * BOX_TONES.length) | 0]
  const items = []
  // stock wall behind the counter: five shelves of boxes, long side out
  for (let row = 0; row < 5; row++) {
    for (let col = 0; col < 8; col++) {
      const n = 1 + ((rnd() * 3) | 0)
      for (let k = 0; k < n; k++) items.push({ p: [3.95 + col * 0.39, 0.42 + row * 0.6 + k * 0.135, z0 + 0.2], r: (rnd() - 0.5) * 0.06, c: tone() })
    }
  }
  // the fitting stock by the benches
  const [sx, sz] = LAYOUT.stack
  for (let col = 0; col < 3; col++) {
    const n = 2 + ((rnd() * 3) | 0)
    for (let k = 0; k < n; k++) items.push({ p: [sx - 0.4 + col * 0.4, 0.29 + k * 0.135, sz + 0.02], r: (rnd() - 0.5) * 0.18, c: tone() })
  }
  // a box opened beside each bench
  for (const [bx, bz] of LAYOUT.seats) items.push({ p: [bx + (bx < 3 ? -0.95 : 0.95), 0.065, bz + 0.45], r: 0.4, c: '#e9e5db' })
  return items
})()

// ---- signage -----------------------------------------------------------------------------

function Signage() {
  return (
    <group>
      <Text font={FONT} position={[0, 4.3, z0 + 0.03]} fontSize={1.22} letterSpacing={0.07} anchorX="center" anchorY="middle" layers={GLOWS}>
        {brand.wordmark}
        <meshBasicMaterial color={LIT.sign} toneMapped={false} />
      </Text>
      <Text font={FONT} position={[0, 3.46, z0 + 0.03]} fontSize={0.24} letterSpacing={0.72} anchorX="center" anchorY="middle">
        {brand.signSub}
        <meshBasicMaterial color={LIT.signSub} toneMapped={false} />
      </Text>

      {/* light box between the shelving bays */}
      <group position={[-0.3, 1.56, z0 + 0.06]}>
        <mesh>
          <boxGeometry args={[1.34, 2.3, 0.1]} />
          <meshStandardMaterial color="#0f0f12" roughness={0.6} />
        </mesh>
        <mesh position={[0, 0, 0.052]}>
          <planeGeometry args={[1.22, 2.18]} />
          <meshBasicMaterial color={LIT.lightBox} toneMapped={false} />
        </mesh>
        <Text font={FONT} position={[0, 0.2, 0.06]} fontSize={0.62} anchorX="center" anchorY="middle" color={INK}>
          {product.short}
        </Text>
        <mesh position={[0, -0.28, 0.058]}>
          <planeGeometry args={[0.86, 0.035]} />
          <meshBasicMaterial color={EMBER} toneMapped={false} />
        </mesh>
        <Text font={FONT} position={[0, -0.5, 0.06]} fontSize={0.105} letterSpacing={0.14} anchorX="center" anchorY="middle" color={INK}>
          {LIGHTBOX_LINE}
        </Text>
      </group>
    </group>
  )
}

// Framed product photographs high on the left wall.
const POSTERS = [
  { z: -3.3, shot: 'street-side', ground: '#e4dfd3' },
  { z: 0, shot: 'ember-angle', ground: '#1b1b1f' },
  { z: 3.3, shot: 'midnight-side', ground: '#e4dfd3' },
]
function Posters() {
  const shots = useTexture(POSTERS.map((p) => `${BASE}products/${p.shot}.png`))
  useMemo(() => shots.forEach((t) => (t.colorSpace = THREE.SRGBColorSpace)), [shots])
  return (
    <group>
      {POSTERS.map((p, i) => (
        <group key={p.z} position={[x0 + 0.03, 3.92, p.z]} rotation-y={Math.PI / 2}>
          <mesh>
            <boxGeometry args={[2.3, 1.62, 0.05]} />
            <meshStandardMaterial color={METAL} roughness={0.5} metalness={0.5} />
          </mesh>
          <mesh position={[0, 0, 0.027]}>
            <planeGeometry args={[2.2, 1.52]} />
            <meshStandardMaterial color={p.ground} roughness={0.9} />
          </mesh>
          <mesh position={[0, -0.04, 0.03]}>
            <planeGeometry args={[1.9, 1.425]} />
            <meshStandardMaterial map={shots[i]} transparent roughness={0.85} depthWrite={false} />
          </mesh>
        </group>
      ))}
    </group>
  )
}

// ---- furniture ---------------------------------------------------------------------------

function Furniture({ look }) {
  const [cx, cz] = LAYOUT.counter
  const [cw, cl] = LAYOUT.counterSize
  const top = LAYOUT.counterTop
  const [bw, bd] = LAYOUT.benchSize
  const [sx, sz] = LAYOUT.stack
  return (
    <group>
      {/* till counter: oak body, stone top, lit edge on the customer side */}
      <group position={[cx, 0, cz]}>
        <mesh position={[0, (top - 0.06) / 2, 0]} castShadow receiveShadow material={look.panel}>
          <boxGeometry args={[cw, top - 0.06, cl]} />
        </mesh>
        <mesh position={[0, 0.04, 0]} material={look.dark}>
          <boxGeometry args={[cw + 0.02, 0.08, cl + 0.02]} />
        </mesh>
        <mesh position={[0, top - 0.03, 0]} castShadow>
          <boxGeometry args={[cw + 0.14, 0.06, cl + 0.14]} />
          <meshStandardMaterial color="#2b2b30" roughness={0.3} metalness={0.25} />
        </mesh>
        <mesh position={[-cw / 2 - 0.012, top - 0.13, 0]} layers={GLOWS}>
          <boxGeometry args={[0.02, 0.03, cl]} />
          <meshBasicMaterial color={EMBER} toneMapped={false} />
        </mesh>
        {/* till screen, facing the cashier */}
        <group position={[0.12, top, -0.55]} rotation-y={-Math.PI / 2 + 0.25}>
          <mesh position={[0, 0.2, 0]}>
            <boxGeometry args={[0.5, 0.32, 0.03]} />
            <meshStandardMaterial color="#0e0e11" roughness={0.4} />
          </mesh>
          <mesh position={[0, 0.2, -0.017]} rotation-y={Math.PI}>
            <planeGeometry args={[0.44, 0.26]} />
            <meshBasicMaterial color="#4a4a54" toneMapped={false} />
          </mesh>
          <mesh position={[0, 0.02, 0]}>
            <boxGeometry args={[0.2, 0.04, 0.14]} />
            <meshStandardMaterial color="#0e0e11" roughness={0.4} />
          </mesh>
        </group>
        {/* bags waiting to be filled */}
        {[-0.95, -0.72].map((z, i) => (
          <mesh key={z} position={[0.02 + i * 0.05, top + 0.18, z]} rotation-y={0.2 - i * 0.5} castShadow>
            <boxGeometry args={[0.3, 0.36, 0.13]} />
            <meshStandardMaterial color={EMBER} roughness={0.72} />
          </mesh>
        ))}
      </group>

      {/* stock wall behind the counter */}
      <group position={[5.32, 0, z0 + 0.2]}>
        {[0.34, 0.94, 1.54, 2.14, 2.74].map((y) => (
          <mesh key={y} position={[0, y, 0]} castShadow receiveShadow material={look.boardShort}>
            <boxGeometry args={[3.2, 0.04, 0.4]} />
          </mesh>
        ))}
        {[-1.6, 1.6].map((x) => (
          <mesh key={x} position={[x, 1.6, 0]} material={look.metal}>
            <boxGeometry args={[0.04, 3.2, 0.4]} />
          </mesh>
        ))}
      </group>

      {/* try-on benches */}
      {LAYOUT.seats.map(([x, z]) => (
        <group key={x} position={[x, 0, z]}>
          <mesh position={[0, LAYOUT.benchTop - 0.06, 0]} castShadow receiveShadow material={look.leather}>
            <boxGeometry args={[bw, 0.12, bd]} />
          </mesh>
          <mesh position={[0, 0.215, 0]} castShadow material={look.panel}>
            <boxGeometry args={[bw - 0.1, 0.25, bd - 0.08]} />
          </mesh>
          <mesh position={[0, 0.045, 0]} material={look.metal}>
            <boxGeometry args={[bw - 0.2, 0.09, bd - 0.18]} />
          </mesh>
        </group>
      ))}

      {/* low trolley of fitting stock at the front */}
      <group position={[sx, 0, sz]}>
        <mesh position={[0, 0.2, 0.02]} castShadow receiveShadow material={look.panel}>
          <boxGeometry args={[1.3, 0.05, 0.42]} />
        </mesh>
        {[-0.6, 0.6].map((x) => (
          <mesh key={x} position={[x, 0.1, 0.02]} material={look.metal}>
            <boxGeometry args={[0.04, 0.2, 0.38]} />
          </mesh>
        ))}
      </group>

      <Boxes items={BOX_ITEMS} />

      {/* pedestal and rug */}
      <group position={[LAYOUT.pedestal[0], 0, LAYOUT.pedestal[1]]}>
        <mesh position={[0, 0.006, 0]} rotation-x={-Math.PI / 2} receiveShadow>
          <circleGeometry args={[1.9, 64]} />
          <meshStandardMaterial color="#34343a" roughness={1} />
        </mesh>
        <mesh position={[0, 0.01, 0]} rotation-x={-Math.PI / 2}>
          <ringGeometry args={[1.84, 1.9, 96]} />
          <meshBasicMaterial color="#7a3018" toneMapped={false} />
        </mesh>
        <mesh position={[0, LAYOUT.pedestalTop / 2, 0]} castShadow receiveShadow>
          <cylinderGeometry args={[0.62, 0.68, LAYOUT.pedestalTop, 56]} />
          <meshStandardMaterial color="#1d1d22" roughness={0.45} metalness={0.25} />
        </mesh>
        <mesh position={[0, LAYOUT.pedestalTop + 0.004, 0]} rotation-x={Math.PI / 2} layers={GLOWS}>
          <torusGeometry args={[0.62, 0.012, 8, 72]} />
          <meshBasicMaterial color={EMBER} toneMapped={false} />
        </mesh>
      </group>
    </group>
  )
}

const HERO_SCALE = 0.42
const PRESENT_ANGLE = -0.5 // toe toward the lens, slightly right

// The shoe on the pedestal. It turns slowly, and when the hero camera cranes in it squares
// up to the lens and performs: a spinning hop, a look at the sole, two quick hops.
function PedestalShoe({ reduced }) {
  const colorway = useSite((s) => s.colorway)
  const pivot = useRef()
  const spin = useRef(0.4)

  useFrame((state, dtRaw) => {
    const node = pivot.current
    if (!node) return
    const dt = Math.min(dtRaw, 0.1)
    const tc = cineLocal(sceneTime(state))
    const w = reduced ? 0 : cineCloseness(tc)

    // Free turntable when wide, steer to the presentation angle when close.
    spin.current += dt * 0.32 * (1 - w) * (reduced ? 0 : 1)
    spin.current += angleDelta(spin.current, PRESENT_ANGLE) * (1 - Math.exp(-dt * 3.2)) * w

    let lift = 0
    let extraSpin = 0
    let tilt = 0
    let squash = 0
    if (!reduced) {
      // a full turn in the air
      const a = (tc - CINE.spin[0]) / (CINE.spin[1] - CINE.spin[0])
      if (a > 0 && a < 1) {
        lift += Math.sin(Math.PI * a) * 0.34
        extraSpin = smooth(0, 1, a) * TAU
        squash += Math.max(0, 1 - a * 9) * 0.18 + Math.max(0, 1 - (1 - a) * 9) * 0.18
      }
      // tips back to show the sole
      const b = (tc - CINE.sole[0]) / (CINE.sole[1] - CINE.sole[0])
      if (b > 0 && b < 1) {
        const k = smooth(0, 0.3, b) * (1 - smooth(0.7, 1, b))
        tilt = -1.15 * k
        lift += 0.24 * k
      }
      // two quick hops
      const c = (tc - CINE.hops[0]) / (CINE.hops[1] - CINE.hops[0])
      if (c > 0 && c < 1) {
        const hop = Math.abs(Math.sin(Math.PI * 2 * c))
        lift += hop * 0.2
        squash += Math.max(0, 0.25 - hop) * 0.5
      }
    }

    node.position.y = LAYOUT.pedestalTop + PIVOT_Y * HERO_SCALE + lift
    node.rotation.set(tilt, spin.current + extraSpin, 0)
    node.scale.set(HERO_SCALE * (1 + squash * 0.5), HERO_SCALE * (1 - squash), HERO_SCALE * (1 + squash * 0.5))
  })

  return (
    <group ref={pivot} position={[LAYOUT.pedestal[0], LAYOUT.pedestalTop, LAYOUT.pedestal[1]]} scale={HERO_SCALE}>
      <Shoe finish={COLORWAYS[colorway].id} position={[0, -PIVOT_Y, 0]} />
    </group>
  )
}

// Mounted outside the hideable store group: the light count must never change,
// otherwise every material recompiles the moment the store is culled.
export function StoreLights({ low }) {
  const target = useMemo(() => {
    const o = new THREE.Object3D()
    o.position.set(LAYOUT.pedestal[0], 1.1, LAYOUT.pedestal[1])
    return o
  }, [])
  const shadowSize = low ? 1024 : 2048

  return (
    <group>
      <directionalLight position={[3.5, 11, 6]} intensity={1.25} castShadow shadow-mapSize={[shadowSize, shadowSize]} shadow-bias={-0.0004} shadow-normalBias={0.03}>
        <orthographicCamera attach="shadow-camera" args={[-11, 11, 9, -9, 1, 32]} />
      </directionalLight>

      <primitive object={target} />
      <spotLight position={[0.7, 5.0, 2.4]} target={target} angle={0.36} penumbra={0.75} intensity={90} distance={10} color="#fff1e2" castShadow={!low} shadow-mapSize={[512, 512]} shadow-bias={-0.0004} />

      <pointLight position={[0, 3.6, -4.3]} color={EMBER} intensity={16} distance={8} />
      <pointLight position={[-3.8, 4.2, 0.4]} color="#ffe6cc" intensity={46} distance={12} />
      <pointLight position={[3.6, 4.2, 0.2]} color="#ffecd6" intensity={46} distance={12} />
      <pointLight position={[8.6, 2.6, 3.4]} color="#cfdcff" intensity={14} distance={7} />
    </group>
  )
}

export function StoreSet({ low, reduced }) {
  const look = useSurfaces()
  const light = useLightMaps()
  return (
    <group>
      <Architecture low={low} look={look} light={light} />
      <Shelving look={look} />
      <Stock low={low} />
      <Signage />
      <Posters />
      <Furniture look={look} />
      <PedestalShoe reduced={reduced} />
    </group>
  )
}
