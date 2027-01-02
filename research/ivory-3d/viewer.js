import * as T from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { makeStudio } from './v4/studio.js'
import { prepareCrop } from './v41/crop.js'
import { installHair } from './v41/hair.js'
import { relight } from './v43/relight.js'
import { softenBrows } from './v43/brows.js'
import { installGroom } from './v44/material.js'
import { installOptics } from './v46/optics.js'

const $ = (s) => document.querySelector(s),
  all = (s) => document.querySelectorAll(s)
const stage = $('#stage'),
  canvas = $('canvas'),
  loading = $('#loading')
const shotDefs = {
  all: [0.583, 1.29, 0.41],
  portrait: [0.9, 0.61, 0.394],
  face: [1.071, 0.208, 0.193],
  eyes: [1.072, 0.075, 0.099, -0.009, 0.039],
  mouth: [1.041, 0.064, 0.081, 0, 0.041],
  nose: [1.057, 0.064, 0.078, -0.0048, 0.0465],
  detail: [1.063, 0.126, 0.131, -0.005, 0.021],
  feet: [0.059, 0.144, 0.239, 0.033, 0.044, 0.19],
  near: [0.035, 0.086, 0.114, 0.091, 0.097, 0.265],
  far: [0.032, 0.086, 0.114, -0.02, 0.004, 0.265],
  cuff: [0.745, 0.261, 0.366, -0.005, 0.042],
  back: [0.584, 1.29, 0.41],
}
let shot = 'face',
  yaw = 0,
  pitch = 0,
  zoom = 1,
  pan = 0,
  spin = false,
  frame = 0,
  last = 0,
  ready = false
let W, H, gl, camera, scene
const loader = new GLTFLoader()
let studio, groom, crop
const clay = new T.MeshStandardMaterial({ color: 0xbcb9b6, roughness: 0.84 })
const ribbons = []
let angled = false,
  gray = false
$('#clay').onclick = () => {
  gray = !gray
  $('#clay').setAttribute('aria-pressed', gray)
  draw()
}
$('#light').onclick = () => {
  if (!ready) return
  angled = !angled
  $('#light span').textContent = angled ? '侧光' : '柔光'
  draw()
}
const tick = () => new Promise((r) => requestAnimationFrame(() => r()))
function unpack(s) {
  const el = $('#' + s),
    data = el.textContent.trim()
  const buf = new Uint8Array((data.length / 4) * 3)
  let off = 0
  for (let start = 0; start < data.length; start += 262144) {
    let chunk = atob(data.slice(start, start + 262144))
    for (let k = 0; k < chunk.length; k++) buf[off++] = chunk.charCodeAt(k)
  }
  el.remove()
  return buf.subarray(0, off)
}
// The offline build folds IVORY_PARTS to null and keeps its base64 payload in the page.
let received = 0
const total =
  IVORY_PARTS &&
  Object.values(IVORY_PARTS)
    .flat()
    .reduce((sum, [, n]) => sum + n, 0)
