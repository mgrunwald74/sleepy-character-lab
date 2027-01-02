import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import { makeStudio } from './studio.js'
import { bake } from './bake.mjs'

test('an open face patch fades to zero on its boundary and preserves constant irradiance', () => {
  const p = new Float32Array([
    -0.02, 1.05, 0.04, 0.02, 1.05, 0.04, 0.02, 1.09, 0.04, -0.02, 1.09, 0.04, 0, 1.07, 0.04,
  ])
  const norm = Float32Array.from(p, (_, i) => (i % 3 === 2 ? 1 : 0))
  const index = new Uint32Array([0, 1, 4, 1, 2, 4, 2, 3, 4, 3, 0, 4])
  const buffers = [p, norm, index, new Float32Array([0, 0, 0]), new Uint32Array()]
  const primitives = [
    { attributes: { POSITION: 3 }, indices: 4 },
    null,
    null,
    { attributes: { POSITION: 0, NORMAL: 1 }, indices: 2 },
  ]
  const mesh = {
    p,
    norm,
    index,
    get: (i) => buffers[i],
    json: { meshes: [{ primitives }], accessors: buffers.map((_, bufferView) => ({ bufferView })) },
  }
  const { face, shade } = bake(mesh)
  const result = new Float32Array(face.buffer, face.byteOffset, face.byteLength / 4)
  assert.equal(shade[0], 255)
  assert.equal(shade[1], 255)
  for (let j = 0; j < 5; j++) {
    const offset = 16 * j
    assert.equal(result[offset + 7], j === 4 ? 1 : 0)
    assert.equal(result[offset + 2], 1)
    for (const k of [0, 1]) {
      const direct = result[offset + 3 + k]
      assert(direct > 0 && direct <= 1)
      for (const c of [0, 1, 2]) assert(Math.abs(result[offset + 8 + k * 4 + c] - direct) < 1e-5)
    }
  }
  assert(result[3] > result[4])
})

test('V4 shares V3.9 geometry and source maps, and isolates all lighting and materials', () => {
  const original = new T.Group()
  for (const name of ['Ivory | face', 'Ivory - skin, hair', 'Ivory | fine strands']) {
    const item = new T.Mesh(
      new T.PlaneGeometry(),
      new T.MeshStandardMaterial({ map: new T.Texture() }),
    )
    item.material.name = name
    original.add(item)
  }
  const studio = makeStudio(original, new ArrayBuffer(16384), new Uint8Array(2048))
  const model = studio.scene.children.find((child) => child.isGroup)
  const shaders = []
  for (const [i, item] of original.children.entries()) {
    const copy = model.children[i]
    assert.equal(copy.geometry, item.geometry)
    assert.notEqual(copy.material, item.material)
    assert.equal(copy.material.map, item.material.map)
    assert.equal(item.material.onBeforeCompile, T.Material.prototype.onBeforeCompile)
    const shader = { ...T.ShaderLib.standard, uniforms: {} }
    copy.material.onBeforeCompile(shader)
    assert(!shader.vertexShader.includes('transformed ='))
    assert(shader.fragmentShader.includes('outgoingLight=roll'))
    shaders.push(shader)
  }
  studio.adjust(true, 0)
  assert.equal(shaders[0].uniforms.rake.value, 1)
  assert.equal(shaders[1].uniforms.diffusion.value, 0)
  studio.adjust(false, 1)
  assert.equal(shaders[0].uniforms.rake.value, 0)
  assert.equal(shaders[1].uniforms.diffusion.value, 1)
})
