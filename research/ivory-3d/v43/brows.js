import * as T from 'three'

// Build two small coverage maps in the tilted face frame. The brow crosses a
// UV boundary between the skin and the head. Keep wisps on the same curve
// across that boundary, with no floating cards or additional meshes.
function wisps() {
  const canvas = document.createElement('canvas')
  canvas.width = 1024
  canvas.height = 512
  const ctx = canvas.getContext('2d')
  ctx.scale(12.8, 12.8)
  let seed = 43973
  const random = () => (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296
  ctx.strokeStyle = '#fff'
  ctx.lineCap = 'round'
  for (let side = 0; side < 2; side++) {
    for (let i = 0; i < 220; i++) {
      const x = 29 + random() * 53
      const y = 20 * side + 12 + 0.006 * (x - 60) ** 2 + (random() - 0.58) * 8
      const steep = Math.max(0, (55 - x) / 30)
      const length = 5 + random() * 10
      const dx = length * (1 - 0.57 * steep),
        dy = length * (0.011 * (x - 63) - 0.55 * steep - 0.17 * random())
      ctx.globalAlpha = 0.24 + 0.53 * random()
      ctx.lineWidth = 0.13 + random() * 0.24
      ctx.beginPath()
      ctx.moveTo(x - 20, y)
      ctx.quadraticCurveTo(x - 20 + dx * 0.39, y + dy * 0.44 - 1.5, x - 20 + dx, y + dy)
      ctx.stroke()
    }
  }
  const map = new T.CanvasTexture(canvas)
  map.flipY = false
  return map
}

const blend = `
vec3 bpos=vec3(vIvory.x*3150.+29.2,(1.077-vIvory.y)*3150.+7.,vIvory.z*3150.);
vec2 leveled=mat2(.97412,.22603,-.22603,.97412)*bpos.xy;
float rightSide=step(0.,leveled.x);
float bx=abs(leveled.x),by=leveled.y+38.;
float targetZ=mix(153.-.0095*(bx-31.)*(bx-31.),157.-.0061*(bx-32.)*(bx-32.),rightSide);
float line=by-.006*(bx-60.)*(bx-60.);
float zone=smoothstep(26.,47.,bx)*(1.-smoothstep(74.,90.,bx))
          *(1.-smoothstep(3.,9.6,abs(line)))*(1.-smoothstep(5.,12.,abs(bpos.z-targetZ)));
float density=texture2D(browMap,vec2((bx-20.)/80.,(10.+by+rightSide*20.)/40.)).a;
float shadow=1.-smoothstep(.08,.36,baseRGB.r);
float diffuse=.79+.21*panel;
vec3 root=vec3(.257,.141,.094)*diffuse;
outgoingLight=mix(outgoingLight,root,zone*shadow*.74);
outgoingLight=mix(outgoingLight,vec3(.043,.021,.016)*diffuse,density*zone*.73);
`
export function softenBrows(scene) {
  const map = wisps()
  scene.traverse(({ material: mat }) => {
    if (!mat || !(mat.name === 'Ivory | face' || mat.name.includes('skin, hair'))) return
    const compile = mat.onBeforeCompile
    const key = mat.customProgramCacheKey()
    mat.customProgramCacheKey = () => key + '-brows'
    mat.onBeforeCompile = (shader) => {
      compile(shader)
      shader.uniforms.browMap = { value: map }
      const end = 'outgoingLight=roll(outgoingLight);'
      shader.fragmentShader =
        'uniform sampler2D browMap;\n' + shader.fragmentShader.replace(end, blend + end)
    }
  })
}
