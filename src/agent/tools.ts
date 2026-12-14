import { z } from 'zod'
import {
  applyCommand,
  command,
  duration,
  end,
  type Asset,
  type Clip,
  type Command,
  type Project,
} from '../domain/editor'
import type { Session } from '../persistence/store'

export type ToolCategory =
  | 'inspect'
  | 'timeline'
  | 'transform'
  | 'effects'
  | 'keyframes'
  | 'titles'
  | 'masking'
  | 'version_control'

export interface AgentToolSpec {
  name: string
  category: ToolCategory
  description: string
  preconditions: string
  schema: z.ZodTypeAny
}

export const isolateSubjectSchema = z.strictObject({
  tool: z.literal('isolate_subject'),
  clipId: z.string().regex(/^[\w-]+$/),
  composite: z.boolean().default(true),
  manualEllipse: z.boolean().default(false),
  titleText: z.string().min(1).max(160).optional(),
  blurAmount: z.number().min(0).max(30).optional(),
  desaturate: z.number().min(0).max(2).optional(),
  zoomScale: z.number().min(0.1).max(4).optional(),
  zoomSeconds: z.number().min(0.1).max(30).optional(),
})

export type IsolateSubjectWorkflow = z.infer<typeof isolateSubjectSchema>

export const llmPlanResponseSchema = z.strictObject({
  summary: z.string().min(1).max(400),
  targetBranch: z
    .string()
    .regex(/^[a-zA-Z0-9_-]{1,40}$/)
    .optional(),
  clarification: z.string().min(1).max(500).optional(),
  workflows: z.array(isolateSubjectSchema).max(4).default([]),
  commands: z.array(command).max(16).default([]),
})

export type LlmPlanResponse = z.infer<typeof llmPlanResponseSchema>

const commandDescriptions: Record<Command['op'], { category: ToolCategory; description: string; preconditions: string }> = {
  addTrack: {
    category: 'timeline',
    description: 'Add a new video or audio track to the timeline.',
    preconditions: 'Unique track id and unique integer order.',
  },
  setTrackFlags: {
    category: 'timeline',
    description: 'Toggle track locked, visible, or muted flags.',
    preconditions: 'Target trackId must exist.',
  },
  insertClip: {
    category: 'timeline',
    description: 'Insert a media or title clip onto a compatible track.',
    preconditions: 'No clip overlap on track, end <= 900 frames, media asset exists.',
  },
  moveClip: {
    category: 'timeline',
    description: 'Move an existing clip to a new start frame and/or compatible track.',
    preconditions: 'Clip and target track exist, track not locked, no overlap.',
  },
  trimClip: {
    category: 'timeline',
    description: 'Trim clip in/out timing (newStart, newSourceIn, newDuration).',
    preconditions: 'newDuration >= 1, source range valid, track not locked, no overlap.',
  },
  splitClip: {
    category: 'timeline',
    description: 'Split a clip at timelineFrame creating a right-hand clip with rightClipId.',
    preconditions: 'timelineFrame strictly inside clip bounds, track not locked.',
  },
  removeClip: {
    category: 'timeline',
    description: 'Remove a clip from the timeline.',
    preconditions: 'Clip exists and its track is not locked.',
  },
  duplicateClip: {
    category: 'timeline',
    description: 'Duplicate an existing clip onto a track at start frame with optional audioEnabled.',
    preconditions: 'Source clip exists, newId unique, no overlap on target track.',
  },
  setTransform: {
    category: 'transform',
    description: 'Update clip transform fields (x, y, scale, rotation, opacity).',
    preconditions: 'Clip exists, track not locked, scale in [0.1,4], opacity in [0,1].',
  },
  setAudio: {
    category: 'timeline',
    description: 'Adjust clip audio gainDb (-60..12), muted, or audioEnabled.',
    preconditions: 'Clip exists and track is not locked.',
  },
  addEffect: {
    category: 'effects',
    description: 'Attach a visual effect (blur, brightness, contrast, saturation) to a clip.',
    preconditions: 'Clip exists, unique effectId, valid range for effect type.',
  },
  setEffect: {
    category: 'effects',
    description: 'Modify an existing effect value or enabled bypass flag.',
    preconditions: 'Clip and effectId exist, track not locked.',
  },
  removeEffect: {
    category: 'effects',
    description: 'Remove an effect from a clip.',
    preconditions: 'Clip and effectId exist, track not locked.',
  },
  setKeyframe: {
    category: 'keyframes',
    description: 'Set or update an animation keyframe (linear, ease, hold) on a property.',
    preconditions: 'frame within [0, clip.duration - 1], valid target property.',
  },
  removeKeyframe: {
    category: 'keyframes',
    description: 'Delete a keyframe on a property at frame.',
    preconditions: 'Keyframe exists at frame for property, track not locked.',
  },
  setTitle: {
    category: 'titles',
    description: 'Update title clip text, hex color, fontSize, position (x, y), or align.',
    preconditions: 'Target clip must have kind === "title" and unlocked track.',
  },
  attachMask: {
    category: 'masking',
    description: 'Attach a generated mask asset to a video clip (mode, featherPx, invert).',
    preconditions: 'Target clip is video media covering mask source range.',
  },
  updateMask: {
    category: 'masking',
    description: 'Update mask mode (foreground/background), featherPx (0..30), invert, or correctionAssetId.',
    preconditions: 'Target clip already has an attached mask.',
  },
  removeMask: {
    category: 'masking',
    description: 'Detach the mask from a clip.',
    preconditions: 'Target clip has a mask and unlocked track.',
  },
}

