import { useState } from 'react'
import {
  applyCommand,
  end,
  type Project,
  type Command,
  type Asset,
  type Clip,
} from '../domain/editor'
import { uuid } from '../persistence/store'
import { Scissors, Trash2, Magnet } from 'lucide-react'
type Props = {
  p: Project
  assets: Asset[]
  f: number
  selected?: Clip
  select: (id: string) => void
  seek: (f: number) => void
  edit: (q: Command) => void
  disabled: boolean
}
export function Timeline({
  p,
  assets,
  f,
  selected,
  select,
  seek,
  edit,
  disabled,
}: Props) {
  const [zoom, Z] = useState(4),
    [snap, S] = useState(true),
    [preview, P] = useState<{ c: Clip; bad: boolean }>()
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
        f,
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
    <article>
      <nav>
        Timeline
        <button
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
        <button
          title="Delete"
          disabled={disabled || !selected}
          onClick={() =>
            selected && edit({ op: 'removeClip', clipId: selected.id })
          }
        >
          <Trash2 />
        </button>
        <button title="Snap" aria-pressed={snap} onClick={() => S(!snap)}>
          <Magnet />
        </button>
        {(['video', 'audio'] as const).map((kind) => (
          <button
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
            + {kind}
          </button>
        ))}
        Zoom
        <input
          aria-label="Timeline zoom"
          type="range"
          min="1"
          max="12"
          value={zoom}
          onChange={(e) => Z(+e.target.value)}
        />
      </nav>
      <div className="scroll">
        <div style={{ position: 'relative', width: 900 * zoom + 130 }}>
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
                {t.label}
                {(['locked', 'muted', 'visible'] as const).map((k) => (
                  <button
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
              </div>
              {p.clips.map((orig) => {
                const active = preview?.c.id === orig.id,
                  c = active ? preview.c : orig
                if (c.trackId !== t.id) return null
                const name =
                  c.kind === 'title'
                    ? c.title.text
                    : assets.find((a) => a.id === c.assetId)?.name
                return (
                  <button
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
                      width: c.duration * zoom,
                    }}
                    onPointerDown={(e) => drag(e, orig)}
                    onClick={() => select(orig.id)}
                  >
                    <i data-edge="left" />
                    {name} · {(c.duration / 30).toFixed(2)}s
                    <i data-edge="right" />
                  </button>
                )
              })}
            </div>
          ))}
          <div className="head" style={{ left: 130 + zoom * f }} />
        </div>
      </div>
    </article>
  )
}
