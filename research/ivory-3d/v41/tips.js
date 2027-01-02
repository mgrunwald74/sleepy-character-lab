// Control points (mm) from horizontal sections of the back hair. One
// track per curl follows the solid tip, then tapers in the free space
// between the lock and the dress. The inner edge stays behind the fabric.
const locks = [
  [
    [-44, 842, -64],
    [-42, 826, -73],
    [-37, 815, -73],
    [-31, 807, -66],
    [-23, 801, -57],
  ],
  [
    [-33, 832, -68],
    [-28, 813, -66],
    [-20, 799, -56],
    [-12, 788, -43],
    [-4, 781, -36],
  ],
  [
    [-29, 828, -70],
    [-26, 810, -66],
    [-17, 795, -53],
    [-11, 787, -42],
    [-10, 777, -35],
  ],
  [
    [-16, 833, -70],
    [-13, 815, -77],
    [-14, 802, -71],
    [-17, 796, -62],
    [-18, 788, -52],
  ],
  [
    [-15, 833, -72],
    [-14, 810, -67],
    [-9, 795, -56],
    [-1, 780, -48],
    [3, 769, -41],
  ],
  [
    [-6, 824, -67],
    [-11, 811, -65],
    [-5, 792, -56],
    [0, 780, -47],
    [-1, 766, -42],
  ],
  [
    [1, 831, -69],
    [2, 811, -67],
    [-1, 796, -58],
    [0, 789, -52],
    [-3, 779, -45],
  ],
  [
    [12, 829, -70],
    [6, 816, -74],
    [6, 797, -57],
    [7, 788, -50],
    [10, 778, -43],
  ],
  [
    [26, 823, -70],
    [20, 808, -74],
    [12, 796, -62],
    [11, 792, -55],
    [9, 783, -45],
  ],
  [
    [32, 836, -70],
    [25, 816, -70],
    [15, 797, -58],
    [16, 782, -46],
    [17, 773, -39],
  ],
  [
    [18, 832, -70],
    [21, 812, -68],
    [14, 794, -54],
    [16, 782, -46],
    [12, 771, -38],
  ],
  [
    [34, 832, -65],
    [30, 814, -63],
    [25, 797, -48],
    [27, 789, -37],
    [25, 781, -33],
  ],
  [
    [27, 827, -66],
    [28, 809, -62],
    [25, 798, -50],
    [27, 790, -39],
    [32, 781, -34],
  ],
  [
    [56, 833, -71],
    [51, 820, -77],
    [42, 811, -75],
    [33, 802, -65],
    [27, 795, -55],
  ],
]
function cubic(A, B, C, D, t) {
  return B + 0.5 * t * (C - A + t * (2 * A - 5 * B + 4 * C - D + t * (3 * (B - C) + D - A)))
}
export function tailPaths(guides, rand) {
  const { points, paths } = guides
  const samples = 33,
    perLock = 24
  const output = new Float32Array(points.length + 3 * samples * perLock * locks.length)
  output.set(points)
  const sections = paths.slice()
  let pos = points.length / 3
  for (const lock of locks)
    for (let i = 0; i < perLock; i++) {
      const end = 3.21 + 0.78 * rand() ** 1.15
      const side = (rand() - 0.5) * 7.7,
        flare = (rand() - 0.5) * 6.7
      const offset = rand() * 3.8 - 1.7,
        shift = (rand() - 0.5) * 3.8
      const phase = rand() * 6.28
      sections.push([pos, pos + samples])
      for (let j = 0; j < samples; j++) {
        const f = j / (samples - 1),
          u = end * f,
          n = Math.floor(u)
        const point = [0, 1, 2].map((k) =>
          cubic(
            lock[Math.max(0, n - 1)][k],
            lock[n][k],
            lock[n + 1][k],
            lock[Math.min(4, n + 2)][k],
            u - n,
          ),
        )
        const out = Math.max(0, u - 2.5) / 1.5
        point[0] += side * (1 - 0.55 * out) + flare * out + Math.sin(u * 1.5 + phase) * 0.75
        point[1] += shift
        point[2] -= offset + 0.85 * Math.sin(phase + u)
        if (point[1] < 805) point[2] = Math.min(-34, point[2])
        for (let k = 0; k < 3; k++) output[3 * pos + k] = point[k] * 0.001
        pos++
      }
    }
  return { points: output, paths: sections }
}
