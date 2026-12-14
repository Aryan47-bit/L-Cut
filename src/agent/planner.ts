import { z } from 'zod'
import {
  applyCommand,
  command,
  frames,
  makeClip,
  type Project,
  type Command,
  type Asset,
  type Clip,
} from '../domain/editor'

export const schema = z.strictObject({
  schemaVersion: z.literal(1),
  goal: z.string().max(16000),
  baseRevisionId: z.string(),
  steps: z
    .array(
      z.strictObject({
        id: z.string(),
        kind: z.literal('command'),
        command,
        description: z.string(),
      }),
    )
    .min(1)
    .max(16),
})

export type Plan = z.infer<typeof schema>

const NUMBER_WORDS: Record<string, number> = {
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
  ten: 10,
}

function parseSecondsToken(raw?: string) {
  if (!raw) return undefined
  const lower = raw.trim().toLowerCase()
  if (lower in NUMBER_WORDS) return NUMBER_WORDS[lower]
  const n = Number(lower)
  return Number.isFinite(n) ? n : undefined
}

export function extractBranchTarget(goal: string): string | undefined {
  const stop = /^(a|an|the|new|this|that|without|with|and|or|from|to|on|in|for|of)$/i
  const named = goal.match(
    /\bbranch\s+(?:named|called)\s+([a-zA-Z0-9_-]{1,40})\b/i,
  )
  if (named?.[1] && !stop.test(named[1])) return named[1]

  const styled = goal.match(
    /\bcreate\s+(?:a\s+|an\s+)?([a-zA-Z0-9_-]{1,40})\s+version\b/i,
  )
  if (styled?.[1] && !stop.test(styled[1])) return styled[1]

  const direct = goal.match(/\bbranch\s+([a-zA-Z0-9_-]{1,40})\b/i)
  if (direct?.[1] && !stop.test(direct[1])) return direct[1]

  return undefined
}

