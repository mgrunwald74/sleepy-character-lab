import * as T from 'three'
import { densityField, coverage, contact } from './coverage.js'
import { comb } from './groom.js'
import { readGuides } from '../v41/guides.js'

// A softer undercoat below the new curves. Keep the sampled dark texture
// detail and let the fibres above it carry directional glints.
const undercoat = `
vec3 headP=vIvory*1000.;
float zoneHair=smoothstep(1015.,1059.,headP.y)*smoothstep(-48.,-11.,headP.z);
float outerHair=smoothstep(30.,49.,abs(headP.x+9.));
float sideZone=zoneHair*max(outerHair,smoothstep(1090.,1118.,headP.y));
float occHair=clamp(maskHair*sideZone,0.,1.);
float deep=clamp(dot(baseRGB,vec3(.33,.52,.15)),.003,.12);
vec3 rootTone=vec3(1.42,.888,.647)*deep;
vec3 bedHair=rootTone*(.51+.27*max(dot(nw,sun),0.)+.16*max(dot(nw,bounce),0.));
bedHair+=vec3(.006,.005,.004);
outgoingLight=mix(outgoingLight,bedHair,occHair*.39);

// The scan carries light streaks from the background across two sections
// of the temple lock. Restrict the repair to the hair side of the part.
float axis=headP.x+9.;
float upper=headP.y+.47*axis;
float hairline=smoothstep(1104.,1115.,upper)*smoothstep(10.,23.,axis);
float templeLeft=smoothstep(30.,42.,-axis)*smoothstep(1086.,1103.,headP.y);
float repair=smoothstep(26.,41.,headP.z)*max(templeLeft,hairline)*smoothstep(.08,.32,reach);
outgoingLight=mix(outgoingLight,vec3(.062,.037,.024),repair*smoothstep(.13,.42,baseRGB.r));
`

// Longitudinal primary and internal reflection. Subgroups of four adjacent
// fibres take alternate strengths. Width is integrated in screen pixels.
function filamentMaterial(field) {
  return new T.ShaderMaterial({
    side: T.DoubleSide,
    transparent: true,
    depthWrite: false,
    forceSinglePass: true,
    uniforms: { ...field, heightPx: { value: 1 }, rake: { value: 0 } },
    vertexShader:
      coverage +
      `
   attribute vec3 strandDir;
   attribute vec3 fiber;
   attribute vec2 sheenPair;
   uniform float heightPx;
   uniform float rake;
   varying vec4 edge;
   varying vec3 tangentW;
   varying vec4 layer;
   void main(){
     vec4 p=modelViewMatrix*vec4(position,1.);
     vec3 d=mat3(modelViewMatrix)*strandDir;
     vec2 across=vec2(d.y,-d.x)*inversesqrt(max(.00001,dot(d.xy,d.xy)));
     float ppm=projectionMatrix[1][1]*heightPx*.5;
     float width=abs(fiber.x)*ppm;
     float pad=.5*(width+1.35)*sign(fiber.x);
     p.xy+=across*pad/ppm;
     gl_Position=projectionMatrix*p;
     edge=vec4(pad,width,fiber.yz);
     tangentW=strandDir;
     vec3 n=normalize(position+vec3(.009,-1.08,.006));
     vec3 key=normalize(mix(vec3(-.57,.64,.93),vec3(-.99,.35,.38),rake));
     layer=vec4(sheenPair.x*1.6776,sheenPair.y,clamp(.52+.5*n.y+.18*n.x,0.,1.),coverFrom(position,key));
   }`,
    fragmentShader: `
   uniform float rake;
   varying vec4 edge;
   varying vec3 tangentW;
   varying vec4 layer;
   vec3 reflectLight(vec3 tangent,vec3 H,float offset){
     float x=dot(tangent,normalize(H));
     float a=x+offset,b=x-offset*1.65;
     return vec3(.085,.078,.072)*exp(-a*a*226.)+vec3(.061,.033,.021)*exp(-b*b*64.);
   }
   void main(){
     float cover=min(min(edge.y,1.),max(0.,.5*(edge.y+1.)-abs(edge.x)));
     if(cover<.002)discard;
     vec3 t=normalize(tangentW);
     vec3 V=vec3(viewMatrix[0].z,viewMatrix[1].z,viewMatrix[2].z);
     vec3 key=normalize(mix(vec3(-.57,.64,.93),vec3(-.99,.35,.38),rake));
     vec3 fill=normalize(vec3(.85,.24,.65)),rim=normalize(vec3(.71,.60,-.65));
     float tilt=.044+edge.w*.036;
     vec3 highlight=reflectLight(t,key+V,tilt)
       +reflectLight(t,fill+V,tilt)*.47
       +reflectLight(t,rim+V,tilt)*vec3(.89,.68,.54);
     float gloss=layer.x*(.32+.68*layer.y)*(.7+.30*layer.z);
     vec3 color=vec3(.056,.035,.025)*(.85+.33*layer.z)*edge.z;
     color+=highlight*gloss*edge.z*1.32;
     color+=reflectLight(t,normalize(vec3(.08,1.,.31))+V,tilt)*gloss*.54*edge.z;
     color+=vec3(.025,.018,.012)*edge.z*exp(-26.*pow(abs(t.y-.08),2.))*gloss;
     color*=1.-.53*layer.w;
     gl_FragColor=vec4(color,.74*cover);
     #include <colorspace_fragment>
   }`,
  })
}

