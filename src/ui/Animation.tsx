import { useState } from 'react'
import { ChevronDown, ChevronRight, Sliders, KeyRound, Trash2 } from 'lucide-react'
import { sample, type Clip, type Command } from '../domain/editor'
import { uuid } from '../persistence/store'

export const kinds = ['blur', 'brightness', 'contrast', 'saturation'] as const

export const addEffect = (
  clipId: string,
  type: (typeof kinds)[number],
): Command => ({
  op: 'addEffect',
  clipId,
  effectId: uuid(),
  type,
  value: type === 'blur' ? 8 : 1,
})

export function Animation({
  c,
  f,
  edit,
}: {
  c: Clip
  f: number
  edit: (q: Command) => void
}) {
  const clipId = c.id,
    frame = f - c.start
  const [ease, I] = useState<'linear' | 'ease' | 'hold'>('linear')
  const [openFx, setOpenFx] = useState(true)
  const [openKf, setOpenKf] = useState(true)

  const paths = [
    ...Object.entries(c.transform).map(([k, v]) => ({
      path: 'transform.' + k,
      label: k,
      value: v,
    })),
    ...c.effects.map((e, i) => ({
      path: 'effects.' + e.id + '.value',
      label: e.type + ' ' + (i + 1),
      value: e.value,
    })),
    { path: 'gainDb', label: 'Gain dB', value: c.gainDb },
  ]
  const [prop, P] = useState('transform.scale')
  const item = paths.find((o) => o.path === prop) ?? paths[0],
    property = item.path
  const keys = c.keyframes
    .filter((k) => k.property === property)
    .sort((a, b) => a.frame - b.frame)
  const current = keys.find((k) => k.frame === frame),
    inside = frame >= 0 && frame < c.duration

  return (
    <>
      <div className="insp-section">
        <button
          type="button"
          className="insp-section-head"
          aria-expanded={openFx}
          onClick={() => setOpenFx(!openFx)}
        >
          <span className="insp-section-head-left">
            {openFx ? <ChevronDown /> : <ChevronRight />}
            <Sliders style={{ width: 13, height: 13 }} />
            Effects
          </span>
          <span className="panel-meta">{c.effects.length}</span>
        </button>
        {openFx && (
          <div className="insp-section-body">
            {c.effects.map((e) => (
              <div
                key={e.id}
                className={'effect-card' + (!e.enabled ? ' is-bypassed' : '')}
              >
                <label className="insp-row">
                  <span className="insp-label">{e.type}</span>
                  <div
                    className={
                      'insp-input-wrap' + (e.type !== 'blur' ? ' no-unit' : '')
                    }
                  >
                    <input
                      type="number"
                      step=".1"
                      defaultValue={e.value}
                      onKeyDown={(ev) => {
                        if (ev.key === 'Escape')
                          ev.currentTarget.value = String(e.value)
                        if (['Enter', 'Escape'].includes(ev.key))
                          ev.currentTarget.blur()
                      }}
                      onBlur={(ev) => {
                        const value = +ev.target.value
                        ev.target.value = String(e.value)
                        if (value !== e.value)
                          edit({
                            op: 'setEffect',
                            clipId,
                            effectId: e.id,
                            value,
                          })
                      }}
                    />
                    {e.type === 'blur' && <span className="insp-unit">px</span>}
                  </div>
                </label>
                <div className="insp-actions-row">
                  <button
                    type="button"
                    aria-pressed={!e.enabled}
                    onClick={() =>
                      edit({
                        op: 'setEffect',
                        clipId,
                        effectId: e.id,
                        enabled: !e.enabled,
                      })
                    }
                  >
                    {e.enabled ? 'Bypass' : 'Enable'}
                  </button>
                  <button
                    type="button"
                    className="danger"
                    onClick={() =>
                      edit({ op: 'removeEffect', clipId, effectId: e.id })
                    }
                  >
                    <Trash2 style={{ width: 12, height: 12 }} /> Remove
                  </button>
                </div>
              </div>
            ))}
            {!c.effects.length && (
              <p style={{ fontSize: 11.5 }}>Add from the Effects tab.</p>
            )}
          </div>
        )}
      </div>

      <div className="insp-section">
        <button
          type="button"
          className="insp-section-head"
          aria-expanded={openKf}
          onClick={() => setOpenKf(!openKf)}
        >
          <span className="insp-section-head-left">
            {openKf ? <ChevronDown /> : <ChevronRight />}
            <KeyRound style={{ width: 13, height: 13 }} />
            Keyframes · {inside ? 'frame ' + frame : 'seek inside clip'}
          </span>
          <span
            className={
              'kf-diamond' +
              (current
                ? ' is-active'
                : keys.length > 0
                  ? ' is-animated'
                  : '')
            }
          />
        </button>
        {openKf && (
          <div className="insp-section-body">
            <select
              aria-label="Animated property"
              value={property}
              onChange={(e) => P(e.target.value)}
            >
              {paths.map((x) => (
                <option key={x.path} value={x.path}>
                  {x.label}
                </option>
              ))}
            </select>
            <form
              key={property + frame}
              style={{ display: 'flex', flexDirection: 'column', gap: 7 }}
              onSubmit={(e) => {
                e.preventDefault()
                const data = new FormData(e.currentTarget)
                edit({
                  op: 'setKeyframe',
                  clipId,
                  keyframe: {
                    id: current?.id ?? uuid(),
                    frame,
                    value: Number(data.get('value')),
                    property,
                    interpolation: data.get('curve') as typeof ease,
                  },
                })
              }}
            >
              <label className="insp-row">
                <span className="insp-label">Value</span>
                <div className="insp-input-wrap no-unit">
                  <input
                    name="value"
                    type="number"
                    step="any"
                    required
                    defaultValue={sample(c, property, frame, item.value)}
                  />
                </div>
              </label>
              <div className="insp-actions-row">
                <select
                  name="curve"
                  aria-label="Interpolation"
                  style={{ flex: 1 }}
                  defaultValue={current?.interpolation ?? ease}
                  onChange={(e) => I(e.target.value as typeof ease)}
                >
                  <option>linear</option>
                  <option>ease</option>
                  <option>hold</option>
                </select>
                <button disabled={!inside}>
                  ◆ {current ? 'Update' : 'Set'} key
                </button>
              </div>
            </form>
            {keys.map((k) => (
              <div className="keyframe-row" key={k.id}>
                <span>
                  f{k.frame} · {k.value} · {k.interpolation}
                </span>
                <button
                  type="button"
                  onClick={() =>
                    edit({
                      op: 'removeKeyframe',
                      clipId,
                      frame: k.frame,
                      property,
                    })
                  }
                >
                  Remove
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </>
  )
}
