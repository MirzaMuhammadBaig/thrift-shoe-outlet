import * as THREE from 'three'
import { TAU, angleDelta } from '../hooks'

// Choreography for the people in the store.
//
// A party is one or more people who move through the same phases together. A phase is either
//   { walk: { id: [[x, z], ...] }, speed }            everyone walks their own path, in step
//   { hold: { id: [[clip, seconds, flags], ...] } }   everyone stays put and plays clips
// Tracks are evaluated as a pure function of time, so the store looks the same for a given
// clock value no matter when the page was opened.

const FADE = 0.45 // seconds to blend from one beat into the next
const TURN = 0.8 // seconds to turn toward a new facing
const smoothstep = (x) => {
  const t = Math.min(1, Math.max(0, x))
  return t * t * (3 - 2 * t)
}
const mod = (a, n) => ((a % n) + n) % n

const curveOf = (pts) =>
  new THREE.CatmullRomCurve3(
    pts.map(([x, z]) => new THREE.Vector3(x, 0, z)),
    false,
    'centripetal',
  )

const _p = new THREE.Vector3()
const _t = new THREE.Vector3()

function walkBeat(fig, pts, dur, flags) {
  const path = curveOf(pts)
  const length = path.getLength()
  // trapezoid speed profile: ease up, cruise, ease down
  const up = Math.min(0.7, dur * 0.25)
  const down = Math.min(0.8, dur * 0.3)
  const cruise = length / (dur - (up + down) / 2)
  // whichever walk cycle needs the least speeding up or slowing down
  const gait = ['walk', 'stroll'].reduce((best, name) => {
    const pace = fig.stride(name) / fig.duration(name)
    const cost = Math.abs(Math.log(cruise / pace))
    return !best || cost < best.cost ? { name, cost } : best
  }, null).name
  path.getTangentAt(0.9999, _t)
  const endHeading = Math.atan2(_t.x, _t.z)
  return { kind: 'walk', dur, path, length, up, down, cruise, gait, stride: fig.stride(gait), cycle: fig.duration(gait), endHeading, flags }
}

function walkState(beat, u, out) {
  const { dur, up, down, cruise, length } = beat
  let dist
  let speed
  if (u <= 0) {
    dist = 0
    speed = 0
  } else if (u < up) {
    dist = (0.5 * cruise * u * u) / up
    speed = (cruise * u) / up
  } else if (u < dur - down) {
    dist = cruise * (u - up / 2)
    speed = cruise
  } else if (u < dur) {
    const left = dur - u
    dist = length - (0.5 * cruise * left * left) / down
    speed = (cruise * left) / down
  } else {
    dist = length
    speed = 0
  }
  out.dist = dist
  out.speed = speed
}

const _ws = { dist: 0, speed: 0 }

// Adds a weighted clip sample to the pose, merging with an entry of the same clip.
function add(out, name, time, weight) {
  if (weight <= 0) return
  const L = out.layers
  for (let i = 0; i < out.count; i += 3) {
    if (L[i] !== name) continue
    if (weight > L[i + 2]) L[i + 1] = time
    L[i + 2] += weight
    return
  }
  L[out.count] = name
  L[out.count + 1] = time
  L[out.count + 2] = weight
  out.count += 3
}

// The pose a beat asks for at local time u (may run past its end while the next beat fades in).
function sample(track, beat, u, clock, weight, out, primary) {
  if (beat.kind === 'walk') {
    walkState(beat, u, _ws)
    const w = smoothstep(_ws.speed / (beat.cruise * 0.6))
    add(out, beat.gait, (_ws.dist / beat.stride) * beat.cycle, w * weight)
    add(out, 'idle', clock + track.seed, (1 - w) * weight)
    if (primary) {
      const s = Math.min(0.9999, _ws.dist / beat.length)
      beat.path.getPointAt(s, _p)
      beat.path.getTangentAt(s, _t)
      out.x = _p.x
      out.z = _p.z
      const along = Math.atan2(_t.x, _t.z)
      out.heading = beat.fromHeading + angleDelta(beat.fromHeading, along) * smoothstep(u / TURN)
    }
    return
  }
  const time = beat.clip === 'idle' ? clock + track.seed : beat.once ? Math.min(u * beat.rate, beat.length) : u * beat.rate + beat.phase
  add(out, beat.clip, time, weight)
  if (primary) {
    out.x = beat.at[0]
    out.z = beat.at[1]
    out.heading = beat.fromHeading + angleDelta(beat.fromHeading, beat.face) * smoothstep(u / TURN)
  }
}

