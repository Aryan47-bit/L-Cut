import {
  applyBatch,
  end,
  type Asset,
  type Clip,
  type Command,
} from '../domain/editor'
import { uuid, type Session, type Source } from '../persistence/store'
import { composite, flagship } from './composite'
import { execute, extractBranchTarget, plan, schema, type Draft } from './planner'
import {
  buildAgentContext,
  executeValidatedTool,
  llmPlanResponseSchema,
  type IsolateSubjectWorkflow,
} from './tools'

export type ByokProvider =
  | 'openai'
  | 'gemini'
  | 'anthropic'
  | 'openai-compatible'

export interface ByokConfig {
  provider: ByokProvider
  model: string
  apiKey: string
  baseUrl?: string
  persist?: boolean
}

const BYOK_KEY = 'lcut.ai.byok'

export function loadByokConfig(): ByokConfig | null {
  try {
    const raw =
      sessionStorage.getItem(BYOK_KEY) ?? localStorage.getItem(BYOK_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as Partial<ByokConfig>
    if (!parsed || !parsed.provider) return null
    return {
      provider: parsed.provider,
      model: parsed.model || '',
      apiKey: parsed.apiKey || '',
      baseUrl: parsed.baseUrl || '',
      persist: !!parsed.persist,
    }
  } catch {
    return null
  }
}

export function saveByokConfig(cfg: ByokConfig | null) {
  try {
    sessionStorage.removeItem(BYOK_KEY)
    localStorage.removeItem(BYOK_KEY)
    if (!cfg) return
    const target = cfg.persist ? localStorage : sessionStorage
    target.setItem(BYOK_KEY, JSON.stringify(cfg))
  } catch {
    // Ignore storage quota errors
  }
}

export function byokHeaders(cfg = loadByokConfig()): Record<string, string> {
  if (!cfg || (!cfg.apiKey.trim() && !(cfg.provider === 'openai-compatible' && cfg.baseUrl?.trim()))) {
    return {}
  }
  return {
    'x-ai-provider': cfg.provider,
    ...(cfg.model.trim() ? { 'x-ai-model': cfg.model.trim() } : {}),
    ...(cfg.apiKey.trim() ? { 'x-ai-key': cfg.apiKey.trim() } : {}),
    ...(cfg.baseUrl?.trim() ? { 'x-ai-base-url': cfg.baseUrl.trim() } : {}),
  }
}

export type ProviderConnectionStatus =
  | { state: 'checking'; provider: string; model: string; source?: string }
  | { state: 'connected'; provider: string; model: string; source?: string }
  | { state: 'offline'; provider: 'offline'; model: ''; reason: string; source?: string }
  | { state: 'unavailable'; provider: string; model: string; reason: string; source?: string }
  | { state: 'error'; provider: string; model: string; reason: string; source?: string }

export interface AgentStepLog {
  id: string
  label: string
  status: 'running' | 'done' | 'failed'
  detail?: string
  ms?: number
}

export interface AgentRunResult {
  source: 'llm' | 'offline'
  provider?: string
  model?: string
  summary: string
  targetBranch?: string
  clarification?: string
  draft?: Draft
  newAssets?: Source[]
  steps: AgentStepLog[]
}

const MAX_RETRIES = 2

export async function fetchAgentStatus(): Promise<ProviderConnectionStatus> {
  try {
    const res = await fetch('/api/agent', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-lcut': '1',
        ...byokHeaders(),
      },
      body: JSON.stringify({ action: 'status' }),
    })
    const data = await res.json().catch(() => null)
    if (!res.ok || !data) {
      return {
        state: 'unavailable',
        provider: 'unknown',
        model: '',
        reason: data?.error || 'Agent endpoint unavailable; offline mode active.',
      }
    }
    if (data.configured) {
      return {
        state: 'connected',
        provider: String(data.provider),
        model: String(data.model || ''),
        source: data.source,
      }
    }
    if (data.provider === 'offline') {
      return {
        state: 'offline',
        provider: 'offline',
        model: '',
        source: data.source,
        reason: String(
          data.reason || 'Deterministic offline mode (no AI provider configured).',
        ),
      }
    }
    return {
      state: 'unavailable',
      provider: String(data.provider || 'unknown'),
      model: String(data.model || ''),
      source: data.source,
      reason: String(data.reason || 'Provider configuration incomplete.'),
    }
  } catch {
    return {
      state: 'unavailable',
      provider: 'offline',
      model: '',
      reason: 'Could not reach /api/agent; offline deterministic mode available.',
    }
  }
}

