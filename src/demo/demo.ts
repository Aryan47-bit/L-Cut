import { applyBatch, makeClip, type Command } from '../domain/editor'
import { probe } from '../media/source'
import {
  revision,
  save,
  storeSource,
  uuid,
  type Session,
  type Source,
} from '../persistence/store'

export const DEMO_PROMPTS = [
  'Isolate the subject and blur the background.',
  'Place the title behind the person.',
  'Add a smooth zoom over four seconds.',
  'Create a cinematic version on a new branch.',
  'Create a clean version with no background effects.',
] as const

export function buildDemoAudioWav(durationSec = 4.5, sampleRate = 22050): File {
  const numSamples = Math.floor(durationSec * sampleRate)
  const buffer = new ArrayBuffer(44 + numSamples * 2)
  const view = new DataView(buffer)
  const writeStr = (offset: number, s: string) => {
    for (let i = 0; i < s.length; i++) view.setUint8(offset + i, s.charCodeAt(i))
  }
  writeStr(0, 'RIFF')
  view.setUint32(4, 36 + numSamples * 2, true)
  writeStr(8, 'WAVE')
  writeStr(12, 'fmt ')
  view.setUint32(16, 16, true)
  view.setUint16(20, 1, true)
  view.setUint16(22, 1, true)
  view.setUint32(24, sampleRate, true)
  view.setUint32(28, sampleRate * 2, true)
  view.setUint16(32, 2, true)
  view.setUint16(34, 16, true)
  writeStr(36, 'data')
  view.setUint32(40, numSamples * 2, true)

  for (let i = 0; i < numSamples; i++) {
    const t = i / sampleRate
    const beat = (t * 2) % 1
    const env = Math.exp(-beat * 3.5) * Math.min(1, t * 8) * Math.min(1, (durationSec - t) * 8)
    const chord =
      0.4 * Math.sin(2 * Math.PI * 220 * t) +
      0.3 * Math.sin(2 * Math.PI * 277.18 * t) +
      0.25 * Math.sin(2 * Math.PI * 329.63 * t) +
      0.15 * Math.sin(2 * Math.PI * 440 * t)
    const sample = Math.max(-1, Math.min(1, chord * env * 0.45))
    view.setInt16(44 + i * 2, Math.round(sample * 32767), true)
  }

  return new File([buffer], 'demo-ambient.wav', { type: 'audio/wav' })
}