const inspectInputSchema = z.strictObject({
  clipId: z.string().regex(/^[\w-]+$/).optional(),
})

export const toolRegistry: AgentToolSpec[] = [
  {
    name: 'inspect_project',
    category: 'inspect',
    description: 'Inspect sequence dimensions, duration, tracks, clips, and assets.',
    preconditions: 'Project loaded.',
    schema: inspectInputSchema,
  },
  {
    name: 'isolate_subject',
    category: 'masking',
    description:
      'Generate a frame-indexed person segmentation mask (or manual ellipse) and optionally build a 3-layer foreground/title/background composite with zoom keyframes.',
    preconditions:
      'Target clip must be an unmasked video clip (<= 12s). For full 3-layer composite, clip must be on V1 with V2 and V3 clear.',
    schema: isolateSubjectSchema,
  },
  ...command.options.map((opt) => {
    const op = opt.shape.op.value as Command['op']
    const meta = commandDescriptions[op]
    return {
      name: op,
      category: meta.category,
      description: meta.description,
      preconditions: meta.preconditions,
      schema: opt,
    }
  }),
]

export type ToolResult<T = unknown> =
  | { ok: true; tool: string; data: T }
  | { ok: false; tool: string; error: string }

export function executeValidatedTool(
  toolName: string,
  input: unknown,
  project: Project,
  assets: Asset[],
): ToolResult {
  const spec = toolRegistry.find((t) => t.name === toolName)
  if (!spec) {
    return { ok: false, tool: toolName, error: `Unknown tool "${toolName}".` }
  }
  const parsed = spec.schema.safeParse(input)
  if (!parsed.success) {
    return {
      ok: false,
      tool: toolName,
      error: parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; '),
    }
  }
  if (toolName === 'inspect_project') {
    const { clipId } = parsed.data as z.infer<typeof inspectInputSchema>
    if (clipId) {
      const clip = project.clips.find((c) => c.id === clipId)
      if (!clip) return { ok: false, tool: toolName, error: `Clip "${clipId}" not found.` }
      return { ok: true, tool: toolName, data: clip }
    }
    return {
      ok: true,
      tool: toolName,
      data: {
        id: project.id,
        name: project.name,
        durationFrames: duration(project),
        tracks: project.tracks,
        clips: project.clips,
      },
    }
  }
  if (toolName === 'isolate_subject') {
    const wf = parsed.data as IsolateSubjectWorkflow
    const clip = project.clips.find((c) => c.id === wf.clipId)
    if (!clip || clip.kind !== 'media') {
      return { ok: false, tool: toolName, error: 'Select an existing media clip.' }
    }
    const asset = assets.find((a) => a.id === clip.assetId)
    if (!asset || asset.kind !== 'video') {
      return { ok: false, tool: toolName, error: 'Subject masking requires a video clip.' }
    }
    if (clip.mask) {
      return { ok: false, tool: toolName, error: 'Clip already has a mask attached.' }
    }
    if (
      wf.composite &&
      (clip.trackId !== 'V1' ||
        clip.effects.length > 0 ||
        clip.keyframes.length > 0 ||
        clip.duration < 2 ||
        project.clips.some(
          (c) =>
            ['V2', 'V3'].includes(c.trackId) &&
            end(c) > clip.start &&
            c.start < end(clip),
        ))
    ) {
      return {
        ok: false,
        tool: toolName,
        error: 'Full composite requires a plain V1 clip (>= 2 frames) with V2 and V3 clear.',
      }
    }
    return { ok: true, tool: toolName, data: wf }
  }
  try {
    const next = applyCommand(project, parsed.data as Command, assets)
    return { ok: true, tool: toolName, data: next }
  } catch (e) {
    return {
      ok: false,
      tool: toolName,
      error: e instanceof Error ? e.message : String(e),
    }
  }
}