async function fetchPart([path, size]) {
  for (let attempt = 0; ; attempt++) {
    try {
      const response = await fetch(path, { cache: attempt ? 'reload' : 'default' })
      if (!response.ok) throw new Error('HTTP ' + response.status)
      const bytes = await response.arrayBuffer()
      if (bytes.byteLength !== size) throw new Error('资源不完整')
      received += size
      if (!$('#loading i').hidden)
        $('#loading span').textContent =
          '正在载入 3D 模型 · ' + Math.floor((100 * received) / total) + '%'
      return bytes
    } catch (error) {
      if (attempt) throw error
    }
  }
}
async function inflate(name) {
  const parts = IVORY_PARTS ? await Promise.all(IVORY_PARTS[name].map(fetchPart)) : [unpack(name)]
  return new Uint8Array(
    await new Response(
      new Blob(parts).stream().pipeThrough(new DecompressionStream('gzip')),
    ).arrayBuffer(),
  )
}
async function start() {
  gl = new T.WebGLRenderer({
    canvas,
    antialias: true,
    alpha: true,
    powerPreference: 'high-performance',
    preserveDrawingBuffer: true,
  })
  gl.setClearColor(0, 0)
  gl.outputColorSpace = T.SRGBColorSpace
  camera = new T.OrthographicCamera(-1, 1, 1, -1, 0.01, 10)
  gl.debug.onShaderError = (ctx, program, vs, fs) => {
    loading.hidden = false
    $('#loading i').hidden = true
    $('#loading span').textContent =
      '材质载入失败 ' +
      (ctx.getShaderInfoLog(vs) || ctx.getShaderInfoLog(fs) || ctx.getProgramInfoLog(program))
    ready = false
  }
  canvas.addEventListener('webglcontextlost', () => {
    ready = false
    loading.hidden = false
    $('#loading i').hidden = true
    $('#loading span').textContent = '图形上下文已丢失，请刷新页面重新载入。'
  })
  await tick()
  const [data, transport, shade, flow] = await Promise.all(
    ['model', 'transport', 'shade', 'flow'].map(inflate),
  )
  const save = $('#save')
  save.onclick = () => {
    const link = document.createElement('a')
    link.download = 'Ivory-Refined-V4.6.glb'
    link.href = URL.createObjectURL(new Blob([data], { type: 'model/gltf-binary' }))
    link.click()
    setTimeout(() => URL.revokeObjectURL(link.href), 60000)
  }
  save.disabled = false
  $('#loading span').textContent = '正在准备材质与灯光'
  await tick()
  const model = await loader.parseAsync(data.buffer, '')
  model.scene.traverse((item) => {
    if (item.material)
      for (let key of ['map', 'normalMap', 'roughnessMap', 'metalnessMap'])
        if (item.material[key])
          item.material[key].anisotropy = Math.min(gl.capabilities.getMaxAnisotropy(), 4)
  })
  studio = makeStudio(model.scene, transport.buffer, shade)
  scene = studio.scene
  relight(scene)
  const hair = installHair(scene, flow)
  hair(true, true, false, 1)
  softenBrows(scene)
  groom = installGroom(scene, hair)
  // Groom activates the shadow receiver used by the V4.6 eye material.
  groom(true, true, false, 1)
  installOptics(scene)
  crop = prepareCrop(scene)
  scene.traverse((o) => {
    if (o.isMesh && o.geometry.attributes.strandDir) ribbons.push(o)
  })
  ready = true
  resize()
  refresh()
  await tick()
  loading.hidden = ready
}
function refresh() {
  for (const b of all('[data-shot]')) b.setAttribute('aria-pressed', b.dataset.shot === shot)
  $('#play').setAttribute('aria-pressed', spin)
  $('#play span').textContent = spin ? '暂停旋转' : '自动旋转'
  $('#play').setAttribute('aria-label', $('#play span').textContent)
  $('#playIcon').setAttribute('d', spin ? 'M8 4v16M16 4v16' : 'M6 4l14 8-14 8z')
  draw()
}
function draw() {
  if (ready && !frame) frame = requestAnimationFrame(paint)
}
function paint(time = performance.now()) {
  frame = 0
  if (spin && last) yaw += Math.max(0, Math.min(115, time - last)) * 0.000385
  last = time
  const [cy, h, w, tx = 0, tz = 0] = shotDefs[shot]
  const deg = Math.round((yaw * 180) / Math.PI),
    angle = ((deg % 360) + 360) % 360
  for (const button of all('[data-dir]')) {
    const active = angle === (+button.dataset.dir + 360) % 360
    if (button.getAttribute('aria-pressed') !== String(active))
      button.setAttribute('aria-pressed', active)
  }
  $('#angle').textContent =
    angle === 0
      ? '0°'
      : angle === 180
        ? '180°'
        : angle > 180
          ? 360 - angle + '° →'
          : '← ' + angle + '°'
  $('#needle').setAttribute('transform', 'rotate(' + angle + ' 14 14)')
  const height = Math.max(h, (w * H) / W) / zoom
  const y = cy + pan
  camera.position.set(
    tx + Math.sin(yaw) * Math.cos(pitch) * 2,
    y + Math.sin(pitch) * 2,
    tz + Math.cos(yaw) * Math.cos(pitch) * 2,
  )
  camera.lookAt(tx, y, tz)
  camera.top = height / 2
  camera.bottom = -camera.top
  camera.left = (-height * W) / H / 2
  camera.right = -camera.left
  camera.updateProjectionMatrix()
  studio.adjust(angled, 1)
  groom(true, true, angled, canvas.height)
  for (const ribbon of ribbons) ribbon.visible = !gray
  scene.overrideMaterial = gray ? clay : null
  crop(camera)
  gl.render(scene, camera)
  if (spin && ready) draw()
}
function resize() {
  if (ready) {
    W = stage.clientWidth
    H = stage.clientHeight
    const dpr = Math.min(1.8, Math.max(1.25, devicePixelRatio || 1))
    gl.setSize(2 * Math.ceil((W * dpr) / 2), Math.round(H * dpr), false)
    canvas.style.width = W + 'px'
    canvas.style.height = H + 'px'
    draw()
  }
}
function stop() {
  if (spin) {
    spin = false
    refresh()
  }
}
function change(s) {
  stop()
  const keep =
    s !== shot &&
    ['face', 'detail', 'nose', 'mouth', 'eyes'].includes(shot) &&
    ['face', 'detail', 'nose', 'mouth', 'eyes'].includes(s)
  shot = s
  zoom = 1
  pan = 0
  if (!keep) yaw = s === 'back' ? Math.PI : 0
  pitch = shotDefs[s][5] ?? 0
  refresh()
}
for (const b of all('[data-dir]'))
  b.onclick = () => {
    stop()
    if (shot === 'back') {
      shot = 'all'
      pitch = 0
    }
    yaw = (Number(b.dataset.dir) * Math.PI) / 180
    refresh()
  }
