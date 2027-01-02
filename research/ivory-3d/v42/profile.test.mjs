import test from 'node:test'
import assert from 'node:assert/strict'
import { depth, sculpt } from './profile.js'
import { gunzipSync } from 'node:zlib'
import { readPayload } from '../asset.mjs'
import { local } from '../refine/mesh.mjs'

test('nose and chin move in opposite directions, preserving eyes and lips', () => {
  assert(depth(-4, 59, 172) > 6)
  assert(depth(0, 174, 122) < -3)
  for (const point of [
    [0, 0, 156],
    [40, 4, 151],
    [0, 121, 142],
    [-23, 136, 125],
    [71, 45, 135],
  ])
    assert(depth(...point) === 0)
})

test('profile keeps frontal projection, unit normals and a welded jaw seam on the approved mesh', () => {
  const glb = gunzipSync(readPayload())
  const n = glb.readUInt32LE(12)
  const json = JSON.parse(glb.toString('utf8', 20, 20 + n))
  const border = new Map()
  let matches = 0
  for (const id of [0, 3]) {
    const primitive = json.meshes[0].primitives[id]
    function attribute(name) {
      const acc = json.accessors[primitive.attributes[name]],
        view = json.bufferViews[acc.bufferView]
      return new Float32Array(glb.buffer, glb.byteOffset + 28 + n + view.byteOffset, acc.count * 3)
    }
    const p = attribute('POSITION'),
      normal = attribute('NORMAL'),
      before = p.slice()
    const acc = json.accessors[primitive.indices]
    const indices = new Uint32Array(
      glb.buffer,
      glb.byteOffset + 28 + n + json.bufferViews[acc.bufferView].byteOffset,
      acc.count,
    )
    const used = new Uint8Array(p.length / 3)
    for (const i of indices) used[i] = 1
    const stats = sculpt(p, normal)
    assert(stats.forward > 6 && stats.forward < 7 && stats.back < -4 && stats.minScale > 0.8)
    for (let i = 0; i < p.length; i += 3) {
      if (p[i] !== before[i] || p[i + 1] !== before[i + 1])
        assert.fail('frontal projection changed')
      if (p[i + 2] === before[i + 2]) continue
      const [, y] = local({ p: before }, i / 3)
      assert(y > 0 && y < 95 ? p[i + 2] > before[i + 2] : y > 141 && p[i + 2] < before[i + 2])
      assert(Math.abs(Math.hypot(normal[i], normal[i + 1], normal[i + 2]) - 1) < 1e-5)
      if (y <= 141 || !used[i / 3]) continue
      const key = before.subarray(i, i + 3).join()
      if (id === 0) border.set(key, p[i + 2])
      else if (border.has(key)) {
        matches++
        assert.equal(p[i + 2], border.get(key))
      }
    }
  }
  assert(matches > 0)
})
