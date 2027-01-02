// V4.2 head coordinates. Positive y points down the tilted face. At a right
// turn the camera sees the negative-x eye and the positive-x silhouette.
const c = Math.cos(0.228),
  s = Math.sin(0.228),
  units = 3150

function fade(a, b, x) {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)))
  return t * t * t * (10 + t * (6 * t - 15))
}
const bell = (x, y) => Math.exp(-x * x - y * y)

export function offset(x, y, z) {
  const a = Math.abs(x)
  if (y <= -38 || y >= 97 || a >= 144 || z <= 54 || z >= 204) return 0
  const near = x < 0
  // Follow the lid and lash roots together. Keep the lash contact patch
  // affine so a triangle pierced by an existing root stays attached.
  const lid = near ? 3.05 - 0.054 * (a - 48) + 0.17 * y : 2.2 + 0.026 * (a - 54) + 0.03 * y
  // Ease the near lower lid into the cheek and the medial wall into the radix.
  const orbit = (near ? 7.45 : 3.35) * bell((a - 49) / 55, (y - 24) / 49)
  const cheek = (near ? 1.7 : 0.36) * bell((a - 65) / 34, (y - 39) / 33)
  const medial = (near ? 1.3 : 2.3) * bell((a - 24) / 15, (y - 12) / 26)
  const root =
    3.85 * bell(x / 24, (y - 8) / 31) +
    1.75 * bell((x + 8) / 10, (y - 4) / 16) * fade(-19, -6, y)
  const bridge = fade(52, 16, y) * root
  const rim = (orbit + cheek + medial) * fade(3, 34, a) * fade(112, 72, a)
  // The far contour is set by the orbital wall at 45°, then by the malar
  // surface at 60–65°. Shape both, keeping the narrow bridge visible.
  const temple = near ? 0 : 6.5 * bell((a - 100) / 34, (y - 12) / 27) * fade(62, 96, a)
  const malar = near ? 0 : 4.05 * bell((a - 74) / 29, (y - 32) / 16) * fade(16, 42, a)
  const surface = rim + bridge + temple + malar
  const patch = fade(19, 34, a) * fade(109, 99, a) * fade(-39, -17, y) * fade(30, 4, y)
  // Taper below the bangs, shared skin border and lateral hair mass.
  const top =
    fade(-35, -15, y) *
    (1 - fade(-16, -26, y) * fade(139, 167, z)) *
    (1 - fade(90, 113, a) * (1 - fade(-15, 1, y)))
  const edge = near ? fade(104, 93, a) : fade(123, 105, a)
  // A shallower lateral extension reaches the 45° silhouette, behind the lid.
  const outer = near
    ? 0
    : 5.7 *
      bell((x - 126) / 22, (y - 19) / 23) *
      fade(1, 15, y) *
      fade(144, 131, a) *
      fade(54, 78, z) *
      fade(168, 123, z) *
      fade(77, 50, y)
  const weight = top * edge * fade(97, 61, y) * fade(80, 104, z) * fade(204, 155, z)
  return outer + (surface + patch * (lid - surface)) * weight
}

export function reshape(p, norm) {
  return warpDepth(p, norm, offset)
}

export function warpDepth(p, norm, displacement) {
  const h = 0.05
  let count = 0,
    peak = 0,
    minScale = 1
  for (let i = 0; i < p.length; i += 3) {
    if (p[i + 1] < 1.00 || p[i + 1] > 1.104 || p[i + 2] < 0.017 || Math.abs(p[i]) > 0.06) continue
    const u = p[i] * units + 29.2,
      v = (1.077 - p[i + 1]) * units + 7
    const x = c * u - s * v,
      y = s * u + c * v,
      z = p[i + 2] * units
    const d = displacement(x, y, z)
    if (!d) continue
    const dx = (displacement(x + h, y, z) - displacement(x - h, y, z)) / (2 * h)
    const dy = (displacement(x, y + h, z) - displacement(x, y - h, z)) / (2 * h)
    const scale = 1 + (displacement(x, y, z + h) - displacement(x, y, z - h)) / (2 * h)
    // Inverse transpose of the depth map, including the tilt of the head.
    const nz = norm[i + 2] / scale
    const nx = norm[i] - nz * (dx * c + dy * s)
    const ny = norm[i + 1] - nz * (dx * s - dy * c)
    const len = Math.hypot(nx, ny, nz)
    if (!(len > 0 && scale > 0.8)) throw Error('眼眶与面颊变形过大')
    norm[i] = nx / len
    norm[i + 1] = ny / len
    norm[i + 2] = nz / len
    p[i + 2] += d / units
    count++
    peak = Math.max(peak, Math.abs(d) / units)
    minScale = Math.min(minScale, scale)
  }
  return { count, peak, minScale }
}
