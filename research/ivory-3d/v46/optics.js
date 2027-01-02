// The scan carries iris pigment on the sloping eyelid surface. Reconstruct the
// optical layer behind the opening, while keeping the lash line and the front
// reference. The lid mask, corneal reflection and light rig come from V4.3.
const iris = `
  // Carry the orthographic ray into Ivory's tilted eye frame. A bounded
  // slope approximates refraction at grazing incidence. The two centres
  // sit at different depths on the sculpted head.
  vec2 directionXY=mat2(.97412,.22603,.22603,-.97412)*view.xy;
  vec2 slope=directionXY*inversesqrt(1.75+1.65*view.z*view.z);
  float planeZ=level.x<0.?138.5:136.1;
  vec2 irisPoint=offset-slope*(Q.z-planeZ);
  float rIris=length(irisPoint)/11.85;
  float softnessIris=clamp(pixelSpan*.085,.083,.27);
  float edgeIris=1.-smoothstep(.96-softnessIris,1.+softnessIris,rIris);
  float pupilIris=1.-smoothstep(.31-softnessIris,.34+softnessIris,rIris);
  float radial=atan(irisPoint.y,irisPoint.x+.0001)+.045*sin(4.*rIris);
  float stroma=sin(43.*radial+sin(3.*radial))+.5*sin(77.*radial+4.*rIris);
  float grain=(1.-smoothstep(.34,1.33,pixelSpan))*smoothstep(.31,.6,rIris);
  float fleck=1.+.17*stroma*grain;
  float limbus=1.-.53*smoothstep(.74,.99,rIris);
  vec3 pigmentIris=vec3(.070,.038,.024)*fleck*limbus;
  pigmentIris=mix(pigmentIris,vec3(.008,.006,.008),pupilIris);
  pigmentIris*=.41+.68*smoothstep(-8.,6.,irisPoint.y);
  float socket=smoothstep(0.,.9,1.-abs(offset.x)/24.);
  float hood=smoothstep(-8.,4.,offset.y);
  vec3 white=vec3(.48,.406,.4)*(.40+.60*socket)*(.27+.73*hood);
  white=mix(white,baseRGB,smoothstep(12.5,17.5,radius));
  vec3 irisLayer=mix(white,pigmentIris,edgeIris);
  float incidence=smoothstep(.0,.45,length(view.xy));
  vec3 diffuseEye=mix(baseRGB,irisLayer,incidence);
`

export function installOptics(scene) {
  let eye
  scene.traverse(({ material }) => {
    if (material?.name === 'Ivory | face') eye = material
  })
  if (!eye) throw Error('未找到眼部材质')
  const compile = eye.onBeforeCompile
  eye.customProgramCacheKey = () => 'ivory46-optics'
  eye.onBeforeCompile = (shader) => {
    compile(shader)
    const before = 'vec3 under=baseRGB*'
    if (!shader.fragmentShader.includes(before)) throw Error('未找到角膜反射层')
    shader.fragmentShader = shader.fragmentShader.replace(before, iris + 'vec3 under=diffuseEye*')
  }
}
