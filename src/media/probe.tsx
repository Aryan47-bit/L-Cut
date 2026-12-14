export const codec = [
  'video/mp4;codecs=avc1.42E01E,mp4a.40.2',
  'video/webm;codecs=vp8,opus',
  'video/webm;codecs=vp9,opus',
].find((x) => window.MediaRecorder?.isTypeSupported(x))
const video = document.createElement('video')
export function Probe() {
  return (
    <details>
      <summary>Capabilities</summary>
      <p>
        IndexedDB · {typeof indexedDB !== 'undefined' ? 'available' : 'missing'}
      </p>
      <p>
        Canvas filters ·{' '}
        {typeof document.createElement('canvas').getContext('2d')?.filter ===
        'string'
          ? 'available'
          : 'missing'}
      </p>
      <p>Recorder · {codec || 'unavailable'}</p>
      {['video/mp4', 'video/webm', 'audio/mpeg'].map((t) => (
        <p key={t}>
          {t} · {video.canPlayType(t) || 'unsupported'}
        </p>
      ))}
      <p>Person model · not installed</p>
    </details>
  )
}
