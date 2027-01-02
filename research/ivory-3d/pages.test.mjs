import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { writeParts } from './pages.mjs'

test('Pages assets reassemble in order and only changed chunks get a new URL', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'ivory-pages-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const root = pathToFileURL(dir + '/')
  const limit = 8 * 1024 * 1024
  const model = Buffer.alloc(limit * 2 + 1, 1)
  model[limit] = 2
  const input = { model, flow: Buffer.from('hair') }
  const parts = writeParts(input, root)
  assert.equal(parts.model.length, 3)
  for (const [name, data] of Object.entries(input)) {
    const chunks = parts[name].map(([path, size]) => {
      const bytes = readFileSync(new URL(path, root))
      assert.equal(bytes.length, size)
      assert(size > 0 && size <= limit)
      return bytes
    })
    assert.deepEqual(Buffer.concat(chunks), data)
  }
  model[limit] = 3
  const changed = writeParts(input, root)
  assert.deepEqual(changed.model[0], parts.model[0])
  assert.notEqual(changed.model[1][0], parts.model[1][0])
  assert.deepEqual(changed.model[2], parts.model[2])
  assert.deepEqual(changed.flow, parts.flow)
})
