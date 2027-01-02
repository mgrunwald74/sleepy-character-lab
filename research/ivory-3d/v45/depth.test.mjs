import test from 'node:test'
import assert from 'node:assert/strict'
import { offset, reshape } from './depth.js'
import { contour, verifyProfile } from './contour.mjs'

test('support the orbital rim without pushing the upper lid, lips or chin forward as a block', () => {
  assert(offset(-55, 24, 135) > 6)
  assert(offset(-55, -11, 145) < 2)
  assert(offset(86, 30, 120) > 4)
  assert(offset(0, 60, 178) === 0)
  for (const y of [98, 120, 165]) {
    for (const x of [-100, -32, 0, 25, 90]) assert.equal(offset(x, y, 133), 0)
  }
})

test('V4.5 keeps frontal coordinates, connected seams and the opposite profile', () => {
  verifyProfile({
    adjust: reshape,
    limitY: 97,
    checkFace(p, old, index) {
      // Depth below the far lid relative to the line connecting the lid and
      // the cheek. A filled-in notch should still leave a curved silhouette.
      const dip = (q, yaw) =>
        (contour(q, index, yaw, 0) + contour(q, index, yaw, 18)) / 2 -
        contour(q, index, yaw, 9)
      for (const yaw of [-60, -65]) {
        assert(dip(old, yaw) > 0.8)
        assert(Math.abs(dip(p, yaw)) < 0.4)
      }
      const leftLid = (q) => contour(q, index, 70, 3) - contour(q, index, 70, 6)
      assert(leftLid(p) < leftLid(old))
      assert(contour(p, index, -45, -12) - contour(old, index, -45, -12) > 0.85)
    },
  })
})
