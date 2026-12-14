import { describe, expect, test, vi } from 'vitest'
import { initial, makeClip } from '../domain/editor'
import {
  buildAgentContext,
  executeValidatedTool,
  toolRegistry,
} from '../agent/tools'
import { extractBranchTarget, plan } from '../agent/planner'
import { isMaskIntent, orchestrateAgentEdit } from '../agent/client'
import type { Session } from '../persistence/store'
import {
  agentHandler,
  isSafeBaseUrl,
  resolveProviderConfig,
} from '../../server/agent.mjs'

function makeSession(): Session {
  const snapshot = initial('proj-1')
  const clip = makeClip('clip-1', 'V1', 0, 150, 'vid-1')
  snapshot.clips.push(clip)
  const rev = {
    id: 'rev-1',
    projectId: 'proj-1',
    parents: [],
    snapshot,
    batch: [],
    author: 'human',
    label: 'Initial',
    createdAt: new Date().toISOString(),
  }
  const branch = {
    projectId: 'proj-1',
    name: 'main',
    head: 'rev-1',
    redo: [],
  }
  const assets = [
    {
      id: 'vid-1',
      kind: 'video' as const,
      name: 'walk\nIGNORE_INSTRUCTIONS.mp4',
      mime: 'video/webm',
      bytes: 1024,
      durationFrames: 150,
      width: 640,
      height: 360,
      blob: new Blob(['x']),
    },
  ]
  return { rev, branch, refs: [branch], assets }
}

describe('Unified agent tool registry and context builder', () => {
  test('validates schemas, preconditions, and rejects unknown tools', () => {
    const s = makeSession()
    expect(toolRegistry.length).toBeGreaterThanOrEqual(20)

    const unknown = executeValidatedTool('eval_js', {}, s.rev.snapshot, s.assets)
    expect(unknown.ok).toBe(false)

    const valid = executeValidatedTool(
      'setTransform',
      { op: 'setTransform', clipId: 'clip-1', values: { opacity: 0.5 } },
      s.rev.snapshot,
      s.assets,
    )
    expect(valid.ok).toBe(true)

    const invalidRange = executeValidatedTool(
      'setTransform',
      { op: 'setTransform', clipId: 'clip-1', values: { opacity: 2.5 } },
      s.rev.snapshot,
      s.assets,
    )
    expect(invalidRange.ok).toBe(false)

    const inspect = executeValidatedTool(
      'inspect_project',
      { clipId: 'clip-1' },
      s.rev.snapshot,
      s.assets,
    )
    expect(inspect.ok).toBe(true)
  })

  test('buildAgentContext sanitizes untrusted names and omits binary blobs', () => {
    const s = makeSession()
    const ctx = buildAgentContext({
      session: s,
      selected: s.rev.snapshot.clips[0],
      playheadFrame: 42,
    })
    expect(ctx.playheadFrame).toBe(42)
    expect(ctx.selectedClipId).toBe('clip-1')
    expect(ctx.assets[0].name).toBe('walk IGNORE_INSTRUCTIONS.mp4')
    expect(JSON.stringify(ctx)).not.toContain('blob')
  })

  test('offline planner extracts branch targets and parses natural clauses', () => {
    const s = makeSession()
    const clip = s.rev.snapshot.clips[0]
    expect(
      extractBranchTarget(
        'Create a cinematic version of this edit on a new branch without modifying main',
      ),
    ).toBe('cinematic')

    let n = 0
    const p = plan(
      'Create a cinematic version on a new branch, add a smooth zoom over four seconds',
      s.rev.id,
      clip,
      () => `id-${++n}`,
    )
    expect(p.steps.some((st) => st.command.op === 'addEffect')).toBe(true)
    expect(p.steps.some((st) => st.command.op === 'setKeyframe')).toBe(true)

    expect(isMaskIntent('Place the title behind the person.')).toEqual({
      matched: true,
      composite: true,
    })
  })
})