for (const b of all('[data-shot]')) b.onclick = () => change(b.dataset.shot)
$('#reset').onclick = () => change(shot)
$('#play').onclick = () => {
  spin = !spin
  last = 0
  refresh()
}
addEventListener('keydown', (e) => {
  if (e.altKey || e.metaKey || e.ctrlKey) return
  if (e.code === 'Space') {
    e.preventDefault()
    if (!e.repeat) $('#play').click()
  }
  if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
    stop()
    yaw += e.key === 'ArrowLeft' ? Math.PI / 36 : -Math.PI / 36
    draw()
  }
})
const pts = new Map(),
  distance = () => {
    const [a, b] = pts.values()
    return Math.hypot(a.x - b.x, a.y - b.y)
  }
function mag(f) {
  zoom = Math.max(0.57, Math.min(5, zoom * f))
}
canvas.onpointerdown = (e) => {
  canvas.setPointerCapture(e.pointerId)
  pts.set(e.pointerId, { x: e.clientX, y: e.clientY })
  stop()
  $('.hint').style.opacity = 0
}
canvas.onpointermove = (e) => {
  let pt = pts.get(e.pointerId)
  if (!pt) return
  const old = pts.size === 2 ? distance() : 0,
    dx = e.clientX - pt.x,
    dy = e.clientY - pt.y
  pt.x = e.clientX
  pt.y = e.clientY
  if (pts.size === 2 && old) mag(distance() / old)
  else if (e.shiftKey || e.buttons === 2) pan += ((dy / H) * shotDefs[shot][1]) / zoom
  else {
    yaw -= dx * 0.009
    pitch = Math.min(1.18, Math.max(-1.18, pitch + dy * 0.006))
  }
  draw()
}
canvas.onpointercancel =
  canvas.onpointerup =
  canvas.onlostpointercapture =
    (e) => pts.delete(e.pointerId)
canvas.oncontextmenu = (e) => e.preventDefault()
canvas.addEventListener(
  'wheel',
  (e) => {
    e.preventDefault()
    mag(Math.exp(-e.deltaY * 0.0015))
    draw()
  },
  { passive: false },
)
addEventListener('resize', resize)
refresh()
start().catch((e) => {
  console.error(e)
  $('#loading i').hidden = true
  $('#loading span').textContent = '无法载入，请用支持 WebGL 2 的桌面浏览器打开。 ' + e.message
})
