import { useEffect, useState } from 'react'
import {
  applyCommand,
  end,
  type Project,
  type Command,
  type Asset,
  type Clip,
} from '../domain/editor'
import { uuid, type Source } from '../persistence/store'
import { Scissors, Trash2, Magnet, Plus, ZoomIn } from 'lucide-react'

type Props = {
  p: Project
  assets: Asset[]
  useFrame: () => number
  getFrame: () => number
  selected?: Clip
  select: (id: string) => void
  seek: (f: number) => void
  edit: (q: Command) => void
  disabled: boolean
}

const waveformCache = new Map<string, number[]>()
const waveformPending = new Set<string>()

function useWaveforms(assets: Asset[]) {
  const [, bump] = useState(0)

  useEffect(() => {
    let cancelled = false
    for (const a of assets) {
      if (a.kind !== 'audio' || waveformCache.has(a.id) || waveformPending.has(a.id))
        continue
      const blob = (a as Partial<Source>).blob
      if (!(blob instanceof Blob)) continue
      waveformPending.add(a.id)
      ;(async () => {
        try {
          const AC =
            window.AudioContext ||
            (window as unknown as { webkitAudioContext: typeof AudioContext })
              .webkitAudioContext
          if (!AC) return
          const ac = new AC()
          try {
            const buf = await ac.decodeAudioData(await blob.arrayBuffer())
            const ch = buf.getChannelData(0)
            const bars = 48
            const step = Math.max(1, Math.floor(ch.length / bars))
            const peaks: number[] = []
            let max = 0.001
            for (let i = 0; i < bars; i++) {
              let peak = 0
              const start = i * step
              const finish = Math.min(ch.length, start + step)
              for (let j = start; j < finish; j += Math.max(1, Math.floor(step / 16))) {
                const v = Math.abs(ch[j])
                if (v > peak) peak = v
              }
              if (peak > max) max = peak
              peaks.push(peak)
            }
            waveformCache.set(
              a.id,
              peaks.map((v) => Math.max(0.12, Math.min(1, v / max))),
            )
            if (!cancelled) bump((n) => n + 1)
          } finally {
            await ac.close().catch(() => {})
          }
        } catch {
          waveformCache.set(a.id, [])
        } finally {
          waveformPending.delete(a.id)
        }
      })()
    }
    return () => {
      cancelled = true
    }
  }, [assets])

  return waveformCache
}

function Playhead({ zoom, useFrame }: { zoom: number; useFrame: () => number }) {
  const f = useFrame()
  return <div className="head" style={{ left: 130 + zoom * f }} />
}

function SplitButton({
  selected,
  disabled,
  useFrame,
  edit,
}: {
  selected?: Clip
  disabled: boolean
  useFrame: () => number
  edit: (q: Command) => void
}) {
  const f = useFrame()
  return (
    <button
      type="button"
      title="Split (S)"
      disabled={
        disabled || !selected || f <= selected.start || f >= end(selected)
      }
      onClick={() =>
        selected &&
        edit({
          op: 'splitClip',
          clipId: selected.id,
          rightClipId: uuid(),
          timelineFrame: f,
        })
      }
    >
      <Scissors />
    </button>
  )
}