// Fills `out` with where a person is and what they are doing at time `clock` (seconds).
export function evaluate(track, clock, out) {
  const tc = mod(clock - track.start, track.loop ? track.total : track.period)
  out.count = 0
  out.visible = tc < track.total
  if (!out.visible) return out
  const beats = track.beats
  let i = track.cursor
  if (i >= beats.length || tc < beats[i].t0 || tc >= beats[i].t0 + beats[i].dur) {
    i = 0
    while (i < beats.length - 1 && tc >= beats[i].t0 + beats[i].dur) i++
    track.cursor = i
  }
  const beat = beats[i]
  const u = tc - beat.t0
  const prev = i > 0 ? beats[i - 1] : track.loop ? beats[beats.length - 1] : null
  const fade = prev ? smoothstep(u / Math.min(FADE, beat.dur)) : 1
  sample(track, beat, u, clock, fade, out, true)
  if (fade < 1) sample(track, prev, i > 0 ? tc - prev.t0 : prev.dur + u, clock, 1 - fade, out, false)

  const flags = beat.flags
  out.carry = !!flags.carry
  out.bag = !!flags.bag
  out.box = !!flags.box
  // How far into a seat the person is: 0 standing, 1 seated.
  out.seat = flags.seat === 'down' ? smoothstep((u / beat.dur - 0.25) / 0.6) : flags.seat === 'stay' ? 1 : flags.seat === 'up' ? 1 - smoothstep((u / beat.dur - 0.05) / 0.55) : 0
  out.beat = beat
  out.u = u
  return out
}

export const newPose = () => ({ layers: new Array(18), count: 0, visible: false, x: 0, z: 0, heading: 0, carry: false, bag: false, box: false, seat: 0, beat: null, u: 0 })

// Turns the phases of a party into one track per member.
//   figures: { id: figure }   phases: see the top of this file
//   start: offset into the shared period   loop: staff repeat instead of leaving
export function buildParty({ start = 0, period, loop = false, phases }, figures) {
  const ids = Object.keys(figures)
  const tracks = Object.fromEntries(ids.map((id, n) => [id, { id, start, period, loop, beats: [], total: 0, cursor: 0, seed: (n * 2.7 + start * 0.37) % 7 }]))
  const at = {}
  const heading = {}
  let t0 = 0
  for (const phase of phases) {
    let dur
    if (phase.walk) {
      const paths = {}
      for (const id of ids) {
        const pts = phase.walk[id]
        if (!pts) continue
        paths[id] = at[id] ? [at[id], ...pts] : pts
      }
      const lead = ids.find((id) => paths[id])
      dur = phase.dur ?? (phase.until !== undefined ? phase.until - t0 : curveOf(paths[lead]).getLength() / (phase.speed || 1.2) + 0.7)
      for (const id of ids) {
        const flags = (phase.flags && phase.flags[id]) || {}
        let beat
        // Someone may hang back for a moment before following (phase.delay: { id: seconds }).
        const wait = (paths[id] && phase.delay && phase.delay[id]) || 0
        if (wait) {
          const pause = holdBeat(figures[id], ['idle'], paths[id][0], heading[id], wait, flags)
          pause.fromHeading = heading[id]
          pause.t0 = t0
          tracks[id].beats.push(pause)
        }
        if (paths[id]) {
          beat = walkBeat(figures[id], paths[id], dur - wait, flags)
          at[id] = paths[id][paths[id].length - 1]
          beat.fromHeading = heading[id] ?? Math.atan2(paths[id][1][0] - paths[id][0][0], paths[id][1][1] - paths[id][0][1])
          heading[id] = beat.endHeading
        } else {
          beat = holdBeat(figures[id], ['idle'], at[id], heading[id], dur, flags)
          beat.fromHeading = heading[id]
        }
        beat.t0 = t0 + wait
        tracks[id].beats.push(beat)
      }
    } else {
      const lists = {}
      for (const id of ids) lists[id] = (phase.hold && phase.hold[id]) || [['idle']]
      // seconds a clip needs when none are given: one-shots run their length, loops share what is left
      const fixed = (id, [clip, seconds]) => seconds ?? (figures[id].loops(clip) ? 0 : figures[id].duration(clip))
      const need = (id) => lists[id].reduce((sum, entry) => sum + fixed(id, entry), 0)
      dur = phase.dur ?? (phase.until !== undefined ? phase.until - t0 : Math.max(...ids.map(need)))
      for (const id of ids) {
        if (phase.at && phase.at[id]) at[id] = phase.at[id]
        const face = phase.face && phase.face[id] !== undefined ? phase.face[id] : heading[id]
        const list = lists[id]
        const open = list.filter(([clip, seconds]) => seconds == null && figures[id].loops(clip)).length
        const spare = dur - need(id)
        let used = 0
        list.forEach((entry, k) => {
          const [clip, seconds, flags = {}] = entry
          let len = fixed(id, entry)
          if (seconds == null && figures[id].loops(clip)) len = Math.max(0, spare) / open
          else if (!open && k === list.length - 1) len += spare
          if (len <= 0.05) return
          const beat = holdBeat(figures[id], [clip], at[id], face, len, flags)
          beat.fromHeading = heading[id] ?? face
          beat.t0 = t0 + used
          heading[id] = face
          used += len
          tracks[id].beats.push(beat)
        })
      }
    }
    t0 += dur
  }
  for (const id of ids) {
    tracks[id].total = t0
    if (loop) tracks[id].beats[0].fromHeading = heading[id]
  }
  return tracks
}

function holdBeat(fig, [clip], at, face, dur, flags) {
  const once = !fig.loops(clip)
  const length = fig.duration(clip)
  // A one-shot that has less time than its clip plays a little faster so it still completes.
  const rate = once && dur < length ? length / dur : flags.rate || 1
  return { kind: 'hold', clip, at, face, dur, once, length, rate, phase: flags.phase || 0, flags }
}

export const facing = (from, to) => mod(Math.atan2(to[0] - from[0], to[1] - from[1]) + Math.PI, TAU) - Math.PI
