# L Cut — Architecture

This document describes the actual implemented architecture of L Cut as verified in the codebase.

## 1. Project & Sequence Data Model

Defined in [src/domain/editor.ts](src/domain/editor.ts) using strict Zod schemas (`z.strictObject`):

- **Project**: `schemaVersion: 1`, `id`, `name`, fixed `fps: 30`, fixed canvas `width: 1280`, `height: 720`, `tracks[]`, `clips[]`. Maximum sequence duration is `900` frames (`30s`).
- **Tracks**: `{ id, kind: 'video' | 'audio', order, label, locked, visible, muted }`. Video tracks composite in ascending `order` (`V1` bottom → `V3` top).
- **Clips** (`kind: 'media' | 'title'`):
  - Shared fields: `id`, `trackId`, `start` (frame), `duration` (positive int frames), `sourceIn`, `transform` (`x, y, scale, rotation, opacity`), `effects[]` (`blur, brightness, contrast, saturation`), `keyframes[]` (`property, frame, value, interpolation: 'linear' | 'ease' | 'hold'`), `gainDb`, `muted`, `audioEnabled`.
  - Media clip: `assetId`, optional `mask` (`{ assetId, mode: 'foreground' | 'background', featherPx, invert, correctionAssetId? }`).
  - Title clip: `title` (`{ text, color, fontSize, x, y, align }`).
- **Invariants (`validate`)**: Rejects overlapping clips on the same track, out-of-range source offsets, clips extending past frame `900`, audio assets on video tracks (and vice versa), incomplete mask frame coverage, out-of-bounds keyframes, and invalid property ranges.

## 2. Unified Editing Command Registry

Every mutation — whether triggered by timeline drag, inspector input, keyboard shortcut, or AI agent — flows through `applyCommand(project, command, assets)` / `applyBatch(...)`:

```mermaid
flowchart LR
  Human[Timeline / Inspector / Shortcuts] --> Batch[Command or Command Batch]
  Agent[LLM or Offline Planner] --> Validate[Zod Schema + Tool Preconditions]
  Validate --> Draft[Isolated Draft Snapshot]
  Draft -->|User Approves| Batch
  Batch --> Apply[applyBatch -> validate]
  Apply --> Rev[New Immutable Revision]
```

- **19 Commands**: `addTrack`, `setTrackFlags`, `insertClip`, `moveClip`, `trimClip`, `splitClip`, `removeClip`, `duplicateClip`, `setTransform`, `setAudio`, `addEffect`, `setEffect`, `removeEffect`, `setKeyframe`, `removeKeyframe`, `setTitle`, `attachMask`, `updateMask`, `removeMask`.
- **Atomicity**: `applyBatch` clones the project via `structuredClone` and validates every intermediate step. Any failure leaves the committed `Session` untouched.

## 3. Agentic AI & Provider Architecture

- **Server adapter** ([server/agent.mjs](server/agent.mjs), [api/agent.js](api/agent.js), mounted in [vite.config.ts](vite.config.ts)):
  - Accepts same-origin `POST /api/agent` with `x-lcut: 1`.
  - `action: 'status'` returns `{ configured, provider, model, reason? }` without exposing credentials.
  - `action: 'plan'` calls `openai`, `openai-compatible`, `gemini`, or `anthropic` with a `25s` timeout (`AbortController`) and strict JSON output instructions.
- **Tool registry & context** ([src/agent/tools.ts](src/agent/tools.ts)):
  - Exposes `inspect_project`, `isolate_subject` (segmentation + multi-layer composite workflow), and all 19 commands with typed schemas and preconditions.
  - `buildAgentContext` constructs a compact JSON summary (clip timing, transforms, effects, keyframes, branch name, sanitized asset names) while omitting blobs, raw mask frames, and full history.
- **Orchestration & retries** ([src/agent/client.ts](src/agent/client.ts), [src/agent/planner.ts](src/agent/planner.ts)):
  - Supports up to 2 bounded retries if LLM output fails `llmPlanResponseSchema` or `applyBatch` validation (feeding the validation error back to the provider).
  - Falls back cleanly to the deterministic offline clause/JSON planner when `/api/agent` returns `503 provider_unavailable` or when offline mode is selected.
  - Never mutates `Session` directly; produces a previewable `Draft` (`Before` / `After` + field diff) that commits atomically on user approval (optionally onto a new branch).

## 4. Rotoscoping, Mask Persistence & Compositing

