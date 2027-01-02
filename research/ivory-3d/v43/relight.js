// Preserve the V4 scatter calculation and its two lights. Vary the amount
// of reflected light independently from the diffuse skin colour.
const skinResponse = `
float jaw=bell(vec2(abs(p.x),p.y),vec2(61.,129.),vec2(41.,34.));
float noseFill=bell(p,vec2(1.,75.),vec2(21.,11.));
float temple=bell(p,vec2(80.,58.),vec2(36.,38.));
float gloss=texture2D(roughnessMap,vRoughnessMapUv).g;
float matte=smoothstep(.54,.68,gloss);
float localFill=(.095*jaw+.265*noseFill+.055*temple)*clearSkin*inner;
irr+=localFill*vec3(1.,.97,.91)*mix(1.,.6,rake);
shine*=1.-inner*clearSkin*min(.72,.44*oil+.46*blush+.22*matte);
`

// Analytic corneal surface in the levelled head frame. Reflect a soft
// rounded source and the dim blue fill. All rays are in world space,
// so a camera orbit moves the catchlight across the iris, not the gaze.
const cornea = `
vec2 level=mat2(.97412,.22603,-.22603,.97412)*Q.xy;
vec2 center=level.x<0.?vec2(-57.7,-1.):vec2(62.2,0.);
vec2 offset=level-center;
float radius=length(offset);
float aperture=inner*(1.-smoothstep(.265,.51,gloss))*(1.-smoothstep(18.,24.,radius));
float pixelSpan=length(fwidth(offset));
if(aperture>.001){
  vec2 xy=mat2(.97412,.22603,.22603,-.97412)*offset;
  vec2 curve=xy/(17.5+4.*smoothstep(11.,21.,radius));
  vec3 optical=normalize(vec3(curve,sqrt(max(.06,1.-dot(curve,curve)))));
  vec3 ray=reflect(-view,optical);
  vec3 lampDir=normalize(mix(vec3(.31,.39,1.),vec3(-.98,.48,.52),rake));
  vec3 across=normalize(cross(vec3(0.,1.,0.),lampDir));
  vec3 vertical=cross(lampDir,across);
  vec2 coord=vec2(dot(ray,across),dot(ray,vertical));
  vec2 edge=abs(coord)/vec2(.177,.16);
  float box=length(edge);
  float aa=clamp(pixelSpan*.185,.04,1.5);
  float panelHit=(1.-smoothstep(.62-aa,1.37+aa,box))*smoothstep(.6,.88,dot(ray,lampDir));
  float glare=lobe(ray,lampDir,32.);
  float fillHit=lobe(ray,normalize(vec3(-.79,.27,1.)),102.);
  float facing=clamp(dot(optical,view),0.,1.);
  float fresnel=.025+.975*pow(1.-facing,5.);
  // The roof of the light tent is broken up by the reflected lashes.
  float lash=sin(77.*ray.x+6.*ray.y+3.*sin(11.*ray.x))*.5+.5;
  float shadeLid=smoothstep(.31,.66,ray.y)*(.45+lash*.47)*(1.-smoothstep(.24,.95,pixelSpan));
  float sideLight=lobe(vec3(abs(ray.x),ray.y,ray.z),normalize(vec3(.92,.32,.31)),72.);
  float skylight=smoothstep(-.07,.36,ray.y)*(1.-smoothstep(.32,.82,ray.y));
  float reflection=(.356*panelHit+.124*glare+.041*fillHit+.014*skylight+.135*sideLight);
  reflection*=mix(.67,1.,visiblePanel)*min(1.63,fresnel/.025)*(1.-shadeLid);
  reflection*=smoothstep(.04,.40,facing)*(1.-smoothstep(9.,12.2,radius));
  float caustic=bell(offset,vec2(mix(-2.8,4.6,rake),5.),vec2(5.3,3.1));
  vec3 under=baseRGB*(.95+.08*panel+.29*caustic);
  vec3 reflected=reflection*vec3(.84,.92,1.)+vec3(.003,.004,.006)*(.55+fresnel);
  outgoingLight=mix(outgoingLight,under+reflected,aperture);
}
`

// The approved GLB already contains the calibrated face maps.
export function relight(scene) {
  const mat = findFace(scene)
  if (!mat?.map || !mat.roughnessMap) throw Error('未找到 Ivory 面部材质')
  const compile = mat.onBeforeCompile
  mat.customProgramCacheKey = () => 'ivory43-portrait'
  mat.onBeforeCompile = (shader) => {
    compile(shader)
    const light = 'vec3 skinRGB=pigment*irr+shine;',
      end = 'outgoingLight=roll(outgoingLight);'
    if (!shader.fragmentShader.includes(light) || !shader.fragmentShader.includes(end))
      throw Error('未找到 V4 面部光照')
    shader.fragmentShader = shader.fragmentShader
      .replace(light, skinResponse + light)
      .replace(end, cornea + end)
  }
}
function findFace(scene) {
  let face
  scene.traverse((item) => {
    if (item.material?.name === 'Ivory | face') face = item.material
  })
  return face
}
