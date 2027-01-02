// Inline bootstrap. The turntable works while the renderer is still being downloaded.
const orbit = document.querySelector('#orbit')
const loading = document.querySelector('#loading')
const hd = new URLSearchParams(location.search).get('hd') === '1'
const mode = document.querySelector('#quality')
mode.textContent = hd ? '轻量' : '高清'
mode.href = hd ? './' : '?hd=1'
mode.title = hd ? '切换至轻量 3D' : '加载原版 3D（约 69 MiB）'
document.querySelector('#retry').onclick = () => location.reload()
let x,
  angle = 0
function turn(deg) {
  angle = deg
  orbit.dataset.deg = String(deg)
  const frame = ((Math.round(deg / 10) % 36) + 36) % 36
  orbit.style.backgroundPosition = (frame % 6) * 20 + '% ' + Math.floor(frame / 6) * 20 + '%'
}
loading.onpointerdown = (e) => {
  if (e.target.closest('button,a')) return
  x = e.clientX
  loading.setPointerCapture(e.pointerId)
}
loading.onpointermove = (e) => {
  if (x == null || !loading.hasPointerCapture(e.pointerId)) return
  turn(angle - (e.clientX - x) * 0.9)
  x = e.clientX
}
loading.onlostpointercapture = () => {
  x = null
}
for (const button of document.querySelectorAll('[data-dir]')) {
  button.addEventListener('click', () => {
    if (!loading.hidden) turn(Number(button.dataset.dir))
  })
}
window.addEventListener(
  'error',
  (event) => {
    if (event.target?.id === 'renderer') {
      document.querySelector('#loading span').textContent = '3D 查看器下载失败'
      document.querySelector('#retry').hidden = false
      document.querySelector('#meter').hidden = true
    }
  },
  true,
)
// If the renderer script itself stalls, keep the preview live and offer a fresh request.
const slow = setTimeout(() => {
  if (loading.hidden) return
  document.querySelector('#loading span').textContent = '3D 查看器下载较慢，仍可拖动预览'
  document.querySelector('#retry').hidden = false
}, 20000)
function done(event) {
  if (event.target?.id !== 'renderer') return
  clearTimeout(slow)
  if (event.type === 'load' && !document.querySelector('#loading i').hidden)
    document.querySelector('#retry').hidden = true
}
window.addEventListener('load', done, true)
window.addEventListener('error', done, true)
