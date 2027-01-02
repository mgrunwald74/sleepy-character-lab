import * as T from 'three'
import { makeStrands } from './strands.js'

// The two sides of a hair cross section return a cool surface reflection
// and a broader warm glint. The longitudinal angle controls both lobes.
const sheen = `
vec3 fiberLight(vec3 t,vec3 L,vec3 V,float spread) {
 vec3 h=L+V;
 float d=abs(dot(t,h))*inversesqrt(max(.0001,dot(h,h)));
 float primary=exp(-d*d*spread);
 float second=exp(-pow(abs(d-.146),2.)*.29*spread);
 return vec3(.052,.052,.055)*primary+vec3(.027,.015,.008)*second;
}
`
const field = `
varying vec3 diagFiber;
varying vec3 crossFiber;
varying float reach;
`
const sampleField = `
 vec4 flow=texelFetch(directionMap,ivec2(gl_VertexID&1023,gl_VertexID>>10),0);
 vec3 T=flow.xyz*(255./127.)-vec3(128./127.);
 reach=flow.a;
 diagFiber=reach*T*T;
 crossFiber=reach*T*T.yzx;
`
const hairShading = `
 // The original atlas also covers the face perimeter, necklace and dress.
 float maskHair=smoothstep(.05,.93,reach)*(1.-smoothstep(.115,.315,baseRGB.r));
 if(maskHair>.001){
  // Recover a tangent from the interpolated line tensor. Opposing growth
  // directions at adjacent vertices do not cancel like vector interpolation.
  vec3 a=diagFiber,b=crossFiber;
  mat3 frame=mat3(a.x,b.x,b.z, b.x,a.y,b.y, b.z,b.y,a.z);
  vec3 major=a.x>max(a.y,a.z)?frame[0]:(a.y>a.z?frame[1]:frame[2]);
  vec3 T=normalize(frame*frame*major);
  vec3 N=normalize(mix(inverseTransformDirection(normalize(vNormal),viewMatrix),nw,.22));
  float light=max(0.,dot(N,sun))*(.39+.61*visiblePanel);
  float edge=max(0.,dot(N,kicker));
  float sky=max(0.,dot(N,bounce));
  float grainValue=clamp((baseRGB.r-.024)*13.,-.25,.92);
  vec3 dye=baseRGB*vec3(.72,.755,.80)+vec3(.005,.003,.002);
  vec3 diffuseHair=dye*(.49+light*.54+edge*.29+sky*.21);
  vec3 silk=fiberLight(T,sun,view,mix(81.,136.,rake))*(light+.095)*mix(.97,1.29,rake)
       +fiberLight(T,bounce,view,59.)*(sky*.45+.045)
       +fiberLight(T,kicker,view,98.)*vec3(1.,.87,.75)*edge*1.58;
  vec3 hair=diffuseHair+silk*(.77+grainValue*.71);
  outgoingLight=mix(outgoingLight,hair,maskHair);
 }
`
function hairMaterial(original, flow) {
  const hair = original.clone()
  hair.customProgramCacheKey = () => 'Ivory-4.1-hair'
  const map = new T.DataTexture(
    flow,
    1024,
    flow.byteLength / 4096,
    T.RGBAFormat,
    T.UnsignedByteType,
  )
  map.needsUpdate = true
  hair.onBeforeCompile = (shader) => {
    original.onBeforeCompile(shader)
    shader.uniforms.directionMap = { value: map }
    shader.vertexShader =
      'uniform highp sampler2D directionMap;\n' +
      field +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\n' + sampleField,
      )
    const end = 'outgoingLight=roll(outgoingLight);'
    if (!shader.fragmentShader.includes(end)) throw Error('未能连接 V4 光照')
    shader.fragmentShader = field + sheen + shader.fragmentShader.replace(end, hairShading + end)
  }
  return hair
}
function threads() {
  const mat = new T.ShaderMaterial({
    side: T.DoubleSide,
    transparent: true,
    depthWrite: false,
    forceSinglePass: true,
    uniforms: { heightPx: { value: 1 }, rake: { value: 0 } },
    vertexShader: `
   attribute vec3 strandDir;
   attribute vec3 fiber;
   uniform float heightPx;
   varying vec4 edge;
   varying vec3 tangentW;
   void main(){
    vec4 p=modelViewMatrix*vec4(position,1.);
    vec3 d=mat3(modelViewMatrix)*strandDir;
    vec2 across=vec2(d.y,-d.x)*inversesqrt(max(.00001,d.x*d.x+d.y*d.y));
    // Footprint and box-filter width in physical display pixels.
    float ppm=projectionMatrix[1][1]*heightPx*.5;
    float width=abs(fiber.x)*ppm;
    float pad=.5*(width+1.15)*sign(fiber.x);
    p.xy+=across*pad/ppm;
    gl_Position=projectionMatrix*p;
    edge=vec4(pad,width,fiber.yz);
    tangentW=strandDir;
   }
  `,
    fragmentShader:
      sheen +
      `
   uniform float rake;
   varying vec4 edge;
   varying vec3 tangentW;
   void main(){
    float cover=min(min(edge.y,1.),max(0.,.5*(edge.y+1.)-abs(edge.x)));
    if(cover<.003)discard;
    vec3 t=normalize(tangentW);
    vec3 V=vec3(viewMatrix[0].z,viewMatrix[1].z,viewMatrix[2].z);
    vec3 key=normalize(mix(vec3(-.57,.64,.93),vec3(-.99,.35,.38),rake));
    vec3 fill=normalize(vec3(.85,.24,.65));
    vec3 rim=normalize(vec3(.71,.60,-.65));
    float gloss=153.+edge.w*167.;
    vec3 light=fiberLight(t,key,V,gloss)*mix(.87,1.14,rake)
      +fiberLight(t,fill,V,gloss)*.29
      +fiberLight(t,rim,V,gloss)*vec3(.66,.51,.39);
    vec3 col=vec3(.04,.022,.014)*edge.z+light*edge.z*1.36;
    gl_FragColor=vec4(col,cover*.745);
    #include <colorspace_fragment>
   }
  `,
  })
  return mat
}
export function installHair(scene, flow, sharedLayer) {
  let body, original
  const protectedSurfaces = []
  scene.traverse((item) => {
    if (item.material?.name.includes('skin, hair')) body = item
    if (['Ivory | face', 'Ivory | upper lashes'].includes(item.material?.name))
      protectedSurfaces.push(item.geometry)
    if (item.material?.name === 'Ivory | fine strands') original = item
  })
  if (
    !body ||
    !original ||
    protectedSurfaces.length !== 2 ||
    Math.ceil(body.geometry.attributes.position.count / 1024) * 4096 !== flow.length
  )
    throw Error('未识别到 Ivory 的原始头发数据')
  const baseline = body.material,
    fiberMat = hairMaterial(baseline, flow)
  const layer =
    sharedLayer?.clone() ?? new T.Mesh(makeStrands(original.geometry, protectedSurfaces), threads())
  layer.name = 'Ivory V4.1 | Flyaways'
  layer.visible = false
  original.parent.add(layer)
  const select = (active, detail, angled, pixels) => {
    body.material = active ? fiberMat : baseline
    layer.visible = active && detail
    original.visible = !layer.visible
    layer.material.uniforms.heightPx.value = pixels
    layer.material.uniforms.rake.value = angled ? 1 : 0
  }
  select.layer = layer
  return select
}
