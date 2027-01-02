// Web-only level of detail. The download and offline page always use the verified source GLB.
import { gunzipSync, gzipSync } from 'node:zlib'
import { MeshoptEncoder as encoder, MeshoptSimplifier as simplifier } from 'meshoptimizer'
import sharp from 'sharp'
import { exportProfile } from './v42/export.mjs'
import { readGuides } from './v41/guides.js'

const codec = 'EXT_meshopt_compression'
const webp = 'EXT_texture_webp'

// Keep complete locks, all the fringe guides, and their original sample order. The
// hidden tubes are only used to construct the fine transparent strands at runtime.
function hairGuides(position, indices) {
  const { points, paths } = readGuides(position, indices)
  const p = [],
    idx = []
  for (let i = 0; i < paths.length; i++) {
    if (i % 4 !== 0 && i < paths.length - 89) continue
    const [a, b] = paths[i]
    for (let k = a; k < b; k++) {
      const v = p.length / 3
      for (let j = 0; j < 3; j++) p.push(points[3 * k], points[3 * k + 1], points[3 * k + 2])
      if (k + 1 < b) {
        for (let j = 0; j < 3; j++) {
          const x = v + j,
            y = v + ((j + 1) % 3)
          idx.push(x, y, x + 3, x + 3, y, y + 3)
        }
      }
    }
  }
  return [new Float32Array(p), new Uint32Array(idx)]
}

function reduce(id, indices, p, uv, normals) {
  if (id === 0) {
    // Lock the face boundary. Preserve UV seams and remap both per-vertex light fields later.
    const lock = new Uint8Array(p.length / 3)
    const detail = new Float32Array(lock.length * 5)
    for (let v = 0; v < lock.length; v++) {
      detail[v * 5] = uv[v * 2]
      detail[v * 5 + 1] = uv[v * 2 + 1]
      for (let k = 0; k < 3; k++) detail[v * 5 + 2 + k] = normals[v * 3 + k]
      if (p[v * 3 + 1] > 0.99 && p[v * 3 + 2] > 0.01 && Math.abs(p[v * 3]) < 0.052) lock[v] = 1
    }
    return simplifier.simplifyWithAttributes(
      indices,
      p,
      3,
      detail,
      5,
      [0.075, 0.075, 0.002, 0.002, 0.002],
      lock,
      396000,
      0.002,
    )[0]
  }
  if (id === 1) {
    // Each cuff tuft is an independent seven-vertex, nine-triangle cone.
    return indices.filter((_, i) => Math.floor(i / 27) % 6 === 0)
  }
  if (id >= 5) {
    if (id === 9) {
      // Keep the continuous lining. Only thin out isolated pile triangles.
      const uses = new Uint16Array(p.length / 3)
      for (const i of indices) uses[i]++
      indices = indices.filter(
        (_, i) => uses[indices[i - (i % 3)]] > 1 || Math.floor(i / 3) % 6 === 0,
      )
    }
    const target = 3 * Math.floor(indices.length * 0.065)
    return simplifier.simplify(indices, p, 3, target, 0.002, ['Sparse', 'LockBorder'])[0]
  }
  return indices
}

function compact(array, stride, remap, count, pad = 1) {
  if (!remap) return array
  const C = Buffer.isBuffer(array) ? Uint8Array : array.constructor
  const dst = new C(Math.ceil(count / pad) * pad * stride)
  for (let i = 0; i < remap.length; i++) {
    const v = remap[i]
    if (v >= count) continue
    for (let k = 0; k < stride; k++) dst[v * stride + k] = array[i * stride + k]
  }
  return dst
}

