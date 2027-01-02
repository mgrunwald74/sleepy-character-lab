import test from 'node:test'
import assert from 'node:assert/strict'
import { eyes, optics } from './portrait.mjs'

test('V4.3 iris centres stay fixed, with no baked window or reflection in the pupil', () => {
  for (const { x, y } of eyes) {
    const center = optics(x, y)
    assert.equal(center.weight, 1)
    assert.deepEqual(center.iris, [25, 20, 23])
    for (let dy of [-3, -2]) {
      for (let dx of [-1, 0, 2, 4]) {
        const region = optics(x + dx, y + dy)
        assert.equal(region.replace, 1)
        assert.equal(region.weight, 1)
        assert(Math.max(...region.iris) < 90)
      }
    }
    assert(optics(x, y - 6).iris[0] < optics(x, y + 6).iris[0])
  }
})
test('V4.3 wet surface stops at both lids and avoids the face outside each eye', () => {
  for (const eye of eyes) {
    const { x, y, top, bottom } = eye
    for (let i = 0; i < top.length; i++) {
      const u = x + Math.sign(x) * (5 * i - 25)
      assert.equal(optics(u, top[i] - 1), undefined)
      assert.equal(optics(u, bottom[i] + 1), undefined)
    }
    for (let a = -25; a <= 25; a += 0.5)
      for (let b = -14; b <= 14; b += 0.5) {
        const sample = optics(x + a, y + b)
        if (!sample) continue
        assert(sample.wet > 0 && sample.wet <= 1)
        assert(sample.weight >= 0 && sample.weight <= sample.wet)
        assert(sample.iris.every(Number.isFinite))
      }
  }
  assert.equal(optics(0, 0), undefined)
  assert.equal(optics(-62, -32), undefined)
})
