import { writeFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { filename, readBlock } from './asset.mjs'

const out = process.argv[2] ?? filename
writeFileSync(out, gunzipSync(readBlock('model')), { flag: 'wx' })
console.log('Exported', out)
