import { group } from '../refine/profile37/model.mjs'
import { sculpt } from './profile.js'

// Keep skin and the adjoining face mesh aligned before sampling the portrait maps.
export function applyProfile(mesh) {
  for (const id of [0, 3]) {
    const { p, norm } = group(mesh, id)
    sculpt(p, norm)
  }
}
