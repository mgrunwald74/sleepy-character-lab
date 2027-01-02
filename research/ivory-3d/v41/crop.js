import * as T from 'three'

// Retain the exact index order (including the transparent strands). A
// close-up can skip the rest of the figure when the entire lower box is
// outside the frustum. Positions, normals and vertex IDs remain shared.
export function prepareCrop(scene) {
  const bottom = new T.Box3(),
    pairs = []
  scene.traverse((item) => {
    if (!item.isMesh) return
    const full = item.geometry
    if (!full.boundingBox) full.computeBoundingBox()
    const box = full.boundingBox
    if (box.max.y < 0.945 || box.min.y >= 0.945 || !full.index) return
    const pos = full.attributes.position.array,
      idx = full.index.array
    const keep = new idx.constructor(idx.length)
    let count = 0
    for (let j = 0; j < idx.length; j += 3) {
      if (
        pos[idx[j] * 3 + 1] < 0.945 &&
        pos[idx[j + 1] * 3 + 1] < 0.945 &&
        pos[idx[j + 2] * 3 + 1] < 0.945
      )
        continue
      keep[count++] = idx[j]
      keep[count++] = idx[j + 1]
      keep[count++] = idx[j + 2]
    }
    const cropped = new T.BufferGeometry()
    cropped.attributes = { ...full.attributes }
    cropped.setIndex(new T.BufferAttribute(keep.slice(0, count), 1))
    bottom.union(box)
    pairs.push({ item, full, cropped })
  })
  bottom.max.y = 0.945
  const frustum = new T.Frustum(),
    pv = new T.Matrix4()
  return (camera) => {
    camera.updateMatrixWorld()
    frustum.setFromProjectionMatrix(
      pv.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse),
    )
    const wide = frustum.intersectsBox(bottom)
    for (const { item, full, cropped } of pairs) item.geometry = wide ? full : cropped
  }
}