export function isMaskIntent(prompt: string) {
  const lower = prompt.trim().toLowerCase()
  if (
    [flagship.toLowerCase(), flagship.slice(0, -1).toLowerCase()].includes(
      lower,
    )
  ) {
    return { matched: true as const, composite: true }
  }
  if (/^isolate (?:the )?(?:person|subject)\.?$/i.test(lower)) {
    return { matched: true as const, composite: false }
  }
  if (
    /\b(isolate|segment|rotoscope|mask)\b.*\b(person|subject)\b/i.test(lower) ||
    /\bplace (?:the )?title behind\b/i.test(lower) ||
    /\btitle behind (?:the )?(?:person|subject)\b/i.test(lower)
  ) {
    return {
      matched: true as const,
      composite:
        /\b(blur|desaturate|title|behind|zoom|composite)\b/i.test(lower),
    }
  }
  return { matched: false as const, composite: false }
}

function makeStep(
  label: string,
  status: AgentStepLog['status'] = 'done',
  detail?: string,
  ms?: number,
): AgentStepLog {
  return { id: uuid(), label, status, detail, ms }
}

async function runWorkflowAndCommands({
  session,
  assets,
  workflows,
  commands,
  generateMask,
  signal,
  onStep,
  goal,
}: {
  session: Session
  assets: Source[]
  workflows: IsolateSubjectWorkflow[]
  commands: Command[]
  generateMask: (
    clip: Clip,
    video: Source,
    manual: boolean,
    signal: AbortSignal,
  ) => Promise<Source>
  signal: AbortSignal
  onStep: (step: AgentStepLog) => void
  goal: string
}): Promise<{ draft: Draft; newAssets: Source[] }> {
  let workingProject = session.rev.snapshot
  const workingAssets: Source[] = [...assets]
  const newAssets: Source[] = []
  const collectedCommands: Command[] = []

  for (const wf of workflows) {
    signal.throwIfAborted()
    const check = executeValidatedTool(
      'isolate_subject',
      wf,
      workingProject,
      workingAssets,
    )
    if (!check.ok) throw Error(check.error)

    const clip = workingProject.clips.find((c) => c.id === wf.clipId)!
    const video = workingAssets.find(
      (a) => a.id === (clip.kind === 'media' ? clip.assetId : '') && a.kind === 'video',
    )!
    onStep(
      makeStep(
        'Subject segmentation',
        'running',
        `${video.name} · ${clip.duration} frames`,
      ),
    )
    const t0 = performance.now()
    const maskAsset = await generateMask(clip, video, wf.manualEllipse, signal)
    signal.throwIfAborted()
    workingAssets.push(maskAsset)
    newAssets.push(maskAsset)
    const wfDraft = composite(
      clip,
      workingProject,
      workingAssets,
      session.rev.id,
      maskAsset,
      wf.composite,
      {
        titleText: wf.titleText,
        blurAmount: wf.blurAmount,
        desaturate: wf.desaturate,
        zoomScale: wf.zoomScale,
        zoomSeconds: wf.zoomSeconds,
      },
    )
    workingProject = wfDraft.snapshot
    collectedCommands.push(...wfDraft.batch)
    onStep(
      makeStep(
        'Subject segmentation & composite',
        'done',
        `${wfDraft.batch.length} commands`,
        performance.now() - t0,
      ),
    )
  }

  if (commands.length > 0) {
    const t0 = performance.now()
    applyBatch(workingProject, commands, workingAssets)
    collectedCommands.push(...commands)
    onStep(
      makeStep(
        'Validated command batch',
        'done',
        `${commands.length} operations`,
        performance.now() - t0,
      ),
    )
  }

  if (!collectedCommands.length) {
    throw Error('Plan contained no executable editing operations.')
  }

  const fullPlan = schema.parse({
    schemaVersion: 1,
    goal,
    baseRevisionId: session.rev.id,
    steps: collectedCommands.slice(0, 16).map((cmd) => ({
      id: uuid(),
      kind: 'command' as const,
      command: cmd,
      description: cmd.op,
    })),
  })

  const draft = execute(
    session.rev.snapshot,
    workingAssets as Asset[],
    fullPlan,
    session.rev.id,
  )
  return { draft, newAssets }
}

