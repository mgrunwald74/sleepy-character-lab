import { Ray, Vector3, Box3 } from 'three'

// Reject a whole fiber if its centerline crosses the face or lashes. The
// character is static, so this broad phase only runs when the model loads.
export function faceGuard(geometries) {
  const bins = new Map(),
    bounds = new Box3()
  function cells(lo, hi, visit) {
    const cell = (v) => Math.floor(v * 500)
    for (let x = cell(lo.x); x <= cell(hi.x); x++)
      for (let y = cell(lo.y); y <= cell(hi.y); y++)
        for (let z = cell(lo.z); z <= cell(hi.z); z++)
          if (visit(x + y * 512 + z * 262144)) return true
    return false
  }
  const lo = new Vector3(),
    hi = new Vector3()
  for (const geometry of geometries) {
    const positions = geometry.attributes.position.array,
      index = geometry.index.array
    const points = Array.from({ length: positions.length / 3 }, (_, i) =>
      new Vector3().fromArray(positions, i * 3),
    )
    for (let j = 0; j < index.length; j += 3) {
      const tri = [points[index[j]], points[index[j + 1]], points[index[j + 2]]]
      lo.copy(tri[0]).min(tri[1]).min(tri[2])
      hi.copy(tri[0]).max(tri[1]).max(tri[2])
      bounds.expandByPoint(lo).expandByPoint(hi)
      cells(lo, hi, (key) => {
        if (!bins.has(key)) bins.set(key, [])
        bins.get(key).push(tri)
      })
    }
  }
  const ray = new Ray(),
    hit = new Vector3()
  let lengthSq = 0
  function crosses(key) {
    const list = bins.get(key)
    if (!list) return false
    for (const [p, q, r] of list) {
      if (
        ray.intersectTriangle(p, q, r, false, hit) &&
        ray.origin.distanceToSquared(hit) <= lengthSq
      )
        return true
    }
    return false
  }
  return (a, end) => {
    lo.copy(a).min(end)
    hi.copy(a).max(end)
    if (!bounds.intersectsBox({ min: lo, max: hi })) return false
    ray.origin.copy(a)
    ray.direction.subVectors(end, a)
    lengthSq = ray.direction.lengthSq()
    ray.direction.normalize()
    return cells(lo, hi, crosses)
  }
}
