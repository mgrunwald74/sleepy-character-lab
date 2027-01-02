import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { page, readBlock, filename, checksums } from './asset.mjs'

const html = readFileSync(page, 'utf8')

test('viewer.html opens the packaged demo and offers the same link if redirects are disabled', () => {
  const entry = new URL('./viewer.html', import.meta.url)
  const launcher = readFileSync(entry, 'utf8')
  const redirect = launcher.match(/http-equiv="refresh" content="0; url=([^"]+)"/i)
  const fallback = launcher.match(/<a href="([^"]+)"/)
  assert(redirect && fallback)
  for (const target of [redirect[1], fallback[1]]) {
    assert.equal(new URL(target, entry).href, page.href)
  }
  assert.doesNotMatch(launcher, /__DATA__|__MAIN__|id="loading"/)
  assert.doesNotMatch(html, /__DATA__|__MAIN__|http-equiv="refresh"/i)
})

test('the offline page carries exactly one verified, self-contained V4.6 GLB', () => {
  const glb = gunzipSync(readBlock('model', html))
  const length = glb.readUInt32LE(12)
  const model = JSON.parse(glb.toString('utf8', 20, 20 + length))
  assert.equal(model.nodes[0].name, 'Ivory - V4.6')
  assert.equal(model.buffers.length, 1)
  assert.equal(model.buffers[0].byteLength, glb.length - 28 - length)
  assert.equal(model.buffers[0].uri, undefined)
  assert(model.images.every((image) => Number.isInteger(image.bufferView) && !image.uri))
  assert.deepEqual(
    [...html.matchAll(/type="application\/octet-stream" id="(\w+)"/g)].map((m) => m[1]),
    Object.keys(checksums),
  )
  for (const key of ['flow', 'transport', 'shade']) readBlock(key, html)
  assert(model.meshes.every((mesh) => !mesh.weights && mesh.primitives.every((p) => !p.targets)))
  assert(!html.includes('originalDelta'))
  assert(html.includes(filename))
})

test('viewer has no comparison controls or external scripts', () => {
  const ui = html.slice(0, html.indexOf('<script'))
  assert.match(ui, /id="clay"/)
  assert.doesNotMatch(ui, /data-mode|切换版本|并排对比|id="cap[AB]"/)
  assert.doesNotMatch(html, /<script[^>]+src=/i)
  for (const yaw of [-90, -70, -60, -45, 0, 45, 60, 70, 90])
    assert(ui.includes('data-dir="' + yaw + '"'))
  for (const shot of [
    'all',
    'portrait',
    'face',
    'detail',
    'eyes',
    'nose',
    'mouth',
    'cuff',
    'feet',
    'near',
    'far',
    'back',
  ])
    assert(ui.includes('data-shot="' + shot + '"'))
})
