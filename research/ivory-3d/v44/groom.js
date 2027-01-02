import * as T from 'three'
import { faceGuard } from '../v41/clearance.js'
import { left, right, partLeft, partRight, fringe, loose } from './locks.js'

const V = T.Vector3,
  { sin, PI } = Math
function curve(path) {
  const points = []
  for (let i = 0; i < path.length; i += 3) points.push(new V().fromArray(path, i))
  return new T.CatmullRomCurve3(points)
}

// Probe the centre and opposite sides of the swept fibre. The actual strands
// have a maximum radius of 0.056 mm. Include a small reserve at grazing angles.
function strandGuard(obstacles) {
  const crosses = faceGuard(obstacles)
  const p = new V(),
    q = new V(),
    offsets = []
  for (let i = 0; i < 3; i++)
    for (const d of [-0.0001, 0.0001]) offsets.push(new V().setComponent(i, d))
  const bounds = new T.Box3()
  for (const item of obstacles) {
    const box = new T.Box3().setFromBufferAttribute(item.attributes.position)
    bounds.union(box)
  }
  bounds.expandByScalar(0.00011)
  return (a, b) => {
    if (
      Math.min(a.y, b.y) > bounds.max.y ||
      Math.min(a.z, b.z) > bounds.max.z ||
      Math.max(a.x, b.x) < bounds.min.x ||
      Math.min(a.x, b.x) > bounds.max.x
    )
      return false
    if (crosses(a, b)) return true
    for (const v of offsets) if (crosses(p.addVectors(a, v), q.addVectors(b, v))) return true
    return false
  }
}

// A bundle follows a cross section between two rails, with a common height
// and a small sideways drift. Only the outer fibres follow that displacement.
export function comb(obstacles) {
  let seed = 44333
  const random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296
  const signed = () => random() - 0.5
  const blocked = strandGuard(obstacles)
  const paths = []
  const mm = 0.001
  const stats = { fringe: 0, side: 0, loose: 0, rejected: 0, segments: 0 }
  function bundle(path, section, width, cores, depth, cut) {
    const fringe = section === 'fringe',
      loose = section === 'loose'
    const steps = fringe ? 32 : loose ? 40 : 48
    const length = path.getLength()
    const color = 0.55 + random() * 0.76
    const direction = signed()
    const tangent = new V(),
      u = new V(),
      side = new V()
    const samples = path.getPoints(steps)
    const frames = samples.map((p, i) => {
      tangent.subVectors(samples[Math.min(steps, i + 1)], samples[Math.max(0, i - 1)]).normalize()
      if (i === 0) {
        if (fringe) u.set(0, 0, 1)
        else u.set(p.x + 9, Math.max(0, p.y - 1080), p.z + 7).normalize()
      }
      // Transport the local frame, slowly correcting it to the head normal.
      if (!fringe) {
        const out = new V(p.x + 9, Math.max(0, p.y - 1080), p.z + 7).normalize()
        u.lerp(out, 0.17)
      }
      side.crossVectors(tangent, u).normalize()
      u.crossVectors(side, tangent).normalize()
      return { p, n: u.clone(), s: side.clone() }
    })
    for (let j = 0; j < cores; j++) {
      const axis = ((j + 0.5 + signed() * 0.51) / cores - 0.5) * width
      const cross = random() < 0.3
      const shift = cross ? signed() * 4.1 : 0
      const height = depth + signed() * 0.78 + (cross ? 0.1 + 0.4 * random() : 0)
      const roll = signed() * 1.28
      const end = cut + random() * (fringe ? 6.5 : loose ? 10 : 11)
      const tone = color * (0.31 + random() ** 1.8 * 1.49)
      const tilt = signed()
      const count = loose ? 5 : fringe ? 6 : 9
      for (let h = 0; h < count; h++) {
        const free = h === count - 1 && random() < (fringe ? 0.4 : 0.89)
        const radius = (free ? 1.2 : 0.28) * signed() * 2
        const lift = free ? (loose ? 0.75 : 1.5 + random() * 1.85) : signed() * 0.46
        const drift = free ? signed() * 5.7 : signed() * 0.77
        const tip = Math.min(1, Math.max(0.61, 1 - (end + signed() * (fringe ? 4.5 : 7)) / length))
        const tint = tone * (0.21 + random() ** 2 * 2.88)
        const firstGroup = h < 4
        const bright = firstGroup === (j % 2 === 0)
        const gloss = (bright ? 1.35 : 0.65) * (0.89 + 0.22 * random())
        const thickness =
          (fringe ? 0.07 : 0.091) * (free ? 0.63 : loose ? 0.77 : 1) * (0.78 + random() * 0.44)
        const line = []
        const base = fringe ? 0 : random() * 0.09
        let valid = true
        for (let k = 0; k <= steps; k++) {
          const t = k / steps,
            a = base + t * (tip - base),
            arc = sin(PI * t)
          const f = a * steps,
            l = Math.min(steps - 1, Math.floor(f))
          const b = frames[l],
            c = frames[l + 1]
          const point = b.p.clone().lerp(c.p, f - l)
          const face = b.n.clone().lerp(c.n, f - l)
          const across = b.s.clone().lerp(c.s, f - l)
          const spread = fringe ? 0.41 + 0.55 * arc + 0.25 * t : 0.85 + 0.17 * arc
          const x =
            axis * spread +
            radius +
            (shift + direction * 2 + drift * t + roll * (t - 0.5)) * arc +
            (fringe ? ((h % 3) - 1) * 0.9 * t * t : 0)
          const z = (height + lift) * Math.pow(arc, 0.79) + roll * 0.56 + signedDepth(j, h, t)
          point.addScaledVector(across, x).addScaledVector(face, z).multiplyScalar(mm)
          if (k && blocked(line[k - 1], point)) {
            valid = false
            break
          }
          line.push(point)
        }
        if (!valid) {
          stats.rejected++
          continue
        }
        paths.push({ line, tint, gloss, thickness, tilt: tilt + signed() * 0.33, fringe, free })
        stats[section]++
        stats.segments += steps
      }
    }
  }
  function signedDepth(core, h, t) {
    return 0.12 * sin(3.2 * t + core * 0.81 + h * 1.9)
  }
  // Group adjacent hairs under 2–3 mm locks. Sink a subset to expose dark
  // grooves. End lengths vary by lock first, by individual hair second.
  function sheet(rails, locks, width, lift) {
    const profile = rails.map(curve)
    for (let i = 0; i < locks; i++) {
      const f = ((i + 0.52 + signed() * 0.34) * (profile.length - 1)) / locks
      const j = Math.floor(f),
        t = f - j
      const points = []
      const skew = signed() * 0.24
      for (let k = 0; k <= 24; k++) {
        const u = k / 24
        const mix = T.MathUtils.clamp(t + skew * sin(PI * u), 0, 1)
        points.push(profile[j].getPoint(u).lerp(profile[j + 1].getPoint(u), mix))
      }
      const deep = random() < 0.4
      const depth = lift + (deep ? -1.2 - random() * 1.8 : random() * 1.1)
      const cut = random() < 0.3 ? 7 + random() * 21 : 0
      bundle(
        new T.CatmullRomCurve3(points),
        'side',
        width * (0.82 + 0.34 * random()),
        7,
        depth,
        cut,
      )
    }
  }
  sheet(left, 35, 2.55, 1.84)
  sheet(right, 36, 2.55, 2.06)
  sheet(partLeft, 14, 2.6, 1.44)
  sheet(partRight, 18, 2.52, 1.33)
  for (const [w, n, p] of fringe) bundle(curve(p), 'fringe', w, n, 1.35 + random(), random() * 1.25)
  for (const [w, n, p] of loose) bundle(curve(p), 'loose', w, n, 1.45, 0)
  return ribbons(paths, stats)
}