export function plan(
  goal: string,
  baseRevisionId: string,
  selected: Clip | undefined,
  next: () => string,
) {
  const cmds: Command[] = []
  if (goal.trim().startsWith('['))
    cmds.push(...z.array(command).min(1).max(16).parse(JSON.parse(goal)))
  else {
    if (!selected) throw Error('Select one clip first')
    let { id: clipId, start, duration, sourceIn, transform } = selected
    const cleaned = goal
      .trim()
      .replace(/\.$/, '')
      .replace(
        /\bwithout modifying (?:main|current branch)\b/gi,
        '',
      )
      .replace(
        /\b(?:on|to|in)\s+(?:a\s+)?(?:new\s+)?branch(?:\s+named|\s+called)?\s+[a-zA-Z0-9_-]{1,40}\b/gi,
        '',
      )
      .trim()
    const clauses = cleaned
      .split(/\s*(?:,|;|\s+and\s+|\s+\+\s+)\s*/i)
      .map((s) => s.trim())
      .filter(Boolean)

    for (const part of clauses) {
      let m: RegExpMatchArray | null
      if ((m = part.match(/^split at (\d+(?:\.\d+)?)\s*(?:s|seconds?)$/i))) {
        const timelineFrame = frames(+m[1]),
          rightClipId = next()
        cmds.push({ op: 'splitClip', clipId, timelineFrame, rightClipId })
        duration -= timelineFrame - start
        sourceIn += timelineFrame - start
        start = timelineFrame
        clipId = rightClipId
      } else if (
        (m = part.match(/^trim end by (\d+(?:\.\d+)?)\s*(?:s|seconds?)$/i))
      ) {
        duration -= frames(+m[1])
        cmds.push({
          op: 'trimClip',
          clipId,
          newStart: start,
          newDuration: duration,
          newSourceIn: sourceIn,
        })
      } else if (
        (m = part.match(
          /^move selected clip to (\d+(?:\.\d+)?)\s*(?:s|seconds?)$/i,
        ))
      ) {
        start = frames(+m[1])
        cmds.push({
          op: 'moveClip',
          clipId,
          targetTrackId: selected.trackId,
          start,
        })
      } else if (
        (m = part.match(/^(?:set )?(opacity|scale) to (\d+(?:\.\d+)?)%$/i))
      ) {
        const values = { [m[1].toLowerCase()]: +m[2] / 100 }
        transform = { ...transform, ...values }
        cmds.push({ op: 'setTransform', clipId, values })
      } else if (/^mute$/i.test(part))
        cmds.push({ op: 'setAudio', clipId, values: { muted: true } })
      else if ((m = part.match(/^set volume to (-?\d+(?:\.\d+)?)\s*db$/i)))
        cmds.push({ op: 'setAudio', clipId, values: { gainDb: +m[1] } })
      else if (
        (m = part.match(/^add blur (\d+(?:\.\d+)?)(?:px)?$/i)) ||
        (m = part.match(/^blur(?:\s+(?:the\s+)?(?:background|clip))?(?:\s+(\d+(?:\.\d+)?))?$/i))
      )
        cmds.push({
          op: 'addEffect',
          clipId,
          effectId: next(),
          type: 'blur',
          value: +(m[1] ?? 8),
        })
      else if (/^desaturate$/i.test(part))
        cmds.push({
          op: 'addEffect',
          clipId,
          effectId: next(),
          type: 'saturation',
          value: 0,
        })
      else if ((m = part.match(/^add title (.+)$/i)))
        cmds.push({
          op: 'insertClip',
          clip: makeClip(
            next(),
            selected.trackId === 'V2' ? 'V3' : 'V2',
            start,
            duration,
            undefined,
            m[1],
          ),
        })
      else if (
        (m = part.match(
          /^(?:add\s+a\s+)?(?:smooth\s+|slow\s+)?zoom(?:\s+in)?(?:\s+over\s+(\d+(?:\.\d+)?|one|two|three|four|five|six|seven|eight|nine|ten)\s*(?:s|seconds?))?$/i,
        ))
      ) {
        const secs = parseSecondsToken(m[1]) ?? 4
        const last = Math.min(duration - 1, frames(secs))
        if (last < 1) throw Error('Zoom requires two or more frames')
        for (const frame of [0, last])
          cmds.push({
            op: 'setKeyframe',
            clipId,
            keyframe: {
              id: next(),
              property: 'transform.scale',
              frame,
              value: transform.scale * (frame ? 1.12 : 1),
              interpolation: 'ease',
            },
          })
      } else if (/^create\s+a\s+cinematic\s+version/i.test(part)) {
        cmds.push(
          {
            op: 'addEffect',
            clipId,
            effectId: next(),
            type: 'contrast',
            value: 1.15,
          },
          {
            op: 'addEffect',
            clipId,
            effectId: next(),
            type: 'saturation',
            value: 0.8,
          },
        )
      } else if (/^create\s+a\s+clean\s+version(?:\s+with\s+no\s+background\s+effects)?$/i.test(part)) {
        for (const fx of selected.effects) {
          cmds.push({ op: 'removeEffect', clipId, effectId: fx.id })
        }
        if (!selected.effects.length) {
          cmds.push({
            op: 'setTransform',
            clipId,
            values: { x: 0, y: 0, scale: 1, rotation: 0, opacity: 1 },
          })
        }
      } else
        throw Error(
          'Unsupported clause “' +
            part +
            '”. Try split at 2s, zoom in, add title L CUT',
        )
    }
  }
  return schema.parse({
    schemaVersion: 1,
    goal,
    baseRevisionId,
    steps: cmds.map((command) => ({
      id: next(),
      kind: 'command',
      command,
      description: command.op,
    })),
  })
}

export function execute(p: Project, assets: Asset[], raw: Plan, base: string) {
  const parsed = schema.parse(raw)
  if (parsed.baseRevisionId !== base)
    throw Error('Stale draft. Rebuild from current head.')
  let snapshot = p
  const trace = parsed.steps.map(({ command }, i) => {
    const before = performance.now()
    try {
      snapshot = applyCommand(snapshot, command, assets)
    } catch (e) {
      throw Error(
        'Step ' + (i + 1) + ' ' + command.op + ' failed: ' + String(e),
      )
    }
    return { command, ms: performance.now() - before }
  })
  return { snapshot, trace, batch: trace.map((t) => t.command), base }
}

export type Draft = ReturnType<typeof execute>
