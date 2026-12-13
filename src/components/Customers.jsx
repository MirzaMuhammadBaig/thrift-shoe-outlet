import { use, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { useScroll } from '@react-three/drei'
import * as THREE from 'three'
import { LAYOUT, PHASE, bump, journeyOf, sceneTime } from '../sequence'
import { EMBER } from '../store'
import { loadPeople, makeFigure } from '../people/load'
import { evaluate, newPose } from '../people/plan'
import { CUSTOMER_IDS, STAFF_IDS, TILL_EVERY, TILL_OPENS, buildVisits } from '../people/visits'
import { Shoe } from './Shoe'

// The people in the store: real, clothed avatars with motion-capture movement. Who they are
// and what they do is in src/people; this file only puts them (and what they carry) on stage.

// Phones get a thinner crowd: two families, two single shoppers and both members of staff.
const LIGHT_CAST = ['w1', 'g1', 'm1', 'b1', 'w2', 'm3', ...STAFF_IDS]
const FULL_CAST = [...CUSTOMER_IDS, ...STAFF_IDS]

const casts = new Map()
const useCast = (ids) => {
  const key = ids.join()
  if (!casts.has(key)) casts.set(key, loadPeople(ids))
  return use(casts.get(key))
}

// Slight differences in build so that nobody is exactly library-sized.
const BUILD = { w2: 1.02, w3: 0.985, m2: 1.02, m3: 0.99, m4: 1.03, g2: 0.94, b1: 1.03, s1: 1.01 }

const _hand = new THREE.Vector3()

// One soft dark disc, shared by everyone, laid on the floor under each person. The sun-style
// shadow in the scene is faint indoors; this is what makes feet look planted.
let contact
const contactTexture = () => {
  if (contact) return contact
  const c = document.createElement('canvas')
  c.width = c.height = 64
  const g = c.getContext('2d')
  const grd = g.createRadialGradient(32, 32, 2, 32, 32, 32)
  grd.addColorStop(0, 'rgba(0,0,0,0.62)')
  grd.addColorStop(0.5, 'rgba(0,0,0,0.26)')
  grd.addColorStop(1, 'rgba(0,0,0,0)')
  g.fillStyle = grd
  g.fillRect(0, 0, 64, 64)
  contact = new THREE.CanvasTexture(c)
  return contact
}

// Paper bag hanging from a hand: the handle loop sits at the origin.
function Bag({ innerRef }) {
  return (
    <group ref={innerRef} visible={false}>
      <mesh position={[0, -0.33, 0]} castShadow>
        <boxGeometry args={[0.3, 0.36, 0.13]} />
        <meshStandardMaterial color={EMBER} roughness={0.72} />
      </mesh>
      <mesh position={[0, -0.33, 0.066]}>
        <planeGeometry args={[0.16, 0.05]} />
        <meshStandardMaterial color="#f3efe6" roughness={0.8} />
      </mesh>
      <mesh position={[0, -0.12, 0]}>
        <torusGeometry args={[0.07, 0.008, 6, 18, Math.PI]} />
        <meshStandardMaterial color="#f3efe6" roughness={0.8} />
      </mesh>
    </group>
  )
}

// A boxed pair, carried by the assistant.
function Box({ innerRef }) {
  return (
    <group ref={innerRef} visible={false}>
      <mesh position={[0, -0.02, 0.05]} castShadow>
        <boxGeometry args={[0.34, 0.13, 0.21]} />
        <meshStandardMaterial color="#e9e5db" roughness={0.75} />
      </mesh>
      <mesh position={[0, 0.03, 0.05]}>
        <boxGeometry args={[0.35, 0.035, 0.22]} />
        <meshStandardMaterial color={EMBER} roughness={0.7} />
      </mesh>
    </group>
  )
}

function Person({ actor }) {
  return (
    <>
      <primitive object={actor.fig.root} />
      <mesh ref={(o) => (actor.ground = o)} rotation-x={-Math.PI / 2} visible={false} renderOrder={1}>
        <planeGeometry args={[1, 1]} />
        <meshBasicMaterial map={contactTexture()} transparent depthWrite={false} toneMapped={false} />
      </mesh>
      {actor.staff ? (
        <Box innerRef={(o) => (actor.box = o)} />
      ) : (
        <>
          <Bag innerRef={(o) => (actor.bag = o)} />
          <group ref={(o) => (actor.shoe = o)} visible={false}>
            <Shoe finish={actor.finish} scale={0.088} position={[0, -0.02, 0]} rotation={[0.25, 0, 0.35]} />
          </group>
        </>
      )}
    </>
  )
}

// Places something at a hand. Props live in store space, not on the skeleton, so a bag hangs
// straight down instead of swinging rigidly with the wrist.
function hold(prop, bone, show, heading, turn, drop) {
  if (!prop) return
  prop.visible = show
  if (!show) return
  bone.updateWorldMatrix(true, false)
  _hand.setFromMatrixPosition(bone.matrixWorld)
  prop.position.set(_hand.x, _hand.y - drop, _hand.z)
  prop.rotation.y = heading + turn
}

const FINISHES = ['street', 'ember', 'midnight', 'beach', 'glacier', 'moss']

export function Customers({ low, reduced }) {
  const scroll = useScroll()
  const ids = low ? LIGHT_CAST : FULL_CAST
  const { people, motion } = useCast(ids)
  const reader = useRef()

  const actors = useMemo(() => {
    const figures = Object.fromEntries(ids.map((id) => [id, makeFigure(people[id], motion, BUILD[id] || 1)]))
    return buildVisits(figures).map((track, n) => {
      const fig = figures[track.id]
      const child = !!people[track.id].child
      return {
        track,
        fig,
        pose: newPose(),
        staff: !!people[track.id].staff,
        finish: FINISHES[n % FINISHES.length],
        // A child's seat is lower than the bench, so they are lifted onto it.
        lift: child ? Math.max(0, LAYOUT.benchTop - 0.49 * people[track.id].hip * fig.scale) : 0,
        handL: fig.bone('Bip01_L_Hand'),
        handR: fig.bone('Bip01_R_Hand'),
        hips: fig.bone('Bip01'),
        girth: (child ? 0.62 : 0.8) * fig.scale,
      }
    })
  }, [ids, people, motion])

  useFrame((state) => {
    if (journeyOf(scroll) > PHASE.storeHide) return
    // Reduced motion holds the store on one populated moment.
    const t = reduced ? 47 : sceneTime(state)
    for (const a of actors) {
      const p = evaluate(a.track, t, a.pose)
      const root = a.fig.root
      root.visible = p.visible
      if (a.ground) a.ground.visible = p.visible
      if (!p.visible) {
        if (a.bag) a.bag.visible = false
        if (a.shoe) a.shoe.visible = false
        continue
      }
      root.position.set(p.x, a.lift * p.seat, p.z)
      root.rotation.y = p.heading
      a.fig.pose(p.layers, p.count)
      if (a.ground) {
        // under the hips, which leave the feet when someone sits or kneels
        const h = a.hips.position
        const sin = Math.sin(p.heading)
        const cos = Math.cos(p.heading)
        a.ground.position.set(p.x + (h.x * cos + h.z * sin) * a.fig.scale, 0.014, p.z + (h.z * cos - h.x * sin) * a.fig.scale)
        a.ground.scale.setScalar(a.girth)
      }
      hold(a.bag, a.handR, p.bag, p.heading, 0, 0.03)
      hold(a.shoe, a.handL, p.carry, p.heading, 1.9, 0.05)
      hold(a.box, a.handR, p.box, p.heading, 0, 0.02)
    }
    // The card reader lights up as each customer pays.
    const beat = (((t - TILL_OPENS) % TILL_EVERY) + TILL_EVERY) % TILL_EVERY
    if (reader.current) reader.current.emissiveIntensity = 0.5 + bump(3.3, 0.12, 0.12, beat) * 8
  })

  const [cx] = LAYOUT.counter
  return (
    <group>
      {actors.map((a) => (
        <Person key={a.track.id} actor={a} />
      ))}

      {/* card reader on the customer side of the counter */}
      <group position={[cx - 0.26, LAYOUT.counterTop + 0.03, LAYOUT.pay[1] + 0.05]} rotation-y={Math.PI / 2}>
        <mesh position={[0, 0.025, 0]}>
          <boxGeometry args={[0.16, 0.05, 0.22]} />
          <meshStandardMaterial color="#0e0e11" roughness={0.4} />
        </mesh>
        <mesh position={[0, 0.07, -0.02]} rotation-x={-0.55}>
          <boxGeometry args={[0.13, 0.012, 0.16]} />
          <meshStandardMaterial ref={reader} color="#2a2a30" emissive="#fff3e6" emissiveIntensity={0.5} roughness={0.3} />
        </mesh>
      </group>
    </group>
  )
}
