import { atlas, decode, size } from '../refine/mesh.mjs'
import { execFileSync } from 'node:child_process'
import assert from 'node:assert/strict'

const { min, max, abs, exp, hypot, sin, round } = Math
function ramp(a, b, x) {
  const t = min(1, max(0, (x - a) / (b - a)))
  return t * t * (3 - 2 * t)
}
const mix = (a, b, w) => a + (b - a) * w
const bell = (x, y) => exp(-x * x - y * y)
const byte = (x) => min(255, max(0, round(x)))

// Landmarks in the levelled face frame from refine/mesh.mjs. Lid contours
// have different slopes even after undoing the head tilt. Sample every 5 units
// from medial (-25) to lateral (+25), independently on each eye.
export const eyes = [
  {
    x: -57.7,
    y: -1.0,
    top: [3.6, -1.8, -5.4, -8.0, -9.4, -10.1, -10.5, -10, -8.1, -5.1, -0.8],
    bottom: [5.4, 5, 6.2, 7.1, 8, 8.4, 8.5, 8.4, 7.5, 5.4, 1.3],
  },
  {
    x: 62.2,
    y: 0,
    top: [3, -2.7, -6.2, -8.3, -8.8, -8.3, -7.6, -6, -4.4, -2.7, 0.1],
    bottom: [5.2, 4.7, 5.9, 7.2, 8.8, 9.6, 9.8, 8.6, 6.1, 2.6, 0.6],
  },
]
function lid(a, d) {
  const i = min(9, Math.floor((25 + d) / 5)),
    t = (25 + d) / 5 - i
  const l = a[i],
    r = a[i + 1],
    v = 0.5 * (r - a[max(0, i - 1)]),
    w = 0.5 * (a[min(10, i + 2)] - l)
  return mix(l, r, t * t * (3 - 2 * t)) + t * (1 - t) * ((1 - t) * v - t * w)
}

// Preserve the unoccluded radial texture. Reconstruct contaminated samples
// under the painted window, including dim panes, mullions and the old pupil.
export function optics(x, y) {
  const eye = eyes[Number(x > 0)],
    u = x - eye.x,
    v = y - eye.y
  const d = u * Math.sign(eye.x)
  if (abs(d) >= 25 || abs(v) > 13) return
  const top = lid(eye.top, d),
    bottom = lid(eye.bottom, d)
  const wet = ramp(-0.7, 0.9, y - top) * ramp(-0.5, 0.6, bottom - y) * ramp(25, 19, abs(d))
  if (wet <= 0) return
  const r = hypot(u, v) / 11.6
  const window = ramp(-5, -3, u) * ramp(11, 9, u) * ramp(1.3, -1.4, v)
  const theta = Math.atan2(v, u) + 0.055 * sin(5 * r + Math.sign(x))
  const fiber =
    sin(theta * 43 + 2 * sin(theta * 3)) +
    sin(theta * 78 + 1.2 * sin(theta * 9)) +
    0.57 * sin(theta * 113 + 3 * r)
  const ring = bell((r - 0.53) / 0.16, 0)
  const flecks = (7.8 * fiber + 4 * ring) * ramp(0.28, 0.49, r) * ramp(1, 0.87, r)
  const tone = (0.56 + 0.5 * ramp(-8, 6, v)) * (1 - 0.34 * ramp(0.8, 1, r))
  const pupil = ramp(0.364, 0.277, r + 0.008 * fiber)
  const replace = Math.max(window, 0.48, pupil, ramp(-1, -6, v) * 0.84)
  const weight = wet * ramp(1.07, 0.91, r)
  const iris = [73 + flecks + ring * 7, 53 + flecks * 0.9 + ring * 2, 42 + flecks * 0.71].map(
    (value, k) => mix(value * tone, [25, 20, 23][k], pupil),
  )
  return { wet, weight, iris, replace, r, shadow: ramp(6, 0, y - top), v }
}

function encode(rgb) {
  const png = execFileSync(
    'ffmpeg',
    [
      '-v',
      'error',
      '-f',
      'rawvideo',
      '-pix_fmt',
      'rgb24',
      '-s',
      size + 'x' + size,
      '-i',
      'pipe:0',
      '-frames:v',
      '1',
      '-c:v',
      'png',
      '-compression_level',
      '8',
      '-f',
      'image2pipe',
      'pipe:1',
    ],
    { input: rgb, maxBuffer: 16777216 },
  )
  assert(decode(png).equals(rgb))
  return png
}

