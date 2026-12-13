import { useEffect, useMemo, useRef, useState } from 'react'
import { useFrame } from '@react-three/fiber'
import { Billboard, ContactShadows, useScroll } from '@react-three/drei'
import * as THREE from 'three'
import { FALL_HEIGHT, HOLD, PHASE, S, SHOE_TRACK, STATIONS, bump, fallAt, journeyOf, sampleTrack, sceneTime, smooth } from '../sequence'
import { PIVOT_Y } from '../shoe/shape'
import { COLORWAYS, EMBER, useSite } from '../store'
import { angleDelta, mulberry32 } from '../hooks'
import { GLOW_ONLY } from '../quality'
import { Shoe } from './Shoe'

const FLOOR_Y = -1.25
const BEAM_BASE = 1.35 // height of the pedestal shoe in the store below

// Colours of the unlit effects. Meshes tagged layers={GLOW_ONLY} also feed the glow pass.
const LIT = {
  halo: '#f1efe9',
  streak: '#ffd9c8',
  trail: '#ff8656',
  shock: '#ffd9c8',
  dust: '#cfc9bb',
}
const TRAIL_LENGTH = 10

function useGlowTexture() {
  return useMemo(() => {
    const size = 256
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = size
    const ctx = canvas.getContext('2d')
    const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2)
    g.addColorStop(0, 'rgba(255, 112, 64, 0.5)')
    g.addColorStop(0.3, 'rgba(255, 90, 42, 0.2)')
    g.addColorStop(0.7, 'rgba(255, 90, 42, 0.05)')
    g.addColorStop(1, 'rgba(255, 90, 42, 0)')
    ctx.fillStyle = g
    ctx.fillRect(0, 0, size, size)
    const tex = new THREE.CanvasTexture(canvas)
    tex.colorSpace = THREE.SRGBColorSpace
    return tex
  }, [])
}

// Vertical fade used on the comet tail that trails the falling shoe.
function useTrailTexture() {
  return useMemo(() => {
    const canvas = document.createElement('canvas')
    canvas.width = 4
    canvas.height = 128
    const ctx = canvas.getContext('2d')
    const g = ctx.createLinearGradient(0, 0, 0, 128)
    g.addColorStop(0, 'rgba(255, 255, 255, 0)')
    g.addColorStop(0.55, 'rgba(255, 255, 255, 0.22)')
    g.addColorStop(1, 'rgba(255, 255, 255, 0.85)')
    ctx.fillStyle = g
    ctx.fillRect(0, 0, 4, 128)
    return new THREE.CanvasTexture(canvas)
  }, [])
}

// Soft round sprite so dust reads as out-of-focus specks instead of square points.
function useSpeckTexture() {
  return useMemo(() => {
    const size = 32
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = size
    const ctx = canvas.getContext('2d')
    const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2)
    g.addColorStop(0, 'rgba(255, 255, 255, 1)')
    g.addColorStop(0.45, 'rgba(255, 255, 255, 0.55)')
    g.addColorStop(1, 'rgba(255, 255, 255, 0)')
    ctx.fillStyle = g
    ctx.fillRect(0, 0, size, size)
    return new THREE.CanvasTexture(canvas)
  }, [])
}

// Pulsing hotspot pinned to a feature of the shoe. Only shows while its station is held.
function Marker({ station, reduced }) {
  const scroll = useScroll()
  const group = useRef()
  const dot = useRef()
  const ring = useRef()
  const ringMat = useRef()

  useFrame((state) => {
    const op = bump(station.center, HOLD, 0.03, journeyOf(scroll))
    group.current.visible = op > 0.01
    if (op <= 0.01) return
    const beat = reduced ? 0.35 : (state.clock.elapsedTime * 0.75) % 1
    dot.current.opacity = op
    ringMat.current.opacity = op * (1 - beat) * 0.9
    ring.current.scale.setScalar(1 + beat * 1.3)
  })

  return (
    <group ref={group} position={station.anchor} visible={false}>
      <Billboard>
        <mesh renderOrder={20}>
          <circleGeometry args={[0.034, 24]} />
          <meshBasicMaterial ref={dot} color={EMBER} transparent opacity={0} depthTest={false} toneMapped={false} />
        </mesh>
        <mesh ref={ring} renderOrder={20}>
          <ringGeometry args={[0.066, 0.078, 48]} />
          <meshBasicMaterial
            ref={ringMat}
            color={LIT.halo}
            transparent
            opacity={0}
            depthTest={false}
            toneMapped={false}
          />
        </mesh>
      </Billboard>
    </group>
  )
}

const STREAKS = (() => {
  const rnd = mulberry32(3)
  return Array.from({ length: 24 }, () => {
    const a = rnd() * Math.PI * 2
    const r = 0.9 + rnd() * 2.8
    return { x: Math.cos(a) * r, z: Math.sin(a) * r * 0.8, len: 2 + rnd() * 3.6, phase: rnd() * 12 }
  })
})()