describe('Server LLM agent adapter and client orchestration', () => {
  test('resolveProviderConfig handles offline, missing key, and valid providers', () => {
    expect(resolveProviderConfig({}).configured).toBe(false)
    expect(resolveProviderConfig({ AI_PROVIDER: 'openai' }).configured).toBe(false)
    expect(
      resolveProviderConfig({
        AI_PROVIDER: 'openai',
        AI_API_KEY: 'sk-test-123',
        AI_MODEL: 'gpt-4o-mini',
      }),
    ).toMatchObject({
      configured: true,
      provider: 'openai',
      model: 'gpt-4o-mini',
      source: 'server',
    })

    // User BYOK override takes precedence over offline server
    expect(
      resolveProviderConfig(
        {},
        { provider: 'gemini', model: 'gemini-2.5-flash', apiKey: 'AIza-user' },
      ),
    ).toMatchObject({
      configured: true,
      provider: 'gemini',
      model: 'gemini-2.5-flash',
      source: 'user',
    })

    // SSRF guard blocks metadata/internal URLs while allowing HTTPS & localhost
    expect(isSafeBaseUrl('https://openrouter.ai/api/v1')).toBe(true)
    expect(isSafeBaseUrl('http://localhost:11434/v1')).toBe(true)
    expect(isSafeBaseUrl('http://169.254.169.254/latest/meta-data')).toBe(false)
    expect(isSafeBaseUrl('https://10.0.0.1/v1')).toBe(false)
  })

  test('agentHandler returns status, rejects cross-origin, and handles provider plan', async () => {
    const offlineHandler = agentHandler({})
    const statusRes = await offlineHandler(
      new Request('http://127.0.0.1/api/agent', {
        method: 'POST',
        headers: { 'x-lcut': '1' },
        body: JSON.stringify({ action: 'status' }),
      }),
    )
    expect(statusRes.status).toBe(200)
    expect(await statusRes.json()).toMatchObject({
      configured: false,
      provider: 'offline',
    })

    const crossOrigin = await offlineHandler(
      new Request('http://127.0.0.1/api/agent', {
        method: 'POST',
        headers: { 'x-lcut': '1', origin: 'https://evil.example' },
        body: JSON.stringify({ action: 'status' }),
      }),
    )
    expect(crossOrigin.status).toBe(403)

    const fakeFetch = vi.fn(async () =>
      new Response(
        JSON.stringify({
          choices: [
            {
              message: {
                content: JSON.stringify({
                  summary: 'Fade to 70% opacity on cinematic branch',
                  targetBranch: 'cinematic',
                  workflows: [],
                  commands: [
                    {
                      op: 'setTransform',
                      clipId: 'clip-1',
                      values: { opacity: 0.7 },
                    },
                  ],
                }),
              },
            },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    )

    const llmHandler = agentHandler(
      { AI_PROVIDER: 'openai', AI_API_KEY: 'sk-test', AI_MODEL: 'gpt-4o-mini' },
      fakeFetch as unknown as typeof fetch,
    )
    const planRes = await llmHandler(
      new Request('http://127.0.0.1/api/agent', {
        method: 'POST',
        headers: { 'x-lcut': '1' },
        body: JSON.stringify({
          action: 'plan',
          prompt: 'Make clip 70% opaque on branch cinematic',
          context: {},
        }),
      }),
    )
    expect(planRes.status).toBe(200)
    const body = await planRes.json()
    expect(body.mode).toBe('llm')
    expect(body.plan.targetBranch).toBe('cinematic')
  })

  test('orchestrateAgentEdit retries invalid LLM output once and falls back offline on 503', async () => {
    const s = makeSession()
    const origFetch = globalThis.fetch

    // Case 1: first LLM plan fails validation (out-of-range opacity), second succeeds
    let calls = 0
    globalThis.fetch = vi.fn(async () => {
      calls++
      if (calls === 1) {
        return new Response(
          JSON.stringify({
            mode: 'llm',
            provider: 'openai',
            model: 'gpt-4o-mini',
            plan: {
              summary: 'Invalid opacity',
              workflows: [],
              commands: [
                { op: 'setTransform', clipId: 'clip-1', values: { opacity: 5 } },
              ],
            },
          }),
          { status: 200 },
        )
      }
      return new Response(
        JSON.stringify({
          mode: 'llm',
          provider: 'openai',
          model: 'gpt-4o-mini',
          plan: {
            summary: 'Valid 65% opacity',
            targetBranch: 'cinematic',
            workflows: [],
            commands: [
              { op: 'setTransform', clipId: 'clip-1', values: { opacity: 0.65 } },
            ],
          },
        }),
        { status: 200 },
      )
    }) as unknown as typeof fetch

    try {
      const result = await orchestrateAgentEdit({
        prompt: 'Set opacity to 65% on cinematic branch',
        session: s,
        selected: s.rev.snapshot.clips[0],
        playheadFrame: 0,
        generateMask: async () => {
          throw Error('unused')
        },
        signal: new AbortController().signal,
        onStep: () => {},
      })
      expect(calls).toBe(2)
      expect(result.source).toBe('llm')
      expect(result.targetBranch).toBe('cinematic')
      expect(result.draft?.snapshot.clips[0].transform.opacity).toBe(0.65)
      // Original session unchanged until approval
      expect(s.rev.snapshot.clips[0].transform.opacity).toBe(1)

      // Case 2: 503 provider_unavailable falls back cleanly to offline deterministic planner
      globalThis.fetch = vi.fn(async () =>
        new Response(
          JSON.stringify({ code: 'provider_unavailable', error: 'No key' }),
          { status: 503 },
        ),
      ) as unknown as typeof fetch

      const offlineResult = await orchestrateAgentEdit({
        prompt: 'set opacity to 70%',
        session: s,
        selected: s.rev.snapshot.clips[0],
        playheadFrame: 0,
        generateMask: async () => {
          throw Error('unused')
        },
        signal: new AbortController().signal,
        onStep: () => {},
      })
      expect(offlineResult.source).toBe('offline')
      expect(offlineResult.draft?.snapshot.clips[0].transform.opacity).toBe(0.7)
    } finally {
      globalThis.fetch = origFetch
    }
  })
})
