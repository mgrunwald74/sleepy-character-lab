// Keep at most three active requests. The timeout measures inactivity, so a slow
// connection that is still receiving data can finish without losing its progress.
async function readPart([url, size], signal, progress, retry, timeout) {
  const controller = new AbortController()
  const stop = () => controller.abort()
  signal.addEventListener('abort', stop, { once: true })
  let timer
  const reset = () => {
    clearTimeout(timer)
    timer = setTimeout(stop, timeout)
  }
  reset()
  try {
    const response = await fetch(url, {
      signal: controller.signal,
      cache: retry ? 'reload' : 'default',
    })
    if (!response.ok) throw Error('HTTP ' + response.status)
    const bytes = new Uint8Array(size)
    let offset = 0
    const reader = response.body.getReader()
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      reset()
      bytes.set(value, offset)
      offset += value.length
      progress(offset)
    }
    if (offset !== size) throw Error('资源不完整')
    return bytes
  } finally {
    clearTimeout(timer)
    signal.removeEventListener('abort', stop)
    stop()
  }
}

export async function download(parts, report, timeout = 15000) {
  const batch = new AbortController()
  const result = new Array(parts.length)
  const total = parts.reduce((sum, [, n]) => sum + n, 0)
  let next = 0,
    received = 0,
    retries = 0
  const update = () => report(received, total, retries)
  update()
  async function worker() {
    while (next < parts.length && !batch.signal.aborted) {
      const i = next++
      let previous = 0
      for (let attempt = 0; attempt < 3; attempt++) {
        try {
          result[i] = await readPart(
            parts[i],
            batch.signal,
            (n) => {
              received += n - previous
              previous = n
              update()
            },
            attempt,
            timeout,
          )
          if (attempt) {
            retries--
            update()
          }
          break
        } catch (err) {
          if (batch.signal.aborted || attempt === 2) throw err
          received -= previous
          previous = 0
          if (!attempt) retries++
          update()
        }
      }
    }
  }
  try {
    await Promise.all(Array.from({ length: Math.min(3, parts.length) }, worker))
    return result
  } finally {
    batch.abort()
  }
}

export async function inflate(parts) {
  const stream = new Blob(parts).stream().pipeThrough(new DecompressionStream('gzip'))
  return new Uint8Array(await new Response(stream).arrayBuffer())
}

export async function fetchScene(manifest, report) {
  const names = ['model', 'transport', 'shade', 'flow']
  const parts = await download(
    names.flatMap((k) => manifest[k]),
    report,
  )
  let from = 0
  return Promise.all(
    names.map((k) => {
      const start = from
      from += manifest[k].length
      return inflate(parts.slice(start, from))
    }),
  )
}
