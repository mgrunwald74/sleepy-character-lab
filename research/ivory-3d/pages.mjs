import { createHash } from 'node:crypto'
import { copyFileSync, mkdirSync, writeFileSync } from 'node:fs'

const dist = new URL('./dist/', import.meta.url)
const chunkSize = 8 * 1024 * 1024

// Split the compressed payload. Each stream must be reassembled in this order before inflation.
export function writeParts(blocks, root = dist) {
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

export function writeSite(html) {
  const meta = `
    <meta name="description" content="Ivory V4.6 · 拖动探索 360° 角色模型，自由切换镜头、光照与灰模。">
    <meta property="og:title" content="Ivory · V4.6 · 3D 环绕">
    <meta property="og:image" content="https://sleepy-ivory.pages.dev/cover.jpg">
    <meta name="twitter:card" content="summary_large_image">
    <style>
      #loading {
        background: #f2efea;
        grid-template: minmax(0, 460px) auto auto / min(100%, 420px);
        padding: 24px;
      }
      #loading::before {
        content: '';
        justify-self: center;
        aspect-ratio: 9 / 16;
        height: 100%;
        max-width: 100%;
        background: center / cover no-repeat url(cover.jpg);
        mask-image: radial-gradient(ellipse 52% 56% at 50% 43%, black 70%, transparent 100%);
      }
      #loading span { overflow-wrap: anywhere; font-variant-numeric: tabular-nums; }
    </style>`
  copyFileSync(new URL('cover.jpg', import.meta.url), new URL('cover.jpg', dist))
  writeFileSync(new URL('index.html', dist), html.replace('</style>', '</style>' + meta))
  writeFileSync(
    new URL('_headers', dist),
    '/assets/*\n  Cache-Control: public, max-age=31536000, immutable\n',
  )
}
