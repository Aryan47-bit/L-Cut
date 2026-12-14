import { useEffect, useRef, useState } from 'react'
import { alphaCanvas, readMask, type Mask } from './masks'
import { waitFor } from '../media/source'
export function Brush({
  m,
  f,
  blob,
  save,
}: {
  m: Mask
  f: number
  blob: Blob
  save: (a?: Uint8ClampedArray) => void
}) {
  const ref = useRef<HTMLCanvasElement>(null),
    [radius, R] = useState(12),
    [add, A] = useState(true),
    [ready, S] = useState(false),
    [error, E] = useState('')
  useEffect(() => {
    const c = ref.current!,
      url = URL.createObjectURL(blob),
      v = document.createElement('video')
    let active = true
    async function show() {
      v.src = url
      v.muted = true
      await waitFor(v, 'loadeddata')
      if (f) {
        v.currentTime = f / 30
        await waitFor(v, 'seeked')
      }
      const alpha = alphaCanvas(await readMask(m, f))
      if (!active) return
      c.width = alpha.width
      c.height = alpha.height
      c.getContext('2d')!.drawImage(v, 0, 0, c.width, c.height)
      const overlay = c.nextElementSibling as HTMLCanvasElement
      overlay.width = c.width
      overlay.height = c.height
      overlay.getContext('2d')!.drawImage(alpha, 0, 0)
      S(true)
    }
    show().catch((e) => E(String(e)))
    return () => {
      active = false
      URL.revokeObjectURL(url)
    }
  }, [blob, m, f])
  function paint(e: React.PointerEvent<HTMLCanvasElement>) {
    const canvas = e.currentTarget
    if (!ready || !canvas.hasPointerCapture(e.pointerId)) return
    const ctx = canvas.getContext('2d')!,
      r = canvas.getBoundingClientRect()
    ctx.globalCompositeOperation = add ? 'source-over' : 'destination-out'
    ctx.fillStyle = '#00f000'
    ctx.lineWidth = radius * 2
    ctx.lineCap = 'round'
    const x = ((e.clientX - r.left) * canvas.width) / r.width,
      y = ((e.clientY - r.top) * canvas.height) / r.height
    if (e.type === 'pointerdown') {
      ctx.beginPath()
      ctx.arc(x, y, radius, 0, 2 * Math.PI)
      ctx.fill()
      ctx.beginPath()
      ctx.moveTo(x, y)
    }
    ctx.lineTo(x, y)
    ctx.stroke()
    ctx.beginPath()
    ctx.moveTo(x, y)
  }
  return (
    <>
      <p>
        Source frame {f} · raw alpha {error}
      </p>
      <div style={{ position: 'relative' }}>
        <canvas ref={ref} style={{ display: 'block' }} />
        <canvas
          aria-label="Mask brush"
          style={{
            position: 'absolute',
            inset: 0,
            opacity: 0.55,
            background: 'transparent',
            touchAction: 'none',
            cursor: 'crosshair',
          }}
          onPointerDown={(e) => {
            e.currentTarget.setPointerCapture(e.pointerId)
            paint(e)
          }}
          onPointerMove={paint}
          onPointerUp={(e) => {
            if (!ready) return
            const c = e.currentTarget
            save(
              c
                .getContext('2d')!
                .getImageData(0, 0, c.width, c.height)
                .data.filter((_, i) => i % 4 === 3),
            )
          }}
        />
      </div>
      <label>
        Radius {radius}px
        <input
          type="range"
          min="1"
          max="80"
          value={radius}
          onChange={(e) => R(+e.target.value)}
        />
      </label>
      <button aria-pressed={add} onClick={() => A(true)}>
        Add
      </button>
      <button aria-pressed={!add} onClick={() => A(false)}>
        Subtract
      </button>
      <button disabled={!ready} onClick={() => save()}>
        Reset frame
      </button>
    </>
  )
}
