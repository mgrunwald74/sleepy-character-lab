import { test } from 'node:test'
import assert from 'node:assert/strict'
import { gzipSync } from 'node:zlib'
import { download, fetchScene } from './network.js'

test('show progress within each response, preserve order, cap concurrent requests', async (t) => {
  let active = 0,
    max = 0
  t.mock.method(globalThis, 'fetch', async (url) => {
    max = Math.max(++active, max)
    return new Response(
      new ReadableStream({
        start(controller) {
          controller.enqueue(Uint8Array.of(+url))
          setTimeout(
            () => {
              controller.enqueue(Uint8Array.of(+url + 1))
              controller.close()
              active--
            },
            url === '0' ? 30 : 1,
          )
        },
      }),
    )
  })
  const progress = []
  const parts = Array.from({ length: 7 }, (_, i) => [String(i), 2])
  const result = await download(parts, (n, total) => progress.push([n, total]))
  assert.deepEqual(
    result.map((bytes) => bytes[0]),
    [0, 1, 2, 3, 4, 5, 6],
  )
  assert.equal(max, 3)
  assert.deepEqual(progress[1], [1, 14])
  assert.deepEqual(progress.at(-1), [14, 14])
})

test('stalled and incomplete parts are retried without double-counting', async (t) => {
  let tries = 0
  t.mock.method(globalThis, 'fetch', async (url, { signal }) => {
    tries++
    if (tries === 1)
      return new Response(
        new ReadableStream({
          start(c) {
            c.enqueue(Uint8Array.of(1))
            signal.addEventListener('abort', () => c.error(new Error('stalled')))
          },
        }),
      )
    return new Response(tries === 2 ? 'a' : 'ab')
  })
  const progress = []
  const [part] = await download(
    [['x', 2]],
    (n, total, retries) => progress.push([n, total, retries]),
    30,
  )
  assert.equal(tries, 3)
  assert.equal(new TextDecoder().decode(part), 'ab')
  assert(progress.every(([n, size]) => n <= size))
  assert.deepEqual(progress.at(-1), [2, 2, 0])
})

test('permanent failures stop the queue and signal the viewer', async (t) => {
  const mock = t.mock.method(globalThis, 'fetch', async () => new Response('', { status: 503 }))
  await assert.rejects(
    download([['broken', 4]], () => {}),
    /503/,
  )
  assert.equal(mock.mock.callCount(), 3)
})
test('web loading only requests the selected scene and preserves embedded stream order', async (t) => {
  const names = ['model', 'transport', 'shade', 'flow']
  const files = new Map(),
    manifest = {}
  for (const name of names) {
    const data = gzipSync(name)
    manifest[name] = [data.subarray(0, 8), data.subarray(8)].map((b, i) => {
      files.set(name + i, b)
      return [name + i, b.length]
    })
  }
  t.mock.method(globalThis, 'fetch', async (path) => new Response(files.get(path)))
  const arrays = await fetchScene(manifest, () => {})
  assert.deepEqual(
    arrays.map((b) => new TextDecoder().decode(b)),
    names,
  )
})