// Keep V4.3's full length waves and wispy silhouette. Its separate fringe
// guides occupy the last 89 paths before the short tail paths are appended.
function underLayer(scene, layer) {
  const guide = scene.getObjectByProperty('name', 'Ivory V4.1 | Flyaways')
  if (guide !== layer) throw Error('无法识别细发丝层')
  let tubes
  scene.traverse((obj) => {
    if (obj.material?.name === 'Ivory | fine strands') tubes = obj.geometry
  })
  const { paths } = readGuides(tubes.attributes.position.array, tubes.index.array)
  const bangs = paths.slice(-89)
  if (!bangs.every(([start, end]) => end - start === 24)) throw Error('刘海引导线与模型版本不匹配')
  // V4.1 reserves two vertices per sample for each of its five copies,
  // including rejected paths whose indices are omitted.
  const perSample = 2 * 5
  const lo = bangs[0][0] * perSample,
    hi = bangs.at(-1)[1] * perSample
  const mat = layer.material.clone()
  mat.vertexShader =
    'varying float under;\n' +
    mat.vertexShader.replace(
      'tangentW=strandDir;',
      `
 tangentW=strandDir;
 float shell=smoothstep(1.018,1.072,position.y)*smoothstep(-.05,-.018,position.z);
 under=(gl_VertexID>=${lo}&&gl_VertexID<${hi})?0.:1.-.13*shell;
 `,
    )
  mat.fragmentShader =
    'varying float under;\n' + mat.fragmentShader.replace('cover*.745', 'under*cover*.745')
  return mat
}

export function installGroom(scene, hair) {
  const obstacles = []
  let body, face
  scene.traverse((o) => {
    if (o.material?.name.includes('skin, hair')) body = o
    if (o.material?.name === 'Ivory | face') face = o
    if (['Ivory | face', 'Ivory | upper lashes'].includes(o.material?.name))
      obstacles.push(o.geometry)
  })
  if (!body || !face || obstacles.length !== 2) throw Error('模型缺少头发或面部网格')
  const geometry = comb(obstacles)
  const field = { hairDensity: { value: densityField(geometry) }, hairShadow: { value: 1 } }
  const shell = body.material,
    skin = face.material
  function shadow(shader, extra = '') {
    const end = 'outgoingLight=roll(outgoingLight);'
    Object.assign(shader.uniforms, field)
    shader.fragmentShader = coverage + shader.fragmentShader.replace(end, extra + contact + end)
  }
  const receiver = skin.clone()
  receiver.customProgramCacheKey = () => 'ivory44-forehead'
  receiver.onBeforeCompile = (shader) => {
    skin.onBeforeCompile(shader)
    shadow(shader)
  }
  const updated = shell.clone()
  updated.customProgramCacheKey = () => 'ivory44-undercoat'
  updated.onBeforeCompile = (shader) => {
    shell.onBeforeCompile(shader)
    const end = 'outgoingLight=roll(outgoingLight);'
    if (!shader.fragmentShader.includes('float maskHair=') || !shader.fragmentShader.includes(end))
      throw Error('无法接入 V4.3 头发材质')
    shadow(shader, undercoat)
  }
  const original = hair.layer.material,
    sub = underLayer(scene, hair.layer)
  const layer = new T.Mesh(geometry, filamentMaterial(field))
  layer.name = 'Ivory V4.4 | Fringe and waves'
  layer.renderOrder = hair.layer.renderOrder - 1
  hair.layer.parent.add(layer)
  return (active, shadows, angled, rows) => {
    field.hairShadow.value = Number(shadows)
    hair.layer.material = active ? sub : original
    hair(true, true, angled, rows)
    body.material = active ? updated : shell
    face.material = active ? receiver : skin
    layer.visible = active
    layer.material.uniforms.heightPx.value = rows
    layer.material.uniforms.rake.value = Number(angled)
  }
}
