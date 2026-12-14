import { flagship } from './composite'
import { useState } from 'react'
import { command, type Clip } from '../domain/editor'
import { uuid, type Session } from '../persistence/store'
import { execute, plan, type Draft } from './planner'
export function Panel({
  s,
  selected,
  draft,
  preview,
  review,
  approve,
  disabled,
  roto,
}: {
  s: Session
  selected?: Clip
  draft?: Draft
  preview: boolean
  review: (d?: Draft, show?: boolean) => void
  approve: (fork?: string) => void
  disabled: boolean
  roto: (full: boolean, manual: boolean) => void
}) {
  const [fork, F] = useState('')
  const [text, T] = useState(''),
    [error, E] = useState('')
  const before = s.rev.snapshot
  function build() {
    E('')
    if (
      [flagship.toLowerCase(), flagship.slice(0, -1).toLowerCase()].includes(
        text.trim().toLowerCase(),
      )
    )
      return roto(true, false)
    if (/^isolate the person\.?$/i.test(text.trim())) return roto(false, false)
    try {
      review(
        execute(
          before,
          s.assets,
          plan(text, s.rev.id, selected, uuid),
          s.rev.id,
        ),
        true,
      )
    } catch (err) {
      E(String(err))
    }
  }
  return (
    <fieldset disabled={disabled}>
      <h4>Local command agent</h4>
      <p>Deterministic · offline · no LLM</p>
      {!draft && (
        <button onClick={() => T(flagship)}>Subject composite prompt</button>
      )}
      <textarea
        rows={4}
        aria-label="Edit prompt"
        disabled={!!draft}
        value={text}
        onChange={(e) => T(e.target.value)}
        placeholder="split at 2s, zoom in, add title L CUT"
      />
      {!draft ? (
        <button disabled={!text.trim()} onClick={build}>
          Preview draft
        </button>
      ) : (
        <>
          <nav>
            <button
              aria-pressed={!preview}
              onClick={() => review(draft, false)}
            >
              Before
            </button>
            <button aria-pressed={preview} onClick={() => review(draft, true)}>
              After
            </button>
          </nav>
          <button className="primary" onClick={() => approve()}>
            Apply draft
          </button>{' '}
          <button onClick={() => review()}>Discard</button>
          <label>
            New branch
            <input value={fork} onChange={(e) => F(e.target.value)} />
          </label>
          <button disabled={!fork} onClick={() => approve(fork)}>
            Apply to new branch
          </button>
          <h4>Draft trace</h4>
          {draft.trace.map(({ command, ms }, i) => (
            <details key={i}>
              <summary>
                ✓ {command.op} · {ms.toFixed(2)} ms
              </summary>
              <pre>{JSON.stringify(command, null, 2)}</pre>
            </details>
          ))}
          <h4>Changes</h4>
          <pre>{diff(before, draft.snapshot).join('\n')}</pre>
        </>
      )}
      {error && <p role="alert">{error}</p>}
      <details>
        <summary>Supported commands</summary>
        <p>Separate with commas. After a split, edits target the right clip.</p>
        <p>
          split at 2s, trim end by 1s, move selected clip to 3s, set opacity to
          70%, scale to 115%, mute, set volume to -6 dB, add blur 8, desaturate,
          zoom in over 4s, add title L CUT
        </p>
        <p>Or paste a JSON array of up to 16 commands.</p>
        <pre>
          {command.options
            .map(
              (o) =>
                o.shape.op.value +
                ' (' +
                Object.keys(o.shape).slice(1).join(', ') +
                ')',
            )
            .join('\n')}
        </pre>
        <pre>
          {JSON.stringify(
            {
              selected: selected?.id,
              tracks: before.tracks,
              clips: before.clips,
              assets: s.assets.map(({ id, kind, durationFrames }) => ({
                id,
                kind,
                durationFrames,
              })),
            },
            null,
            2,
          )}
        </pre>
      </details>
    </fieldset>
  )
}
function diff(a: unknown, b: unknown, path = ''): string[] {
  if (a === b) return []
  if (a && b && typeof a === 'object' && typeof b === 'object') {
    return [...new Set([...Object.keys(a), ...Object.keys(b)])].flatMap((k) =>
      diff(Reflect.get(a, k), Reflect.get(b, k), path ? path + '.' + k : k),
    )
  }
  return [
    path +
      ' ' +
      (JSON.stringify(a) ?? '—') +
      ' → ' +
      (JSON.stringify(b) ?? '—'),
  ]
}
