// Evaluate two fixed studio softboxes once in model space. Camera motion
// never changes the occluders, and the viewer still computes gloss per pixel.
import { group } from '../refine/profile37/model.mjs'
import { strict as assert } from 'node:assert'
const { hypot, sqrt, max, min, exp, cos, sin } = Math
const unit = (a) => {
  const len = hypot(...a) || 1
  return a.map((k) => k / len)
}
const cross = ([a, b, c], [x, y, z]) => [b * z - c * y, c * x - a * z, a * y - b * x]
const rigs = [
  { dir: unit([-0.57, 0.64, 0.93]), spread: 0.76 },
  { dir: unit([-0.99, 0.35, 0.38]), spread: 0.48 },
]
function basis(n) {
  const x = unit(cross([0, 1, 0], n))
  return [x, cross(n, x)]
}
function head(mesh) {
  const xyz = [],
    triangles = [],
    body = []
  // Use the actual face, hair mass and neck for shadowing. Thin lashes and
  // individual flyaways already receive their own silhouette from WebGL.
  for (let id of [3, 0]) {
    const { p, index } = group(mesh, id)
    const ids = new Int32Array(p.length / 3).fill(-1)
    for (let i = 0; i < ids.length; i++) {
      if (id === 0) {
        if (p[3 * i + 1] < 0.95) continue
        body.push(i)
      }
      ids[i] = xyz.length / 3
      xyz.push(p[i * 3] * 1000 + 6, p[i * 3 + 1] * 1000 - 1070, p[i * 3 + 2] * 1000 - 27)
    }
    for (let i = 0; i < index.length; i += 3) {
      const a = ids[index[i]],
        b = ids[index[i + 1]],
        c = ids[index[i + 2]]
      if ((a | b | c) >= 0) triangles.push(a * 3, b * 3, c * 3)
    }
  }
  return { p: Float32Array.from(xyz), idx: Uint32Array.from(triangles), body }
}
function illuminate({ p, idx }, norm, { dir, spread }) {
  const count = norm.length / 3
  const signal = new Float32Array(count),
    visibility = new Float32Array(p.length / 3)
  const W = 856,
    scale = 3.26,
    Z = new Float32Array(W * W),
    q = new Float32Array(p.length)
  const [right, up] = basis(dir),
    rays = 48
  for (let r = 0; r < rays; r++) {
    const phi = r * 2.39996323,
      rad = spread * sqrt((r + 0.5) / rays)
    const L = unit(dir.map((v, i) => v + rad * (cos(phi) * right[i] + sin(phi) * up[i])))
    const [u, v] = basis(L)
    Z.fill(-1e5)
    for (let i = 0; i < p.length; i += 3) {
      const x = p[i],
        y = p[i + 1],
        z = p[i + 2]
      q[i] = (x * u[0] + y * u[1] + z * u[2]) * scale + W / 2
      q[i + 1] = (x * v[0] + y * v[1] + z * v[2]) * scale + W / 2
      q[i + 2] = x * L[0] + y * L[1] + z * L[2]
    }
    for (let i = 0; i < idx.length; i += 3) {
      const a = idx[i],
        b = idx[i + 1],
        c = idx[i + 2]
      const x = q[a],
        y = q[a + 1],
        dx = q[b] - x,
        dy = q[b + 1] - y,
        ex = q[c] - x,
        ey = q[c + 1] - y
      const det = dx * ey - ex * dy
      if (det < 1e-7) continue
      const x1 = max(0, Math.ceil(min(x, q[b], q[c]))),
        x2 = min(W - 1, max(x, q[b], q[c]))
      const y1 = max(0, Math.ceil(min(y, q[b + 1], q[c + 1]))),
        y2 = min(W - 1, max(y, q[b + 1], q[c + 1]))
      for (let Y = y1; Y <= y2; Y++)
        for (let X = x1; X <= x2; X++) {
          const s = ((X - x) * ey - (Y - y) * ex) / det,
            t = ((Y - y) * dx - (X - x) * dy) / det
          if (s < 0 || t < 0 || s + t > 1) continue
          const k = Y * W + X
          Z[k] = max(Z[k], q[a + 2] + s * (q[b + 2] - q[a + 2]) + t * (q[c + 2] - q[a + 2]))
        }
    }
    for (let j = 0; j < visibility.length; j++) {
      const i = j * 3
      const X = Math.round(q[i]),
        Y = Math.round(q[i + 1])
      let depth = X < 0 || X >= W || Y < 0 || Y >= W ? 0 : Z[Y * W + X] - q[i + 2]
      let nl = 0
      if (j < count) {
        nl = norm[i] * L[0] + norm[i + 1] * L[1] + norm[i + 2] * L[2]
        // The sample and vertex need not coincide in XY. Correct the receiver
        // depth on its tangent plane to prevent self-shadowing at grazing angles.
        if (nl > 1e-5 && depth > 0) {
          const nu = norm[i] * u[0] + norm[i + 1] * u[1] + norm[i + 2] * u[2]
          const nv = norm[i] * v[0] + norm[i + 1] * v[1] + norm[i + 2] * v[2]
          depth += min(0, ((X - q[i]) * nu + (Y - q[i + 1]) * nv) / (scale * nl))
        }
      }
      const vis = 1 - min(1, max(0, (depth - 0.39) / 0.87))
      if (j < count) {
        signal[j] += (max(0, nl) * (0.085 + 0.915 * vis)) / rays
      }
      visibility[j] += vis / rays
    }
  }
  return { signal, visibility }
}
// Construct surface neighborhoods, welding UV seam copies and avoiding
// samples across open edges (lips and eyelids).
function neighborhoods(mesh) {
  const { p, index, norm } = mesh
  const root = new Map(),
    ids = [],
    adj = [],
    edges = new Map()
  for (let i = 0; i < p.length; i += 3) {
    const key = p.subarray(i, i + 3).join()
    if (!root.has(key)) root.set(key, i / 3)
    ids.push(root.get(key))
    adj.push(new Set())
  }
  for (let j = 0; j < index.length; j += 3)
    for (let a = 0; a < 3; a++) {
      const i = ids[index[j + a]],
        k = ids[index[j + ((a + 1) % 3)]]
      if (i === k) continue
      adj[i].add(k)
      adj[k].add(i)
      const key = min(i, k) * ids.length + max(i, k)
      edges.set(key, (edges.get(key) || 0) + 1)
    }
  // Align the face response with the body at the actual material boundary.
  // Use distance in object space so smoothing is independent of triangle size.
  const boundary = new Set()
  for (const [key, count] of edges)
    if (count === 1) {
      boundary.add(3 * Math.floor(key / ids.length))
      boundary.add(3 * (key % ids.length))
    }
  const blend = ids.map((i) => {
    const a = i * 3
    let d = Infinity
    for (const b of boundary)
      d = min(d, (p[a] - p[b]) ** 2 + (p[a + 1] - p[b + 1]) ** 2 + (p[a + 2] - p[b + 2]) ** 2)
    const t = min(1, sqrt(d) / 0.01)
    return t * t * (3 - 2 * t)
  })
  const rings = ids.map((i) => {
    const a = i * 3
    return Array.from(adj[i], (k) => {
      const b = k * 3
      const dist = hypot(p[a] - p[b], p[a + 1] - p[b + 1], p[a + 2] - p[b + 2]) * 1000
      const d = norm[a] * norm[b] + norm[a + 1] * norm[b + 1] + norm[a + 2] * norm[b + 2]
      return [k, exp(-max(0, 1 - d) / 0.14) / max(0.35, dist)]
    })
  })
  function blur(data, n) {
    let src = Float32Array.from(data),
      dst = src.slice()
    for (let pass = 0; pass < n; pass++) {
      for (let i = 0; i < src.length; i++) {
        let s = 0,
          w = 0
        for (const [k, f] of rings[i]) {
          s += src[k] * f
          w += f
        }
        dst[i] = w > 1e-6 ? src[i] * 0.37 + (s * 0.63) / w : src[i]
      }
      ;[src, dst] = [dst, src]
    }
    return src
  }
  return { blur, blend }
}
// Filter visibility over the head, including the neck and hair, avoiding
// a separate full-body floating-point texture. Leave the lower body fully lit.
function bakeVisibility({ idx, body }, raw, count, out, channel) {
  let src = raw.slice(),
    dst = raw.slice()
  const weights = new Uint16Array(raw.length)
  for (const address of idx) weights[address / 3]++
  for (let pass = 0; pass < 3; pass++) {
    dst.fill(0)
    for (let i = 0; i < idx.length; i += 3) {
      const a = idx[i] / 3,
        b = idx[i + 1] / 3,
        c = idx[i + 2] / 3
      dst[a] += src[b] + src[c]
      dst[b] += src[a] + src[c]
      dst[c] += src[a] + src[b]
    }
    for (let i = 0; i < src.length; i++)
      dst[i] = weights[i] ? src[i] * 0.4 + (0.3 * dst[i]) / weights[i] : src[i]
    ;[src, dst] = [dst, src]
  }
  for (let j = 0; j < body.length; j++)
    out[body[j] * 2 + channel] = Math.round(255 * min(1, src[count + j]))
  return src.subarray(0, count)
}
export function bake(mesh) {
  const count = mesh.p.length / 3,
    { blur, blend } = neighborhoods(mesh),
    shape = head(mesh)
  // Four RGBA pixels per vertex: smoothed shading normal + soft key,
  // side key + both visibility terms + boundary weight, then two RGB irradiances.
  const result = new Float32Array(Math.ceil(count / 256) * 256 * 16)
  const shade = Buffer.alloc(Math.ceil(group(mesh, 0).p.length / 3 / 1024) * 2048, 255)
  const smoothed = [0, 1, 2].map((a) =>
    blur(
      Array.from({ length: count }, (_, j) => mesh.norm[3 * j + a]),
      13,
    ),
  )
  for (let j = 0; j < count; j++) {
    const n = unit(smoothed.map((v) => v[j]))
    result.set(n, 16 * j)
    result[16 * j + 7] = blend[j]
  }
  for (const [id, rig] of rigs.entries()) {
    const { signal, visibility } = illuminate(shape, mesh.norm, rig)
    // Red travels further through tissue. Keep all texture detail and specular
    // reflection out of the diffusion pass.
    const tight = blur(signal, 2),
      medium = blur(tight, 7),
      wide = blur(medium, 23),
      broad = blur(wide, 38)
    const vis = bakeVisibility(shape, visibility, count, shade, id)
    for (let i = 0; i < count; i++) {
      result[16 * i + 3 + id] = signal[i]
      result[16 * i + 5 + id] = vis[i]
      result[16 * i + 8 + id * 4] = 0.25 * medium[i] + 0.43 * wide[i] + 0.32 * broad[i]
      result[16 * i + 9 + id * 4] = 0.22 * tight[i] + 0.46 * medium[i] + 0.32 * wide[i]
      result[16 * i + 10 + id * 4] = 0.49 * tight[i] + 0.39 * medium[i] + 0.12 * wide[i]
    }
  }
  assert(result.every(Number.isFinite))
  return { face: Buffer.from(result.buffer), shade }
}
