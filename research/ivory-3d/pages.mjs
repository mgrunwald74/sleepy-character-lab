import { createHash } from 'node:crypto'
import { copyFileSync, mkdirSync, writeFileSync, readFileSync } from 'node:fs'

const dist = new URL('./dist/', import.meta.url)
function asset(name, bytes, root = dist) {
  const hash = createHash('sha256').update(bytes).digest('hex').slice(0, 20)
  const path = 'assets/' + hash + '-' + name
  writeFileSync(new URL(path, root), bytes)
  return path
}

// Split each compressed stream in order. Reuse the original immutable URLs for HD and GLB.
export function writeParts(blocks, root = dist, chunkSize = 8 * 1024 * 1024) {
  mkdirSync(new URL('assets/', root), { recursive: true })
  const parts = {}
  for (const [name, bytes] of Object.entries(blocks)) {
    parts[name] = []
    for (let start = 0; start < bytes.length; start += chunkSize) {
      const chunk = bytes.subarray(start, start + chunkSize)
      const hash = createHash('sha256').update(chunk).digest('hex').slice(0, 20)
      const path = `assets/${name}-${hash}.bin`
      writeFileSync(new URL(path, root), chunk)
      parts[name].push([path, chunk.length])
    }
  }
  return parts
}

export function writeSite(html, bundle) {
  const orbit = asset('orbit.webp', readFileSync(new URL('orbit.webp', import.meta.url)))
  const renderer = asset('viewer.js', bundle)
  const bootstrap = readFileSync(new URL('loading.js', import.meta.url), 'utf8')
  const meta = `
    <meta name="description" content="Ivory V4.6 · 拖动探索 360° 角色模型，自由切换镜头、光照与灰模。">
    <meta property="og:title" content="Ivory · V4.6 · 3D 环绕">
    <meta property="og:image" content="https://sleepy-ivory.pages.dev/cover.jpg">
    <meta name="twitter:card" content="summary_large_image">
    <link rel="preload" href="${orbit}" as="image">
    <style>
      #loading {
        background: #f2efea;
        grid-template: minmax(0, 340px) auto auto auto / min(100%, 350px);
        justify-items: center;
        padding: 14px;
        gap: 12px;
        touch-action: none;
        cursor: grab;
      }
      #loading:active {cursor:grabbing}
      #loading i {display:none}
      #orbit {
        aspect-ratio: 200 / 256;
        height: 100%;
        max-width: 100%;
        background: url(${orbit}) 0 0 / 600% 600% no-repeat;
        mask-image: radial-gradient(ellipse 52% 56% at 50% 43%, black 74%, transparent 100%);
      }
      #loading span { font-size: 13px; font-variant-numeric: tabular-nums; }
      #loading small { color: #68625f; letter-spacing: .09em; }
      #meter { width: min(210px,78%); height: 5px; accent-color: var(--blue); }
      #quality { color: var(--blue); text-decoration:none; padding:6px; font-size:12px; font-weight:600; }
      #retry { background: var(--blue); color: white; }
      @media (max-width: 420px) { #quality {padding: 4px;} header .tool {gap:2px} }
      @media (max-height: 510px) { #loading {gap: 6px; padding: 4px;} }
    </style>`
  const overlay = `<div id="loading" role="status">
    <div id="orbit"></div><small>环绕预览 · 左右拖动</small>
    <i></i><progress id="meter" max="1" aria-label="加载进度"></progress>
    <button id="retry" hidden>重新载入</button>
    <span>正在启动 3D 查看器</span>
  </div>`
  const index = html
    .replace('</style>', '</style>' + meta)
    .replace('<button id="clay"', '<a id="quality" href="?hd=1">高清</a><button id="clay"')
    .replace(/<div id="loading".*?<\/div>/, overlay)
    .replace(
      /<script>\s*__MAIN__\s*<\/script>/,
      () =>
        `<script>(()=>{${bootstrap}})()</script><script id="renderer" src="${renderer}" defer></script>`,
    )
  if (!index.includes('id="renderer"') || !index.includes('id="orbit"'))
    throw Error('Invalid Pages template')
  copyFileSync(new URL('cover.jpg', import.meta.url), new URL('cover.jpg', dist))
  writeFileSync(new URL('index.html', dist), index)
  writeFileSync(
    new URL('_headers', dist),
    '/\n  Cache-Control: no-cache\n/assets/*\n  Cache-Control: public, max-age=31536000, immutable\n',
  )
}