- **Segmentation** ([src/roto/provider.ts](src/roto/provider.ts), [src/roto/masks.ts](src/roto/masks.ts)):
  - Loads `@mediapipe/tasks-vision` ImageSegmenter (`person.tflite`, CPU delegate, WASM files in `public/models/`).
  - Scales frames to max `640×360`, checks `db.assets` first for reusable cached masks covering `[sourceIn, sourceIn + duration)`, and writes per-frame `Uint8ClampedArray` alphas into IndexedDB `maskFrames` (`[maskId+sourceFrame]`).
  - Yields between frames to keep `AbortController` cancellation responsive.
  - Supports manual ellipse generation when model inference is skipped or unavailable.
- **Frame Corrections** ([src/roto/Brush.tsx](src/roto/Brush.tsx), `correct()` in [src/roto/masks.ts](src/roto/masks.ts)):
  - Stores sparse per-frame overrides in IndexedDB `maskCorrections` (`[correctionId+sourceFrame]`), copying unchanged frame overrides forward to a new immutable correction asset ID so branch histories remain isolated.
- **Compositing & Occlusion** ([src/render/plan.ts](src/render/plan.ts), [src/render/mask.ts](src/render/mask.ts), [src/media/player.ts](src/media/player.ts)):
  - `resolveRenderPlan(project, frame)` interpolates keyframes (`linear`, `ease`, `hold`), builds CSS filter strings (`blur`, `brightness`, `contrast`, `saturation`), and calculates audio gain (`10 ** (gainDb / 20)`).
  - `MaskLayer.paint` composites the source frame onto a `1280×720` layer, applies optional Gaussian feathering (`ctx.filter = blur(featherPx)`), and masks with `destination-in` / `destination-out`.
  - When `V1` holds background + blur/desaturate, `V2` holds a title, and `V3` holds the foreground-masked duplicate (`audioEnabled: false`), `V3` renders last and physically occludes the `V2` title.

## 5. Preview & Export Relationship

Both Preview and Export use the exact same `Player.draw(project, assets, frame, play)` Canvas + Web Audio pipeline ([src/media/player.ts](src/media/player.ts)):

- `Player.run(..., record = true)` preloads media decoders and pre-warms mask frames, connects `this.bus` (`AudioContext` `GainNode`) and `canvas.captureStream(30)` (or a `1920×1080` scaled mirror canvas when `1080p` is selected) to `MediaRecorder` ([src/export/capture.ts](src/export/capture.ts)).
- Playback and export advance on `requestAnimationFrame` against wall-clock time (`30 fps`), aborting if frame stalls exceed 15 frames during recording and releasing all stream tracks and object URLs in `finally`.

## 6. Immutable Revisions, Branching & Three-Way Merge

- **Storage** ([src/persistence/store.ts](src/persistence/store.ts)): IndexedDB (`l-cut`, `l-cut-demo`, or `l-cut-<workspaceUuid>`) stores `projects`, `assets`, `revisions`, `branches` (`head` + per-branch `redo` stack), `maskFrames`, and `maskCorrections`.
- **Optimistic locking**: `save()` verifies `branch.head === s.rev.id` inside a Dexie `rw` transaction so a second tab cannot silently overwrite a newer head.
- **Merge & Cherry-Pick** ([src/history/merge.ts](src/history/merge.ts)):
  - `mergeBase()` computes the lowest common ancestor (refusing criss-cross merges with multiple bases).
  - `propose()` normalizes tracks/clips/effects/keyframes by ID (`timing` and `mask` treated as atomic subtrees) and performs a three-way field merge.
  - Non-conflicting edits merge automatically; competing changes record explicit conflicts (`ours` / `theirs`) and validate locked tracks and timeline invariants (`validate`) before allowing confirmation.

## 7. Collaboration Server & Security Model

- **Local** ([server/repository.mjs](server/repository.mjs)): SQLite-backed repository store (`.lcut/repositories.sqlite`, `:memory:` in test mode).
- **Hosted Vercel** ([api/repos.js](api/repos.js), [server/cloud.mjs](server/cloud.mjs), [server/actions.mjs](server/actions.mjs)): Private Vercel Blob store with ETag optimistic concurrency (`409` on conflict), 3 MiB gzipped request/chunk limits, and 24 MiB state metadata cap.
- **Permissions**:
  - `create` requires `LCUT_CREATE_KEY` (`timingSafeEqual` SHA-256 check on hosted deployments).
  - Members authenticate via SHA-256 hashed bearer tokens; roles are `owner`, `editor`, `reviewer`.
  - One-time invitations expire after 24 hours and are invalidated upon first join.
  - Protected `main` blocks direct pushes and requires a pull request approved by a member other than the PR author before the owner can merge.
