import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { gunzipSync } from 'node:zlib'
import assert from 'node:assert/strict'

export const filename = 'Ivory-Refined-V3.9.glb'
export const tag = '<script type="application/octet-stream" id="model">'
export const digest = '8bd5615a7d91c77af2446b0d8181c7397a6c8d8cea7a7935f5a5af65d6ca4d2f'

export function verify(model) {
  assert.equal(model.toString('ascii', 0, 4), 'glTF')
  assert.equal(model.readUInt32LE(4), 2)
  assert.equal(model.readUInt32LE(8), model.length)
  assert.equal(
    createHash('sha256').update(model).digest('hex'),
    digest,
    'Expected the approved Ivory V3.9 model',
  )
  return model
}

// Historical source only. The standalone V4.6 viewer needs no Git history.
export function readPayload(html) {
  html ??= execFileSync(
    'git',
    ['show', 'ae073b912edd95c9c901afb8ec1dd466007eb979:research/ivory-3d/Ivory-V3.9.html'],
    { cwd: new URL('..', import.meta.url), encoding: 'utf8', maxBuffer: 128 * 1024 * 1024 },
  )
  const start = html.indexOf(tag)
  assert(start >= 0 && start === html.lastIndexOf(tag), 'Expected one embedded model')
  const end = html.indexOf('</script>', start)
  assert(end > start)
  const payload = Buffer.from(html.slice(start + tag.length, end), 'base64')
  verify(gunzipSync(payload))
  return payload
}
