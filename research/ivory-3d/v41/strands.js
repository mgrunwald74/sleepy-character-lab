import * as T from 'three'
import { faceGuard } from './clearance.js'
import { tailPaths } from './tips.js'
import { readGuides } from './guides.js'

// A parallel-transport frame keeps the offsets continuous through the waves.
// Offset is small at both ends, so flyaways return to their parent lock.
export function makeStrands(tubes, obstacles, copies = 5) {
  const blocked = faceGuard(obstacles)
  const guides = readGuides(tubes.attributes.position.array, tubes.index.array)
  let seed = 0x154a94
  const rand = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296
  let extra = 29
  const { points, paths } = tailPaths(
    guides,
    () => (extra = (Math.imul(extra, 1664525) + 1013904223) >>> 0) / 4294967296,
  )
  const length = points.length / 3
  const positions = new Float32Array(length * copies * 6)
  const directions = new Int16Array(length * copies * 6)
  const params = new Float32Array(length * copies * 6)
  const index = new Uint32Array((length - paths.length) * copies * 6)
  const along = new T.Vector3(),
    u = new T.Vector3(),
    v = new T.Vector3(),
    tmp = new T.Vector3()
  const centers = [],
    normals = [],
    sides = [],
    line = []
  const next = (arr, i) => arr[i] ?? (arr[i] = new T.Vector3())
  let n = 0,
    idx = 0,
    rejected = 0
  const last = new T.Vector3(),
    prevDir = new T.Vector3(),
    currDir = new T.Vector3()
  for (const [a, b] of paths) {
    const tip = a >= guides.points.length / 3
    const count = b - a
    for (let j = 0; j < count; j++) next(centers, j).fromArray(points, (j + a) * 3)
    // Use an approximately outward normal for occasional lifted strands.
    const mid = centers[Math.floor(count * 0.5)]
    u.set(mid.x + 0.007, Math.max(0, mid.y - 1.079), mid.z + 0.009).normalize()
    for (let j = 0; j < count; j++) {
      along.subVectors(centers[Math.min(count - 1, j + 1)], centers[Math.max(0, j - 1)]).normalize()
      if (Math.abs(u.dot(along)) > 0.997) u.set(1, 0, 0)
      v.crossVectors(along, u).normalize()
      u.crossVectors(v, along).normalize()
      next(normals, j).copy(u)
      next(sides, j).copy(v)
    }
    const fringe = mid.z > 0.027 && mid.y > 1.067 && Math.abs(mid.x + 0.009) < 0.049
    for (let k = 0; k < copies; k++) {
      const loose = k === copies - 1 && rand() < (fringe ? 0.026 : tip ? 0.04 : 0.115)
      const radius = (k === 0 ? 0 : Math.sqrt(rand()) * 0.00145) * (fringe ? 0.48 : tip ? 0.68 : 1)
      const angle = rand() * Math.PI * 2,
        phase = rand() * Math.PI * 2
      const lift = loose ? 0.0016 + rand() * 0.0029 : rand() * 0.00059
      const wave = (0.63 + rand() * 0.84) * Math.PI * 2
      const width = (0.000079 + rand() * 0.000071) * (fringe ? 0.69 : tip ? 0.89 : 1)
      const tone = (0.085 + rand() ** 2.41 * 2.24 + (rand() < 0.052 ? 1.2 : 0)) * (tip ? 0.75 : 1)
      const dispersion = rand() - 0.5
      for (let j = 0; j < count; j++) {
        const t = j / (count - 1),
          arc = Math.sin(t * Math.PI)
        const phi = angle + 0.44 * Math.sin(phase + wave * t)
        const r = radius * (0.75 + 0.25 * arc)
        next(line, j)
          .copy(centers[j])
          .addScaledVector(normals[j], r * Math.cos(phi) + lift * arc)
          .addScaledVector(sides[j], r * Math.sin(phi) + 0.00032 * arc * Math.cos(phase + wave * t))
      }
      let valid = true
      const first = idx
      for (let j = 0; j < count; j++) {
        const t = j / (count - 1)
        const taper = Math.min(1, Math.sin(Math.PI * t) * (tip ? 1.3 : 2.9)) ** 0.75
        const prev = line[Math.max(j - 1, 0)],
          after = line[Math.min(j + 1, count - 1)]
        along.subVectors(after, prev).normalize()
        tmp
          .copy(line[j])
          .multiplyScalar(0.78)
          .addScaledVector(prev, 0.11)
          .addScaledVector(after, 0.11)
        // Give the bangs a shallow arc over the forehead. The lift decays
        // towards the roots and temples, leaving the hairline attached.
        if (fringe) {
          const dx = (tmp.x + 0.011) / 0.039,
            dy = (tmp.y - 1.086) / 0.016
          tmp.z += 0.002 * Math.exp(-dx * dx - dy * dy)
        }
        if (j) {
          currDir.subVectors(tmp, last).normalize()
          if ((j > 1 && prevDir.dot(currDir) < 0.5) || blocked(last, tmp)) valid = false
          prevDir.copy(currDir)
        }
        last.copy(tmp)
        for (let s = 0; s < 2; s++) {
          const q = 3 * (n + s)
          tmp.toArray(positions, q)
          directions[q] = Math.round(32767 * along.x)
          directions[q + 1] = Math.round(32767 * along.y)
          directions[q + 2] = Math.round(32767 * along.z)
          params[q] = (s ? 1 : -1) * width * (0.01 + 0.99 * taper)
          params[q + 1] = tone
          params[q + 2] = dispersion
        }
        if (j > 0) {
          index[idx++] = n - 2
          index[idx++] = n - 1
          index[idx++] = n
          index[idx++] = n
          index[idx++] = n - 1
          index[idx++] = n + 1
        }
        n += 2
      }
      if (!valid) {
        idx = first
        rejected++
      }
    }
  }
  const geo = new T.BufferGeometry()
  geo.setAttribute('position', new T.BufferAttribute(positions, 3))
  geo.setAttribute('strandDir', new T.BufferAttribute(directions, 3, true))
  geo.setAttribute('fiber', new T.BufferAttribute(params, 3))
  geo.setIndex(new T.BufferAttribute(index.subarray(0, idx), 1))
  geo.userData = { guides: guides.paths.length, fibers: paths.length * copies - rejected, rejected }
  return geo
}