function sanitizeUntrustedText(text: string, maxLen = 120) {
  return text.replace(/[\u0000-\u001f\u007f]/g, ' ').slice(0, maxLen)
}

export function buildAgentContext({
  session,
  selected,
  playheadFrame,
}: {
  session: Session
  selected?: Clip
  playheadFrame: number
}) {
  const p = session.rev.snapshot
  return {
    project: {
      id: p.id,
      name: sanitizeUntrustedText(p.name, 80),
      fps: p.fps,
      width: p.width,
      height: p.height,
      durationFrames: duration(p),
      maxFrames: 900,
    },
    playheadFrame,
    selectedClipId: selected?.id ?? null,
    branch: {
      name: session.branch.name,
      revisionId: session.rev.id,
      revisionLabel: sanitizeUntrustedText(session.rev.label, 80),
    },
    availableBranches: session.refs.map((b) => b.name),
    tracks: p.tracks.map((t) => ({
      id: t.id,
      kind: t.kind,
      order: t.order,
      label: sanitizeUntrustedText(t.label, 30),
      locked: t.locked,
      visible: t.visible,
      muted: t.muted,
    })),
    clips: p.clips.map((c) => ({
      id: c.id,
      kind: c.kind,
      trackId: c.trackId,
      start: c.start,
      duration: c.duration,
      end: end(c),
      sourceIn: c.sourceIn,
      transform: c.transform,
      effects: c.effects,
      keyframes: c.keyframes,
      gainDb: c.gainDb,
      muted: c.muted,
      audioEnabled: c.audioEnabled,
      ...(c.kind === 'media'
        ? { assetId: c.assetId, mask: c.mask ?? null }
        : {
            title: {
              ...c.title,
              text: sanitizeUntrustedText(c.title.text, 160),
            },
          }),
    })),
    assets: session.assets
      .filter((a) => a.kind !== 'mask')
      .map((a) => ({
        id: a.id,
        kind: a.kind,
        name: sanitizeUntrustedText(a.name, 100),
        durationFrames: a.durationFrames ?? null,
        width: a.width ?? null,
        height: a.height ?? null,
      })),
    tools: toolRegistry.map((t) => ({
      name: t.name,
      category: t.category,
      description: t.description,
      preconditions: t.preconditions,
    })),
  }
}
