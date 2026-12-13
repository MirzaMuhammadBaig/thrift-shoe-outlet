// Single source of truth for the scroll choreography.
// Every value named `o` or keyed by offset is the damped scroll offset, 0..1.
import { stations as stationCopy } from './content'
import { ANCHORS, PIVOT_Y } from './shoe/shape'
import { useSite } from './store'

// Screens of scrolling the 3D journey takes. The page itself can be longer: whatever follows
// the outro is ordinary content, and its height is added to the scroll length at run time.
export const PAGES = 9

// How far through the journey the page is, 0..1, whatever the total scroll length.
export const journeyOf = (scroll) => Math.min(1, (scroll.offset * (useSite.getState().pages - 1)) / (PAGES - 1))

// World anchor of the showcase "void" high above the store.
export const S = [0, 30, 0]

export const PHASE = {
  heroEnd: 0.085,
  dropStart: 0.105,
  dropEnd: 0.2,
  storeHide: 0.19,
  showcaseShow: 0.08,
  colorway: 0.84,
  outro: 0.955,
}

// How far above the stage the shoe starts, and how much of that fall is left at offset `o`.
export const FALL_HEIGHT = 20
export const fallAt = (o) => {
  const k = Math.min(1, Math.max(0, (o - PHASE.dropStart) / (PHASE.dropEnd - PHASE.dropStart)))
  return Math.pow(1 - k, 2.2)
}

// Dev aid: ?t=14 starts the scene clock at 14s (handy for landing mid-choreography).
export const T0 = Number(new URLSearchParams(window.location.search).get('t')) || 0

// The scene clock. It starts when the store is first drawn, not when the page starts
// loading, and a stalled frame (shaders compiling, a background tab) counts as a tenth of a
// second at most. Every visitor therefore sees the same opening, however slow the start.
const clocks = new WeakMap()
export const sceneTime = (state) => {
  const now = state.clock.elapsedTime
  let c = clocks.get(state.clock)
  if (!c) clocks.set(state.clock, (c = { last: now, t: T0 }))
  if (now !== c.last) {
    c.t += Math.min(now - c.last, 0.1)
    c.last = now
  }
  return c.t
}

export const smooth = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)))
  return t * t * (3 - 2 * t)
}

// 0 -> 1 -> 0 window centred on c. Flat top of half-width `hold`, soft edges of width `fade`.
export const bump = (c, hold, fade, x) =>
  smooth(c - hold - fade, c - hold, x) * (1 - smooth(c + hold, c + hold + fade, x))

// Keyframe sampler. keys: [[offset, ...values], ...] sorted by offset.
// Writes interpolated values into `out` and returns it.
export function sampleTrack(keys, o, out) {
  const n = keys[0].length - 1
  if (o <= keys[0][0]) {
    for (let i = 0; i < n; i++) out[i] = keys[0][i + 1]
    return out
  }
  const last = keys[keys.length - 1]
  if (o >= last[0]) {
    for (let i = 0; i < n; i++) out[i] = last[i + 1]
    return out
  }
  let k = 0
  while (o > keys[k + 1][0]) k++
  const a = keys[k]
  const b = keys[k + 1]
  const t = smooth(a[0], b[0], o)
  for (let i = 0; i < n; i++) out[i] = a[i + 1] + (b[i + 1] - a[i + 1]) * t
  return out
}

// Shoe-space point -> world, for a shoe spun by rotY then tipped by tiltX around its pivot.
function shoeToWorld(p, rotY, tiltX) {
  const x0 = p[0]
  const y0 = p[1] - PIVOT_Y
  const z0 = p[2]
  const cy = Math.cos(rotY)
  const sy = Math.sin(rotY)
  const x1 = x0 * cy + z0 * sy
  const z1 = -x0 * sy + z0 * cy
  const cx = Math.cos(tiltX)
  const sx = Math.sin(tiltX)
  return [S[0] + x1, S[1] + y0 * cx - z1 * sx, S[2] + y0 * sx + z1 * cx]
}

// Anatomy stations. `rotY` / `tiltX` pose the shoe so the feature faces the lens,
// `dir` is where the camera sits relative to the feature, `side` is where the card goes.
// Titles and body copy come from src/content.js, matched by id.
const STATION_DEFS = [
  {
    id: 'knit',
    center: 0.27,
    rotY: 5.18,
    tiltX: 0,
    dir: [-0.25, 0.62, 1],
    dist: 2.5,
    fov: 34,
    side: 'right',
  },
  {
    id: 'laces',
    center: 0.375,
    rotY: Math.PI * 2,
    tiltX: 0,
    dir: [0, 1, 0.38],
    dist: 3,
    fov: 36,
    side: 'left',
  },
  {
    id: 'foam',
    center: 0.48,
    rotY: Math.PI * 3,
    tiltX: 0,
    dir: [0.12, -0.04, 1],
    dist: 2.8,
    fov: 33,
    side: 'right',
  },
  {
    id: 'traction',
    center: 0.585,
    rotY: Math.PI * 4,
    tiltX: -1.2,
    dir: [0.08, 0.1, 1],
    dist: 3.1,
    fov: 35,
    side: 'left',
  },
  {
    id: 'heel',
    center: 0.69,
    rotY: Math.PI * 4.5 - 0.5,
    tiltX: 0,
    dir: [0.1, 0.2, 1],
    dist: 2.5,
    fov: 32,
    side: 'right',
  },
]

const FOCUS = 0.72 // how far the camera target slides from the shoe centre toward the feature

