import { group } from '../refine/profile37/model.mjs'
import { readGuides } from './guides.js'
import assert from 'node:assert/strict'

// Accumulate the direction tensor t*tᵀ in a spatial grid. Reversing one
// guide does not change its contribution. Coordinates are millimetres.
export function buildFlow(mesh) {
  const { p, norm } = group(mesh, 0)
  const hair = group(mesh, 4)
  const { points, paths } = readGuides(hair.p, hair.index)
  assert.equal(paths.length, 3921)
  const size = 5,
    cell = (x, y, z) => x + 128 * y + 16384 * z
  const bins = new Map()
  for (const [start, end] of paths)
    for (let j = start; j < end; j++) {
      const a = 3 * Math.max(start, j - 1),
        b = 3 * Math.min(end - 1, j + 1)
      let x = points[b] - points[a],
        y = points[b + 1] - points[a + 1],
        z = points[b + 2] - points[a + 2]
      const len = Math.hypot(x, y, z)
      if (len < 1e-7) continue
      x /= len
      y /= len
      z /= len
      const X = points[j * 3] * 1000,
        Y = points[j * 3 + 1] * 1000,
        Z = points[j * 3 + 2] * 1000
      const key = cell(Math.floor(X / size), Math.floor(Y / size), Math.floor(Z / size))
      if (!bins.has(key)) bins.set(key, [])
      bins.get(key).push([X, Y, Z, x * x, y * y, z * z, x * y, y * z, z * x])
    }
  const bytes = Buffer.alloc(Math.ceil(p.length / 3 / 1024) * 4096)
  for (let i = 0; i < p.length; i += 3) {
    const X = p[i] * 1000,
      Y = p[i + 1] * 1000,
      Z = p[i + 2] * 1000
    if (Y < 757 || Math.abs(X) > 113 || Z > 90) continue
    const key = cell(Math.floor(X / size), Math.floor(Y / size), Math.floor(Z / size))
    let xx = 0,
      yy = 0,
      zz = 0,
      xy = 0,
      yz = 0,
      zx = 0,
      near = 100
    const nx = norm[i],
      ny = norm[i + 1],
      nz = norm[i + 2]
    for (let a = -2; a <= 2; a++)
      for (let b = -2; b <= 2; b++)
        for (let c = -2; c <= 2; c++) {
          const bin = bins.get(key + cell(a, b, c))
          if (!bin) continue
          for (const s of bin) {
            const dx = X - s[0],
              dy = Y - s[1],
              dz = Z - s[2]
            const d2 = dx * dx + dy * dy + dz * dz
            if (d2 >= 100) continue
            near = Math.min(near, d2)
            const plane = dx * nx + dy * ny + dz * nz
            const w = (1 - d2 * 0.01) ** 3 / (1 + 0.046 * d2 + 0.13 * plane * plane)
            xx += w * s[3]
            yy += w * s[4]
            zz += w * s[5]
            xy += w * s[6]
            yz += w * s[7]
            zx += w * s[8]
          }
        }
    if (near >= 100) continue
    let x = xx >= yy && xx >= zz ? 1 : 0,
      y = !x && yy >= zz ? 1 : 0,
      z = 1 - x - y
    for (let a = 0; a < 5; a++) {
      const u = xx * x + xy * y + zx * z,
        v = xy * x + yy * y + yz * z,
        w = zx * x + yz * y + zz * z
      const f = 1 / Math.hypot(u, v, w)
      x = u * f
      y = v * f
      z = w * f
    }
    const j = (4 * i) / 3
    bytes[j] = Math.round(127 * x + 128)
    bytes[j + 1] = Math.round(127 * y + 128)
    bytes[j + 2] = Math.round(127 * z + 128)
    bytes[j + 3] = Math.round(255 * Math.min(1, (10 - Math.sqrt(near)) / 4))
  }
  return bytes
}
