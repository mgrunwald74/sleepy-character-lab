// Same tilted facial frame as refine/mesh.mjs. Positive local Y points
// toward the chin. Keep the original XY projection and all UVs intact.
const c = Math.cos(0.228),
  s = Math.sin(0.228),
  units = 3150
function ramp(a, b, x) {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)))
  return t * t * t * (10 + t * (6 * t - 15))
}
const bell = (t) => Math.exp(-t * t)
export function depth(x, y, z) {
  if (z < 62 || Math.abs(x) > 76 || y < 0 || y > 217) return 0
  if (y < 96) {
    // Keep the radix, lid corners and alar attachments quiet. The crest
    // leans slightly to the model's left in the approved scan.
    const mid = x + 1.2 + 3.5 * ramp(0, 40, y)
    const width = 20 - 3 * ramp(29, 66, y)
    const ridge = 6.9 * bell((y - 59) / 34) * bell(mid / width)
    return (
      ridge * ramp(0, 32, y) * ramp(95, 58, y) * ramp(34, 22, Math.abs(mid)) * ramp(125, 157, z)
    )
  }
  // Blend below the lower lip, across the menton and into the underside
  // of the jaw. The face and body share the same field at the chin seam.
  const roundness = 1.1 * bell((y - 176) / 10) * bell(x / 29)
  return (
    (-4.45 + roundness) *
    ramp(141, 164, y) *
    ramp(217, 188, y) *
    ramp(62, 111, z) *
    ramp(76, 28, Math.abs(x)) *
    (0.92 + 0.08 * bell(x / 33))
  )
}

export function sculpt(p, norm) {
  const h = 0.05
  let count = 0,
    forward = 0,
    back = 0,
    minScale = 1
  for (let i = 0; i < p.length; i += 3) {
    if (p[i + 1] < 1.001 || p[i + 1] > 1.091 || p[i + 2] < 0.019 || Math.abs(p[i]) > 0.044) continue
    const u = p[i] * units + 29.2,
      v = (1.077 - p[i + 1]) * units + 7
    const x = c * u - s * v,
      y = s * u + c * v,
      z = p[i + 2] * units
    const d = depth(x, y, z)
    if (!d) continue
    const dx = (depth(x + h, y, z) - depth(x - h, y, z)) / (2 * h)
    const dy = (depth(x, y + h, z) - depth(x, y - h, z)) / (2 * h)
    const scale = 1 + (depth(x, y, z + h) - depth(x, y, z - h)) / (2 * h)
    // Inverse transpose of the depth transform preserves authored normals.
    const nz = norm[i + 2] / scale
    const nx = norm[i] - nz * (dx * c + dy * s)
    const ny = norm[i + 1] - nz * (dx * s - dy * c)
    const len = Math.hypot(nx, ny, nz)
    if (!(len > 0 && scale > 0.8)) throw Error('局部轮廓变形过大')
    norm[i] = nx / len
    norm[i + 1] = ny / len
    norm[i + 2] = nz / len
    p[i + 2] += d / units
    count++
    forward = Math.max(forward, d)
    back = Math.min(back, d)
    minScale = Math.min(minScale, scale)
  }
  return { count, forward, back, minScale }
}
