import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import { mkdtempSync, writeFileSync, unlinkSync, rmdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { gunzipSync } from 'node:zlib'
import { readPayload } from '../asset.mjs'
import { group, open } from '../refine/profile37/model.mjs'
import { sculpt } from '../v42/profile.js'
import { faceGuard } from '../v41/clearance.js'
import { comb } from './groom.js'
import { densityField } from './coverage.js'

function surfaces() {
  const folder = mkdtempSync(join(tmpdir(), 'ivory-hair-'))
  const file = join(folder, 'mesh.glb')
  writeFileSync(file, gunzipSync(readPayload()))
  try {
    const mesh = open(file)
    return [2, 3].map((id) => {
      const { p, norm, index } = group(mesh, id)
      if (id === 3) sculpt(p, norm)
      const geometry = new T.BufferGeometry()
      geometry.setAttribute('position', new T.BufferAttribute(p, 3))
      geometry.setIndex(new T.BufferAttribute(index, 1))
      return geometry
    })
  } finally {
    unlinkSync(file)
    rmdirSync(folder)
  }
}
test('V4.4 guide curves have continuous tangents and clear the V4.3 face and lashes', () => {
  const obstacles = surfaces()
  const g = comb(obstacles),
    stats = g.userData
  assert(stats.side > 6000 && stats.fringe > 400 && stats.loose >= 200)
  assert.equal(g.index.count, 6 * stats.segments)
  const { position, strandDir, fiber } = g.attributes
  const p = new T.Vector3(),
    q = new T.Vector3(),
    offset = new T.Vector3()
  const intersects = faceGuard(obstacles)
  const ids = g.index.array
  for (let k = 0; k < ids.length; k += 6) {
    const a = ids[k],
      b = ids[k + 2]
    assert(Math.abs(fiber.getX(a)) < 0.000112)
    assert(p.fromBufferAttribute(strandDir, a).dot(q.fromBufferAttribute(strandDir, b)) > 0.5)
    assert(p.fromBufferAttribute(position, a).distanceTo(q.fromBufferAttribute(position, b)) < 0.01)
    assert(!intersects(p, q))
    // Probe directions other than the axis-aligned offsets used by the builder.
    if (Math.min(p.y, q.y) > 1.11 || Math.min(p.z, q.z) > 0.058) continue
    for (let i = 1; i <= 12; i++) {
      offset.set(Math.sin(i), Math.cos(i), Math.sin(i * 7)).setLength(0.000056)
      assert(
        !intersects(
          p.fromBufferAttribute(position, a).add(offset),
          q.fromBufferAttribute(position, b).add(offset),
        ),
      )
    }
  }
  const tex = densityField(g)
  assert(tex.image.data.some((x) => x > 0))
  assert(tex.image.data.subarray(0, tex.image.width * tex.image.height).every((x) => x === 0))
})