export function portrait(mesh) {
  const read = (id) => decode(mesh.get(mesh.json.images[id].bufferView))
  const color = read(3),
    rough = read(4)
  const count = [0, 0]
  atlas(mesh, (i, x, y, z) => {
    const a = abs(x),
      k = i * 3
    if (z < 85 || y < -70 || y > 188 || a > 120) return
    const lens = optics(x, y)
    if (lens) {
      const { wet, weight, iris, replace, r, shadow, v } = lens
      if (weight > 0.9) count[Number(x > 0)]++
      for (let j = 0; j < 3; j++) {
        const old = color[k + j]
        const sclera = old * (1 - 0.13 * wet * shadow)
        const recover = max(replace, ramp(96, 141, old))
        color[k + j] = byte(
          mix(sclera, mix(old * (0.92 + 0.065 * ramp(-5, 5, v)), iris[j], recover), weight),
        )
      }
      // Green is glTF perceptual roughness. The lower roughness is also the
      // common material boundary for the live reflection, including both lids.
      rough[k + 1] = byte(mix(153, mix(44, 66, ramp(0.92, 1.44, r)), wet))
      return
    }
    // Unbake some of the inherited occlusion, without painting highlights.
    const falloff = ramp(87, 120, z) * ramp(116, 92, a) * ramp(186, 162, y)
    const skin = falloff * ramp(80, 149, color[k + 1])
    const lower = bell((a - 59) / 42, (y - 128) / 32) * ramp(23, 55, a)
    const lidTint = bell((a - 59) / 30, (y - 15) / 10) * ramp(7, 13, y)
    const lip =
      bell((x + 2) / 37, (y - 128 + 0.004 * x * x) / 15) *
      ramp(0.24, 0.38, 1 - color[k + 1] / max(1, color[k]))
    const brow = bell((a - 62) / 37, (y + 36) / 10) * falloff * ramp(162, 63, color[k + 1])
    const blush = bell((a - 73) / 40, (y - 56) / 37)
    const nose = bell((x + 3) / 24, (y - 72) / 14)
    const shade = lower * (x < 0 ? 17 : 13) + nose * 14
    const midtone = bell((x + 5) / 17, (y - 43) / 24)
    const cheek = bell((x + 72) / 33, (y - 54) / 34)
    const change = [
      shade - lidTint * 6 - midtone * 7 - cheek * 13,
      shade * 0.96 - lidTint * 5 - midtone * 9 - cheek * 9,
      shade * 0.85 - lidTint * 13 - midtone * 8 - cheek * 8 - blush * 4,
    ]
    for (let j = 0; j < 3; j++) {
      color[k + j] = byte(
        color[k + j] + change[j] * skin + [-2, 0, -7][j] * lip + [40, 25, 18][j] * brow,
      )
    }
    rough[k + 1] = byte(rough[k + 1] + skin * (blush * 14 + nose * 6))
  })
  assert(
    count.every((n) => n > 1000),
    'Missing eye regions',
  )
  return { albedo: encode(color), surface: encode(rough) }
}

// Repack all views on word boundaries. Keep source views alive so the export
// can still measure the sculpted geometry without copying vertex arrays.
export function updateMaps(mesh, { albedo, surface }) {
  const json = structuredClone(mesh.json)
  const images = new Map(
    [
      [3, albedo],
      [4, surface],
    ].map(([id, bytes]) => {
      const image = json.images[id]
      image.mimeType = 'image/png'
      return [image.bufferView, bytes]
    }),
  )
  const blocks = []
  let offset = 0
  for (const [id, view] of json.bufferViews.entries()) {
    const block = images.get(id) ?? mesh.get(id)
    const padding = Buffer.alloc((4 - (block.length % 4)) % 4)
    view.byteOffset = offset
    view.byteLength = block.length
    blocks.push(block, padding)
    offset += block.length + padding.length
  }
  json.buffers[0].byteLength = offset
  return { ...mesh, json, bin: Buffer.concat(blocks) }
}
