import { mkdir, copyFile, readFile, writeFile } from 'node:fs/promises'
import { createHash } from 'node:crypto'
const folder = 'public/models/'
await mkdir(folder, { recursive: true })
for (const ext of ['js', 'wasm']) {
  const file = 'vision_wasm_internal.' + ext
  await copyFile(
    'node_modules/@mediapipe/tasks-vision/wasm/' + file,
    folder + file,
  )
}
const path = folder + 'person.tflite'
const url =
  'https://storage.googleapis.com/mediapipe-models/image_segmenter/selfie_segmenter/float16/1/selfie_segmenter.tflite'
const local = await readFile(path).catch((error) => {
  if (error.code !== 'ENOENT') throw error
  return null
})
const download =
  process.argv.includes('--download') ||
  (!local && process.argv.includes('--ensure'))
let bytes = local
if (download) {
  const res = await fetch(url, { signal: AbortSignal.timeout(30000) })
  if (!res.ok) throw Error('Model download failed: HTTP ' + res.status)
  bytes = Buffer.from(await res.arrayBuffer())
}
if (!bytes) throw Error('Run node scripts/model.mjs --download')
if (
  createHash('sha256').update(bytes).digest('hex') !==
  '191ac9529ae506ee0beefa6b2c945a172dab9d07d1e802a290a4e4038226658b'
)
  throw Error('Invalid model checksum')
if (download) await writeFile(path, bytes)
console.log('Verified MediaPipe Selfie Segmenter float16 v1')
