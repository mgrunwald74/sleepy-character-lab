// Optional full geometry rebuild. The viewer build only needs the published HTML.
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { gunzipSync } from 'node:zlib'
import { filename, tag, verify } from './source.mjs'
import { finishProfile } from '../v46/build.mjs'
import { base } from './mesh.mjs'

function previousMesh() {
  if (process.argv[2]) return readFileSync(process.argv[2])
  const html = execFileSync(
    'git',
    ['show', '23d6a2108f447d8c35afb5079a5a184b8590cdec:research/ivory-3d/Ivory-V3.3.html'],
    {
      cwd: fileURLToPath(new URL('..', import.meta.url)),
      maxBuffer: 128 * 1024 * 1024,
      encoding: 'utf8',
    },
  )
  const start = html.indexOf(tag)
  if (start < 0) throw new Error('Missing source GLB in the historical viewer')
  return gunzipSync(
    Buffer.from(html.slice(start + tag.length, html.indexOf('</script>', start)), 'base64'),
  )
}

const cwd = mkdtempSync(join(tmpdir(), 'ivory-refine-'))
try {
  writeFileSync(join(cwd, base), previousMesh())
  for (const stage of [
    'profile37/filter',
    'profile37/check',
    'profile37/intersections',
    'feet38/build',
    'feet38/check',
    'trim39/build',
    'trim39/verify',
  ]) {
    const script = fileURLToPath(new URL('./' + stage + '.mjs', import.meta.url))
    execFileSync(process.execPath, [script], { cwd, stdio: 'inherit' })
  }
  const intermediate = join(cwd, filename)
  verify(readFileSync(intermediate))
  const result = finishProfile(intermediate)
  if (process.argv[3]) writeFileSync(process.argv[3], result, { flag: 'wx' })
  console.log('Verified Ivory V4.6', result.length, 'bytes')
} finally {
  rmSync(cwd, { recursive: true, force: true })
}
