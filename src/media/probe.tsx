import { useState } from 'react'
import { Cpu } from 'lucide-react'

const CANDIDATE_CODECS = [
  'video/mp4;codecs=avc1.42E01E,mp4a.40.2',
  'video/webm;codecs=vp9,opus',
  'video/webm;codecs=vp8,opus',
] as const

export const supportedCodecs = () =>
  CANDIDATE_CODECS.filter((x) => window.MediaRecorder?.isTypeSupported(x))

export const codec = CANDIDATE_CODECS.find((x) =>
  window.MediaRecorder?.isTypeSupported(x),
)

const video = document.createElement('video')

export function Probe() {
  const [status, S] = useState('Unchecked')
  async function check() {
    S('Loading…')
    try {
      const m = await (await import('../roto/provider')).provider()
      m.dispose()
      S('Ready · selfie v1 CPU')
    } catch {
      S('Unavailable · run model setup')
    }
  }
  return (
    <details className="sys-details">
      <summary>
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
          <Cpu style={{ width: 13, height: 13 }} /> Capabilities
        </span>
        <span className="panel-meta">{codec ? 'Ready' : 'Check'}</span>
      </summary>
      <div className="sys-details-body">
        <div className="sys-kv">
          <span>IndexedDB</span>
          <span>
            {typeof indexedDB !== 'undefined' ? 'available' : 'missing'}
          </span>
        </div>
        <div className="sys-kv">
          <span>Canvas filters</span>
          <span>
            {typeof document.createElement('canvas').getContext('2d')?.filter ===
            'string'
              ? 'available'
              : 'missing'}
          </span>
        </div>
        <div className="sys-kv">
          <span>Recorder</span>
          <span>{codec || 'unavailable'}</span>
        </div>
        {['video/mp4', 'video/webm', 'audio/mpeg'].map((t) => (
          <div className="sys-kv" key={t}>
            <span>{t}</span>
            <span>{video.canPlayType(t) || 'unsupported'}</span>
          </div>
        ))}
        <div className="sys-kv" style={{ marginTop: 2 }}>
          <span>Person model · {status}</span>
          <button
            type="button"
            style={{ height: 22, padding: '0 7px', fontSize: 11 }}
            onClick={check}
          >
            Check model
          </button>
        </div>
      </div>
    </details>
  )
}
