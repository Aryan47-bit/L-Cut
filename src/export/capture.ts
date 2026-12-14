import { codec } from '../media/probe'

export interface CaptureOptions {
  mimeType?: string
  videoBitsPerSecond?: number
}

export function capture(
  canvas: HTMLCanvasElement,
  bus: AudioNode,
  options: CaptureOptions = {},
) {
  const mimeType = options.mimeType || codec
  if (!mimeType || !canvas.captureStream) throw Error('Recording unsupported')
  if (
    window.MediaRecorder?.isTypeSupported &&
    !window.MediaRecorder.isTypeSupported(mimeType)
  ) {
    throw Error(`Codec "${mimeType}" is not supported in this browser`)
  }
  const dest = (bus.context as AudioContext).createMediaStreamDestination()
  const stream = canvas.captureStream(30)
  for (const track of dest.stream.getAudioTracks()) stream.addTrack(track)
  const chunks: Blob[] = []
  function release() {
    stream.getTracks().forEach((t) => t.stop())
    try {
      bus.disconnect(dest)
    } catch {
      // Ignore if already disconnected
    }
  }
  bus.connect(dest)
  try {
    const recorder = new MediaRecorder(stream, {
      mimeType,
      ...(options.videoBitsPerSecond
        ? { videoBitsPerSecond: options.videoBitsPerSecond }
        : {}),
    })
    let failed = false
    const result = new Promise<Blob>((resolve) => {
      recorder.ondataavailable = (e) => {
        if (e.data.size) chunks.push(e.data)
      }
      recorder.onerror = () => {
        failed = true
      }
      recorder.onstop = () => {
        release()
        resolve(new Blob(chunks, { type: recorder.mimeType || mimeType }))
      }
    })
    recorder.start()
    return async () => {
      if (recorder.state !== 'inactive') recorder.stop()
      const blob = await result
      if (failed || !blob.size) throw Error('Recorder failed')
      return blob
    }
  } catch (e) {
    release()
    throw e
  }
}

export function download(blob: Blob, name: string) {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 30000)
}
