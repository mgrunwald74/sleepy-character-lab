import { download, inflate, fetchScene } from './network.js'
import { MeshoptDecoder } from 'meshoptimizer/meshopt_decoder.module.js'

const $ = (s) => document.querySelector(s)
const hd = new URLSearchParams(location.search).get('hd') === '1'
const mib = (n) => (n / 1048576).toFixed(1)
const save = $('#save')

export function saveGLB(data) {
  const link = document.createElement('a')
  link.download = 'Ivory-Refined-V4.6.glb'
  link.href = URL.createObjectURL(new Blob([data], { type: 'model/gltf-binary' }))
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 60000)
}

export function offerDownload(parts, original) {
  const label = save.innerHTML
  save.disabled = false
  save.title = original ? '保存 V4.6 原始模型' : '下载原版 GLB，需额外传输约 67 MiB'
  save.onclick = async () => {
    if (original) return saveGLB(original)
    save.disabled = true
    try {
      const chunks = await download(parts, (bytes, total, retrying) => {
        save.textContent = (retrying ? '重试 ' : 'GLB ') + Math.floor((100 * bytes) / total) + '%'
      })
      const glb = await inflate(chunks)
      const hash = await crypto.subtle.digest('SHA-256', glb)
      if (
        Array.from(new Uint8Array(hash), (n) => n.toString(16).padStart(2, '0')).join('') !==
        IVORY_PARTS.digest
      )
        throw Error('GLB 校验失败')
      saveGLB(glb)
      save.innerHTML = label
    } catch (e) {
      console.error(e)
      save.textContent = '重试下载'
    } finally {
      save.disabled = false
    }
  }
}

export async function onlineScene(loader) {
  const label = $('#loading span'),
    meter = $('#meter')
  if (!window.DecompressionStream) throw Error('请使用支持解压的新版浏览器')
  if (!hd) loader.setMeshoptDecoder(MeshoptDecoder)
  let last = '',
    time = 0
  const model = await fetchScene(hd ? IVORY_PARTS.full : IVORY_PARTS.web, (n, total, retry) => {
    const now = performance.now()
    if (!retry && n && n !== total && now - time < 60) return
    time = now
    const message =
      (retry ? '网络较慢，正在重试' : '正在载入 3D') +
      ' · ' +
      Math.floor((n * 100) / total) +
      '% · ' +
      mib(n) +
      ' / ' +
      mib(total) +
      ' MiB'
    if (last !== message) {
      label.textContent = last = message
      meter.value = n / total
    }
  })
  offerDownload(IVORY_PARTS.full.model, hd ? model[0] : null)
  return model
}
