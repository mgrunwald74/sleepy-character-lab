import * as T from 'three'

// A linear HDR light tent for the original PBR materials. The panel reflections
// are prefiltered by Three's PMREM generator. No external environment assets.
function environment() {
  const w = 512,
    h = 256,
    pixels = new Uint16Array(w * h * 4)
  const { abs, exp, sin, cos, PI } = Math
  const panels = [
    [-0.57, 0.64, 0.93, 0.55, 0.68, [4.3, 3.95, 3.61]],
    [0.85, 0.24, 0.65, 0.44, 0.78, [1.47, 1.68, 2.06]],
    [0.71, 0.6, -0.65, 0.28, 0.71, [6.45, 5.4, 4.46]],
    [-0.74, 0.18, -0.71, 0.21, 0.74, [2.19, 2.36, 2.63]],
    [0.06, 0.96, 0.14, 0.74, 0.56, [0.91, 0.95, 1.04]],
  ].map(([x, y, z, w, h, col]) => {
    const d = new T.Vector3(x, y, z).normalize(),
      a = new T.Vector3(d.z, 0, -d.x).normalize()
    return { d, a, b: d.clone().cross(a), w, h, col }
  })
  const point = new T.Vector3()
  for (let i = 0; i < h; i++)
    for (let j = 0; j < w; j++) {
      const yaw = ((j + 0.5) / w - 0.5) * 2 * PI,
        lat = ((i + 0.5) / h - 0.5) * PI
      point.set(cos(yaw) * cos(lat), sin(lat), sin(yaw) * cos(lat))
      const base = 0.145 + 0.068 * point.y + 0.055 * point.y ** 2
      const rgb = [base * 1.05, base, base]
      for (const { d, a, b, w, h, col } of panels) {
        const f = point.dot(d)
        if (f < 0.5) continue
        const gain = exp(
          -1.23 * ((abs(point.dot(a)) / (w * f)) ** 6 + (abs(point.dot(b)) / (h * f)) ** 6),
        )
        for (let k = 0; k < 3; k++) rgb[k] += col[k] * gain
      }
      const id = (w * i + j) * 4
      for (let k = 0; k < 4; k++) pixels[id + k] = T.DataUtils.toHalfFloat(rgb[k] ?? 1)
    }
  const tex = new T.DataTexture(pixels, w, h, T.RGBAFormat, T.HalfFloatType)
  tex.mapping = T.EquirectangularReflectionMapping
  tex.minFilter = tex.magFilter = T.LinearFilter
  tex.needsUpdate = true
  return tex
}
// Four RGBA texels per face vertex, in the exact order written by bake.mjs.
// The body only needs two 8-bit visibility samples per vertex.
const vertex = `
uniform highp sampler2D transport;
varying vec4 vSurface;
varying vec4 vPanel;
varying vec3 vSoft;
varying vec3 vRake;
`
const attributes = `
 ivec2 texel=ivec2((gl_VertexID & 255)*4,gl_VertexID>>8);
 vSurface=texelFetch(transport,texel,0);
 vPanel=texelFetch(transport,texel+ivec2(1,0),0);
 vSoft=texelFetch(transport,texel+ivec2(2,0),0).rgb;
 vRake=texelFetch(transport,texel+ivec2(3,0),0).rgb;
`
const bodyVertex = `
uniform highp sampler2D shade;
varying vec2 vAccess;
`
const bodyAttributes = `
 vAccess=texelFetch(shade,ivec2(gl_VertexID&1023,gl_VertexID>>10),0).rg;
`
const common = `
uniform float diffusion;
uniform float rake;
varying vec3 vIvory;
// Low-amplitude, object-locked skin detail. Fade before the pore spacing
// becomes subpixel. No changes to the mesh or to the original textures.
float grain(vec3 p){
 p=fract(p*vec3(.1031,.1030,.0973));
 p+=dot(p,p.yzx+33.33);
 return fract((p.x+p.y)*p.z)-.5;
}
float tissue(vec3 p){
 vec3 q=floor(p),t=fract(p);
 t=t*t*(3.-2.*t);
 vec3 x=vec3(1.,0.,0.),y=x.yxz,z=x.yzx;
 return mix(
  mix(mix(grain(q),grain(q+x),t.x),mix(grain(q+y),grain(q+x+y),t.x),t.y),
  mix(mix(grain(q+z),grain(q+x+z),t.x),mix(grain(q+y+z),grain(q+x+y+z),t.x),t.y),t.z);
}
float bell(vec2 p,vec2 center,vec2 radius){
 vec2 d=(p-center)/radius;
 return exp(-dot(d,d));
}
float lobe(vec3 N,vec3 H,float power){
 return pow(max(dot(N,H),0.),power);
}
vec3 roll(vec3 rgb){
 // Roll off the brightest stops only, in scene-linear light.
 vec3 t=max(rgb-.78,0.);
 return min(rgb,vec3(.78))+t/(1.+t*3.8);
}
`
const finish = `
vec3 baseRGB=diffuseColor.rgb;
vec3 nw=inverseTransformDirection(normal,viewMatrix);
vec3 view=inverseTransformDirection(vec3(0.,0.,1.),viewMatrix);
vec3 sun=normalize(mix(vec3(-.57,.64,.93),vec3(-.99,.35,.38),rake));
vec3 bounce=normalize(vec3(.85,.24,.65));
vec3 kicker=normalize(vec3(.71,.60,-.65));
vec3 ivoryN=nw;
float ndl=dot(nw,sun);
float panel=.5*(ndl+sqrt(ndl*ndl+.095));
float visiblePanel=1.;
#ifdef MIXED
 visiblePanel=mix(1.,mix(vAccess.x,vAccess.y,rake),smoothstep(.952,.993,vIvory.y));
#endif
#ifdef PORTRAIT
 visiblePanel=mix(vPanel.y,vPanel.z,rake);
#endif
float wrap=.23*diffusion;
vec3 bed=mix(vec3(panel),max(vec3(0.),(vec3(ndl)+wrap*vec3(1.5,1.,.74))/(1.+wrap)),.62);
bed*=mix(.49,1.,visiblePanel);
outgoingLight*=mix(.76,1.,visiblePanel);
float bridge=0.,lip=0.,blush=0.,eye=0.,oil=0.,skin=1.,ear=0.;
vec3 pigment=baseRGB;
#if defined(PORTRAIT) || defined(MIXED)
 float r=baseRGB.r;
 float warm=(r-baseRGB.b)/max(.15,r);
 skin=smoothstep(.20,.49,r)*smoothstep(.13,.29,warm)*(1.-smoothstep(.75,.92,warm));
 ear=smoothstep(.024,.044,abs(vIvory.x+.006))*(1.-smoothstep(.018,.045,abs(vIvory.y-1.068)));
#endif
#ifdef PORTRAIT
 float inner=vPanel.w;
 skin=mix(skin,1.,inner);
 ear*=1.-inner;
 vec3 Q=vec3(vIvory.x*3150.+29.2,(1.077-vIvory.y)*3150.+7.,vIvory.z*3150.);
 vec2 p=mat2(.97412,.22603,-.22603,.97412)*Q.xy;
 p.x+=3.2*smoothstep(0.,33.,p.y);
 vec2 side=vec2(abs(p.x),p.y);
 float bright=max(baseRGB.r,max(baseRGB.g,baseRGB.b));
 float eyes=bell(side,vec2(53.,-.6),vec2(27.,11.));
 eye=smoothstep(.19,.66,eyes);
 float brow=bell(side,vec2(56.,-31.),vec2(39.,11.));
 vec2 mouth=vec2(p.x,p.y+.004*p.x*p.x);
 lip=smoothstep(.21,.74,bell(mouth,vec2(0.,124.),vec2(43.,15.)))*smoothstep(.16,.39,(baseRGB.r-baseRGB.g)/max(.1,baseRGB.r));
 float nostril=bell(side,vec2(16.,70.),vec2(10.,6.));
 float protect=max(max(eye,lip*.88),max(brow*.93,nostril));
 float clearSkin=(1.-protect)*smoothstep(.09,.45,bright);
 eye*=inner;
 lip*=inner;
 bridge=bell(side,vec2(0.,40.),vec2(13.,39.));
 blush=bell(side,vec2(64.,54.),vec2(33.,28.))*clearSkin;
 oil=inner*max(bridge,max(.77*bell(side,vec2(2.,-29.),vec2(49.,29.)),.65*bell(side,vec2(10.,66.),vec2(19.,10.))));
 bridge*=inner;
 blush*=inner;
 float soften=diffusion*clearSkin;
 ivoryN=normalize(mix(nw,normalize(vSurface.xyz),.68*inner*clearSkin));
 float raw=mix(vSurface.w,vPanel.x,rake);
 panel=mix(panel,raw,inner);
 bed=mix(bed,mix(vec3(raw),mix(vSoft,vRake,rake),soften*.96),inner);
 // Restore a little natural chroma to malar skin. Protect the eye and lip artwork.
 pigment=mix(pigment,pigment*vec3(1.018,1.009,1.01),clearSkin*inner);
 pigment*=vec3(1.+.014*blush,1.-.027*blush,1.-.014*blush);
 pigment*=mix(vec3(1.),vec3(1.035,.969,.978),lip);
#endif
// Wrapped warm diffuse bounce, cool skylight and the two specular lobes
// of the moist surface. Specular response stays out of the diffusion kernel.
float up=ivoryN.y;
float rim=max(dot(ivoryN,kicker),0.);
float fill=max(0.,(dot(ivoryN,bounce)+.34)/1.34);
vec3 ambient=mix(vec3(.375,.363,.359),vec3(.282,.274,.272),rake)+vec3(.051,.061,.074)*up;
vec3 key=mix(vec3(.80,.758,.724),vec3(1.13,1.03,.925),rake);
vec3 irr=ambient*mix(.91,1.,visiblePanel)+bed*key+fill*vec3(.146,.169,.207)+rim*vec3(.457,.365,.288);
float fres=pow(1.-clamp(dot(ivoryN,view),0.,1.),3.);
float trans=(.04+.13*ear+.031*bridge+.027*blush)*diffusion;
irr+=trans*vec3(1.,.33,.19)*(1.-min(1.,panel))*smoothstep(-.48,.18,ndl);
irr+=vec3(.062,.031,.021)*diffusion*max(-up,0.);
float moisture=clamp(.13+.65*oil+.5*blush+.77*lip+.83*eye,0.,1.);
vec3 H=normalize(sun+view);
float softness=mix(1.,1.66,rake);
float broad=lobe(ivoryN,H,mix(10.,17.,moisture)*softness);
float narrow=lobe(ivoryN,H,mix(39.,88.,moisture)*softness);
float kick=lobe(ivoryN,normalize(kicker+view),21.);
float softFill=lobe(ivoryN,normalize(bounce+view),24.);
float spec=(broad*(.031+.025*moisture)+narrow*(.014+.069*moisture))*visiblePanel;
spec*=mix(1.,.37,eye)*mix(1.,.56,lip);
vec3 shine=vec3(1.,.976,.945)*spec+vec3(.021,.024,.032)*softFill+vec3(.114,.085,.067)*kick;
shine+=fres*(.008+.057*rim)*vec3(1.,.876,.758);
#ifdef PORTRAIT
 float footprint=max(length(dFdx(vIvory)),length(dFdy(vIvory)));
 float detailMask=(1.-smoothstep(.00016,.00043,footprint))*inner*clearSkin;
 float micro=tissue(vIvory*2860.)*detailMask;
 float variation=tissue(vIvory*593.)*inner*clearSkin*(1.-smoothstep(.0007,.00165,footprint));
 shine*=1.+micro*.73;
 pigment*=1.+micro*.039+variation*vec3(.011,.021,.016);
 // A pale softbox glint across the malar plane and the lower lip.
 float reflection=lobe(ivoryN,normalize(view+normalize(vec3(.4,.57,1.))),52.);
 shine+=vec3(.082,.078,.076)*reflection*(blush+.58*oil+.83*lip);
#endif
vec3 skinRGB=pigment*irr+shine;
#ifdef PORTRAIT
 skinRGB=mix(skinRGB,baseRGB*(.99+.12*panel)+shine*.34,eye*.78);
#endif
outgoingLight=mix(outgoingLight,skinRGB,skin);
`
function enhance(item, uniforms) {
  // Share all BufferGeometry and source textures with the V3.9 branch.
  const mat = item.material.clone()
  const name = mat.name
  const face = name === 'Ivory | face',
    mixed = name.includes('skin, hair'),
    digits = name.includes('toe pads') || name.includes('forefoot')
  const mode = face ? 'face' : mixed ? 'body' : digits ? 'digits' : 'studio'
  mat.customProgramCacheKey = () => 'ivory4-' + mode
  mat.onBeforeCompile = (shader) => {
    if (face || mixed || digits) {
      Object.assign(shader.uniforms, uniforms)
      shader.vertexShader =
        'varying vec3 vIvory;\n' +
        (face ? vertex : mixed ? bodyVertex : '') +
        shader.vertexShader.replace(
          '#include <begin_vertex>',
          '#include <begin_vertex>\nvIvory=position;\n' +
            (face ? attributes : mixed ? bodyAttributes : ''),
        )
      shader.fragmentShader =
        (face ? '#define PORTRAIT\n' + vertex : mixed ? '#define MIXED\n' + bodyVertex : '') +
        common +
        shader.fragmentShader.replace(
          '#include <opaque_fragment>',
          finish + '\noutgoingLight=roll(outgoingLight);\n#include <opaque_fragment>',
        )
    } else {
      shader.fragmentShader =
        common +
        shader.fragmentShader.replace(
          '#include <opaque_fragment>',
          'outgoingLight=roll(outgoingLight);\n#include <opaque_fragment>',
        )
    }
  }
  item.material = mat
  return face
}
export function makeStudio(original, buffer, shade) {
  const image = new T.DataTexture(
    new Float32Array(buffer),
    1024,
    buffer.byteLength / 16384,
    T.RGBAFormat,
    T.FloatType,
  )
  image.needsUpdate = true
  const mask = new T.DataTexture(
    shade,
    1024,
    shade.byteLength / 2048,
    T.RGFormat,
    T.UnsignedByteType,
  )
  mask.needsUpdate = true
  const uniforms = {
    shade: { value: mask },
    transport: { value: image },
    diffusion: { value: 1 },
    rake: { value: 0 },
  }
  const scene = new T.Scene(),
    model = original.clone(true)
  scene.environment = environment()
  scene.environmentIntensity = 0.33
  const ambient = new T.HemisphereLight(0xfffcfa, 0xf7e7ee, 0.7)
  scene.add(ambient)
  function lamp(c, power, position) {
    const light = new T.DirectionalLight(c, power)
    light.position.set(...position)
    scene.add(light)
    return light
  }
  const key = lamp(0xfff5ec, 1.86, [-0.57, 0.64, 0.93])
  const fill = lamp(0xe3eeff, 0.49, [0.85, 0.24, 0.65])
  const rim = lamp(0xffebdc, 1.19, [0.71, 0.6, -0.65])
  let faces = 0
  model.traverse((item) => {
    if (!item.isMesh) return
    const vertices = item.geometry.attributes.position.count
    if (enhance(item, uniforms)) {
      if (Math.ceil(vertices / 256) !== image.image.height)
        throw new Error('面部光照数据与模型不匹配')
      faces++
    } else if (
      item.material.name.includes('skin, hair') &&
      Math.ceil(vertices / 1024) !== mask.image.height
    ) {
      throw new Error('环境遮挡数据与模型不匹配')
    }
  })
  if (faces !== 1) throw new Error('无法识别 Ivory 面部材质')
  scene.add(model)
  return {
    scene,
    adjust(side, scatter) {
      uniforms.rake.value = side ? 1 : 0
      uniforms.diffusion.value = scatter
      key.position.set(...(side ? [-0.99, 0.35, 0.38] : [-0.57, 0.64, 0.93]))
      key.intensity = side ? 2.67 : 1.86
      fill.intensity = side ? 0.31 : 0.49
      rim.intensity = side ? 1.4 : 1.19
      ambient.intensity = side ? 0.45 : 0.7
    },
  }
}
