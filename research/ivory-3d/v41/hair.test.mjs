import assert from 'node:assert/strict'
import test from 'node:test'
import * as T from 'three'
import { gunzipSync } from 'node:zlib'
import { readPayload } from '../asset.mjs'
import { faceGuard } from './clearance.js'
import { installHair } from './hair.js'
import { prepareCrop } from './crop.js'

test('contact check catches a crossing, excluding near misses and short segments', () => {
  const surface = new T.PlaneGeometry(0.01, 0.01)
  const intersects = faceGuard([surface])
  const p = (x, z) => new T.Vector3(x, 0, z)
  assert(intersects(p(-0.001, 0.001), p(0.003, -0.002)))
  assert(!intersects(p(0.01, 0.001), p(0.01, -0.001)))
  assert(!intersects(p(0, 0.002), p(0, 0.001)))
})

// Read geometry only, using V4's verified embedded source. No network or GPU.
function model() {
  const src = gunzipSync(readPayload())
  const n = src.readUInt32LE(12)
  const json = JSON.parse(src.toString('utf8', 20, 20 + n))
  const view = (k, C, width) => {
    const a = json.accessors[k],
      v = json.bufferViews[a.bufferView]
    return new T.BufferAttribute(
      new C(
        src.buffer,
        src.byteOffset + 28 + n + v.byteOffset + (a.byteOffset || 0),
        a.count * width,
      ),
      width,
    )
  }
  const scene = new T.Scene()
  for (const id of [0, 2, 3, 4]) {
    const g = json.meshes[0].primitives[id]
    const geo = new T.BufferGeometry()
    geo.setAttribute('position', view(g.attributes.POSITION, Float32Array, 3))
    geo.setIndex(view(g.indices, Uint32Array, 1))
    const mat = new T.MeshStandardMaterial()
    mat.name = json.materials[g.material].name
    scene.add(new T.Mesh(geo, mat))
  }
  return scene
}
test('V4.1 fibers clear the face and lashes, and V4 restores the original meshes', () => {
  const scene = model(),
    [body, lashes, face, original] = scene.children
  const baseline = body.material,
    full = body.geometry,
    skin = face.material
  const select = installHair(
    scene,
    new Uint8Array(4096 * Math.ceil(full.attributes.position.count / 1024)),
  )
  const extra = scene.children.at(-1)
  const { position } = extra.geometry.attributes,
    indices = extra.geometry.index.array
  assert.equal(extra.geometry.userData.guides, 3921)
  assert(extra.geometry.userData.fibers > 20000)
  assert(position.array.every(Number.isFinite))
  const guard = faceGuard([face.geometry, lashes.geometry])
  const p = new T.Vector3(),
    q = new T.Vector3()
  for (let k = 0; k < indices.length; k += 6) {
    p.fromBufferAttribute(position, indices[k])
    q.fromBufferAttribute(position, indices[k + 2])
    assert(!guard(p, q))
  }
  select(true, true, true, 850)
  assert.notEqual(body.material, baseline)
  assert.equal(face.material, skin)
  assert(extra.visible && !original.visible)
  const crop = prepareCrop(scene)
  const camera = new T.OrthographicCamera(-0.1, 0.1, 0.1, -0.1, 0.01, 10)
  camera.position.set(0, 1.07, 2)
  crop(camera)
  assert.equal(body.geometry.attributes.position, full.attributes.position)
  assert(body.geometry.index.count < full.index.count)
  camera.position.y = 0.84
  crop(camera)
  assert.equal(body.geometry, full)
  select(true, false, false, 850)
  assert(!extra.visible && original.visible)
  assert.notEqual(body.material, baseline)
  select(false, true, false, 850)
  assert(!extra.visible && original.visible)
  assert.equal(body.material, baseline)
  assert.equal(face.material, skin)
})
