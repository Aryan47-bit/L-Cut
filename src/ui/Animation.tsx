import { useState } from 'react'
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
      <h4>Effects</h4>
      {c.effects.map((e) => (
        <div key={e.id}>
          <label>
            {e.type}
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
                  edit({ op: 'setEffect', clipId, effectId: e.id, value })
              }}
            />
          </label>
          <button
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
            onClick={() => edit({ op: 'removeEffect', clipId, effectId: e.id })}
          >
            Remove
          </button>
        </div>
      ))}
      {!c.effects.length && <p>Add from the Effects tab.</p>}
      <h4>Keyframes · {inside ? 'frame ' + frame : 'seek inside clip'}</h4>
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
        <label>
          Value
          <input
            name="value"
            type="number"
            step="any"
            required
            defaultValue={sample(c, property, frame, item.value)}
          />
        </label>
        <select
          name="curve"
          aria-label="Interpolation"
          defaultValue={current?.interpolation ?? ease}
          onChange={(e) => I(e.target.value as typeof ease)}
        >
          <option>linear</option>
          <option>ease</option>
          <option>hold</option>
        </select>
        <button disabled={!inside}>◆ {current ? 'Update' : 'Set'} key</button>
      </form>
      {keys.map((k) => (
        <p key={k.id}>
          {k.frame} · {k.value} · {k.interpolation}{' '}
          <button
            onClick={() =>
              edit({ op: 'removeKeyframe', clipId, frame: k.frame, property })
            }
          >
            Remove
          </button>
        </p>
      ))}
    </>
  )
}
