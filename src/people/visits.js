import { LAYOUT } from '../sequence'
import { buildParty, facing } from './plan'

// Who comes to the store, and what they do there.
//
// The whole floor runs on one repeating clock. A party walks in every ten seconds; four of
// them try a pair on at the bench (route A) and four browse two displays (route B). Every
// party reaches the till in its own seven-second window, so nobody queues through anyone
// else, and people leaving use the other half of the doorway from people arriving.
export const PERIOD = 90
export const TILL_EVERY = 10
export const TILL_OPENS = 7.8 // a payer reaches the till 7.8s into each ten seconds

const N = Math.PI // facing the back wall
const S = 0 // facing the shop front
const E = Math.PI / 2
const W = -Math.PI / 2

const LEFT = -5.75 // where people stand at the left wall shelves
const BACK = -4.45 // and at the back wall shelves
const PAY = LAYOUT.pay
const [SEAT_A, SEAT_B] = LAYOUT.seats
const STAND = 0.45 // people stand this far in front of a seat before sitting down
const standA = [SEAT_A[0], SEAT_A[1] + STAND]
const standB = [SEAT_B[0], SEAT_B[1] + STAND]
const GAP = (SEAT_A[0] + SEAT_B[0]) / 2 // the walkway between the two benches

// Lanes. Through the doorway: in on the near side, out on the far side. Along the back of
// the shop: westbound nearer the pedestal, eastbound (to the till) nearer the back wall.
const IN = [
  [10.6, 3.95],
  [6.9, 3.95],
  [5.95, 2.85],
  [5.0, 0.75],
  [3.75, -0.95],
]
const OUT = [
  [4.45, -1.5],
  [5.75, 0.3],
  [6.35, 1.85],
  [6.9, 2.9],
  [10.6, 2.9],
]
// A child walks on the inside of the adult coming in. Going out, a child who waited at the
// near end of the counter leads; one who waited at the far end follows.
const IN_KID = [
  [11.3, 4.5],
  [7.0, 4.45],
  [5.5, 3.2],
  [4.5, 1.0],
  [3.3, -0.75],
]
const OUT_KID = [
  [4.5, -1.25],
  [5.8, 0.45],
  [6.4, 1.95],
  [6.95, 2.85],
  [11.7, 2.85],
]
const OUT_KID_BEHIND = [
  [4.25, -2.7],
  [4.5, -1.3],
  [5.8, 0.4],
  [6.4, 1.9],
  [6.95, 2.9],
  [9.9, 2.9],
]
const WEST = [2.6, -1.95] // where people coming in join the westbound lane
const TILL_LANE = [2.9, -2.95] // last point of the eastbound lane before the till
const KID_WAIT = [3.9, -1.85] // where a child waits while the adult pays
const KID_WAIT_FAR = [4.1, -3.9]

// Both benches are reached from behind, through the walkway between them.
const toBench = (stand) => [
  [1.95, -0.6],
  [2.35, 1.0],
  [GAP, 2.0],
  [GAP, stand[1] + 0.05],
  stand,
]
const fromBench = [
  [GAP, 3.05],
  [GAP, 2.0],
  [2.4, 1.0],
  [3.0, -1.3],
  TILL_LANE,
  PAY,
]
const BEHIND_A = [1.5, 1.75] // where a companion waits, behind each bench
const BEHIND_B = [4.15, 1.75]

const sit = [['sitdown', null, { seat: 'down' }], ['seated', null, { seat: 'stay' }], ['standup', null, { seat: 'up' }]]
const pay = [['talk', 3.2], ['listen', null, { bag: true }]]
const PEDESTAL = LAYOUT.pedestal
const BEHIND = [-1.75, -0.75] // a spot behind the pedestal, looking at the shoe on it

// Route A (try a pair on): key times in seconds after the party starts walking in.
// Three parties take it, thirty seconds apart, so the walkway to the benches is only ever
// used in one direction at a time.
const A = { bench: 42, rise: 58.5, till: 67.8, paid: 74.8 }
// Route B (browse and buy)
const B = { till: 37.8, paid: 44.8 }

