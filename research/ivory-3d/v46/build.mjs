import { mkdtempSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { gunzipSync } from 'node:zlib'
import { readPayload, verify } from '../asset.mjs'
import { buildFlow } from '../v41/flow.mjs'
import { group, open } from '../refine/profile37/model.mjs'
import { applyProfile } from '../v42/build.mjs'
import { exportProfile } from '../v42/export.mjs'
import { portrait, updateMaps } from '../v43/portrait.mjs'
import { reshape } from '../v45/depth.js'
import { refine } from './features.js'

export function originalFlow() {
  const scratch = mkdtempSync(join(tmpdir(), 'ivory-flow-'))
  try {
    const source = join(scratch, 'input.glb')
    writeFileSync(source, gunzipSync(readPayload()))
    return buildFlow(open(source))
  } finally {
    rmSync(scratch, { recursive: true, force: true })
  }
}

export function finishProfile(input) {
  const mesh = open(input)
  applyProfile(mesh)
  const maps = portrait(mesh)
  const groups = [0, 2, 3, 4]
  for (const id of groups) {
    const { p, norm } = group(mesh, id)
    reshape(p, norm)
    refine(p, norm)
  }
  return verify(exportProfile(updateMaps(mesh, maps), groups))
}
