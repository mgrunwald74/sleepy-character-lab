// Compare actual non-adjacent triangle crossings between revisions, including
// contact between different materials. Shared edges are excluded. A strict
// segment/triangle crossing ignores coplanar overlap and tangential contact.
import { open, base, output, group, local } from './model.mjs'
import assert from 'node:assert/strict'
const a = open(process.argv[2] ?? base),
  b = open(process.argv[3] ?? output)
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
const cross = (a, b) => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
]
function edgeHit(p, q, v, w, u) {
  const dir = sub(q, p),
    e = sub(w, v),
    f = sub(u, v)
  const h = cross(dir, f),
    det = dot(e, h)
  if (Math.abs(det) < 1e-12) return false
  const d = sub(p, v),
    x = dot(d, h) / det
  if (x < 0 || x > 1) return false
  const g = cross(d, e),
    y = dot(dir, g) / det
  if (y < 0 || x + y > 1) return false
  const t = dot(f, g) / det
  return t > 0 && t < 1
}
function hit(m, n) {
  for (let j = 0; j < 3; j++)
    if (edgeHit(m[j], m[(j + 1) % 3], ...n) || edgeHit(n[j], n[(j + 1) % 3], ...m)) return true
  return false
}
const normal = (t) => cross(sub(t[1], t[0]), sub(t[2], t[0]))
const all = [],
  weld = new Map()
let minCos = 1,
  changed = 0
for (let gp = 0; gp < 5; gp++) {
  const { p, index } = group(a, gp),
    q = group(b, gp).p
  const vertices = new Map()
  function vertex(i) {
    if (!vertices.has(i)) {
      const orig = [p[i] * 3150, (1.077 - p[i + 1]) * 3150, p[i + 2] * 3150]
      const now = [q[i] * 3150, (1.077 - q[i + 1]) * 3150, q[i + 2] * 3150]
      const key = orig.join()
      if (weld.has(key)) assert.equal(weld.get(key), now.join())
      else weld.set(key, now.join())
      vertices.set(i, { orig, now, key })
    }
    return vertices.get(i)
  }
  for (let i = 0; i < index.length; i += 3) {
    const a = 3 * index[i],
      b = 3 * index[i + 1],
      c = 3 * index[i + 2]
    if (
      Math.max(p[a + 1], p[b + 1], p[c + 1]) < 1.0 ||
      Math.min(p[a + 1], p[b + 1], p[c + 1]) > 1.115 ||
      Math.max(p[a + 2], p[b + 2], p[c + 2]) < 0.017 ||
      Math.min(p[a + 2], p[b + 2], p[c + 2]) > 0.076 ||
      Math.min(p[a], p[b], p[c]) > 0.06 ||
      Math.max(p[a], p[b], p[c]) < -0.06
    )
      continue
    const v = [vertex(a), vertex(b), vertex(c)]
    const orig = v.map((w) => w.orig),
      now = v.map((w) => w.now)
    const moved = v.some((w) => w.orig.some((v, k) => v !== w.now[k]))
    if (moved) {
      changed++
      const n = normal(orig),
        u = normal(now),
        d = Math.hypot(...n) * Math.hypot(...u)
      if (d > 1e-15) minCos = Math.min(minCos, dot(n, u) / d)
    }
    const pts = orig.concat(now)
    const lo = [0, 1, 2].map((k) => Math.min(...pts.map((p) => p[k])))
    const hi = [0, 1, 2].map((k) => Math.max(...pts.map((p) => p[k])))
    all.push({ gp, i, orig, now, keys: v.map((w) => w.key), moved, lo, hi })
  }
}
all.sort((a, b) => a.lo[1] - b.lo[1])
const inspected = {},
  fresh = []
for (let i = 0; i < all.length; i++) {
  const f = all[i]
  for (let j = i + 1; j < all.length; j++) {
    const g = all[j]
    if (g.lo[1] > f.hi[1]) break
    if (
      !(f.moved || g.moved) ||
      g.lo[0] > f.hi[0] ||
      g.hi[0] < f.lo[0] ||
      g.lo[2] > f.hi[2] ||
      g.hi[2] < f.lo[2]
    )
      continue
    if (f.keys.some((k) => g.keys.includes(k))) continue
    const key = [f.gp, g.gp].sort().join('-')
    const v = (inspected[key] ??= { tested: 0, before: 0, after: 0, added: 0 })
    v.tested++
    const old = hit(f.orig, g.orig),
      current = hit(f.now, g.now)
    if (old) v.before++
    if (current) v.after++
    if (current && !old) {
      v.added++
      const pts = [f, g].map((t) =>
        t.orig.map(([x, y, z], i) =>
          local({ p: [x / 3150, 1.077 - y / 3150, z / 3150] }, 0)
            .map(Math.round)
            .concat(+(t.now[i][2] - z).toFixed(3))
            .join(','),
        ),
      )
      fresh.push([key, f.i, g.i, ...pts])
    }
  }
}
console.log({ changed, minCos, inspected, newHits: fresh.length, example: fresh.slice(0, 6) })
assert(minCos > 0, 'triangle orientation changed')
assert.equal(fresh.length, 0, 'new interpenetration in or around the face')
