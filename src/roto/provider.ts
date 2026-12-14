export async function provider() {
  const { FilesetResolver, ImageSegmenter } =
    await import('@mediapipe/tasks-vision')
  const files = await FilesetResolver.forVisionTasks('/models')
  const model = await ImageSegmenter.createFromOptions(files, {
    baseOptions: { modelAssetPath: '/models/person.tflite', delegate: 'CPU' },
    runningMode: 'IMAGE',
    outputConfidenceMasks: true,
    outputCategoryMask: false,
  })
  const labels = model.getLabels()
  if (labels.length !== 1 || labels[0] !== 'selfie') {
    model.close()
    throw Error('Unexpected labels: ' + labels.join(','))
  }
  return {
    labels,
    dispose: () => model.close(),
    segment(canvas: HTMLCanvasElement) {
      const result = model.segment(canvas)
      try {
        const mask = result.confidenceMasks?.[0]
        if (!mask || result.confidenceMasks?.length !== 1)
          throw Error('Expected one selfie confidence mask')
        const data = mask.getAsFloat32Array()
        if (data.some((x) => !Number.isFinite(x)))
          throw Error('Invalid model output')
        return {
          width: mask.width,
          height: mask.height,
          alpha: Uint8ClampedArray.from(data, (x) => x * 255),
        }
      } finally {
        result.close()
      }
    },
  }
}
