import * as T from 'three'

// Approximate the amount of fibre in front of the incident light. The field
// stays in model space. Coarser levels spread the penumbra with distance.
export function densityField(geometry) {
  const size = 144
  const data = new Uint8Array(size ** 3)
  const { position, fiber } = geometry.attributes
  const idx = geometry.index.array
  const scale = 800 // cells/metre
  for (let k = 0; k < idx.length; k += 6) {
    const a = idx[k],
      b = idx[k + 2]
    const x = position.getX(a) * scale + 78
    const y = position.getY(a) * scale - 797
    const z = position.getZ(a) * scale + 72
    const dx = (position.getX(b) - position.getX(a)) * scale
    const dy = (position.getY(b) - position.getY(a)) * scale
    const dz = (position.getZ(b) - position.getZ(a)) * scale
    const len = Math.hypot(dx, dy, dz),
      n = Math.max(1, Math.ceil(2 * len))
    const opacity = Math.round((255 * scale * Math.abs(fiber.getX(a)) * len) / n)
    for (let i = 0; i < n; i++) {
      const t = (i + 0.5) / n
      const u = Math.floor(x + dx * t),
        v = Math.floor(y + dy * t),
        w = Math.floor(z + dz * t)
      if (u < 0 || v < 0 || w < 0 || u >= size || v >= size || w >= size) continue
      const j = u + size * (v + w * size)
      data[j] = Math.min(255, data[j] + opacity)
    }
  }
  const tex = new T.Data3DTexture(data, size, size, size)
  tex.format = T.RedFormat
  tex.generateMipmaps = true
  tex.magFilter = T.LinearFilter
  tex.minFilter = T.LinearMipmapLinearFilter
  tex.needsUpdate = true
  return tex
}
export const coverage = `
uniform highp sampler3D hairDensity;
uniform float hairShadow;
float coverFrom(vec3 p,vec3 dir){
 vec3 q=(p*800.+vec3(78.,-797.,72.))/144.;
 vec3 d=dir/144.;
 float density=textureLod(hairDensity,q+d*1.1,.48).r
            +textureLod(hairDensity,q+d*2.6,1.09).r
            +textureLod(hairDensity,q+d*5.,1.7).r
            +textureLod(hairDensity,q+d*9.,2.4).r;
 return hairShadow*(1.-exp(-density*1.36));
}
`
export const contact = `
vec3 hp=vIvory*1000.;
float hairWeight=smoothstep(1079.,1093.,hp.y)*smoothstep(26.,43.,hp.z);
if(hairWeight>.001){
  float shadeHair=coverFrom(vIvory,sun);
  outgoingLight*=1.-hairWeight*shadeHair*vec3(.17,.19,.2);
}
`