// Two vertices per station. Geometry is shared by all lighting/camera modes.
function ribbons(paths, stats) {
  const n = (stats.segments + paths.length) * 2
  const p = new Float32Array(n * 3),
    d = new Int16Array(n * 3)
  const fiber = new Float32Array(n * 3),
    light = new Uint8Array(n * 2)
  const index = new Uint32Array(stats.segments * 6)
  const tangent = new V()
  let v = 0,
    k = 0
  for (const { line, tint, gloss, thickness, tilt, fringe, free } of paths) {
    const last = line.length - 1
    for (let i = 0; i <= last; i++) {
      const t = i / last
      const taper = Math.min(1, 0.025 + 6 * t, 0.016 + (1 - t) * (fringe ? 3.2 : free ? 3.5 : 6))
      tangent.subVectors(line[Math.min(i + 1, last)], line[Math.max(i - 1, 0)]).normalize()
      for (let s = -1; s <= 1; s += 2) {
        line[i].toArray(p, v * 3)
        d[v * 3] = Math.round(tangent.x * 32767)
        d[v * 3 + 1] = Math.round(tangent.y * 32767)
        d[v * 3 + 2] = Math.round(tangent.z * 32767)
        fiber[v * 3] = s * 0.001 * thickness * taper
        fiber[v * 3 + 1] = tint
        fiber[v * 3 + 2] = tilt
        light[v * 2] = Math.round(gloss * 152)
        light[v * 2 + 1] = Math.round(255 * Math.min(1, t * 6, (1 - t) * 4))
        v++
      }
      if (i) {
        index[k++] = v - 4
        index[k++] = v - 3
        index[k++] = v - 2
        index[k++] = v - 2
        index[k++] = v - 3
        index[k++] = v - 1
      }
    }
  }
  const geo = new T.BufferGeometry()
  geo.setAttribute('position', new T.BufferAttribute(p, 3))
  geo.setAttribute('strandDir', new T.BufferAttribute(d, 3, true))
  geo.setAttribute('fiber', new T.BufferAttribute(fiber, 3))
  geo.setAttribute('sheenPair', new T.BufferAttribute(light, 2, true))
  geo.setIndex(new T.BufferAttribute(index, 1))
  geo.userData = stats
  return geo
}