export async function buildDemoSubjectVideo(
  onProgress?: (msg: string) => void,
): Promise<File> {
  const c = document.createElement('canvas')
  c.width = 640
  c.height = 360
  const ctx = c.getContext('2d')!
  const stream = c.captureStream(30)
  const ac = new AudioContext()
  await ac.resume().catch(() => {})
  const osc = ac.createOscillator()
  const gain = ac.createGain()
  const dest = ac.createMediaStreamDestination()
  osc.type = 'triangle'
  osc.frequency.value = 329.63
  gain.gain.value = 0.08
  osc.connect(gain)
  gain.connect(dest)
  osc.start()
  for (const track of dest.stream.getAudioTracks()) stream.addTrack(track)

  const mimeType =
    ['video/webm;codecs=vp8,opus', 'video/webm;codecs=vp9,opus', 'video/webm'].find(
      (m) => window.MediaRecorder?.isTypeSupported(m),
    ) || 'video/webm'

  const rec = new MediaRecorder(stream, { mimeType })
  const chunks: Blob[] = []
  rec.ondataavailable = (e) => {
    if (e.data.size) chunks.push(e.data)
  }
  const stopped = new Promise<void>((resolve) => {
    rec.onstop = () => resolve()
  })

  const durationMs = 4500
  const started = performance.now()
  rec.start()

  try {
    while (true) {
      const elapsed = performance.now() - started
      const u = Math.min(1, elapsed / durationMs)
      onProgress?.(`Building demo footage · ${Math.round(u * 100)}%`)

      // Studio backdrop with architectural grid and warm key light
      const bg = ctx.createLinearGradient(0, 0, 640, 360)
      bg.addColorStop(0, '#0f172a')
      bg.addColorStop(0.6, '#1e293b')
      bg.addColorStop(1, '#312e81')
      ctx.fillStyle = bg
      ctx.fillRect(0, 0, 640, 360)

      ctx.strokeStyle = 'rgba(148, 163, 184, 0.14)'
      ctx.lineWidth = 1
      for (let gx = 40; gx < 640; gx += 64) {
        ctx.beginPath()
        ctx.moveTo(gx, 0)
        ctx.lineTo(gx, 360)
        ctx.stroke()
      }
      ctx.fillStyle = '#090d16'
      ctx.fillRect(0, 292, 640, 68)

      // Walking figure moving across center (12%, 49%, 86% positions)
      const cx = 110 + u * 420
      const stride = Math.sin(u * Math.PI * 6)
      const bob = Math.abs(stride) * 5

      // Shadow
      ctx.fillStyle = 'rgba(0, 0, 0, 0.45)'
      ctx.beginPath()
      ctx.ellipse(cx, 304, 34, 8, 0, 0, Math.PI * 2)
      ctx.fill()

      // Legs
      ctx.strokeStyle = '#334155'
      ctx.lineWidth = 16
      ctx.lineCap = 'round'
      ctx.beginPath()
      ctx.moveTo(cx - 8, 222 - bob)
      ctx.lineTo(cx - 14 + stride * 26, 296)
      ctx.moveTo(cx + 8, 222 - bob)
      ctx.lineTo(cx + 14 - stride * 26, 296)
      ctx.stroke()

      // Torso jacket
      ctx.fillStyle = '#e2e8f0'
      ctx.beginPath()
      ctx.roundRect(cx - 28, 134 - bob, 56, 94, 16)
      ctx.fill()

      // Swinging arms
      ctx.strokeStyle = '#cbd5e1'
      ctx.lineWidth = 13
      ctx.beginPath()
      ctx.moveTo(cx - 26, 148 - bob)
      ctx.lineTo(cx - 38 - stride * 18, 212 - bob)
      ctx.moveTo(cx + 26, 148 - bob)
      ctx.lineTo(cx + 38 + stride * 18, 212 - bob)
      ctx.stroke()

      // Neck & head
      ctx.fillStyle = '#f1c27d'
      ctx.fillRect(cx - 9, 114 - bob, 18, 24)
      ctx.beginPath()
      ctx.arc(cx, 94 - bob, 26, 0, Math.PI * 2)
      ctx.fill()

      // Hair silhouette
      ctx.fillStyle = '#1e1b4b'
      ctx.beginPath()
      ctx.arc(cx, 88 - bob, 27, Math.PI, Math.PI * 2)
      ctx.fill()

      if (elapsed >= durationMs) break
      await new Promise((r) => requestAnimationFrame(r))
    }
  } finally {
    if (rec.state !== 'inactive') rec.stop()
    await stopped
    osc.stop()
    await ac.close().catch(() => {})
    stream.getTracks().forEach((t) => t.stop())
  }

  return new File(chunks, 'demo-subject.webm', { type: 'video/webm' })
}

export async function seedDemoWorkspace(
  session: Session,
  onProgress?: (msg: string) => void,
): Promise<{ session: Session; primaryClipId: string }> {
  onProgress?.('Generating demo audio & footage…')
  const wavFile = buildDemoAudioWav(4.5)
  const webmFile = await buildDemoSubjectVideo(onProgress)

  onProgress?.('Indexing demo assets…')
  const videoAsset: Source = await probe(webmFile)
  const audioAsset: Source = await probe(wavFile)
  await storeSource(videoAsset)
  await storeSource(audioAsset)

  const clipDur = Math.min(videoAsset.durationFrames ?? 120, 135)
  const videoClip = makeClip(uuid(), 'V1', 0, clipDur, videoAsset.id)
  const audioClip = makeClip(
    uuid(),
    'A1',
    0,
    Math.min(audioAsset.durationFrames ?? clipDur, clipDur),
    audioAsset.id,
  )
  const batch: Command[] = [
    { op: 'insertClip', clip: videoClip },
    { op: 'insertClip', clip: audioClip },
    { op: 'setAudio', clipId: audioClip.id, values: { gainDb: -6 } },
  ]

  const nextAssets = [...session.assets, videoAsset, audioAsset]
  const result = applyBatch(session.rev.snapshot, batch, nextAssets)
  const seededProject = { ...result.snapshot, name: 'Demo Sequence · Studio Walk' }
  const next = await save(
    { ...session, assets: nextAssets },
    revision(seededProject, [session.rev.id], batch, 'Baseline demo cut', 'demo'),
  )
  return { session: next, primaryClipId: videoClip.id }
}
