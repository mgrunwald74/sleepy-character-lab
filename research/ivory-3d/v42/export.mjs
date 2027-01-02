import { group } from '../refine/profile37/model.mjs'

export function exportProfile(mesh, groups) {
  const version = 'V4.6'
  const { json, bin } = mesh
  for (const id of groups) {
    const { p, norm } = group(mesh, id)
    for (const [key, array] of [
      ['POSITION', p],
      ['NORMAL', norm],
    ]) {
      const acc = json.accessors[json.meshes[0].primitives[id].attributes[key]]
      const min = [Infinity, Infinity, Infinity],
        max = min.map((n) => -n)
      for (let i = 0; i < array.length; i++) {
        const k = i % 3
        min[k] = Math.min(min[k], array[i])
        max[k] = Math.max(max[k], array[i])
      }
      acc.min = min
      acc.max = max
    }
  }
  json.nodes[0].name = 'Ivory - ' + version
  json.asset.generator = 'Ivory / ' + version + ' profile'
  const body = Buffer.from(JSON.stringify(json))
  const metadata = Buffer.concat([body, Buffer.alloc((4 - (body.length % 4)) % 4, 32)])
  const header = Buffer.alloc(20),
    chunk = Buffer.alloc(8)
  header.write('glTF')
  header.writeUInt32LE(2, 4)
  header.writeUInt32LE(28 + metadata.length + bin.length, 8)
  header.writeUInt32LE(metadata.length, 12)
  header.write('JSON', 16)
  chunk.writeUInt32LE(bin.length, 0)
  chunk.write('BIN\0', 4)
  return Buffer.concat([header, metadata, chunk, bin])
}
