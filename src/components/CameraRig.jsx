import { useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { useScroll } from '@react-three/drei'
import * as THREE from 'three'
import {
  CAM_TRACK,
  FALL_HEIGHT,
  PHASE,
  S,
  SHIFT_TALL,
  SHIFT_WIDE,
  sceneTime,
  bump,
  cineCloseness,
  journeyOf,
  cineLocal,
  fallAt,
  sampleTrack,
  smooth,
} from '../sequence'

const { lerp, clamp } = THREE.MathUtils

const heroPos = new THREE.Vector3()
const heroTgt = new THREE.Vector3()
const trackPos = new THREE.Vector3()
const trackTgt = new THREE.Vector3()
const wantPos = new THREE.Vector3()
const wantTgt = new THREE.Vector3()
const shoePos = new THREE.Vector3()
const track = new Array(7).fill(0)
const shift = [0, 0]

// Layouts narrower than this stack the copy under the shoe instead of beside it.
export const STACK_BELOW = 860

// Distance of the wide hero view. Far enough that the whole shop is in frame: both shelf
// walls, the till, the benches and the door.
const HERO_RADIUS = 13.4
const HERO_RADIUS_TALL = 11.6

// One camera for the whole page. At the top it runs the timed hero loop (drift, crane in,
// hold, pull back); once the page scrolls it hands over to the scroll-keyed track.
export function CameraRig({ reduced }) {
  const scroll = useScroll()
  const rig = useRef({ tgt: new THREE.Vector3(), sx: 0, sy: 0, primed: false })

  useFrame((state, dtRaw) => {
    const { camera, size } = state
    const dt = Math.min(dtRaw, 0.1)
    const o = journeyOf(scroll)
    const t = sceneTime(state)
    const aspect = size.width / size.height
    const stacked = size.width < STACK_BELOW || aspect < 0.9

    // Hero loop
    const tc = cineLocal(t)
    const close = reduced ? 0 : cineCloseness(tc)
    const drift = reduced ? 0 : t
    // Wide: the shop seen whole through its open front, swinging gently side to side.
    const radius = aspect < 0.9 ? HERO_RADIUS_TALL : HERO_RADIUS
    const a = Math.PI / 2 + 0.3 * Math.sin(drift * 0.12)
    heroPos.set(
      lerp(Math.cos(a) * radius, 0.3 * Math.sin(tc * 0.45), close),
      lerp(4.5 + 0.2 * Math.sin(drift * 0.17), 1.5, close) + Math.sin(Math.PI * close) * 1.0,
      lerp(0.2 + Math.sin(a) * radius, 2.5, close),
    )
    heroTgt.set(0, lerp(1.95, 1.17, close), 0.2)
    const heroFov = aspect < 0.9 ? lerp(62, 54, close) : lerp(40, 36, close)

    // Scroll track
    sampleTrack(CAM_TRACK, o, track)
    trackPos.set(track[0], track[1], track[2])
    trackTgt.set(track[3], track[4], track[5])
    // Narrow viewports back away along the view axis so the shoe still fits across.
    const pull = lerp(1, clamp(1.3 / aspect, 1, 2.3), smooth(0.15, 0.21, o))
    trackPos.sub(trackTgt).multiplyScalar(pull).add(trackTgt)

    // While the shoe is falling the lens stays locked on it: the camera tilts up out of the
    // store, finds the shoe in the dark and follows it down to the stage.
    const follow = smooth(0.088, 0.118, o) * (1 - smooth(0.196, 0.218, o))
    if (follow > 0) {
      shoePos.set(S[0], S[1] + fallAt(o) * FALL_HEIGHT, S[2])
      trackTgt.lerp(shoePos, follow)
    }

    const w = smooth(0.012, PHASE.heroEnd, o)
    wantPos.lerpVectors(heroPos, trackPos, w)
    wantTgt.lerpVectors(heroTgt, trackTgt, w)
    const wantFov = lerp(heroFov, track[6], w)

    if (!reduced) {
      const shake = bump(PHASE.dropEnd + 0.004, 0, 0.012, o)
      wantPos.y += Math.sin(t * 53) * 0.05 * shake
      wantPos.x += Math.sin(t * 67) * 0.035 * shake
    }

    sampleTrack(stacked ? SHIFT_TALL : SHIFT_WIDE, o, shift)
    // In the hero close-up, tuck the shoe up and away from the headline.
    const tuck = close * (1 - w)
    if (!stacked) shift[0] -= 0.07 * tuck
    shift[1] += 0.05 * tuck

    const r = rig.current
    if (!r.primed) {
      camera.position.copy(wantPos)
      r.tgt.copy(wantTgt)
      camera.fov = wantFov
      r.sx = shift[0]
      r.sy = shift[1]
      r.primed = true
    } else {
      const k = 1 - Math.exp(-dt * 4.2)
      camera.position.lerp(wantPos, k)
      r.tgt.lerp(wantTgt, k)
      camera.fov += (wantFov - camera.fov) * k
      r.sx += (shift[0] - r.sx) * k
      r.sy += (shift[1] - r.sy) * k
    }
    camera.lookAt(r.tgt)
    // Slides the picture inside the frame without changing perspective; also refreshes the projection.
    camera.setViewOffset(size.width, size.height, r.sx * size.width, r.sy * size.height, size.width, size.height)
  })

  return null
}
