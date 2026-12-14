import { codec } from '../media/probe'
export function capture(canvas: HTMLCanvasElement, bus: AudioNode) {
  if (!codec || !canvas.captureStream) throw Error('Recording unsupported')
  const dest = (bus.context as AudioContext).createMediaStreamDestination()
  const stream = canvas.captureStream(30)
  stream.addTrack(dest.stream.getAudioTracks()[0])
  const chunks: Blob[] = []
  function release() {
    stream.getTracks().forEach((t) => t.stop())
    bus.disconnect(dest)
  }
  bus.connect(dest)
  try {
    const recorder = new MediaRecorder(stream, { mimeType: codec })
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
        resolve(new Blob(chunks, { type: recorder.mimeType }))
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
