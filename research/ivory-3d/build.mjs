import { build } from 'esbuild'
import { existsSync, readFileSync, writeFileSync, renameSync } from 'node:fs'
import { gzipSync } from 'node:zlib'
import { fileURLToPath } from 'node:url'
import { checksums, page, readBlock, tag, verify } from './asset.mjs'
import { bake } from './v4/bake.mjs'
import { open } from './refine/mesh.mjs'
import { originalFlow } from './v46/build.mjs'
import { writeParts, writeSite } from './pages.mjs'

const online = process.argv[2] === '--pages'
const input = online ? undefined : process.argv[2]
const previous = existsSync(page) ? readFileSync(page, 'utf8') : undefined
const blocks = {}
if (input) {
  blocks.model = gzipSync(verify(readFileSync(input)), { level: 3 })
  const { face, shade } = bake(open(input))
  blocks.transport = gzipSync(verify(face, 'transport'))
  blocks.shade = gzipSync(verify(shade, 'shade'))
  // The hair direction field was sampled before sculpting.
  blocks.flow = previous ? readBlock('flow', previous) : gzipSync(verify(originalFlow(), 'flow'))
} else {
  for (const key of Object.keys(checksums)) blocks[key] = readBlock(key, previous)
}
const dir = fileURLToPath(new URL('.', import.meta.url))
let parts = null
if (online) {
  const { webModel } = await import('./preview.mjs')
  const web = await webModel(blocks)
  parts = {
    web: writeParts(web, undefined, 768 * 1024),
    full: writeParts(blocks),
    digest: checksums.model,
  }
  console.log(
    'Web model and lighting:',
    Object.values(web).reduce((total, b) => total + b.length, 0),
    'bytes',
  )
}
const {
  outputFiles: [bundle],
} = await build({
  absWorkingDir: dir,
  entryPoints: ['viewer.js'],
  define: { IVORY_PARTS: JSON.stringify(parts) },
  bundle: true,
  format: 'iife',
  minify: true,
  write: false,
  charset: 'utf8',
  banner: {
    js:
      '/*\n' +
      readFileSync(dir + 'node_modules/three/LICENSE', 'utf8') +
      (online ? readFileSync(dir + 'node_modules/meshoptimizer/LICENSE.md', 'utf8') : '') +
      '*/',
  },
})
const html = readFileSync(dir + 'viewer.html.in', 'utf8')
  .replace('__MAIN__', () =>
    online ? '__MAIN__' : bundle.text.replace(/<\/script/gi, '<\\/script'),
  )
  .replace('__DATA__', () =>
    online
      ? ''
      : Object.entries(blocks)
          .map(([name, bytes]) => tag(name) + bytes.toString('base64') + '</script>')
          .join(''),
  )
if (online) {
  writeSite(html, bundle.text)
} else {
  for (const key of Object.keys(checksums)) readBlock(key, html)
  const temp = fileURLToPath(page) + '.tmp'
  writeFileSync(temp, html)
  renameSync(temp, page)
}
console.log('Ivory V4.6', Buffer.byteLength(html), 'bytes')