const PARTIES = [
  // A mother and daughter: she tries a pair on while her daughter waits behind the bench.
  {
    start: 0,
    members: ['w1', 'g1'],
    phases: [
      { walk: { w1: [...IN, WEST, [-1.2, -2.2], [-2.7, -3.2], [-2.9, BACK]], g1: [...IN_KID, [2.5, -1.45], [-1.0, -1.65], [-2.9, -2.75], [-3.6, -4.2]] }, speed: 1.25 },
      { hold: { w1: [['look', 4.5], ['browse', 6], ['inspect', null, { carry: true }]], g1: [['idle', 3], ['look', 4.5], ['idle', 4], ['look']] }, face: { w1: N, g1: N }, until: 32.4 },
      { walk: { w1: [[-1.5, -3.05], [1.0, -2.9], ...toBench(standB)], g1: [[-2.2, -3.3], [0.4, -2.8], [1.9, -1.0], [2.6, 0.7], [3.5, 1.5], BEHIND_B] }, until: A.bench, flags: { w1: { carry: true } } },
      { hold: { w1: sit, g1: [['idle', 5], ['look', 4.5], ['idle']] }, face: { w1: S, g1: S }, until: A.rise },
      { walk: { w1: fromBench, g1: [[3.5, 0.6], [3.4, -0.6], [3.5, -1.6], KID_WAIT] }, until: A.till, delay: { g1: 3 } },
      { hold: { w1: pay, g1: [['look']] }, face: { w1: E, g1: E }, until: A.paid },
      { walk: { w1: OUT, g1: OUT_KID }, speed: 1.25, flags: { w1: { bag: true } } },
    ],
  },
  // She looks along the left wall, then at the pedestal, and buys.
  {
    start: 10,
    members: ['w2'],
    phases: [
      { walk: { w2: [...IN, WEST, [-2.6, -2.0], [-4.8, -0.6], [LEFT, 0.6]] }, speed: 1.25 },
      { hold: { w2: [['look', 4.5], ['browse']] }, face: { w2: W }, until: 23.5 },
      { walk: { w2: [[-4.4, -0.2], BEHIND] }, until: 27.4 },
      { hold: { w2: [['think']] }, face: { w2: facing(BEHIND, PEDESTAL) }, until: 30 },
      { walk: { w2: [[-1.3, -2.6], [0.4, -3.0], TILL_LANE, PAY] }, until: B.till },
      { hold: { w2: pay }, face: { w2: E }, until: B.paid },
      { walk: { w2: OUT }, speed: 1.25, flags: { w2: { bag: true } } },
    ],
  },
  // A mother and daughter choosing at the back wall.
  {
    start: 20,
    members: ['w3', 'g2'],
    phases: [
      { walk: { w3: [...IN, WEST, [-2.0, -2.2], [-4.2, -3.0], [-4.6, BACK]], g2: [...IN_KID, [2.5, -1.5], [-1.8, -1.75], [-3.5, -2.8], [-3.7, -4.2]] }, speed: 1.25 },
      { hold: { w3: [['look', 4.5], ['inspect', null, { carry: true }]], g2: [['look', 4.5], ['wave'], ['idle']] }, face: { w3: N, g2: N }, until: 27.5 },
      { walk: { w3: [[-4.0, -3.0], [-1.0, -3.0], TILL_LANE, PAY], g2: [[-3.2, -3.45], [-1.0, -3.5], [2.6, -3.55], KID_WAIT_FAR] }, until: B.till, flags: { w3: { carry: true } } },
      { hold: { w3: pay, g2: [['look']] }, face: { w3: E, g2: E }, until: B.paid },
      { walk: { w3: OUT, g2: OUT_KID_BEHIND }, speed: 1.25, flags: { w3: { bag: true } } },
    ],
  },
  // A father and son: the boy sits to try a pair on, his father stands behind him.
  {
    start: 30,
    members: ['m1', 'b1'],
    phases: [
      { walk: { m1: [...IN, [2.65, -2.3], [1.3, BACK]], b1: [...IN_KID, [2.05, -1.95], [0.5, -4.2]] }, speed: 1.2 },
      { hold: { m1: [['look', 4.6], ['think', 8], ['browse']], b1: [['look', 4.6], ['idle', 3], ['browse', 6], ['look']] }, face: { m1: N, b1: N }, until: 34.4 },
      { walk: { b1: [[1.1, -2.6], ...toBench(standA)], m1: [[1.75, -2.7], [2.2, -0.9], [2.0, 0.7], BEHIND_A] }, until: A.bench, delay: { m1: 1.5 } },
      { hold: { b1: sit, m1: [['idle', 4], ['think']] }, face: { b1: S, m1: S }, until: A.rise },
      { walk: { m1: [[2.0, 0.8], [2.85, -1.3], TILL_LANE, PAY], b1: [[GAP, 3.05], [GAP, 2.0], [3.0, 1.0], [3.4, -0.6], [3.5, -1.6], KID_WAIT] }, until: A.till },
      { hold: { m1: pay, b1: [['idle', 2], ['look']] }, face: { m1: E, b1: E }, until: A.paid },
      { walk: { m1: OUT, b1: OUT_KID }, speed: 1.25, flags: { m1: { bag: true } } },
    ],
  },
  // He compares two displays before buying.
  {
    start: 40,
    members: ['m3'],
    phases: [
      { walk: { m3: [...IN, WEST, [-2.6, -2.1], [LEFT, -1.5]] }, speed: 1.3 },
      { hold: { m3: [['think']] }, face: { m3: W }, until: 22 },
      { walk: { m3: [[-4.4, -2.9], [-2.9, BACK]] }, until: 26 },
      { hold: { m3: [['browse']] }, face: { m3: N }, until: 29.8 },
      { walk: { m3: [[-1.0, -3.0], TILL_LANE, PAY] }, until: B.till },
      { hold: { m3: pay }, face: { m3: E }, until: B.paid },
      { walk: { m3: OUT }, speed: 1.3, flags: { m3: { bag: true } } },
    ],
  },
  // She studies the pedestal shoe, then finds it on the wall.
  {
    start: 50,
    members: ['w4'],
    phases: [
      { walk: { w4: [...IN, WEST, [-0.2, -2.1], BEHIND] }, speed: 1.2 },
      { hold: { w4: [['look', 4.5], ['think']] }, face: { w4: facing(BEHIND, PEDESTAL) }, until: 20 },
      { walk: { w4: [[-2.6, -2.4], [-4.6, BACK]] }, until: 24.5 },
      { hold: { w4: [['inspect', null, { carry: true }]] }, face: { w4: N }, until: 28.5 },
      { walk: { w4: [[-4.0, -3.0], [-1.0, -3.0], TILL_LANE, PAY] }, until: B.till, flags: { w4: { carry: true } } },
      { hold: { w4: pay }, face: { w4: E }, until: B.paid },
      { walk: { w4: OUT }, speed: 1.25, flags: { w4: { bag: true } } },
    ],
  },
  // He goes straight to the back wall, then tries a pair.
  {
    start: 60,
    members: ['m2'],
    phases: [
      { walk: { m2: [...IN, [2.65, -2.3], [1.3, BACK]] }, speed: 1.2 },
      { hold: { m2: [['look', 4.6], ['think', 8], ['inspect', null, { carry: true }]] }, face: { m2: N }, until: 34.4 },
      { walk: { m2: [[1.5, -2.6], ...toBench(standB)] }, until: A.bench, flags: { m2: { carry: true } } },
      { hold: { m2: sit }, face: { m2: S }, until: A.rise },
      { walk: { m2: fromBench }, until: A.till },
      { hold: { m2: pay }, face: { m2: E }, until: A.paid },
      { walk: { m2: OUT }, speed: 1.3, flags: { m2: { bag: true } } },
    ],
  },
  // He walks the left wall and picks a pair there.
  {
    start: 70,
    members: ['m4'],
    phases: [
      { walk: { m4: [...IN, WEST, [-2.6, -2.0], [-4.8, -0.6], [LEFT, 0.6]] }, speed: 1.3 },
      { hold: { m4: [['look', 4.6], ['inspect', null, { carry: true }]] }, face: { m4: W }, until: 26.5 },
      { walk: { m4: [[-4.6, -0.9], [-2.6, -2.7], [-1.0, -3.0], TILL_LANE, PAY] }, until: B.till, flags: { m4: { carry: true } } },
      { hold: { m4: pay }, face: { m4: E }, until: B.paid },
      { walk: { m4: OUT }, speed: 1.3, flags: { m4: { bag: true } } },
    ],
  },
]

