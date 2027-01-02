import { warpDepth } from '../v45/depth.js'

function smooth(a, b, x) {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)))
  return t * t * (3 - 2 * t)
}
const bell = (u, v) => Math.exp(-u * u - v * v)

export function featureDepth(x, y, z) {
  const a = Math.abs(x)
  if (a >= 110 || y <= -36 || y >= 166 || z <= 74 || z >= 184) return 0
  // At right yaw, negative X is nearest the camera. Retain a linear
  // shear over each lash attachment, then taper it into skin.
  const near = x < 0
  const u = a - (near ? 57.7 : 62.2)
  const lid = near ? 0.15 * u - 0.65 : 0.127 * u - 1.4
  const orbital = lid * smooth(10, 31, a) * (near ? smooth(104, 93, a) : smooth(110, 97, a)) *
    smooth(-26, -14, y) * smooth(44, 10, y) * smooth(87, 105, z) * smooth(181, 152, z)
  // At 60° the far corner used to coincide with the outer silhouette.
  // Support the cheek behind it and ease the centre of the lip back.
  const smile = (near ? 2.45 : 2.25) * bell((a - 49) / 22, (y - 115) / 23) *
    smooth(16, 37, a) * smooth(88, 65, a) * smooth(71, 93, y) * smooth(156, 134, y)
  const cheek = (near ? 3.1 : 1.4) * bell((a - 61) / 37, (y - 73) / 37) *
    smooth(24, 48, a) * smooth(110, 84, a) * smooth(26, 60, y) * smooth(145, 109, y)
  const lips = -1.75 * bell(x / 33, (y - 127) / 19) * smooth(60, 36, a) *
    smooth(79, 99, y) * smooth(158, 136, y)
  const farCheek = 5.35 * bell((x - 74) / 25, (y - 124) / 29) *
    smooth(39, 66, x) * smooth(110, 85, x) * smooth(60, 94, y) * smooth(166, 137, y)
  // Round off the contrast between the near wing and the tip.
  const crest = -2.95 * bell((x + 3) / 15, (y - 61) / 21)
  const ala = 1.9 * bell((x + 24) / 13, (y - 63) / 15)
  const nose = (crest + ala) * smooth(44, 32, a) * smooth(10, 34, y) *
    smooth(92, 75, y) * smooth(105, 139, z)
  return orbital + nose + (smile + farCheek + cheek + lips) * smooth(74, 101, z) * smooth(184, 150, z)
}

export function refine(p, normal) {
  return warpDepth(p, normal, featureDepth)
}
