import * as T from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
export function compare({
  shotDefs,
  initial = 'face',
  setup,
  captions,
  preserveAngle = [],
  initialFine = true,
  initialYaw = shotDefs[initial][6] ?? 0,
}) {
  const $ = (s) => document.querySelector(s),
    all = (s) => document.querySelectorAll(s)
  const stage = $('#stage'),
    canvas = $('canvas'),
    loading = $('#loading')

  let mode = innerWidth < 640 ? 'B' : 'AB',
    cut = 0.5,
    select,
    fine = initialFine
  let shot = initial,
    yaw = (initialYaw * Math.PI) / 180,
    pitch = shotDefs[initial][5] ?? 0,
    zoom = 1,
    pan = 0,
    spin = false,
    frame = 0,
    last = 0,
    ready = false
  let W, H, gl, camera
  const loader = new GLTFLoader()
  let angled = false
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
  async function inflate(name) {
    const payload = unpack(name)
    return new Uint8Array(
      await new Response(
        new Blob([payload]).stream().pipeThrough(new DecompressionStream('gzip')),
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
    canvas.addEventListener('webglcontextlost', () => {
      ready = false
      loading.hidden = false
      $('#loading i').hidden = true
      $('#loading span').textContent = '图形上下文已丢失，请刷新页面重新载入。'
    })
    gl.autoClear = false
    gl.outputColorSpace = T.SRGBColorSpace
    camera = new T.OrthographicCamera(-1, 1, 1, -1, 0.01, 10)
    await tick()
    const data = await inflate('model')
    $('#loading span').textContent = '正在准备材质与光照'
    await tick()
    const model = await loader.parseAsync(data.buffer, '')
    model.scene.traverse((item) => {
      if (item.material)
        for (let key of ['map', 'normalMap', 'roughnessMap', 'metalnessMap'])
          if (item.material[key])
            item.material[key].anisotropy = Math.min(gl.capabilities.getMaxAnisotropy(), 4)
    })
    select = await setup(model.scene, inflate, { gl, draw })
    gl.debug.onShaderError = (ctx, program, vs, fs) => {
      const problem =
        ctx.getShaderInfoLog(vs) || ctx.getShaderInfoLog(fs) || ctx.getProgramInfoLog(program)
      loading.hidden = false
      $('#loading span').textContent = '着色器编译失败 ' + problem
      ready = false
      $('#loading i').hidden = true
    }
    ready = true
    resize()
    refresh()
    await tick()
    loading.hidden = ready
  }
  function refresh() {
    stage.classList.toggle('pair', mode === 'AB')
    stage.classList.toggle('slide', mode === 'split')
    stage.style.setProperty('--cut', (mode === 'split' ? cut * 100 : 50) + '%')
    $('#old').hidden = mode === 'B'
    $('#new').hidden = mode === 'A'
    $('#divider').hidden = mode === 'A' || mode === 'B'
    $('#strands').disabled = mode === 'A' && !!captions
    $('#strands').setAttribute('aria-checked', fine)
    if (captions) $('#new span').textContent = fine ? captions[0] : captions[1]
    for (const btn of all('[data-mode]'))
      btn.setAttribute('aria-pressed', btn.dataset.mode === mode)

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
    const width = mode === 'AB' ? W / 2 : W
    const height = Math.max(h, (w * H) / width) / zoom
    const y = cy + pan
    camera.position.set(
      tx + Math.sin(yaw) * Math.cos(pitch) * 2,
      y + Math.sin(pitch) * 2,
      tz + Math.cos(yaw) * Math.cos(pitch) * 2,
    )
    camera.lookAt(tx, y, tz)
    camera.top = height / 2
    camera.bottom = -camera.top
    camera.left = (-height * width) / H / 2
    camera.right = -camera.left
    camera.updateProjectionMatrix()
    // Advance an optional interactive scene once, before either colour pass.
    select.frame?.(time, camera, mode, shot)
    gl.setScissorTest(false)
    gl.clear()
    gl.setScissorTest(true)
    const split = mode === 'split',
      both = mode === 'AB' || split
    const pixels = canvas.width,
      rows = canvas.height
    const mid = Math.round((split ? cut : 0.5) * pixels)
    function render(active, x, w) {
      const lens = select.camera?.(active, camera, mode, shot) ?? camera
      const scene = select(active, fine, angled, canvas.height, lens)
      gl.setViewport(split ? 0 : x, 0, split ? pixels : w, rows)
      gl.setScissor(x, 0, w, rows)
      gl.render(scene, lens)
    }
    if (both) {
      render(false, 0, mid)
      render(true, mid, pixels - mid)
    } else render(mode === 'B', 0, pixels)
    gl.setScissorTest(false)
    if (spin && ready) draw()
  }
  function resize() {
    if (ready) {
      W = Math.max(1, stage.clientWidth)
      H = Math.max(1, stage.clientHeight)
      const dpr = Math.min(1.8, Math.max(1.25, devicePixelRatio || 1))
      // Use an even drawing buffer for exactly aligned, equally wide viewports.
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
      shot !== s &&
      shotDefs[s][6] === undefined &&
      preserveAngle.includes(s) &&
      preserveAngle.includes(shot)
    shot = s
    zoom = 1
    pan = 0
    if (!keep) yaw = ((shotDefs[s][6] ?? (s === initial ? initialYaw : 0)) * Math.PI) / 180
    pitch = shotDefs[s][5] ?? 0
    refresh()
  }
  for (const b of all('[data-dir]'))
    b.onclick = () => {
      stop()
      yaw = (Number(b.dataset.dir) * Math.PI) / 180
      refresh()
    }
  for (const b of all('[data-shot]')) b.onclick = () => change(b.dataset.shot)
  function setCut(v) {
    cut = Math.max(0.05, Math.min(0.95, v))
    stage.style.setProperty('--cut', cut * 100 + '%')
    $('#grip').setAttribute('aria-valuenow', Math.round(cut * 100))
    draw()
  }
  const grip = $('#grip')
  grip.onpointerdown = (e) => {
    stop()
    grip.setPointerCapture(e.pointerId)
  }
  grip.onpointermove = (e) => {
    if (!grip.hasPointerCapture(e.pointerId)) return
    const rect = stage.getBoundingClientRect()
    setCut((e.clientX - rect.left) / rect.width)
  }
  grip.onkeydown = (e) => {
    if (!['ArrowLeft', 'ArrowRight'].includes(e.key)) return
    e.preventDefault()
    e.stopPropagation()
    setCut(cut + (e.key === 'ArrowRight' ? 0.025 : -0.025))
  }
  for (const b of all('[data-mode]'))
    b.onclick = () => {
      mode = b.dataset.mode
      refresh()
    }
  $('#strands').onclick = () => {
    fine = !fine
    refresh()
  }
  $('#reset').onclick = () => {
    setCut(0.5)
    change(shot)
  }
  $('#play').onclick = () => {
    spin = !spin
    last = 0
    refresh()
  }
  addEventListener('keydown', (e) => {
    if (e.altKey || e.metaKey || e.ctrlKey || !ready) return
    if (e.code === 'Space') {
      e.preventDefault()
      if (!e.repeat) {
        mode = mode === 'B' ? 'A' : 'B'
        refresh()
      }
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
    select?.down?.(e, pts.size)
    $('.help').style.opacity = 0
  }
  canvas.onpointermove = (e) => {
    let pt = pts.get(e.pointerId)
    if (!pt) return
    const old = pts.size === 2 ? distance() : 0,
      dx = e.clientX - pt.x,
      dy = e.clientY - pt.y
    pt.x = e.clientX
    pt.y = e.clientY
    if (select?.drag?.(e)) return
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
      (e) => {
        if (pts.delete(e.pointerId)) select?.up?.(e)
      }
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
    ready = false
    loading.hidden = false
    console.error(e)
    $('#loading i').hidden = true
    $('#loading span').textContent = '无法载入，请用支持 WebGL 2 的桌面浏览器打开。 ' + e.message
  })
}
