// Pure-math description of the Veloce One silhouette. No three.js in here, so the same
// functions drive the geometry, the hotspot markers and the camera targets.
//
// Shoe space: x runs heel (-1.5) to toe (+1.5), y is up from the ground, z is across the foot.
// The upper is a lofted surface P(x, a): `a` sweeps the cross-section from the lateral rim
// (a = 0, +z) over the top (a = PI / 2) to the medial rim (a = PI, -z).

export const HALF_PI = Math.PI / 2

const X0 = -1.5
const X1 = 1.5
export const UX0 = -1.45
export const UX1 = 1.44

export const lerp = (a, b, t) => a + (b - a) * t
export const smooth = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)))
  return t * t * (3 - 2 * t)
}

// Cubic Hermite through (x, y) control points with Catmull-Rom tangents.
export function spline(points) {
  const xs = points.map((p) => p[0])
  const ys = points.map((p) => p[1])
  const n = xs.length
  const m = xs.map((_, i) => {
    const i0 = Math.max(0, i - 1)
    const i1 = Math.min(n - 1, i + 1)
    return (ys[i1] - ys[i0]) / (xs[i1] - xs[i0])
  })
  return (x) => {
    if (x <= xs[0]) return ys[0]
    if (x >= xs[n - 1]) return ys[n - 1]
    let i = 0
    while (x > xs[i + 1]) i++
    const h = xs[i + 1] - xs[i]
    const t = (x - xs[i]) / h
    const t2 = t * t
    const t3 = t2 * t
    return (
      (2 * t3 - 3 * t2 + 1) * ys[i] +
      (t3 - 2 * t2 + t) * h * m[i] +
      (-2 * t3 + 3 * t2) * ys[i + 1] +
      (t3 - t2) * h * m[i + 1]
    )
  }
}

// Rounded end cap: 0 at the tip, 1 once `u` reaches 1. e = 0.5 gives a circular arc.
const cap = (u, e) => (u >= 1 ? 1 : u <= 0 ? 0 : Math.pow(1 - (1 - u) * (1 - u), e))

/* ---------- sole ---------- */

const widthBase = spline([
  [-1.5, 0.37],
  [-1.0, 0.395],
  [-0.4, 0.365],
  [0.2, 0.43],
  [0.7, 0.49],
  [1.1, 0.47],
  [1.5, 0.4],
])

export const soleHalfWidth = (x) => widthBase(x) * cap((x - X0) / 0.42, 0.5) * cap((X1 - x) / 0.62, 0.55)

export const soleBottom = (x) => {
  if (x > 0.5) return 0.2 * Math.pow((x - 0.5) / 1.0, 1.9) // toe spring
  if (x < -1.0) {
    const u = (-1.0 - x) / 0.5
    return 0.07 * u * u // heel bevel
  }
  return 0
}

const thickness = spline([
  [-1.5, 0.44],
  [-1.05, 0.5],
  [-0.3, 0.4],
  [0.5, 0.31],
  [1.1, 0.26],
  [1.5, 0.2],
])

export const soleTop = (x) => soleBottom(x) + thickness(x)

// Rounded-rectangle cross-section. `th` runs around the section, 0 = lateral mid-height.
export function solePoint(x, th, out) {
  const b = soleBottom(x)
  const t = soleTop(x)
  const hz = soleHalfWidth(x)
  const hy = (t - b) / 2
  const c = Math.cos(th)
  const s = Math.sin(th)
  out[0] = x
  out[1] = (t + b) / 2 + hy * Math.sign(s) * Math.pow(Math.abs(s), 0.5)
  out[2] = hz * Math.sign(c) * Math.pow(Math.abs(c), 0.5)
  return out
}

/* ---------- upper ---------- */

const upperWidth = (x) =>
  Math.max(0, widthBase(x) - 0.045) * cap((x - UX0) / 0.4, 0.5) * cap((UX1 - x) / 0.6, 0.55)

const upperHeightBase = spline([
  [-1.45, 0.68],
  [-1.25, 0.78],
  [-0.85, 0.69],
  [-0.45, 0.8],
  [0.0, 0.7],
  [0.4, 0.55],
  [0.8, 0.43],
  [1.1, 0.38],
  [1.44, 0.32],
])

const upperHeight = (x) =>
  upperHeightBase(x) * Math.pow(cap((UX1 - x) / 0.5, 0.5), 0.9) * Math.pow(cap((x - UX0) / 0.25, 0.5), 0.35)

const upperBase = (x) => soleTop(x) - 0.07

// The ankle opening: a bowl pressed into the top of the loft.
export const BOWL = { xc: -0.74, rx: 0.34, ra: 0.66, depth: 0.36 }

