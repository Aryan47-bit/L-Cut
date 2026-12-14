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
  KeyRound,
} from 'lucide-react'
import { command, type Clip } from '../domain/editor'
import { uuid, workspace, type Session, type Source } from '../persistence/store'
import { DEMO_PROMPTS } from '../demo/demo'
import { flagship } from './composite'
import { type Draft } from './planner'
import {
  fetchAgentStatus,
  loadByokConfig,
  orchestrateAgentEdit,
  saveByokConfig,
  type AgentRunResult,
  type AgentStepLog,
  type ByokProvider,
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

  const savedByok = loadByokConfig()
  const [byokOpen, setByokOpen] = useState(false)
  const [byokProvider, setByokProvider] = useState<ByokProvider>(
    savedByok?.provider ?? 'openai',
  )
  const [byokModel, setByokModel] = useState(savedByok?.model ?? '')
  const [byokKey, setByokKey] = useState(savedByok?.apiKey ?? '')
  const [byokBaseUrl, setByokBaseUrl] = useState(savedByok?.baseUrl ?? '')
  const [byokPersist, setByokPersist] = useState(savedByok?.persist ?? false)
  const [hasByok, setHasByok] = useState(
    !!(savedByok?.apiKey || (savedByok?.provider === 'openai-compatible' && savedByok?.baseUrl)),
  )

  const abortRef = useRef<AbortController | null>(null)
  const before = s.rev.snapshot

  async function refreshStatus() {
    const st = await fetchAgentStatus()
    setProviderStatus(st)
  }

  useEffect(() => {
    let active = true
    fetchAgentStatus().then((st) => {
      if (active) setProviderStatus(st)
    })
    return () => {
      active = false
    }
  }, [])

  function applyByok(e: React.FormEvent) {
    e.preventDefault()
    const cfg = {
      provider: byokProvider,
      model: byokModel.trim(),
      apiKey: byokKey.trim(),
      baseUrl: byokBaseUrl.trim(),
      persist: byokPersist,
    }
    saveByokConfig(cfg)
    setHasByok(
      !!(cfg.apiKey || (cfg.provider === 'openai-compatible' && cfg.baseUrl)),
    )
    setByokOpen(false)
    E('')
    void refreshStatus()
    onStatus('Updated browser AI provider settings')
  }

  function clearByok() {
    saveByokConfig(null)
    setByokKey('')
    setByokModel('')
    setByokBaseUrl('')
    setHasByok(false)
    E('')
    void refreshStatus()
    onStatus('Cleared browser API key')
  }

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
          <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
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
            <button
              type="button"
              style={{ height: 22, padding: '0 7px', fontSize: 10.5 }}
              aria-pressed={byokOpen}
              onClick={() => setByokOpen(!byokOpen)}
              title="Set your own LLM API key in this browser"
            >
              <KeyRound style={{ width: 11, height: 11 }} />
              {hasByok ? 'Key set' : 'API key'}
            </button>
          </div>
        </div>
        {effectiveStatus.detail && (
          <span className="panel-meta" style={{ fontSize: 10.5 }}>
            {effectiveStatus.detail}
            {providerStatus.source === 'user' ? ' · browser key' : ''}
          </span>
        )}
      </div>

      {byokOpen && (
        <form className="agent-byok-card" onSubmit={applyByok}>
          <div className="sys-kv">
            <span style={{ color: 'var(--text-primary)', fontWeight: 600 }}>
              Use your own API key
            </span>
            <span className="panel-meta">
              {byokPersist ? 'localStorage' : 'session only'}
            </span>
          </div>
          <label className="insp-row">
            <span className="insp-label">Provider</span>
            <select
              aria-label="AI provider"
              style={{ flex: 1, maxWidth: 170 }}
              value={byokProvider}
              onChange={(e) => setByokProvider(e.target.value as ByokProvider)}
            >
              <option value="openai">OpenAI</option>
              <option value="gemini">Google Gemini</option>
              <option value="anthropic">Anthropic</option>
              <option value="openai-compatible">OpenAI-compatible</option>
            </select>
          </label>
          <label className="insp-row">
            <span className="insp-label">Model</span>
            <input
              aria-label="AI model"
              style={{ flex: 1, maxWidth: 170 }}
              placeholder={
                byokProvider === 'gemini'
                  ? 'gemini-2.5-flash'
                  : byokProvider === 'anthropic'
                    ? 'claude-3-5-sonnet-latest'
                    : 'gpt-4o-mini'
              }
              value={byokModel}
              onChange={(e) => setByokModel(e.target.value)}
            />
          </label>
          {byokProvider === 'openai-compatible' && (
            <label className="insp-row">
              <span className="insp-label">Base URL</span>
              <input
                aria-label="API base URL"
                style={{ flex: 1, maxWidth: 170 }}
                placeholder="https://api.example.com/v1"
                value={byokBaseUrl}
                onChange={(e) => setByokBaseUrl(e.target.value)}
              />
            </label>
          )}
          <label className="insp-row">
            <span className="insp-label">API key</span>
            <input
              aria-label="API key"
              type="password"
              autoComplete="off"
              style={{ flex: 1, maxWidth: 170 }}
              placeholder="sk-... / AIza..."
              value={byokKey}
              onChange={(e) => setByokKey(e.target.value)}
            />
          </label>
          <label
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 6,
              fontSize: 11,
              color: 'var(--text-muted)',
              cursor: 'pointer',
            }}
          >
            <input
              type="checkbox"
              style={{ width: 'auto', height: 'auto', accentColor: 'var(--accent)' }}
              checked={byokPersist}
              onChange={(e) => setByokPersist(e.target.checked)}
            />
            Remember key in browser storage
          </label>
          <div className="insp-actions-row">
            <button
              type="submit"
              className="primary"
              disabled={
                !byokKey.trim() &&
                !(byokProvider === 'openai-compatible' && byokBaseUrl.trim())
              }
            >
              Save &amp; connect
            </button>
            {hasByok && (
              <button type="button" onClick={clearByok}>
                Clear
              </button>
            )}
          </div>
          <p style={{ fontSize: 10.5 }}>
            Stored only in your browser and sent per-request to /api/agent over same-origin POST. Never logged or persisted on the server.
          </p>
        </form>
      )}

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