export async function webModel(blocks) {
  await Promise.all([encoder.ready, simplifier.ready])
  const glb = gunzipSync(blocks.model)
  const len = glb.readUInt32LE(12)
  const src = JSON.parse(glb.toString('utf8', 20, 20 + len))
  const json = structuredClone(src)
  const bin = glb.subarray(28 + len)
  const bytes = (v) => {
    const { byteOffset = 0, byteLength } = src.bufferViews[v]
    return bin.subarray(byteOffset, byteOffset + byteLength)
  }
  const data = (i, C = Float32Array) => {
    const a = src.accessors[i],
      b = bytes(a.bufferView)
    return new C(b.buffer, b.byteOffset + (a.byteOffset ?? 0), b.length / C.BYTES_PER_ELEMENT)
  }
  const chunks = []
  let length = 0,
    raw = 0
  function append(b) {
    const view = { buffer: 0, byteOffset: length, byteLength: b.length }
    const pad = (4 - (b.length % 4)) % 4
    chunks.push(b, Buffer.alloc(pad))
    length += b.length + pad
    return view
  }
  json.accessors = []
  json.bufferViews = []
  json.extensionsRequired = [codec, webp, 'KHR_mesh_quantization']
  json.extensionsUsed.push(...json.extensionsRequired)
  function add(
    array,
    type,
    componentType,
    mode = 'ATTRIBUTES',
    normalized = false,
    filter = 'NONE',
  ) {
    const stride = mode !== 'ATTRIBUTES' ? 4 : type === 'VEC3' && componentType === 5126 ? 12 : 4
    const count = array.byteLength / stride
    const source =
      filter === 'EXPONENTIAL'
        ? encoder.encodeFilterExp(array, count, stride, 19, 'SharedComponent')
        : new Uint8Array(array.buffer, array.byteOffset, array.byteLength)
    const payload = encoder.encodeGltfBuffer(source, count, stride, mode)
    const compression = { ...append(payload), byteStride: stride, count, mode, filter }
    const view = {
      buffer: 1,
      byteOffset: raw,
      byteLength: array.byteLength,
      extensions: { [codec]: compression },
    }
    if (mode === 'ATTRIBUTES') view.byteStride = stride
    raw += array.byteLength
    const a = {
      bufferView: json.bufferViews.push(view) - 1,
      count,
      type,
      componentType,
      normalized,
    }
    if (type === 'VEC3' && componentType === 5126) {
      a.min = [Infinity, Infinity, Infinity]
      a.max = [-Infinity, -Infinity, -Infinity]
      for (let i = 0; i < array.length; i++) {
        a.min[i % 3] = Math.min(a.min[i % 3], array[i])
        a.max[i % 3] = Math.max(a.max[i % 3], array[i])
      }
    }
    return json.accessors.push(a) - 1
  }
  const result = { transport: blocks.transport }
  for (const [id, prim] of json.meshes[0].primitives.entries()) {
    const attr = prim.attributes
    let p = data(attr.POSITION),
      idx = data(prim.indices, Uint32Array)
    const uv = attr.TEXCOORD_0 != null ? data(attr.TEXCOORD_0) : null
    if (id === 4) [p, idx] = hairGuides(p, idx)
    else idx = reduce(id, idx, p, uv, data(attr.NORMAL))
    // The original face and eyelash vertex order drives the transport texture and collision tests.
    const fixed = id === 2 || id === 3 || id === 4
    const [remap, count] = fixed ? [null, p.length / 3] : encoder.reorderMesh(idx, true, true)
    if (id === 0)
      for (const [name, stride] of [
        ['flow', 4],
        ['shade', 2],
      ]) {
        result[name] = gzipSync(compact(gunzipSync(blocks[name]), stride, remap, count, 1024))
      }
    prim.indices = add(idx, 'SCALAR', 5125, id === 4 ? 'INDICES' : 'TRIANGLES')
    const attrs = (prim.attributes = {})
    attrs.POSITION = add(
      compact(p, 3, remap, count),
      'VEC3',
      5126,
      'ATTRIBUTES',
      false,
      id === 0 || id === 2 || id === 3 ? 'NONE' : 'EXPONENTIAL',
    )
    if (id === 4) continue
    const normals = compact(data(attr.NORMAL), 3, remap, count)
    if (fixed) attrs.NORMAL = add(normals, 'VEC3', 5126)
    else {
      const n = new Int8Array(count * 4)
      for (let i = 0; i < count; i++)
        for (let k = 0; k < 3; k++) n[4 * i + k] = Math.round(normals[3 * i + k] * 127)
      attrs.NORMAL = add(n, 'VEC3', 5120, 'ATTRIBUTES', true)
    }
    if (uv)
      attrs.TEXCOORD_0 = add(
        Uint16Array.from(compact(uv, 2, remap, count), (v) => Math.round(v * 65535)),
        'VEC2',
        5123,
        'ATTRIBUTES',
        true,
      )
    if (attr.COLOR_0 != null)
      attrs.COLOR_0 = add(
        compact(data(attr.COLOR_0, Uint8Array), 4, remap, count),
        'VEC4',
        5121,
        'ATTRIBUTES',
        true,
      )
  }
  for (const [i, img] of json.images.entries()) {
    const w = [2048, 1024, 1024, 1536, 1024, 768][i]
    const tex = await sharp(bytes(img.bufferView))
      .resize(w)
      .webp({ quality: [88, 75, 78, 96, 92, 86][i] })
      .toBuffer()
    img.mimeType = 'image/webp'
    img.bufferView = json.bufferViews.push(append(tex)) - 1
  }
  for (const t of json.textures) {
    t.extensions = { [webp]: { source: t.source } }
    delete t.source
  }
  json.buffers = [
    { byteLength: length },
    { byteLength: raw, extensions: { [codec]: { fallback: true } } },
  ]
  result.model = gzipSync(exportProfile({ json, bin: Buffer.concat(chunks) }, []))
  return result
}