export async function orchestrateAgentEdit({
  prompt,
  session,
  selected,
  playheadFrame,
  forceOffline,
  generateMask,
  signal,
  onStep,
}: {
  prompt: string
  session: Session
  selected?: Clip
  playheadFrame: number
  forceOffline?: boolean
  generateMask: (
    clip: Clip,
    video: Source,
    manual: boolean,
    signal: AbortSignal,
  ) => Promise<Source>
  signal: AbortSignal
  onStep: (step: AgentStepLog) => void
}): Promise<AgentRunResult> {
  const steps: AgentStepLog[] = []
  const pushStep = (step: AgentStepLog) => {
    const idx = steps.findIndex(
      (s) => s.label === step.label && s.status === 'running',
    )
    if (idx >= 0) steps[idx] = step
    else steps.push(step)
    onStep(step)
  }

  const trimmed = prompt.trim()
  if (!trimmed) throw Error('Enter an editing instruction first.')

  const ctxStart = performance.now()
  const context = buildAgentContext({ session, selected, playheadFrame })
  pushStep(
    makeStep(
      'Context snapshot',
      'done',
      `${context.clips.length} clips · ${context.branch.name}`,
      performance.now() - ctxStart,
    ),
  )

  if (!forceOffline && !trimmed.startsWith('[')) {
    let retryError: string | undefined
    for (let attempt = 0; attempt <= MAX_RETRIES; attempt++) {
      signal.throwIfAborted()
      pushStep(
        makeStep(
          attempt ? `LLM planning retry ${attempt}` : 'LLM planning',
          'running',
        ),
      )
      const t0 = performance.now()
      let res: Response
      try {
        res = await fetch('/api/agent', {
          method: 'POST',
          signal,
          headers: {
            'Content-Type': 'application/json',
            'x-lcut': '1',
            ...byokHeaders(),
          },
          body: JSON.stringify({
            action: 'plan',
            prompt: trimmed,
            context,
            ...(retryError ? { retryError } : {}),
          }),
        })
      } catch (err) {
        if (signal.aborted) throw err
        pushStep(
          makeStep(
            'LLM planning',
            'failed',
            'Network error reaching /api/agent',
            performance.now() - t0,
          ),
        )
        throw Error('Could not reach /api/agent. Switch to offline mode or retry.')
      }

      const payload = await res.json().catch(() => null)
      if (res.status === 503 && payload?.code === 'provider_unavailable') {
        pushStep(
          makeStep(
            'LLM planning skipped',
            'done',
            'No LLM provider configured; falling back to offline planner',
            performance.now() - t0,
          ),
        )
        break
      }

      if (!res.ok) {
        const errMsg = payload?.error || `Provider error (${res.status})`
        if (
          (res.status === 422 || payload?.code === 'invalid_response') &&
          attempt < MAX_RETRIES
        ) {
          retryError = errMsg
          pushStep(makeStep('LLM planning', 'failed', errMsg))
          continue
        }
        pushStep(makeStep('LLM planning', 'failed', errMsg))
        throw Error(errMsg)
      }

      const parsed = llmPlanResponseSchema.safeParse(payload?.plan)
      if (!parsed.success) {
        retryError = parsed.error.issues
          .map((i) => `${i.path.join('.')}: ${i.message}`)
          .join('; ')
        if (attempt < MAX_RETRIES) {
          pushStep(makeStep('Schema validation', 'failed', retryError))
          continue
        }
        throw Error('LLM returned invalid plan schema: ' + retryError)
      }

      pushStep(
        makeStep(
          `LLM planning (${payload.provider} · ${payload.model})`,
          'done',
          parsed.data.summary,
          performance.now() - t0,
        ),
      )

      if (parsed.data.clarification) {
        return {
          source: 'llm',
          provider: payload.provider,
          model: payload.model,
          summary: parsed.data.summary,
          targetBranch: parsed.data.targetBranch,
          clarification: parsed.data.clarification,
          steps,
        }
      }

      try {
        const { draft, newAssets } = await runWorkflowAndCommands({
          session,
          assets: session.assets,
          workflows: parsed.data.workflows,
          commands: parsed.data.commands,
          generateMask,
          signal,
          onStep: pushStep,
          goal: trimmed,
        })
        return {
          source: 'llm',
          provider: payload.provider,
          model: payload.model,
          summary: parsed.data.summary,
          targetBranch: parsed.data.targetBranch,
          draft,
          newAssets,
          steps,
        }
      } catch (err) {
        if (signal.aborted) throw err
        const msg = err instanceof Error ? err.message : String(err)
        if (attempt < MAX_RETRIES && !parsed.data.workflows.length) {
          retryError = msg
          pushStep(makeStep('Plan validation', 'failed', msg))
          continue
        }
        throw err
      }
    }
  }

  // Deterministic offline fallback
  signal.throwIfAborted()
  const maskCheck = isMaskIntent(trimmed)
  const targetBranch = extractBranchTarget(trimmed)

  if (maskCheck.matched) {
    const candidate =
      selected?.kind === 'media'
        ? selected
        : session.rev.snapshot.clips.find((c) => {
            if (c.kind !== 'media' || c.mask) return false
            const a = session.assets.find((x) => x.id === c.assetId)
            return a?.kind === 'video' && (!maskCheck.composite || c.trackId === 'V1')
          })
    if (!candidate) {
      throw Error('Select an unmasked video clip on V1 first.')
    }
    const { draft, newAssets } = await runWorkflowAndCommands({
      session,
      assets: session.assets,
      workflows: [
        {
          tool: 'isolate_subject',
          clipId: candidate.id,
          composite: maskCheck.composite,
          manualEllipse: false,
        },
      ],
      commands: [],
      generateMask,
      signal,
      onStep: pushStep,
      goal: trimmed,
    })
    return {
      source: 'offline',
      summary: maskCheck.composite
        ? 'Offline composite workflow (person mask + background blur/desaturate + occluded title + zoom)'
        : 'Offline person mask workflow',
      targetBranch,
      draft,
      newAssets,
      steps,
    }
  }

  const t0 = performance.now()
  const fallbackTarget =
    selected ??
    (session.rev.snapshot.clips.length === 1
      ? session.rev.snapshot.clips[0]
      : undefined)
  const parsedPlan = plan(trimmed, session.rev.id, fallbackTarget, uuid)
  const draft = execute(
    session.rev.snapshot,
    session.assets,
    parsedPlan,
    session.rev.id,
  )
  pushStep(
    makeStep(
      'Offline deterministic planner',
      'done',
      `${draft.batch.length} validated commands`,
      performance.now() - t0,
    ),
  )

  // Check if selected clip would be invalidly split/moved at boundary
  void end
  return {
    source: 'offline',
    summary: `Deterministic plan (${draft.batch.map((c) => c.op).join(', ')})`,
    targetBranch,
    draft,
    steps,
  }
}