export const STATIONS = STATION_DEFS.map((st) => {
  const aw = shoeToWorld(ANCHORS[st.id], st.rotY, st.tiltX)
  const tgt = [0, 1, 2].map((i) => S[i] + (aw[i] - S[i]) * FOCUS)
  const len = Math.hypot(...st.dir)
  const cam = [0, 1, 2].map((i) => tgt[i] + (st.dir[i] / len) * st.dist)
  return { ...st, ...stationCopy[st.id], anchor: ANCHORS[st.id], cam, tgt }
})

export const HOLD = 0.028 // half-width of the plateau where a station pose is held

const COLORWAY_ROT = Math.PI * 6 - 0.607 // three-quarter hero angle, lateral side to the lens

// Camera track for everything after the hero: [offset, px, py, pz, tx, ty, tz, fov]
export const CAM_TRACK = (() => {
  const [sx, sy, sz] = S
  const keys = [
    [PHASE.heroEnd, 0.3, 4.4, 11.6, 0, 1.8, 0.2, 42],
    [0.125, 0.2, 10, 11, 0, 13, 0, 50],
    [0.165, 0, 23.5, 7.8, 0, 33, 0, 54],
    [0.205, sx, sy + 0.4, sz + 7.0, sx, sy + 0.5, sz, 44],
    [0.228, sx, sy + 0.35, sz + 6.0, sx, sy + 0.05, sz, 40],
  ]
  for (const st of STATIONS) {
    keys.push([st.center - HOLD, ...st.cam, ...st.tgt, st.fov], [st.center + HOLD, ...st.cam, ...st.tgt, st.fov])
  }
  keys.push(
    [0.8, sx + 0.9, sy + 0.55, sz + 5.2, sx, sy - 0.05, sz, 38],
    [0.88, sx + 0.9, sy + 0.55, sz + 5.2, sx, sy - 0.05, sz, 38],
    [1, sx, sy + 0.8, sz + 7.4, sx, sy + 0.1, sz, 42],
  )
  return keys
})()

// Shoe pose during the showcase: [offset, rotY, tiltX]
export const SHOE_TRACK = (() => {
  const keys = [
    [PHASE.dropEnd, 0, 0],
    [0.228, 0.5, 0],
  ]
  for (const st of STATIONS) {
    keys.push([st.center - HOLD, st.rotY, st.tiltX], [st.center + HOLD, st.rotY, st.tiltX])
  }
  keys.push([0.8, COLORWAY_ROT, 0], [0.88, COLORWAY_ROT, 0], [1, COLORWAY_ROT + 1.5, 0])
  return keys
})()

// Screen-space composition: fraction of the viewport the picture slides so the subject
// clears the copy. [offset, x, y]; +x moves the subject left, +y moves it up.
const sideShift = (side) => (side === 'right' ? 0.14 : -0.14)

export const SHIFT_WIDE = (() => {
  const keys = [
    [0, -0.03, 0.06],
    [PHASE.heroEnd, -0.03, 0.06],
    [0.125, 0, 0],
    [0.228, 0, 0],
  ]
  for (const st of STATIONS) {
    keys.push([st.center - HOLD, sideShift(st.side), 0], [st.center + HOLD, sideShift(st.side), 0])
  }
  keys.push([0.8, -0.15, 0], [0.88, -0.15, 0], [0.965, 0, 0.1], [1, 0, 0.1])
  return keys
})()

export const SHIFT_TALL = (() => {
  const keys = [
    [0, 0, 0.1],
    [PHASE.heroEnd, 0, 0.1],
    [0.125, 0, 0],
    [0.228, 0, 0.04],
  ]
  for (const st of STATIONS) {
    keys.push([st.center - HOLD, 0, 0.15], [st.center + HOLD, 0, 0.15])
  }
  keys.push([0.8, 0, 0.16], [0.88, 0, 0.16], [0.965, 0, 0.12], [1, 0, 0.12])
  return keys
})()

// Hero cinematic loop, time based (seconds). One second after the store appears the camera
// cranes in on the pedestal shoe and holds while it performs (a spinning hop, a look at the
// sole, two quick hops). Then it pulls back to the whole outlet and stays there, watching
// the customers, until the next round.
// The clock starts about 0.9s before the loading curtain has finished lifting, so a push-in at
// 1.9s is what a visitor sees as "one second after the store appears".
export const CINE = {
  period: 28,
  pushIn: [1.9, 3.5],
  spin: [4.2, 5.5],
  sole: [5.9, 7.2],
  hops: [7.5, 8.4],
  pullOut: [8.7, 10.7],
}

export const cineLocal = (t) => t % CINE.period

// 0 = whole store, 1 = close on the pedestal shoe.
export const cineCloseness = (tc) =>
  smooth(CINE.pushIn[0], CINE.pushIn[1], tc) * (1 - smooth(CINE.pullOut[0], CINE.pullOut[1], tc))

// Store layout shared by the set and the people (x, z on the floor plane, metres).
export const ROOM = { x0: -7, x1: 7, z0: -5.5, z1: 5.8, height: 5.2 }

export const LAYOUT = {
  pedestal: [0, 0.2],
  pedestalTop: 0.9,
  // doorway in the storefront (the wall at x = ROOM.x1), with a lane each way
  door: [7.0, 3.4],
  doorWidth: 2.3,
  // try-on area: two benches facing the shop front, with a walkway between them
  seats: [
    [1.95, 2.55],
    [4.15, 2.55],
  ],
  benchSize: [1.3, 0.52],
  benchTop: 0.45,
  // fitting stock the assistant fetches boxes from
  stack: [3.05, 5.05],
  // till: a counter standing side-on to the shop front, cashier behind it
  counter: [5.05, -3.2],
  counterSize: [0.85, 2.5],
  counterTop: 1.0,
  cashier: [5.95, -3.15],
  pay: [4.15, -3.0],
}
