import { flagship } from './composite'
import { useState } from 'react'
import { Sparkles, Check, X, GitBranch, Terminal, Layers } from 'lucide-react'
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

  const contextLabel = selected
    ? selected.kind === 'title'
      ? `Title · ${selected.title.text}`
      : `${selected.trackId} · ${s.assets.find((a) => a.id === selected.assetId)?.name ?? selected.id}`
    : `${before.name} · ${before.clips.length} clips`

  return (
    <fieldset className="agent-panel" disabled={disabled}>
      <div className="agent-context-bar">
        <span className="agent-context-chip" title={contextLabel}>
          <Layers style={{ width: 12, height: 12, color: 'var(--accent)' }} />
          {contextLabel}
        </span>
        <span className="panel-meta">Local · Deterministic</span>
      </div>

      {!draft && (
        <div style={{ display: 'flex', gap: 6 }}>
          <button
            type="button"
            style={{ width: '100%', justifyContent: 'flex-start' }}
            onClick={() => T(flagship)}
          >
            <Sparkles style={{ width: 13, height: 13, color: 'var(--accent)' }} />
            Subject composite prompt
          </button>
        </div>
      )}

      <div className="agent-composer">
        <textarea
          rows={4}
          aria-label="Edit prompt"
          disabled={!!draft}
          value={text}
          onChange={(e) => T(e.target.value)}
          placeholder="split at 2s, zoom in, add title L CUT"
        />
        {!draft && (
          <div className="agent-composer-actions">
            <span className="panel-meta">Offline command planner</span>
            <button
              type="button"
              className="primary"
              disabled={!text.trim()}
              onClick={build}
            >
              Preview draft
            </button>
          </div>
        )}
      </div>

      {draft && (
        <div className="agent-draft-banner">
          <div className="sys-kv">
            <span style={{ color: 'var(--text-primary)', fontWeight: 600 }}>
              Proposed edit plan
            </span>
            <span>{draft.trace.length} ops</span>
          </div>

          <div className="agent-compare-tabs">
            <button
              type="button"
              aria-pressed={!preview}
              onClick={() => review(draft, false)}
            >
              Before
            </button>
            <button
              type="button"
              aria-pressed={preview}
              onClick={() => review(draft, true)}
            >
              After
            </button>
          </div>

          <div className="insp-actions-row">
            <button
              type="button"
              className="primary"
              onClick={() => approve()}
            >
              <Check style={{ width: 13, height: 13 }} /> Apply draft
            </button>
            <button type="button" onClick={() => review()}>
              <X style={{ width: 13, height: 13 }} /> Discard
            </button>
          </div>

          <div className="history-form">
            <input
              aria-label="New branch"
              placeholder="New branch"
              value={fork}
              onChange={(e) => F(e.target.value)}
            />
            <button
              type="button"
              disabled={!fork}
              onClick={() => approve(fork)}
            >
              <GitBranch style={{ width: 12, height: 12 }} /> Apply to new branch
            </button>
          </div>

          <span className="history-section-title">Draft trace</span>
          <div className="agent-trace-list">
            {draft.trace.map(({ command, ms }, i) => (
              <details className="agent-trace-step" key={i}>
                <summary>
                  <span>✓ {command.op}</span>
                  <span>{ms.toFixed(2)} ms</span>
                </summary>
                <pre>{JSON.stringify(command, null, 2)}</pre>
              </details>
            ))}
          </div>

          <span className="history-section-title">Changes</span>
          <pre className="agent-diff-pre">
            {diff(before, draft.snapshot).join('\n') || 'No diff'}
          </pre>
        </div>
      )}

      {error && <p role="alert">{error}</p>}

      <details className="sys-details">
        <summary>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
            <Terminal style={{ width: 13, height: 13 }} /> Supported commands
          </span>
          <span className="panel-meta">{command.options.length} ops</span>
        </summary>
        <div className="sys-details-body">
          <p>Separate with commas. After a split, edits target the right clip.</p>
          <p>
            split at 2s, trim end by 1s, move selected clip to 3s, set opacity to
            70%, scale to 115%, mute, set volume to -6 dB, add blur 8, desaturate,
            zoom in over 4s, add title L CUT
          </p>
          <p>Or paste a JSON array of up to 16 commands.</p>
          <pre className="agent-diff-pre">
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
          <pre className="agent-diff-pre">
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
        </div>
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
