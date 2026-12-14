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
const bytes = process.argv.includes('--download')
  ? Buffer.from(
      await (
        await fetch(
          'https://storage.googleapis.com/mediapipe-models/image_segmenter/selfie_segmenter/float16/1/selfie_segmenter.tflite',
        )
      ).arrayBuffer(),
    )
  : await readFile(path)
if (
  createHash('sha256').update(bytes).digest('hex') !==
  '191ac9529ae506ee0beefa6b2c945a172dab9d07d1e802a290a4e4038226658b'
)
  throw Error('Invalid model checksum')
if (process.argv.includes('--download')) await writeFile(path, bytes)
console.log('Verified MediaPipe Selfie Segmenter float16 v1')
