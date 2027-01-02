// V3.9 stores the hairs as separate tubes with three vertices per ring.
// Recover their original 3D centrelines. Both bake and browser use the same
// decoder, so the hair material follows the actual locks, including curls.
export function readGuides(p, index) {
  const points = new Float32Array(p.length / 3)
  const paths = []
  for (let i = 0; i < p.length; i += 9)
    for (let k = 0; k < 3; k++) points[i / 3 + k] = (p[i + k] + p[i + k + 3] + p[i + k + 6]) / 3
  let start = 0,
    end = 0
  for (let i = 0; i < index.length; i += 18) {
    if (index[i] !== end * 3 || index[i + 2] !== end * 3 + 3)
      throw Error('发丝网格结构与 V4 不匹配')
    end++
    if (index[i + 18] !== end * 3) {
      paths.push([start, ++end])
      start = end
    }
  }
  if (end * 3 !== points.length || !paths.length) throw Error('发丝数据缺失')
  return { points, paths }
}
