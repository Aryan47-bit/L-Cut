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
    const clauses = goal
      .trim()
      .replace(/\.$/, '')
      .split(/\s*(?:,|;|\s+and\s+|\s+\+\s+)\s*/i)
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
      else if ((m = part.match(/^add blur (\d+(?:\.\d+)?)(?:px)?$/i)))
        cmds.push({
          op: 'addEffect',
          clipId,
          effectId: next(),
          type: 'blur',
          value: +m[1],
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
          /^zoom(?: in)?(?: over (\d+(?:\.\d+)?)\s*(?:s|seconds?))?$/i,
        ))
      ) {
        const last = Math.min(duration - 1, frames(+(m[1] ?? 4)))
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