// Dust around the stage, plus a tall column the camera climbs through during the fall.
// Nothing spawns in the wedge the camera works in, so no speck ever sits on the lens.
const DUST = (() => {
  const rnd = mulberry32(11)
  const pts = []
  while (pts.length < 300 * 3) {
    const a = rnd() * Math.PI * 2
    const r = 2.4 + rnd() * 10
    const x = Math.cos(a) * r
    const z = Math.sin(a) * r
    const y = -1 + rnd() * 9
    if (z > 1 && Math.abs(x) < 4.5 && y < 6) continue
    pts.push(x, y, z)
  }
  while (pts.length < 760 * 3) {
    const a = rnd() * Math.PI * 2
    const r = 3 + rnd() * 15
    const x = Math.cos(a) * r
    const z = Math.sin(a) * r
    if (z > 2 && Math.abs(x) < 4) continue
    pts.push(x, -22 + rnd() * 52, z)
  }
  return new Float32Array(pts)
})()

const _pose = [0, 0]

// The second act: the shoe falls out of the dark, lands over a glowing ring and
// turns through every station as the page scrolls.
export function Showcase({ reduced, low }) {
  const scroll = useScroll()
  const colorway = useSite((s) => s.colorway)
  const glow = useGlowTexture()
  const speck = useSpeckTexture()
  const trailTex = useTrailTexture()
  const [live, setLive] = useState(false)

  const root = useRef()
  const pivot = useRef()
  const streaks = useRef()
  const beam = useRef()
  const beamCore = useRef()
  const beamHalo = useRef()
  const trail = useRef()
  const streakMat = useMemo(
    () =>
      new THREE.MeshBasicMaterial({
        color: LIT.streak,
        transparent: true,
        opacity: 0,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        fog: false,
        toneMapped: false,
      }),
    [],
  )
  const glowMat = useRef()
  const ring = useRef()
  const shock = useRef()
  const shockMat = useRef()
  const dust = useRef()
  const idle = useRef(0)
  const pulse = useRef(0)
  const firstColor = useRef(true)

  // A colourway swap gets a small kick so the change reads as physical.
  useEffect(() => {
    if (firstColor.current) {
      firstColor.current = false
      return
    }
    pulse.current = 1
  }, [colorway])

  useFrame((state, dtRaw) => {
    const o = journeyOf(scroll)

    // A beam of light links the pedestal shoe to the one falling from the sky. It gives the
    // camera a line to follow while it tilts up out of the store, and is spent by touchdown.
    const beamOn = smooth(0.05, 0.09, o) * (1 - smooth(0.165, 0.2, o))
    beam.current.visible = beamOn > 0.01
    if (beamOn > 0.01) {
      const height = S[1] + fallAt(o) * FALL_HEIGHT - BEAM_BASE
      beam.current.position.y = BEAM_BASE + height / 2
      beam.current.scale.y = height
      beamCore.current.opacity = beamOn * 0.85
      beamHalo.current.opacity = beamOn * 0.16
    }

    const active = o > PHASE.showcaseShow
    if (active !== live) setLive(active)
    root.current.visible = active
    if (!active) return

    const dt = Math.min(dtRaw, 0.1)
    const t = sceneTime(state)
    const k = THREE.MathUtils.clamp((o - PHASE.dropStart) / (PHASE.dropEnd - PHASE.dropStart), 0, 1)
    const fall = fallAt(o)
    const land = bump(PHASE.dropEnd + 0.006, 0, 0.014, o)
    const settled = smooth(PHASE.dropEnd, PHASE.dropEnd + 0.03, o)

    // Slow free spin once the tour is over, eased back to zero when scrolling up again.
    const outro = reduced ? 0 : smooth(0.93, 0.99, o)
    idle.current += dt * 0.28 * outro
    idle.current += angleDelta(idle.current, 0) * (1 - Math.exp(-dt * 4)) * (1 - outro)
    pulse.current *= Math.exp(-dt * 5)

    sampleTrack(SHOE_TRACK, o, _pose)
    const float = reduced ? 0 : Math.sin(t * 1.1) * 0.05 * settled
    const p = pulse.current
    const node = pivot.current
    node.position.y = fall * FALL_HEIGHT + float - land * 0.1 + p * 0.12
    node.rotation.set(_pose[1] + fall * 2.4, _pose[0] - fall * 3.2 + idle.current + p * 0.6, fall * 0.8)
    node.scale.set(1 + land * 0.07 + p * 0.05, 1 - land * 0.12 + p * 0.05, 1 + land * 0.07 + p * 0.05)

    // Wind streaks rush upward past the shoe while it falls.
    const wind = Math.sin(Math.PI * k) * (k > 0 && k < 1 ? 1 : 0)
    streaks.current.visible = wind > 0.01
    trail.current.visible = wind > 0.01
    if (wind > 0.01) {
      trail.current.position.y = node.position.y + TRAIL_LENGTH / 2 + 0.1
      trail.current.material.opacity = wind * 0.6
      streakMat.opacity = wind * 0.7
      const kids = streaks.current.children
      for (let i = 0; i < kids.length; i++) {
        const s = STREAKS[i]
        kids[i].position.y = node.position.y + ((s.phase + k * 52) % 12) - 6
      }
    }

    const arrive = smooth(0.17, 0.215, o)
    glowMat.current.opacity = arrive
    ring.current.scale.setScalar(1 + land * 0.12)
    ring.current.material.opacity = arrive

    const q = smooth(PHASE.dropEnd - 0.002, PHASE.dropEnd + 0.05, o)
    shock.current.visible = q > 0 && q < 1
    shock.current.scale.setScalar(0.5 + q * 3.4)
    shockMat.current.opacity = (1 - q) * 0.8

    if (!reduced) dust.current.rotation.y = t * 0.012
  })

  return (
    <>
      {/* Lights stay mounted for the whole page so shaders never recompile mid-scroll. */}
      <group position={S}>
        <spotLight
          position={[3.6, 5.6, 4.6]}
          angle={0.5}
          penumbra={0.9}
          intensity={300}
          distance={22}
          color="#fff4ea"
        />
        <pointLight position={[-3.6, 1.3, -3.3]} color={EMBER} intensity={70} distance={12} />
        <pointLight position={[-3.2, 0.4, 4.2]} color="#c3d4ff" intensity={22} distance={12} />
      </group>

      <group ref={beam} position={[0, BEAM_BASE, 0.1]} visible={false}>
        <mesh layers={GLOW_ONLY}>
          <cylinderGeometry args={[0.035, 0.035, 1, 12, 1, true]} />
          <meshBasicMaterial
            ref={beamCore}
            color={LIT.streak}
            transparent
            opacity={0}
            depthWrite={false}
            blending={THREE.AdditiveBlending}
            side={THREE.DoubleSide}
            fog={false}
            toneMapped={false}
          />
        </mesh>
        <mesh layers={GLOW_ONLY}>
          <cylinderGeometry args={[0.2, 0.2, 1, 20, 1, true]} />
          <meshBasicMaterial
            ref={beamHalo}
            color={EMBER}
            transparent
            opacity={0}
            depthWrite={false}
            blending={THREE.AdditiveBlending}
            side={THREE.DoubleSide}
            fog={false}
            toneMapped={false}
          />
        </mesh>
      </group>

      <group ref={root} position={S} visible={false}>
        <group ref={pivot}>
          <group position={[0, -PIVOT_Y, 0]}>
            <Shoe finish={COLORWAYS[colorway].id} castShadow={false} />
            {STATIONS.map((st) => (
              <Marker key={st.id} station={st} reduced={reduced} />
            ))}
          </group>
        </group>

        <group ref={streaks} visible={false}>
          {STREAKS.map((s, i) => (
            <mesh key={i} position={[s.x, 0, s.z]} material={streakMat} layers={GLOW_ONLY}>
              <boxGeometry args={[0.02, s.len, 0.02]} />
            </mesh>
          ))}
        </group>

        <mesh ref={trail} visible={false} layers={GLOW_ONLY}>
          <cylinderGeometry args={[0.05, 0.85, TRAIL_LENGTH, 28, 1, true]} />
          <meshBasicMaterial
            map={trailTex}
            color={LIT.trail}
            transparent
            opacity={0}
            depthWrite={false}
            blending={THREE.AdditiveBlending}
            side={THREE.DoubleSide}
            fog={false}
            toneMapped={false}
          />
        </mesh>

        {/* stage */}
        <mesh position={[0, FLOOR_Y - 0.02, 0]} rotation-x={-Math.PI / 2}>
          <planeGeometry args={[11, 11]} />
          <meshBasicMaterial
            ref={glowMat}
            map={glow}
            transparent
            opacity={0}
            depthWrite={false}
            blending={THREE.AdditiveBlending}
            fog={false}
            toneMapped={false}
          />
        </mesh>
        <mesh ref={ring} position={[0, FLOOR_Y, 0]} rotation-x={Math.PI / 2} layers={GLOW_ONLY}>
          <torusGeometry args={[2.05, 0.011, 8, 128]} />
          <meshBasicMaterial color={EMBER} transparent opacity={0} toneMapped={false} fog={false} />
        </mesh>
        <mesh ref={shock} position={[0, FLOOR_Y + 0.01, 0]} rotation-x={-Math.PI / 2} visible={false} layers={GLOW_ONLY}>
          <ringGeometry args={[0.96, 1, 96]} />
          <meshBasicMaterial
            ref={shockMat}
            color={LIT.shock}
            transparent
            opacity={0}
            depthWrite={false}
            blending={THREE.AdditiveBlending}
            fog={false}
            toneMapped={false}
          />
        </mesh>
        {live && (
          <ContactShadows
            position={[0, FLOOR_Y + 0.005, 0]}
            scale={9}
            far={3.2}
            blur={2.4}
            opacity={0.6}
            resolution={low ? 256 : 512}
            color="#000000"
          />
        )}

        <points ref={dust}>
          <bufferGeometry>
            <bufferAttribute attach="attributes-position" args={[DUST, 3]} />
          </bufferGeometry>
          <pointsMaterial
            color={LIT.dust}
            map={speck}
            size={0.085}
            sizeAttenuation
            transparent
            opacity={0.55}
            depthWrite={false}
            fog={false}
          />
        </points>
      </group>
    </>
  )
}