export function Timeline({
  p,
  assets,
  useFrame,
  getFrame,
  selected,
  select,
  seek,
  edit,
  disabled,
}: Props) {
  const [zoom, Z] = useState(4),
    [snap, S] = useState(true),
    [preview, P] = useState<{ c: Clip; bad: boolean }>()
  const waveforms = useWaveforms(assets)

  const tracks = [...p.tracks].sort((a, b) =>
    a.kind === b.kind
      ? a.kind === 'video'
        ? b.order - a.order
        : a.order - b.order
      : a.kind === 'video'
        ? -1
        : 1,
  )

  function drag(e: React.PointerEvent, c: Clip) {
    if (disabled || e.button) return
    select(c.id)
    const x = e.clientX,
      edge = (e.target as HTMLElement).dataset.edge
    let q: Command | undefined
    function move(ev: PointerEvent) {
      let delta = Math.round((ev.clientX - x) / zoom)
      const points = [
        getFrame(),
        0,
        ...p.clips.filter((i) => i !== c).flatMap((i) => [i.start, end(i)]),
      ]
      if (snap) {
        const edges =
          edge === 'left'
            ? [c.start]
            : edge === 'right'
              ? [end(c)]
              : [c.start, end(c)]
        const offset = edges
          .flatMap((v) => points.map((pt) => pt - v - delta))
          .sort((a, b) => Math.abs(a) - Math.abs(b))[0]
        if (Math.abs(offset) * zoom <= 6) delta += offset
      }
      const start = c.start + (edge === 'right' ? 0 : delta),
        trackId = edge
          ? c.trackId
          : (document
              .elementFromPoint(ev.clientX, ev.clientY)
              ?.closest<HTMLElement>('[data-track]')?.dataset.track ??
            c.trackId)
      const duration =
        c.duration + (edge === 'left' ? -delta : edge === 'right' ? delta : 0)
      q = edge
        ? {
            op: 'trimClip',
            clipId: c.id,
            newStart: start,
            newDuration: duration,
            newSourceIn: c.sourceIn + start - c.start,
          }
        : { op: 'moveClip', clipId: c.id, start, targetTrackId: trackId }
      let bad = false
      try {
        applyCommand(p, q, assets)
      } catch {
        bad = true
      }
      P({ c: { ...c, start, duration, trackId }, bad })
    }
    function up(ev: PointerEvent) {
      window.removeEventListener('pointermove', move)
      P(undefined)
      if (q && ev.type === 'pointerup') edit(q)
      window.removeEventListener('pointercancel', up)
      window.removeEventListener('pointerup', up)
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
    window.addEventListener('pointercancel', up)
  }

  function scrub(e: React.PointerEvent) {
    seek(
      Math.max(
        0,
        Math.min(
          899,
          Math.floor(
            (e.clientX - e.currentTarget.getBoundingClientRect().left) / zoom,
          ),
        ),
      ),
    )
  }

  return (
    <article className="timeline-panel">
      <div className="timeline-toolbar">
        <div className="timeline-tools">
          <span className="panel-title" style={{ marginRight: 4 }}>
            Timeline
          </span>
          <SplitButton
            selected={selected}
            disabled={disabled}
            useFrame={useFrame}
            edit={edit}
          />
          <button
            type="button"
            title="Delete"
            disabled={disabled || !selected}
            onClick={() =>
              selected && edit({ op: 'removeClip', clipId: selected.id })
            }
          >
            <Trash2 />
          </button>
          <button
            type="button"
            title="Snap"
            aria-pressed={snap}
            onClick={() => S(!snap)}
          >
            <Magnet />
          </button>
          <span className="v-divider" />
          {(['video', 'audio'] as const).map((kind) => (
            <button
              type="button"
              key={kind}
              disabled={disabled}
              onClick={() =>
                edit({
                  op: 'addTrack',
                  id: uuid(),
                  kind,
                  order: Math.max(...tracks.map((t) => t.order)) + 1,
                  label:
                    (kind === 'video' ? 'V' : 'A') +
                    (tracks.filter((t) => t.kind === kind).length + 1),
                })
              }
            >
              <Plus style={{ width: 12, height: 12 }} /> {kind}
            </button>
          ))}
        </div>

        <div className="timeline-zoom">
          <ZoomIn style={{ width: 13, height: 13 }} />
          <span>Zoom</span>
          <input
            aria-label="Timeline zoom"
            type="range"
            min="1"
            max="12"
            value={zoom}
            onChange={(e) => Z(+e.target.value)}
          />
          <span className="mono" style={{ minWidth: 26, textAlign: 'right' }}>
            {zoom}x
          </span>
        </div>
      </div>

      <div className="scroll">
        <div
          className="timeline-canvas"
          style={{ width: 900 * zoom + 130 }}
        >
          <div
            className="ruler"
            onPointerDown={(e) => {
              e.currentTarget.setPointerCapture(e.pointerId)
              scrub(e)
            }}
            onPointerMove={(e) => {
              if (e.buttons) scrub(e)
            }}
          >
            {Array.from({ length: 30 }, (_, i) => (
              <span key={i} style={{ width: 30 * zoom }}>
                {i}s
              </span>
            ))}
          </div>

          {tracks.map((t) => (
            <div className="lane" data-track={t.id} key={t.id}>
              <div className="label">
                <span className="track-id">
                  <span
                    className={
                      'track-kind-dot' +
                      (t.kind === 'audio' ? ' is-audio' : '')
                    }
                  />
                  {t.label}
                </span>
                <span className="track-flags">
                  {(['locked', 'muted', 'visible'] as const).map((k) => (
                    <button
                      type="button"
                      key={k}
                      title={t.label + ' ' + k}
                      aria-pressed={t[k]}
                      disabled={disabled}
                      onClick={() =>
                        edit({
                          op: 'setTrackFlags',
                          trackId: t.id,
                          flags: { [k]: !t[k] },
                        })
                      }
                    >
                      {k[0].toUpperCase()}
                    </button>
                  ))}
                </span>
              </div>

              {p.clips.map((orig) => {
                const active = preview?.c.id === orig.id,
                  c = active ? preview.c : orig
                if (c.trackId !== t.id) return null
                const asset =
                  c.kind === 'media'
                    ? (assets.find((a) => a.id === c.assetId) as
                        | (Asset & Partial<Source>)
                        | undefined)
                    : undefined
                const name = c.kind === 'title' ? c.title.text : asset?.name
                const widthPx = c.duration * zoom
                const peaks = asset ? waveforms.get(asset.id) : undefined
                const kfFrames = Array.from(
                  new Set(c.keyframes.map((k) => k.frame)),
                )

                return (
                  <button
                    type="button"
                    key={c.id}
                    title={name}
                    className={
                      'clip ' +
                      (c.kind === 'title' ? 'title' : t.kind) +
                      (active && preview.bad ? ' bad' : '')
                    }
                    aria-pressed={selected === orig}
                    style={{
                      left: 130 + c.start * zoom,
                      width: widthPx,
                    }}
                    onPointerDown={(e) => drag(e, orig)}
                    onClick={() => select(orig.id)}
                  >
                    <i data-edge="left" />
                    {peaks && peaks.length > 0 && (
                      <div className="clip-waveform" aria-hidden="true">
                        {peaks.map((pk, idx) => (
                          <span
                            key={idx}
                            style={{ height: Math.round(pk * 100) + '%' }}
                          />
                        ))}
                      </div>
                    )}
                    {asset?.thumb && widthPx >= 64 && (
                      <img
                        className="clip-thumb"
                        src={asset.thumb}
                        alt=""
                        draggable={false}
                      />
                    )}
                    <div className="clip-body">
                      <span className="clip-title-line">
                        {c.kind === 'media' && c.mask && (
                          <span
                            className="clip-mask-pip"
                            title="Mask attached"
                          />
                        )}
                        <span
                          style={{
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                          }}
                        >
                          {name}
                        </span>
                        <span className="clip-dur">
                          {(c.duration / 30).toFixed(2)}s
                        </span>
                      </span>
                    </div>
                    {kfFrames.map((kf) => (
                      <span
                        key={kf}
                        className="clip-kf-pip"
                        style={{ left: Math.max(8, Math.min(widthPx - 8, kf * zoom)) }}
                      />
                    ))}
                    <i data-edge="right" />
                  </button>
                )
              })}
            </div>
          ))}

          <Playhead zoom={zoom} useFrame={useFrame} />
        </div>
      </div>
    </article>
  )
}