export const bowlDistance = (x, a) => {
  const dx = (x - BOWL.xc) / BOWL.rx
  const da = (a - HALF_PI) / BOWL.ra
  return dx * dx + da * da
}

export function upperPoint(x, a, out) {
  const w = upperWidth(x)
  const h = upperHeight(x)
  const c = Math.cos(a)
  const s = Math.max(0, Math.sin(a))
  out[0] = x
  out[1] = upperBase(x) + h * Math.pow(s, 0.85)
  out[2] = w * Math.sign(c) * Math.pow(Math.abs(c), 0.85)
  const d = bowlDistance(x, a)
  if (d < 1) {
    const k = 1 - d
    out[1] -= BOWL.depth * k * k * (3 - 2 * k)
  }
  return out
}

const _p = [0, 0, 0]
const _px = [0, 0, 0]
const _pa = [0, 0, 0]

// Point on the upper pushed out along the surface normal by `off`.
export function upperPointOffset(x, a, off, out) {
  upperPoint(x, a, out)
  if (off === 0) return out
  const e = 1e-3
  const an = Math.min(Math.PI - 0.03, Math.max(0.03, a))
  const xn = Math.min(UX1 - 0.004, Math.max(UX0 + 0.004, x))
  upperPoint(xn, an, _p)
  upperPoint(xn + e, an, _px)
  upperPoint(xn, an + e, _pa)
  const tx = [_px[0] - _p[0], _px[1] - _p[1], _px[2] - _p[2]]
  const ta = [_pa[0] - _p[0], _pa[1] - _p[1], _pa[2] - _p[2]]
  let nx = ta[1] * tx[2] - ta[2] * tx[1]
  let ny = ta[2] * tx[0] - ta[0] * tx[2]
  let nz = ta[0] * tx[1] - ta[1] * tx[0]
  const len = Math.hypot(nx, ny, nz)
  if (len < 1e-12) {
    nx = x > 0 ? 1 : -1
    ny = 0
    nz = 0
  } else {
    nx /= len
    ny /= len
    nz /= len
    // Orient away from the core of the shoe. The core point is pulled toward the middle
    // along x so the test also holds on the rounded heel and toe, where normals face along x.
    const cx = xn * 0.75
    const cy = upperBase(xn) + upperHeight(xn) * 0.25
    if (nx * (_p[0] - cx) + ny * (_p[1] - cy) + nz * _p[2] < 0) {
      nx = -nx
      ny = -ny
      nz = -nz
    }
  }
  // At the very tips of the heel and toe the two sides of the shoe meet. Blending the normal
  // to straight fore/aft there makes panels from both sides close up along the centre line.
  const tip = 1 - smooth(0, 0.03, Math.min(x - UX0, UX1 - x))
  if (tip > 0) {
    nx = lerp(nx, x < 0 ? -1 : 1, tip)
    ny = lerp(ny, 0, tip)
    nz = lerp(nz, 0, tip)
    const l = Math.hypot(nx, ny, nz) || 1
    nx /= l
    ny /= l
    nz /= l
  }
  out[0] += nx * off
  out[1] += ny * off
  out[2] += nz * off
  return out
}

/* ---------- panel outlines, shared by the geometry builder ---------- */

export const tongueHalf = (x) => 0.34 * Math.sqrt(1 - Math.pow(smooth(0.5, 0.8, x), 2)) + 0.01
export const throatHalf = (x) => 0.58 * Math.sqrt(1 - Math.pow(smooth(0.45, 0.9, x), 2)) + 0.02
export const laceHalf = (x) => (tongueHalf(x) + throatHalf(x)) / 2

/* ---------- hotspot anchors in shoe space ---------- */

const anchor = (fn) => {
  const out = [0, 0, 0]
  fn(out)
  return out
}

export const ANCHORS = {
  knit: anchor((o) => upperPointOffset(0.92, HALF_PI - 0.5, 0.06, o)),
  laces: anchor((o) => upperPointOffset(0.3, HALF_PI, 0.11, o)),
  foam: anchor((o) => {
    o[0] = -0.3
    o[1] = (soleBottom(-0.3) + soleTop(-0.3)) / 2
    o[2] = -(soleHalfWidth(-0.3) + 0.05)
  }),
  traction: anchor((o) => {
    o[0] = 0.78
    o[1] = soleBottom(0.78) - 0.09
    o[2] = 0
  }),
  heel: anchor((o) => {
    o[0] = UX0 - 0.09
    o[1] = upperBase(-1.4) + 0.34
    o[2] = 0
  }),
}

// The showcase spins the shoe around this height rather than around the ground.
export const PIVOT_Y = 0.55
