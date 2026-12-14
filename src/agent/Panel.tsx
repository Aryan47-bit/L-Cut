import { useEffect, useRef, useState } from 'react'
import {
  Sparkles,
  Check,
  X,
  GitBranch,
  Terminal,
  Layers,
  RotateCcw,
  Loader2,
  AlertTriangle,
  Wifi,
  WifiOff,
  Square,
} from 'lucide-react'
import { command, type Clip } from '../domain/editor'
import { uuid, workspace, type Session, type Source } from '../persistence/store'
import { DEMO_PROMPTS } from '../demo/demo'
import { flagship } from './composite'
import { type Draft } from './planner'
import {
  fetchAgentStatus,
  orchestrateAgentEdit,
  type AgentRunResult,
  type AgentStepLog,
  type ProviderConnectionStatus,
} from './client'

export function Panel({
  s,
  selected,
  playheadFrame,
  draft,
  preview,
  review,
  approve,
  revert,
  canRevert,
  disabled,
  generateMask,
  registerAssets,
  onStatus,
}: {
  s: Session
  selected?: Clip
  playheadFrame: number
  draft?: Draft
  preview: boolean
  review: (d?: Draft, show?: boolean) => void
  approve: (fork?: string, author?: string) => void
  revert: () => void
  canRevert: boolean
  disabled: boolean
  generateMask: (
    clip: Clip,
    video: Source,
    manual: boolean,
    signal: AbortSignal,
  ) => Promise<Source>
  registerAssets: (newAssets: Source[]) => void
  onStatus: (msg: string) => void
}) {
  const [fork, F] = useState('')
  const [text, T] = useState('')
  const [error, E] = useState('')
  const [running, setRunning] = useState(false)
  const [forceOffline, setForceOffline] = useState(false)
  const [providerStatus, setProviderStatus] = useState<ProviderConnectionStatus>({
    state: 'checking',
    provider: 'checking',
    model: '',
  })
  const [steps, setSteps] = useState<AgentStepLog[]>([])
  const [runMeta, setRunMeta] = useState<Pick<
    AgentRunResult,
    'source' | 'provider' | 'model' | 'summary' | 'clarification' | 'targetBranch'
  > | null>(null)

  const abortRef = useRef<AbortController | null>(null)
  const before = s.rev.snapshot

  useEffect(() => {
    let active = true
    fetchAgentStatus().then((st) => {
      if (active) setProviderStatus(st)
    })
    return () => {
      active = false
    }
  }, [])

  function handleStep(step: AgentStepLog) {
    setSteps((prev) => {
      const idx = prev.findIndex(
        (x) => x.label === step.label && x.status === 'running',
      )
      if (idx >= 0) {
        const next = [...prev]
        next[idx] = step
        return next
      }
      return [...prev, step]
    })
  }

  async function build() {
    if (running) return
    E('')
    setSteps([])
    setRunMeta(null)
    const controller = (abortRef.current = new AbortController())
    setRunning(true)

    try {
      const result = await orchestrateAgentEdit({
        prompt: text,
        session: s,
        selected,
        playheadFrame,
        forceOffline: forceOffline || providerStatus.state === 'offline',
        generateMask,
        signal: controller.signal,
        onStep: handleStep,
      })

      setRunMeta({
        source: result.source,
        provider: result.provider,
        model: result.model,
        summary: result.summary,
        clarification: result.clarification,
        targetBranch: result.targetBranch,
      })

      if (result.targetBranch) {
        F(result.targetBranch)
      }

      if (result.newAssets?.length) {
        registerAssets(result.newAssets)
      }

      if (result.clarification) {
        onStatus('Agent needs clarification')
        return
      }

      if (result.draft) {
        review(result.draft, true)
        if (!result.newAssets?.length) {
          onStatus(
            result.source === 'llm'
              ? `Draft ready via ${result.provider} (${result.model})`
              : 'Offline draft ready for review',
          )
        }
      }
    } catch (err) {
      if (controller.signal.aborted) {
        E('Agent operation cancelled. Project state unchanged.')
        onStatus('Agent cancelled')
      } else {
        const msg = err instanceof Error ? err.message : String(err)
        E(msg)
        if (providerStatus.state === 'connected') {
          setProviderStatus((prev) =>
            prev.state === 'connected'
              ? { ...prev, state: 'error', reason: msg }
              : prev,
          )
        }
        onStatus('Agent error: ' + msg)
      }
    } finally {
      abortRef.current = null
      setRunning(false)
    }
  }

  function cancelRun() {
    abortRef.current?.abort()
  }

  const contextLabel = selected
    ? selected.kind === 'title'
      ? `Title · ${selected.title.text}`
      : `${selected.trackId} · ${s.assets.find((a) => a.id === selected.assetId)?.name ?? selected.id}`
    : `${before.name} · ${before.clips.length} clips`

  const effectiveStatus = forceOffline
    ? {
        badgeClass: 'is-offline',
        label: 'Offline command mode',
        detail: 'Deterministic local planner (manual override)',
        icon: <WifiOff style={{ width: 12, height: 12 }} />,
      }
    : error && providerStatus.state === 'error'
      ? {
          badgeClass: 'is-error',
          label: 'Agent execution error',
          detail: error,
          icon: <AlertTriangle style={{ width: 12, height: 12 }} />,
        }
      : providerStatus.state === 'connected'
        ? {
            badgeClass: 'is-connected',
            label: `Connected AI agent · ${providerStatus.provider}`,
            detail: providerStatus.model,
            icon: <Wifi style={{ width: 12, height: 12 }} />,
          }
        : providerStatus.state === 'offline'
          ? {
              badgeClass: 'is-offline',
              label: 'Offline command mode',
              detail: 'Deterministic local planner · no LLM configured',
              icon: <WifiOff style={{ width: 12, height: 12 }} />,
            }
          : providerStatus.state === 'unavailable'
            ? {
                badgeClass: 'is-unavailable',
                label: 'Provider unavailable',
                detail: providerStatus.reason + ' (offline fallback active)',
                icon: <AlertTriangle style={{ width: 12, height: 12 }} />,
              }
            : {
                badgeClass: 'is-offline',
                label: 'Checking AI provider…',
                detail: '',
                icon: <Loader2 style={{ width: 12, height: 12 }} />,
              }

  return (
    <fieldset className="agent-panel" disabled={disabled && !running}>
      <div className="agent-status-card">
        <div className="agent-status-row">
          <span className={'agent-mode-pill ' + effectiveStatus.badgeClass}>
            {effectiveStatus.icon}
            {effectiveStatus.label}
          </span>
          {providerStatus.state === 'connected' && (
            <button
              type="button"
              style={{ height: 22, padding: '0 7px', fontSize: 10.5 }}
              aria-pressed={forceOffline}
              onClick={() => setForceOffline(!forceOffline)}
              title="Toggle between connected LLM provider and deterministic offline planner"
            >
              {forceOffline ? 'Use LLM' : 'Offline'}
            </button>
          )}
        </div>
        {effectiveStatus.detail && (
          <span className="panel-meta" style={{ fontSize: 10.5 }}>
            {effectiveStatus.detail}
          </span>
        )}
      </div>

      <div className="agent-context-bar">
        <span className="agent-context-chip" title={contextLabel}>
          <Layers style={{ width: 12, height: 12, color: 'var(--accent)' }} />
          {contextLabel}
        </span>
        <span className="panel-meta">
          {s.branch.name} · f{playheadFrame}
        </span>
      </div>

      {!draft && !running && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
          <button
            type="button"
            style={{ width: '100%', justifyContent: 'flex-start' }}
            onClick={() => T(flagship)}
          >
            <Sparkles style={{ width: 13, height: 13, color: 'var(--accent)' }} />
            Subject composite prompt
          </button>
          {workspace === 'demo' && (
            <div className="demo-prompt-list">
              {DEMO_PROMPTS.map((p) => (
                <button
                  type="button"
                  key={p}
                  className="demo-prompt-chip"
                  onClick={() => T(p)}
                >
                  {p}
                </button>
              ))}
            </div>
          )}
          {canRevert && (
            <button
              type="button"
              onClick={revert}
              title="Undo the last applied agent revision"
            >
              <RotateCcw style={{ width: 12, height: 12 }} />
              Revert last agent edit
            </button>
          )}
        </div>
      )}

      <div className="agent-composer">
        <textarea
          rows={4}
          aria-label="Edit prompt"
          disabled={!!draft || running}
          value={text}
          onChange={(e) => T(e.target.value)}
          placeholder="split at 2s, zoom in, add title L CUT"
        />
        {!draft && (
          <div className="agent-composer-actions">
            <span className="panel-meta">
              {running
                ? 'Executing plan…'
                : providerStatus.state === 'connected' && !forceOffline
                  ? `${providerStatus.provider} · validated tools`
                  : 'Deterministic command planner'}
            </span>
            {running ? (
              <button type="button" className="danger" onClick={cancelRun}>
                <Square style={{ width: 11, height: 11 }} /> Cancel
              </button>
            ) : (
              <button
                type="button"
                className="primary"
                disabled={!text.trim()}
                onClick={build}
              >
                Preview draft
              </button>
            )}
          </div>
        )}
      </div>

      {steps.length > 0 && (
        <div className="agent-step-log">
          <span className="history-section-title">Execution trace</span>
          {steps.map((step) => (
            <div
              key={step.id}
              className={'agent-exec-row is-' + step.status}
            >
              <span>
                {step.status === 'done'
                  ? '✓'
                  : step.status === 'failed'
                    ? '✕'
                    : '◌'}{' '}
                {step.label}
              </span>
              <span className="mono">
                {step.ms !== undefined ? `${step.ms.toFixed(1)}ms` : step.status}
              </span>
            </div>
          ))}
        </div>
      )}

      {runMeta?.clarification && !draft && (
        <div className="agent-draft-banner">
          <div className="sys-kv">
            <span style={{ color: 'var(--text-primary)', fontWeight: 600 }}>
              Clarification needed
            </span>
            <span>{runMeta.source.toUpperCase()}</span>
          </div>
          <p style={{ color: 'var(--text-primary)' }}>{runMeta.clarification}</p>
        </div>
      )}

      {draft && (
        <div className="agent-draft-banner">
          <div className="sys-kv">
            <span style={{ color: 'var(--text-primary)', fontWeight: 600 }}>
              {runMeta?.summary || 'Proposed edit plan'}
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
              onClick={() =>
                approve(
                  undefined,
                  runMeta?.source === 'llm' ? 'agent-llm' : 'agent-local',
                )
              }
            >
              <Check style={{ width: 13, height: 13 }} /> Apply draft
            </button>
            <button
              type="button"
              onClick={() => {
                review()
                setSteps([])
                setRunMeta(null)
              }}
            >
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
              onClick={() =>
                approve(
                  fork,
                  runMeta?.source === 'llm' ? 'agent-llm' : 'agent-local',
                )
              }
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