// Where the assistant kneels to help whoever is on a seat, and where she fetches boxes.
const KNEEL_A = [SEAT_A[0] - 0.55, SEAT_A[1] + 1.25]
const KNEEL_B = [SEAT_B[0] + 0.55, SEAT_B[1] + 1.25]
const AT_STACK = [LAYOUT.stack[0], LAYOUT.stack[1] - 0.55]
const serve = (spot, seat) => ({
  hold: { s2: [['crouchin'], ['crouched', 5.5], ['crouchout']] },
  at: { s2: spot },
  face: { s2: facing(spot, [seat[0], seat[1] + 0.8]) },
})
// Between customers she restocks from the boxes at the front, then carries one over.
const restock = (to) => [
  { walk: { s2: [AT_STACK] }, dur: 1.7 },
  { hold: { s2: [['browse', 6], ['look', 4.5], ['idle']] }, face: { s2: S }, dur: 15.95 },
  { walk: { s2: [to] }, dur: 1.7, flags: { s2: { box: true } } },
]

const STAFF = [
  // Cashier: listens, answers, then bags the pair. One cycle per customer.
  {
    start: TILL_OPENS,
    loop: true,
    members: ['s1'],
    phases: [{ hold: { s1: [['listen', 2], ['talk', 2.5], ['till', 5.5]] }, at: { s1: LAYOUT.cashier }, face: { s1: W } }],
  },
  // Floor assistant: kneels to help each person on a bench, restocking in between.
  {
    start: 15,
    loop: true,
    members: ['s2'],
    phases: [serve(KNEEL_B, SEAT_B), ...restock(KNEEL_B), serve(KNEEL_B, SEAT_B), ...restock(KNEEL_A), serve(KNEEL_A, SEAT_A), ...restock(KNEEL_B)],
  },
]

export const CUSTOMER_IDS = [...new Set(PARTIES.flatMap((p) => p.members))]
export const STAFF_IDS = STAFF.flatMap((p) => p.members)

// `figures` maps person id -> figure. Parties with a missing member are left out, which is
// how the lighter quality tier thins the crowd.
export function buildVisits(figures) {
  const tracks = []
  for (const party of [...PARTIES, ...STAFF]) {
    if (!party.members.every((id) => figures[id])) continue
    const cast = Object.fromEntries(party.members.map((id) => [id, figures[id]]))
    const built = buildParty({ start: party.start, period: PERIOD, loop: !!party.loop, phases: party.phases }, cast)
    for (const id of party.members) tracks.push(built[id])
  }
  return tracks
}
