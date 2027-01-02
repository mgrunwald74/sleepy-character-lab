import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import assert from 'node:assert/strict'

// The separate full-body study and the mesh tests still consume the original input.
export { readPayload } from './refine/source.mjs'

export const filename = 'Ivory-Refined-V4.6.glb'
export const page = new URL('./Ivory-V4.6.html', import.meta.url)
export const checksums = {
  model: 'f5b07e9474a35cffac58a76701f75f1544efe6be628215f66123e3a40a527dd5',
  transport: '18f47d378580a653469fcf74e5f03e87ddff5832217d800da0d4dc4db914a2f4',
  shade: 'c0be4b9a6e6e5a0aafc089b46d40458b91a1503ad5edb7dceb79aee48ab8598e',
  flow: 'c94f90cf3b9b13b249bf94c0dea8d236c071f14352f4addec792cc799f774659',
}
export function verify(bytes, name = 'model') {
  assert.equal(
    createHash('sha256').update(bytes).digest('hex'),
    checksums[name],
    'Expected the approved Ivory V4.6 ' + name,
  )
  return bytes
}
export function tag(name) {
  return '<script type="application/octet-stream" id="' + name + '">'
}
export function readBlock(name, html = readFileSync(page, 'utf8')) {
  const marker = tag(name)
  const start = html.indexOf(marker)
  assert(start >= 0 && start === html.lastIndexOf(marker), 'Expected one embedded ' + name)
  const end = html.indexOf('</script>', start)
  assert(end > start)
  const data = Buffer.from(html.slice(start + marker.length, end), 'base64')
  verify(gunzipSync(data), name)
  return data
}
