import assert from 'node:assert/strict'
import { mkdtempSync, writeFileSync, unlinkSync, rmdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { gunzipSync } from 'node:zlib'
import { readPayload } from '../asset.mjs'
import { open, group, local } from '../refine/profile37/model.mjs'
import { sculpt } from '../v42/profile.js'

// Replay the same static sculpt as the build and check all affected groups,
// including coincident face/neck vertices on opposite sides of the UV seam.
export function verifyProfile({ baseline, adjust, limitY, checkFace }) {
  const dir = mkdtempSync(join(tmpdir(), 'ivory-profile-'))
  const src = join(dir, 'model.glb')
  writeFileSync(src, gunzipSync(readPayload()))
  let mesh
  try {
    mesh = open(src)
  } finally {
    unlinkSync(src)
    rmdirSync(dir)
  }
  const weld = new Map()
  let shared = 0
  for (const id of [0, 2, 3, 4]) {
    const { p, norm, index } = group(mesh, id)
    if (id === 0 || id === 3) sculpt(p, norm)
    if (baseline) baseline(p, norm)
    const old = p.slice()
    const { count, peak, minScale } = adjust(p, norm)
    assert(count && peak < 0.003 && minScale > 0.8)
    const used = new Uint8Array(p.length / 3)
    for (const i of index) used[i] = 1
    for (let i = 0; i < p.length; i += 3) {
      if (p[i] !== old[i] || p[i + 1] !== old[i + 1]) assert.fail('frontal coordinates changed')
      if (!used[i / 3] || p[i + 1] < 1.0 || p[i + 2] < 0.017) continue
      const key = old.subarray(i, i + 3).join()
      if (id === 0) weld.set(key, p[i + 2])
      if (id === 3 && weld.has(key)) {
        assert.equal(p[i + 2], weld.get(key))
        if (p[i + 2] !== old[i + 2]) shared++
      }
      if (p[i + 2] === old[i + 2]) continue
      assert(local({ p }, i / 3)[1] < limitY)
      assert(Math.abs(Math.hypot(norm[i], norm[i + 1], norm[i + 2]) - 1) < 1e-5)
    }
    if (id !== 3) continue
    checkFace(p, old, index)
  }
  assert(shared > 0)
}

// Intersect the actual face triangles with a horizontal scanline. Use the
// outermost point in the viewer's orthographic projection, in model mm.
export function contour(p, indices, yaw, row) {
  const angle = (yaw * Math.PI) / 180
  const level = 1.077 + (7 - row) / 3150
  let edge = -Infinity
  for (let i = 0; i < indices.length; i += 3) {
    for (let k = 0; k < 3; k++) {
      const a = indices[i + k] * 3
      const b = indices[i + ((k + 1) % 3)] * 3
      if (p[a + 1] > level || p[b + 1] <= level) continue
      const t = (level - p[a + 1]) / (p[b + 1] - p[a + 1])
      const x = p[a] + t * (p[b] - p[a])
      const z = p[a + 2] + t * (p[b + 2] - p[a + 2])
      const side = x * Math.cos(angle) - z * Math.sin(angle)
      edge = Math.max(edge, -Math.sign(yaw) * side * 1000)
    }
  }
  assert(Number.isFinite(edge))
  return edge
}
