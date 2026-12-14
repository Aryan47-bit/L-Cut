import { uuid, type Source } from '../persistence/store'
export function waitFor(el: HTMLMediaElement, event: string) {
  return new Promise<void>((resolve, reject) => {
    const timer = setTimeout(fail, 10000)
    function cleanup() {
      clearTimeout(timer)
      el.removeEventListener(event, done)
      el.removeEventListener('error', fail)
    }
    function done() {
      cleanup()
      resolve()
    }
    function fail() {
      cleanup()
      reject(
        Error(
          'Cannot decode or seek. Try a short Chrome-compatible MP4 or WebM.',
        ),
      )
    }
    el.addEventListener(event, done)
    el.addEventListener('error', fail)
  })
}
export async function probe(file: File): Promise<Source> {
  if (file.size > 100 * 1024 ** 2) throw Error('100 MiB file limit')
  const kind = file.type.startsWith('image/')
    ? 'image'
    : file.type.startsWith('audio/')
      ? 'audio'
      : 'video'
  const a: Source = {
    kind,
    id: uuid(),
    name: file.name,
    mime: file.type,
    bytes: file.size,
    blob: file,
  }
  const url = URL.createObjectURL(file)
  const el = kind === 'image' ? new Image() : document.createElement('video')
  try {
    if (el instanceof HTMLImageElement) {
      el.src = url
      await el.decode()
      a.width = el.naturalWidth
      a.height = el.naturalHeight
    } else {
      el.preload = 'auto'
      el.src = url
      await waitFor(el, 'loadeddata')
      if (!isFinite(el.duration)) {
        el.currentTime = 1e6
        await waitFor(el, 'seeked')
        el.currentTime = 0
        await waitFor(el, 'seeked')
      }
      if (el.duration > 30 || !(el.duration >= 1 / 30))
        throw Error('Use a source between one frame and 30 seconds')
      a.durationFrames = Math.floor(el.duration * 30 + 1e-6)
      if (!el.videoWidth) {
        a.kind = 'audio'
        return a
      }
      a.kind = 'video'
      a.width = el.videoWidth
      a.height = el.videoHeight
    }
    const c = document.createElement('canvas')
    c.width = 160
    c.height = 90
    c.getContext('2d')!.drawImage(el, 0, 0, 160, 90)
    a.thumb = c.toDataURL('image/jpeg')
    return a
  } finally {
    el.removeAttribute('src')
    URL.revokeObjectURL(url)
  }
}
