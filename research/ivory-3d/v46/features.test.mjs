import test from 'node:test'
import assert from 'node:assert/strict'
import { contour, verifyProfile } from '../v45/contour.mjs'
import { reshape } from '../v45/depth.js'
import { featureDepth, refine } from './features.js'
import { installOptics } from './optics.js'

test('V4.6 reduces the slope of both eyes without moving the chin or the forehead', () => {
  for (const eye of [-57.7, 62.2]) {
    const side = Math.sign(eye)
    const change = featureDepth(eye + 12 * side, 0, 129) - featureDepth(eye - 12 * side, 0, 142)
    assert(change > 3 && change < 4)
  }
  for (const y of [-40, 166, 180]) {
    for (const x of [-100, -32, 0, 25, 90]) assert.equal(featureDepth(x, y, 133), 0)
  }
  assert(featureDepth(-48, 115, 125) > 2)
  assert(featureDepth(0, 125, 140) < 0)
})

test('V4.6 keeps the front projection and welds, softens the far orbit and supports the smile', () => {
  verifyProfile({
    baseline: reshape,
    adjust: refine,
    limitY: 166,
    checkFace(p, old, index) {
      const dip = (q, yaw) =>
        (contour(q, index, yaw, 0) + contour(q, index, yaw, 18)) / 2 -
        contour(q, index, yaw, 9)
      for (const yaw of [-60, -62, -65]) {
        assert(Math.abs(dip(p, yaw)) < Math.abs(dip(old, yaw)))
      }
      assert(Math.abs(dip(p, -60)) < 0.15)
      for (const yaw of [45, 60, 70]) assert(Math.abs(dip(p, yaw)) < 0.9)
      // At 60° the cheek should extend past the lip corner. Keep the
      // additional projection under 1 mm at 45° to avoid a swollen cheek.
      const growth = (yaw, row) => contour(p, index, yaw, row) - contour(old, index, yaw, row)
      assert(growth(-60, 103) > 1)
      for (const row of [94, 103, 112, 121]) assert(growth(-45, row) < 1)
    },
  })
})

test('eye shader retains the existing cornea pass and the frontal texture', () => {
  const material = {
    name: 'Ivory | face',
    onBeforeCompile(s) {
      s.fragmentShader = 'vec3 under=baseRGB*light;'
    },
  }
  installOptics({ traverse: (visit) => visit({ material }) })
  const shader = {}
  material.onBeforeCompile(shader)
  assert.match(shader.fragmentShader, /mix\(baseRGB,irisLayer,incidence\)/)
  assert.match(shader.fragmentShader, /under=diffuseEye\*light;/)
})
