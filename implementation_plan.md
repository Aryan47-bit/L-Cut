# L Cut — Agent-native browser video editor
## Clean-room, quota-conscious implementation plan for Codex / Antigravity

**Release:** v0.1 Cardboard-inspired engineering demo | **Date:** 2026-12-14
**Goal:** build a functioning standalone desktop-browser NLE from an empty repository, ending with Feature 1 (agent-controlled editing), Feature 2 (subject rotoscoping/compositing), and Feature 4 (Git-inspired timeline version control). This is an independent project, not affiliated with Cardboard or Adobe. The aim is a compelling engineering demonstration, not Premiere Pro parity.

## 0. Instructions to the coding agent

Read this file once. Use it as the implementation contract. Do not inspect, migrate, or resurrect the previous L Cut implementation. Do not delete any other folder/repository or push remotely. Work in a fresh L Cut directory; retain this plan. J-Cut is a read-only layout reference, not a dependency. The user owns decisions about deleting their old project.

**Quota discipline:** implement milestones in order, one vertical slice at a time. Do not rewrite passing components or spend a run generating a second plan. Use a single agent, minimal dependencies, narrowly scoped file reads and tests. Keep `STATUS.md` under 80 lines: current milestone, passed checks, unresolved issues, next action, commands to reproduce. After every milestone, run its gate, save status and make a local git commit if available (never push). If quota is low, stop at a passing checkpoint; do not start a broad refactor. If a gate fails, investigate the concrete failure, attempt at most two targeted fixes before reporting a blocker and keeping the last working version. Do not fake tests, model output, mask generation, exports, or API integrations. Do not silently downgrade a requirement. Avoid spending effort on P1 until all P0 demo gates pass.

- P0 = essential to the demo; P1 = optional if quota remains; P2 = explicitly deferred.
- Today target: stages 0–5, sequentially. A same-day complete demo is ambitious and depends on quota, machine, browser and model availability. Stage 2 is the first independently useful demo; stage 4 adds the strongest visual capability; stage 5 completes the requested trio.
- Use current installed versions or verified compatible stable packages and lock them. Prefer npm, one package manager. No unverified claims of compatibility. Do not install huge models or run paid requests without explicit approval. Runtime API billing is separate from coding-agent usage; offline editor remains usable.

## 1. Product, scope and demo contract

L Cut's differentiator: every editing action, whether performed by a person or AI, executes the same validated domain command. The result remains editable. AI changes are previewed in an isolated draft and only committed after approval. A user can branch the timeline, apply an alternative creative direction, compare the result and merge/cherry-pick safe changes. Media stays local unless the user explicitly enables an external provider and consents to the stated payload.

### 1.1 Required demo, start to finish

1. Create a 1280×720, 30 fps project. Import a 6–10 second landscape clip of one consenting person, ideally the user's own guitar performance, with sound, and optionally a second short clip. Add source to V1; scrub, split, trim and undo. Save baseline `main`.
2. On a selected clip ask: “Isolate the person, blur and desaturate the background, add a title behind the person, and slowly zoom in.” In offline mode a supported intent parser produces an explicit workflow; in configured LLM mode the model proposes the same typed tools. Show plan and actual per-tool progress, not invented reasoning or results.
3. Run real local person segmentation across the clip's frames; build a reusable mask asset. Create background treatment, foreground mask, behind-subject title and scale keyframes as individually editable project data. Show before/after and scrub to prove movement. Adjust feather and a keyframe manually, correct a mask on one frame. Apply the draft to a new branch `cinematic`.
4. Return to `main`, create `clean`, apply a different colour/zoom treatment. Show branch graph, compare the same playhead between two revisions, then merge a nonconflicting title change or cherry-pick it with explicit conflict handling. Verify main remains unchanged until merge.
5. Reload page, restore projects/revisions/masks, export a real 5–15 second video with audio. Re-import/play the actual output. Show editable project and real export, not a pre-rendered mock.

If no LLM key is available, demonstrate honestly labelled “Local command agent”; do not advertise it as a general-purpose LLM. If the segmentation model cannot be loaded, demonstrate manual mask animation and show model status; Feature 2 remains incomplete until real inference works. Use original or permissively licensed media; no bundled unlicensed songs/stock footage. Do not assume any Cardboard private APIs or integrations.

### 1.2 Feature cutline

| P0 | P1 only after gates | P2 not now |
|---|---|---|
| import video, image and audio; multitrack visual timeline, trim/split/move/delete, snapping, transport, zoom, volume/mute, titles; transform/opacity; blur/saturation/brightness/contrast; numeric keyframes and linear/ease/hold; canvas compositing; local save; export | simple curve handles/value graph, richer shortcuts, waveforms for more formats, optional SAM 2 adapter, MP4 remux helper, reference prompts | full WebGPU/WebCodecs rewrite, 4K/60fps, HDR, colour scopes, arbitrary effect graph, plugin marketplace, multiplayer, user accounts, billing, cloud storage, motion graphics generation (Feature 3), automated video linter (Feature 5), MCP, style extraction |
| shared typed command registry; atomic draft transactions; local intent planner; optional real LLM tool planner; visible trace | streaming LLM status, more tool vocabulary | unrestricted autonomous shell or arbitrary code execution |
| real local person masks, per-source-frame mask asset, foreground/background treatment, title occlusion, manual add/subtract brush on frame, feather/invert | arbitrary object tracking with SAM 2, propagated brush corrections, higher-resolution masks | training segmentation models, multi-subject identity tracking, production-grade hair matting |
| revision DAG, create/switch branches, history, undo/redo, diff, compare preview, conflict-safe merge and cherry-pick | visual DAG refinements, operation filtering | realtime collaboration, distributed Git protocol |

## 2. Fixed stack and architecture

Use Vite + React + TypeScript (strict), Zustand for transient UI state (or React context if simpler), Zod for command/project validation, Dexie/IndexedDB for persistence, Canvas 2D for one shared compositor, HTMLMediaElement for video/audio decode, Web Audio API for routing/gain, MediaRecorder + canvas capture for bounded demo exports, MediaPipe Tasks Vision Image Segmenter for local human foreground inference, Vitest and Playwright. CSS variables + CSS modules/plain CSS, Lucide icons. No Next.js/DB service needed. Optional minimal Node loopback/server proxy for LLM calls; never expose secrets in browser build. One frontend app, no monorepo. Use latest supported desktop Chrome/Edge as baseline; use feature probes and honest unsupported-format errors. Restrict demo to 720p 30fps, max 30s sequence, max 8 imported assets of up to 100 MiB each and max 30s per source initially (stills exempt duration). Roto job max 12 seconds, one person, 360p or lower inference resolution with native mask dimensions preserved. Limits configurable after testing. Do not claim source-frame accuracy for HTMLVideoElement seeking or professional export parity; timeline math is integer-frame precise; decoding/real-time capture is best effort. No frame drops hidden.

### 2.1 Directory structure

```text
l-cut/
  implementation_plan.md
  STATUS.md
  README.md
  package.json
  src/
    app/                # workspace, dialogs, shortcuts
    ui/                 # timeline, monitor, inspector, agent, history
    domain/             # types, schemas, time, commands, selectors
    media/              # import, object URLs, decoder pool, audio, transport
    render/             # pure render plan, canvas compositor, effects, masks
    persistence/        # Dexie tables, blob repository, transactions
    agent/              # tools, parser, planner, executor, draft review
    roto/               # model provider, inference job, mask cache, correction
    history/            # revisions, branch refs, diff, merge, cherry-pick
    export/             # capture service, capability probes
    tests/              # pure domain + integration tests
  server/               # optional minimal LLM proxy only
  public/models/        # local assets if license permits, otherwise setup instructions
  scripts/              # deterministic fixture generation, model setup if appropriate
  e2e/                  # Playwright
  docs/                 # short architecture and demo instructions
```

Single source of truth: persisted immutable revision snapshots + typed command batches. Zustand holds playhead, selection, zoom, drag previews, modal state and working revision pointer; do not persist temporary DOM handles. Domain never imports React or browser APIs. No mutation through components or agent. Rendering consumes resolved project state + assets; history operates on domain state, not UI. Jobs (mask/export) write immutable derived assets, then commands attach their IDs to a draft or committed revision. Asset store shared across revisions; do not duplicate video data for branches. No state held only in a canvas or hidden video element. Use local UUIDs, stable entity IDs, integer frames and versioned schemas.

## 3. J-Cut-inspired interface specification

Reference: https://github.com/Aryan47-bit/J-Cut. Its README documents a local editor, clip inspector, project/media import, prompt review and export. The reference is optional; inspect only the layout entry point/styles/screenshots if accessible; cap exploration to a handful of files and a few minutes. Recreate layout from scratch, not copy old logic or entire repo. If reference cannot run, use the exact fallback layout below. Do not spend a milestone recreating J-Cut pixel-for-pixel. Record whether layout is inferred or verified.

- Desktop-first dark NLE: background #101217, panel #191c23, raised #232730, borders #313641, text #e9ebf2, secondary #9aa2b1, violet accent #a78bfa, playhead #ff6475; video clips blue, audio green, titles purple. Use system sans and monospace timestamps. Compact professional spacing, no giant dashboard cards, no excessive gradients. At 1440×900: top bar 48px, middle panels ~55% height, bottom timeline ~37%, status 24px; resizable panels if simple. Min supported 1100px, below show desktop recommendation. All controls have focus states, tooltips, keyboard navigation and accessible names.
- Top: L Cut wordmark, project name, save status, branch selector, undo/redo, import, export. No login. Left 240px dock tabs Media / Effects / Titles. Media grid with real thumbnails, source metadata, import/drop area; drag to timeline or Add button. Effects list includes only implemented effects. Title insert button.
- Centre: program monitor canvas, zoom/fit, timecode, playback controls, frame step, before/after toggle. Overlay mask editor only when active (not part of exported image). Letterbox UI separate from actual project canvas. Selection bounding boxes and brushes on overlay.
- Right 340px dock tabs Inspector / Agent / History. Inspector grouped sections Transform, Effects, Mask, Audio, Title, Keyframes, based on selected clip. Numeric values editable via input, sliders, reset, keyframe diamond. Actual values and units shown. Mask view has source overlay, feather, invert, add/subtract brush, size, frame correction/reset. Agent panel contains prompt, supported capabilities, provider mode, plan, trace, cancel and review/commit/discard controls. History panel lists parent revisions, authors, branches, diff and conflicts; compare mode uses two monitors if feasible or a synchronized A/B toggle.
- Bottom timeline: ruler, playhead drag, zoom slider, tracks labelled V3/V2/V1/A1/A2, track lock/mute/visibility; clips with name and duration, trim handles, selected state, thumbnails (optional waveform), snap to playhead/clip edges within 6px. Drag/drop moves; visual drag preview commits on release. Toolbar: select, split, delete, add track, snap. Gap is explicit; overlap on same track rejected, not silently erased. Space play/pause, Left/Right step, S split, Delete clip, Ctrl/Cmd+Z undo, Ctrl/Cmd+Shift+Z redo. Ignore shortcuts while typing. Inspector input commits on blur/Enter, Escape cancels. Keep UI controls functional; hide deferred buttons.

## 4. Domain model and invariants

Project timeline runs at fixed 30fps. `frameToSeconds=f/30`; round incoming human seconds once; use exclusive end intervals `[start, start+duration)`. Source in/out also integer frames in project timebase, not claims of native source frame indices. Source mapping at rate 1: `srcFrame=sourceIn+(timelineFrame-start)`. No speed changes P0. Source duration frames floor with care around floating-point; trim cannot exceed decoded bounds. At most one active clip per track. Higher video track renders over lower; audio mixing independent. Background black. Total duration max visible clip end (including audio); empty project 0. Valid IDs only, no duplicate IDs, no negative or nonfinite values.

```ts
type Frame = number; // nonnegative safe integer
interface Project { schemaVersion:1; id:string; name:string; fps:30; width:1280; height:720; tracks:Track[]; clips:Clip[]; }
interface Track { id:string; kind:'video'|'audio'; order:number; label:string; locked:boolean; muted:boolean; visible:boolean }
interface Asset { id:string; kind:'video'|'audio'|'image'|'mask'; name:string; mime:string; bytes:number; durationFrames?:Frame; width?:number; height?:number; blobKey?:string; sha256?:string }
interface Clip { id:string; trackId:string; kind:'media'|'title'; assetId?:string; start:Frame; duration:Frame; sourceIn:Frame; transform:Transform; effects:Effect[]; mask?:MaskRef; title?:Title; gainDb:number; muted:boolean; audioEnabled:boolean; keyframes:Keyframe[] }
interface Transform { x:number; y:number; scale:number; rotation:number; opacity:number } // x/y offsets in sequence pixels, center anchor; scale=1, opacity=1
interface Effect { id:string; type:'blur'|'saturation'|'brightness'|'contrast'; value:number; enabled:boolean }
interface Keyframe { id:string; property:string; frame:Frame; value:number; interpolation:'linear'|'ease'|'hold' } // clip-local frame
interface MaskRef { assetId:string; mode:'foreground'|'background'; featherPx:number; invert:boolean; correctionAssetId?:string }
interface Title { text:string; fontSize:number; color:string; x:number; y:number; align:'left'|'center'|'right' }
```

Use discriminated Zod schemas and validated property paths (`transform.scale`, `transform.x`, `effects.<id>.value`, `gainDb` where supported). Defaults x/y=0, scale=1, rotation=0deg, opacity=1, gainDb=0. Clamp or reject with clear validation, consistently: scale .1–4, opacity 0–1, rotation -360–360, blur 0–30 sequence px, saturation 0–2 (0 grayscale), brightness/contrast .25–2, gain -60–12 dB, feather 0–30 sequence px. Colour valid hex, title plain text max 160 chars, no markup. Clip-local keyframes unique by path+frame, bounded within duration. Evaluate hold/linear/smoothstep ease `u*u*(3-2*u)`; before first and after last use endpoint values. Optional value graph draws samples, do not implement custom Bézier until P1. Split preserves animation by sampling boundary values and shifting right-side keyframes; trim similarly rebases, preserves boundaries, avoids negative or out-of-range keys. Splits use caller-preallocated IDs. Mask assets source-time indexed so split/trim preserves alignment. Copying a clip never duplicates asset bytes. Retain mask references for both descendants. Reject edits to locked tracks, unsupported media kinds and invalid property names.

## 5. Shared command engine (foundation for Feature 1 and 4)

Build before agent or history UI. Typed serializable `Command` discriminated union with strict Zod schemas; unknown keys/types rejected. Domain `applyCommand(state, command, assetCatalog)` returns new state or typed error; `applyBatch` works on a cloned state and returns new state + changed paths or rejects entire batch. Deterministic: no random, time, network, browser I/O in reducer; all new IDs allocated before apply. Validate every command and full resulting project. Never execute user-provided JS, shell, URL, expressions or arbitrary object paths. IDs refer to actual state or previously created IDs in the same batch. Error shape `{code,message,commandIndex?,entityId?}`.

### 5.1 Mandatory registry

| Tool / command | Arguments and semantics |
|---|---|
| addTrack | id, kind, order, label |
| setTrackFlags | trackId, allowed flags (lock/unlock explicit; track locks gate clip edits) |
| insertClip | complete validated clip with existing asset or title |
| moveClip | clipId, targetTrackId, start; reject overlap or locked tracks |
| trimClip | clipId, newStart, newSourceIn, newDuration; same source mapping, reject invalid ranges; UI computes edge values |
| splitClip | clipId, timelineFrame, rightClipId; no boundary split, preserve media/effects/keyframes |
| removeClip | clipId |
| duplicateClip | clipId, newId, trackId, start; optional audioEnabled=false |
| setTransform | clipId, allowed partial transform properties |
| setAudio | clipId, gainDb, muted, audioEnabled |
| addEffect | clipId, effectId, type, value |
| setEffect | clipId, effectId, value/enabled |
| removeEffect | clipId, effectId; clean relevant keyframes |
| setKeyframe | clipId, keyframe; upsert path+frame |
| removeKeyframe | clipId, property, frame |
| setTitle | clipId, allowed partial Title |
| attachMask | clipId, existing completed maskAssetId, mode, featherPx, invert |
| updateMask | clipId, featherPx/invert/mode/correctionAssetId |
| removeMask | clipId |

Read-only tool endpoints `getProjectSummary`, `getSelectedClips`, `getCapabilities`, `getTimelineRange`, `getRevisionDiff`; not domain commands. Job tool `generatePersonMask` validates selection and bounds, writes asset, returns generated mask ID. Workflow IDs may use pre-reserved UUID aliases resolved by executor, never invented by model. History actions (`createBranch`, `switchBranch`, `commitDraft`, `mergeBranch`, `cherryPick`) are separate validated service operations; switching branches is never an implicit agent side effect.

Every manual button uses this registry via dispatch. Dragging, sliders and brush strokes use transient visual state until release, then commit one batch. A multi-step agent plan is one atomic revision, not seven separate undo clicks. A failed or cancelled plan leaves branch head unchanged; derived assets can be garbage-collected later, not immediately deleted if referenced. Manual editing during pending agent draft allowed only after discarding draft or explicit revision rebase; P0 simply warn and block apply if head changed. Domain tests verify all commands, immutability, ranges, missing assets, collisions, failed batch rollback and deterministic replay.

## 6. Media, timeline, playback and export

### 6.1 Import and persistence

- Accept local files via picker/drop, sniff supported MIME/extension and probe with browser decoder. Reject unsupported codecs and out-of-bounds assets with actionable error. Never pretend to import media that cannot be decoded. Store original Blob in IndexedDB, stable ID and metadata; use object URLs only in runtime and revoke on release. For each video, wait for metadata and one decoded frame, generate a thumbnail; for images use `createImageBitmap` or image decoding. Audio metadata from audio element; waveform if feasible via bounded Web Audio decode. No automatic uploads. Use separate asset import transaction, not a fake timeline edit. Warn about storage quota and browser data loss, provide project manifest JSON export and explicit media relink/backup instructions. Hash originals lazily for relink if needed, not for every seek. On quota errors preserve prior revision and report.
- Dexie stores: `projects` (projectId/currentBranch), `assets` (id, metadata, blob), `revisions` (id, projectId, parents, batch, snapshot, createdAt, author, label), `branches` ([projectId+name], head), `maskFrames` ([maskId+sourceFrame], blob), `maskCorrections` ([correctionId+sourceFrame], blob), `preferences` (local UI settings only). Create schema version and migration entry point. Save branch refs and immutable revisions together in a transaction; optimistic head check. Mask job status separate; only complete manifests attachable. For P0 store complete snapshots per revision (small JSON), plus typed command log; asset blobs remain shared. Do not store API keys in IndexedDB/localStorage.

### 6.2 Playback architecture

- Transport: one monotonic timeline clock (`performance.now` or AudioContext currentTime), playhead frame derived from elapsed time, not accumulating setInterval drift. rAF render, `requestVideoFrameCallback` where available for diagnostics; pause at sequence end; use seek generations to ignore stale events. On scrub pause, seek active sources, await actual decoded frame before painting when feasible; coalesce rapid seeks. Avoid seeking videos every render during playback; play active sources, align on start/cut, correct drift only beyond threshold (e.g. 2 frames) and record corrections. Never allocate a video element per render. Pool by clip or asset+time when independent reads needed, release when unneeded. No duplicated audio for foreground copies; `audioEnabled=false` for duplicate layer, audio master from original. Audio video sources route through Web Audio gain and a master bus, connect to speakers and capture destination when exporting. Avoid double direct output; one media source node per element per context. Respect browser gesture/autoplay restrictions. Handle play promise rejection, missing asset, seek timeout, visibility change and decoder errors. Test sources with different durations and two tracks.
- Program monitor renderer: pure `resolveRenderPlan(project, frame)` lists ordered active visual layers, source positions, transforms, evaluated effects and masks. `renderFrame(ctx, plan, decodedFrames, maskCache)` uses Canvas2D and reusable scratch canvases; clear black each frame; draw fitted source, apply effects in defined order, transform around canvas center, opacity and alpha compositing. Reset context state between clips (`save/restore`); do not bake inspector overlays into pixels. Titles use Canvas text, not HTML over preview (export must contain title). `CanvasRenderingContext2D.filter` capability-probe; if unsupported mark effects unavailable or use tested fallback. Define effect order: blur, brightness, contrast, saturation in user list order; process effects on layer buffer before mask, then transform. When clipping blur edges, use padded scratch surface or disclose limitation. Mask semantics described in §8. Clip-local keyframes interpolate identically in preview/export.
- Timeline UI: ruler transforms `frameToX`/`xToFrame` using scroll+zoom; snap candidates only within threshold, choose nearest with stable tie-break. Split at playhead only when strictly inside clip. Trim-left preserves source mapping; trim-right changes duration. Drag to other compatible track; collision rejected, show red preview. Render bounded clips with CSS (no canvas timeline needed today). Seek step 1 frame; zoom anchored near playhead where possible. For undo/redo call history service, not local state rollback.

### 6.3 Bounded real export (do not postpone)

Use the SAME canvas compositor, frame resolver and audio mixer as preview. P0 intentionally uses real-time recording; not lossless/frame-exact offline encoding. Desktop tab must stay visible. Freeze revision ID and asset references at export start; hide edit overlays; allow cancel; preflight all assets/masks and supported MIME. Prefer MP4 only if browser reports supported video+audio container codec; otherwise WebM VP8/Opus or VP9/Opus as supported. Do not give WebM an .mp4 extension. Use `MediaRecorder.isTypeSupported`; catch runtime errors. `canvas.captureStream(30)` plus `MediaStreamAudioDestinationNode.stream` audio tracks, combined into a new MediaStream. Begin playback from frame 0 after assets prepared and AudioContext resumed by click. Collect non-empty data chunks; stop at duration; handle onstop/error; release tracks, recorder and audio paths, restore prior playhead. A/V preview and export share timebase and source mixer. Record elapsed duration and dropped frames if observable, not invented metrics. Abort on lost visibility or severe stalls rather than silently produce broken output. Offer real filename with revision/branch label. User should be able to re-import result; test actual file duration and nonzero audio with fixture. Include optional FFmpeg conversion instructions only after validated WebM; do not bundle a huge transcoder for P0. Future offline WebCodecs encoder adapter can reuse render plan. State real-time export limitation in README/demo.

## 7. Feature 1 — Agent that controls every supported editing tool

### 7.1 Architecture

`Planner -> validated Plan -> Executor -> isolated Draft -> preview/diff -> approve -> atomic revision`. One command registry is shared by manual UI, local agent and optional LLM provider. The agent cannot access arbitrary DOM/state, arbitrary code execution, file paths, external URLs, shell commands or raw browser storage. It only sees a short structured summary (selected clip IDs, timeline positions, effects, branch, capabilities, asset types/durations; no hidden files or media bytes). Use exact schema and supported parameters. Read operations are available without mutating state; write tools act on draft only. All side effects like segmentation are local bounded jobs; explicit user cancellation. Keep max plan steps 16, max two planner attempts on schema failure, max one model request by default, no open-ended agent loop. Only retry after explicit request or one bounded schema correction. Do not send the full project or previous chat repeatedly. Set reasonable provider timeout and show errors. Tool labels must match real registry operations.

```ts
interface EditPlan { schemaVersion:1; goal:string; baseRevisionId:string; steps:PlanStep[]; }
type PlanStep =
 | {id:string; kind:'command'; command:Command; description:string}
 | {id:string; kind:'job'; job:'generatePersonMask'; clipId:string; outputAlias:string; description:string}
 | {id:string; kind:'workflow'; workflow:'subjectComposite'; input:SubjectCompositeInput; description:string};
interface Draft { id:string; baseRevisionId:string; branch:string; status:'planned'|'running'|'ready'|'failed'|'cancelled'; snapshot:Project; commands:Command[]; }
```

Design workflow `subjectComposite` as a typed convenience tool, expanded into real registry commands, not hardcoded video or DOM manipulation. The executor resolves generated mask aliases to actual IDs after job completion, verifies completed asset manifest, then applies commands. Each step trace records start/complete/fail with actual tool name, arguments summary, result, duration and error. Do not show fabricated internal reasoning. On failure keep original project unchanged; allow retry from fresh draft. Cap job sizes. Display before/after clip state, number of changed entities, exact parameter diffs. Allow preview at any playhead before apply, discard, and commit with label. If branch head differs from draft base, reject apply and offer rebuild. Do not silently overwrite manual edits. Commit all successful commands as one revision, with author `agent-local` or `agent-llm`. Agent must support every P0 manual edit operation through registry even if offline language parser only maps common intents; typed tool tester can invoke any command.

### 7.2 Offline mode — no credentials required

Implement an explicit supported-intent parser with tokenisation/regex and finite templates (no `eval`): “split at 2 seconds”, “trim end by 1s”, “move selected clip to 3s”, “set opacity to 70%”, “scale to 115%”, “mute”, “set volume to -6 dB”, “add blur 8”, “desaturate”, “add title ...”, “zoom in over 4 seconds”, and flagship composite request. Multi-intent recognised via clauses or known workflow; unknown ambiguous text returns a useful supported examples list, never silently executes approximate action. If no clip selected, ask select; if multiple possible subjects, explain P0 one-person foreground restriction. Local commands can operate fully offline after local model setup. Label this mode deterministic, not LLM. Keep tests for unsupported prompts and malicious arbitrary commands.

### 7.3 Optional actual LLM planner (P0 interface; enable when API access is approved)

Implement minimal server endpoint `/api/plan` or local Node dev proxy, environment `AI_PROVIDER`, `AI_MODEL`, `AI_API_KEY` (server only). Use official provider SDK or fetch with documented structured output/tool calling, pin model configurable, no claim a subscription gives free API access. Provide `.env.example` without secrets. Request body = consented text + selected clip metadata + supported tool schemas + base revision; no video, audio, frames or transcripts. The AI provider must return typed steps, validate both server and client. Use only actual tools with strict schemas; no raw code. Bind loopback for local dev, limit body size/rate, do not expose unauthenticated key proxy publicly. For public static deployment disable provider; optional production auth is deferred. Clear key/provider failures, offline fallback chosen explicitly. Do not make paid calls during automated tests (mock transport only). A real provider integration is only claimed after a successful authorised request; tests of the adapter alone aren't proof. Runtime AI cost separate from Codex/Antigravity development quota.

### 7.4 Flagship workflow definition

Input: selected original video, background blur (default 8px), background saturation (.25), title (default 'L CUT' only when requested), zoom endpoint (1.12), duration (4s clamped to clip). Preflight reserve three ordered visual tracks or create them, check no collision; fail with suggested empty tracks if blocked. Generate mask first; no project mutation until done. Background copy uses original or new duplicate (only one audio-enabled copy); apply blur/saturation to full background. Insert title on middle track; foreground duplicate on upper track with generated foreground alpha mask. Same source range/start and matching transform on foreground/background; animate both with same zoom keyframes (0 and min(duration-1, 120)); title stays sequence-space independent. Retain existing effects when semantically possible; if selected clip has mask/effects not supported by workflow, explain and avoid destructive edits. Show editable layers, mask settings and keyframes. A user must manually adjust a parameter using Inspector after generation; prove it updates preview and export. No render flattened output until explicit export.

## 8. Feature 2 — Real local segmentation and editable rotoscoping

### 8.1 Deliberately bounded model choice

Today use a supported MediaPipe Image Segmenter person/selfie model in the browser (`@mediapipe/tasks-vision`) rather than making GPU/SAM 2 installation a prerequisite. Choose a documented person/background model, verify its labels and output (confidence vs category mask) rather than assume index. Pin compatible package, WASM and model artifact; use official distribution instructions, verify licensing/redistribution, keep notices and checksum if bundling. Prefer local assets under `/models`, provide explicit setup if not permitted to redistribute. Download once only with user permission if network needed; show model load status. After assets installed, no footage leaves device. If WASM/GPU fails, try documented CPU delegate once. Do not make fake masks or a static silhouette and label as AI. P0 detects people, not arbitrary objects, separate identities, hair-perfect mattes or SAM-style tracked clicks. Rotoscoping here means producing editable time-indexed person masks using per-frame inference; no claim of true identity-aware tracking. A single-person shot with clear background is the intended demo.

Optional P1 `Sam2Provider` adapter: local Python service with SAM 2 video predictor, prompted points/boxes and propagation across frames; isolate behind same `MaskProvider` interface, not required today. Only if installed compatible GPU/CPU environment and checkpoints available; verify license, hardware and actual model performance. Do not add Python backend solely for this option before demo. Official SAM 2 repository: https://github.com/facebookresearch/sam2.

### 8.2 Mask generation job

```ts
interface MaskJobSpec { assetId:string; sourceStart:Frame; sourceEnd:Frame; fps:30; maxWidth:number; maxHeight:number; }
interface MaskManifest { id:string; sourceAssetId:string; sourceStart:Frame; sourceEnd:Frame; frameStride:number; width:number; height:number; provider:string; modelVersion:string; completed:boolean; }
interface MaskProvider { init():Promise<void>; segment(frame:ImageBitmap, timestampMs:number):Promise<MaskPixels>; dispose():void; }
```

1. Validate selected clip is video, duration ≤12s, source coordinates bounded, local model ready. Use separate decoder from playback, pause transport while generating if necessary. For each source frame at 30fps (preferred), seek to requested time, await decoded frame, draw into downscaled inference canvas (preserve aspect), then run actual model. A stride of 2 (15fps) is allowed as explicit “Fast draft” setting; show mask sample rate, nearest-frame reuse and limitations. Never call this 30fps tracking. Use increasing inference timestamps within a fresh video-mode session, reset per job as required by library; image mode per frame if simpler and supported. Record actual decoded media timestamp separately, detect seek/decoder timeout; do not promise native source frame precision. Keep model output on correct coordinate system.
2. Convert human confidence to alpha byte (threshold or soft remap, verify label). Optional simple temporal smoothing across consecutive frames only after baseline works; reset on cut and keep original mask data. Store compact alpha PNG per frame (or lossless byte array) with key `[maskId, sourceFrame]`; encode alpha in actual alpha channel, not opaque grayscale unless renderer explicitly converts. Store dimensions, range, stride and model ID. Do not put huge base64 arrays into project JSON or revision snapshots. Limit memory by chunked writes, release bitmaps and tensors; yield to UI, worker if supported. If worker API unsupported, process in short batches on main thread with progress; no frozen UI for entire video.
3. Progress actual frames processed / expected, cancel token, check before each decode/inference/write. Cancel leaves incomplete manifest unattachable and cleans unreferenced partial masks safely. Completion checks expected keys count and dimensions; failed jobs return error, never all-opaque success. Warn if most masks empty or cover entire frame. Allow user to inspect overlay at multiple frames. Cache most recent mask frames and nearby prefetch; missing mask must display warning and block export if required rather than silently drop mask. Cache key includes mask ID, sample frame, correction ID and feather/invert when cached processed.
4. `MaskManifest` source-frame indexing independent of timeline: split, trim, duplicate and branch refer to same immutable original mask. When a trim extends beyond generated range, reject mask coverage or require a new job, do not clamp silently. Manual correction for unsampled frame overrides closest sampled mask only at exact requested frame. Source assets are not modified.

### 8.3 Compositing and correction

For foreground, render original source into layer canvas at sequence fit size, draw fitted alpha mask with corresponding coordinate mapping using `destination-in`. Background mode uses inverse alpha. Feather in sequence pixels using blur on alpha-only scratch buffer, not RGB; clamp alpha and respect inversion. Apply to layer before shared transform, same fit/crop geometry as source. For background treatment + title behind person use full treated background as bottom, title middle, original masked foreground top; no need for a separate inverse background mask in this common workflow. Background blur may bleed from foreground edges; disclose approximation and avoid claiming perfect reconstruction. Preserve audio exactly once. Overlay toggles show transparent/checkerboard or colored mask only in editor. Fit coordinates conversion from pointer to source normalized x/y must invert transforms; simplest correction UI shows separate untransformed source view with mask overlay, so brush maps correctly even when output is zoomed.

Correction brush: allow add/subtract on current source frame, radius slider, paint into copy of base alpha; store correction as immutable asset ID (copy-on-write manifest or frame mapping) and apply via `updateMask` command. Do not mutate mask asset shared by branches; each correction creates new correction asset referencing previous overrides (or copy small manifest). Reset frame creates new revision removing override; undo restores previous mask ref. Corrected frame only, no propagation claim; adjacent frames unaffected. Show feather, invert, mode controls; can add manual rectangular/ellipse mask with simple polygon/normalized vertices if model blocked, but mark manual fallback and feature incomplete. P1 propagate brush via SAM2 or optical flow only if validated.

### 8.4 Mask tests

- Deterministic synthetic alpha fixture (e.g. moving rectangle on checkerboard) tests compositor math, coordinate mapping, invert, feather, title occlusion, source-time alignment and branch-isolated edits. Label synthetic test fixture clearly; not evidence of inference.
- Real inference smoke test on own/consented short person clip, verify masks nontrivial at three frames, different over motion, visual overlay aligned, then export. Record provider/model, sample rate, job duration, dimensions, and observed errors. Never invent IoU without labelled data. Manual correction should alter one frame and leave other branch unchanged. Include before/after screenshots from actual editor, not fabricated mockup.

## 9. Feature 4 — Git-inspired timeline history, branches, diff and merge

### 9.1 Immutable revisions

```ts
interface Revision { id:string; projectId:string; parents:string[]; snapshot:Project; batch:Command[]; author:'human'|'agent-local'|'agent-llm'|'merge'; label:string; createdAt:string; }
interface Branch { projectId:string; name:string; head:string; }
```

Initialize root revision (empty project) and `main`. Every successful edit batch creates child with one parent and branch pointer moves atomically. Snapshot immutable; branch create points to existing revision, shares media. User can create named branch from current head, switch (pause, discard pending draft only on confirmation, clamp playhead, reset invalid selection), view all heads and parent links. Names 1–40 safe chars, case-insensitive uniqueness. Branch switch never edits underlying snapshots. History DAG persists reload; list fallback acceptable to diagram but draw simple SVG columns/edges if time allows. Commit labels and author reflect actual operations. Revision restore: create new commit on current branch using selected revision snapshot after confirmation (no deletion). Undo moves branch pointer to first parent with redo stack scoped to branch, redo only if still matches expected parent; persist or document redo session scope. A new edit after undo clears redo for that branch; preserve old revisions for history and optional branch creation. Undo merge uses first parent. Never discard revisions on navigation. Root cannot undo. Branch deletion deferred.

### 9.2 Compare and diff

Canonical structured diff keyed by entity IDs (not array position). Compare baseline/target snapshots: added/removed/modified tracks/clips, modified transform/effect/keyframe/mask/title/audio fields, source times. Group human-readable rows by clip. Compare same timeline playhead on two revisions with A/B toggle (P0), optionally synchronized side-by-side previews (P1); each render resolves own snapshot and masks. Audio plays one active comparison only. If time outside shorter revision show empty frame, not stale frame. Display branch/head labels and diff count. No dummy branch graph. Revision selection read-only until explicit operation.

### 9.3 Three-way merge with conservative conflicts

Find lowest common ancestor using parent DAG traversal. If several incomparable merge bases (criss-cross), block with explanation for P0; no guess. Fast-forward when current head ancestor of incoming; if incoming ancestor of current report already merged. Otherwise `base, ours, theirs`. Compute canonical changed paths by stable entity IDs; apply theirs-only changes to ours; same path identical values auto-dedupe. Same path different values -> conflict. Delete vs edit of same entity -> conflict. Add/add same ID with different content -> conflict. Treat coupled timing fields (`trackId,start,duration,sourceIn`) as a single conflict group; simultaneous keyframe edits to same property may conservatively conflict; mask and correction refs treated as one field. Track deletion vs clip insertion/modification conflicts. After combining, run full domain validation for overlaps, dangling asset refs, bounds, locked tracks and invariants; semantic collision becomes explicit conflict, never silently move clips. Prefer conservative refusal to complex implicit merge. Preserve untouched fields; no full snapshot overwrite.

Merge preview shows changed fields, conflicts and source branches. User chooses ours/theirs per supported group or cancels; after resolution validate again, preview proposed result, then commit two-parent merge `[oursHead,theirsHead]` atomically (check both refs unchanged). If semantic conflict cannot resolve safely with simple choices, cancel and instruct manual adjustment on branch. Preserve sources. Merge snapshot and recorded resolved patch/batch (or explicitly typed `MergePatch` validated as whole project) must be reproducible from first-parent state; do not claim event-only replay if relying on snapshots. Tests must prove conflicting branches never silently overwrite. A simple title-only branch merged with nonoverlapping colour change is demo case.

### 9.4 Cherry-pick

Select single non-root, non-merge revision (P0). Compute patch from its first parent to selected revision, use same conservative three-way rules with parent as base, current as ours, selected as theirs. Preview and confirm, create one-parent commit with `cherryPickedFrom` metadata. If source clip missing, conflict; if already applied, no-op. No destructive branch reset. Validate and keep unchanged on failure. Do not promise arbitrary selective clip changes within a commit unless implemented; for demo make title edit its own commit so it can be cherry-picked cleanly. Test conflict, duplicate application, independent field merge and reload.

## 10. Milestones — execute in this order; checkpoint each

This is an aggressive same-session scope, not a guaranteed duration. Do not attempt all modules in parallel. Each stage ends in a working product. Prefer a smaller fully verified demonstration to an incomplete full editor. Suggested relative quota allocation is a planning heuristic, not actual token consumption.

| Stage | Deliverable | Suggested effort share | Stop condition |
|---|---|---:|---|
| 0 | Setup, minimal shell, codec/model capability probe | 5% | dev/build runs |
| 1 | Domain, media, timeline, playback, persistence, export | 30% | import/edit/export/reload works |
| 2 | Inspector/effects/keyframes + command agent/draft | 20% | manual and agent same reducer, atomic apply/undo |
| 3 | Mask provider/job + actual mask compositor | 20% | real moving person masks, editable correction and title occlusion |
| 4 | Branches, DAG, diff/A-B, safe merge/cherry-pick | 20% | feature 4 demo passes; no branch corruption |
| 5 | Focused hardening/demo/docs | 5% | real export, tests, truthful LinkedIn artifacts |

### Stage 0 — clean scaffold

- Initialize Vite React TS, install only core libs and tests; scripts `npm run dev`, `build`, `typecheck`, `test`, `test:e2e`. Configure strict TS, gitignore (media, output, model downloads if not licensed, env keys), environment example, README startup. Add dark layout shell and functional empty state. Probe Canvas2D filter, MediaRecorder codec support, IndexedDB, media decode; record in dev panel. Do not install SAM2, WebGPU engines, huge FFmpeg WASM or LLM SDK until required.
- Gate: `npm run typecheck && npm run build` passes, browser opens, no console errors. Commit `stage-0`.

### Stage 1 — working NLE before AI

- Domain types, Zod schemas, time helpers, deterministic command reducers, root revision/linear history, asset catalog and Dexie persistence. Import real media, trim/split/move/delete, track controls, preview, audio and basic export. Add title support and basic transform. Implement actual save/reload. Write pure unit tests early. Use generated fixture with audio (native ffmpeg if installed, or use deterministic canvas + WebAudio recording script); no external media dependency. Playwright use installed Chrome or download Chromium only if approved/available. Avoid full test suite on each keystroke; run targeted tests per module.
- Gate: a 6s fixture imports, split at 2s, trim/move within bounds, undo, reload, play and export with audio; verify output playable and duration approximately expected (real-time capture tolerance document, target within 0.25s for short fixture). If export lacks audio, fix before proceeding. Commit `stage-1`.

### Stage 2 — Feature 1

- Inspector numeric controls, effects, keyframes (linear/ease/hold), title editor, shared command registry. Implement local planner, draft review, atomic command apply, trace, cancel and stale-base check; optional real provider adapter if credentials already available, otherwise leave disabled with clear setup. Ensure manual and agent use same dispatcher. Feature 1 is not “full generative intelligence” when local mode only; label accordingly.
- Gate: manual transform and agent set opacity produce equivalent state; prompt split + zoom + title yields editable layers, before/after preview, one undo, no stale commit; invalid tool rejected. Commit `stage-2`. This is the earliest good partial demo. If quota is nearly spent here, stop rather than leave broken roto code.

### Stage 3 — Feature 2

- Install compatible MediaPipe package only now. Model status/probe, setup, inference abstraction, local mask job, cancellation, immutable mask assets, alpha compositor, correction and controls, composite workflow. Test with single-person clip. Add graceful manual fallback and clearly report incomplete ML if necessary. Avoid arbitrary object tracking and segmentation-model training.
- Gate: model-generated masks at multiple frames, before/after, title behind moving subject, background blur/desaturation, manually editable feather/keyframes, actual composited export. Test split/trim mask alignment and one-frame corrections. Commit `stage-3`.

### Stage 4 — Feature 4

- Extend existing immutable revisions into branches, persisted head refs, DAG/history, diff, A/B, three-way merge and cherry-pick. Keep IDs stable and assets shared. Implement conservative conflict UI. No real-time collaboration.
- Gate: branch `cinematic` includes masked effect, `clean` has separate edits, switching/reload restores both; independent title edit merges/cherry-picks correctly; conflicting scale values require choice; branch-specific correction not leaked. Commit `stage-4`.

### Stage 5 — final demo only

- Run all targeted unit + integration + browser tests available; fix only blocking bugs, no fresh features. Verify actual export of selected branch and reopen; inspect output sound, timing, mask and title. Record measured hardware/browser/model and failures. README startup, setup, limitations, tool schema, architecture diagram, demo instructions, third-party notices. Capture actual UI screenshots and 60–90s screen recording if user requests/does locally. No automatic social post or repo push. Commit `stage-5`.

## 11. Acceptance test matrix

| Test | Expected result |
|---|---|
| Blank project + import unsupported file | actionable error, no crash |
| Source range/same-track collision/locked track | typed rejection, previous snapshot unchanged |
| Split/trim keyframes | correct rebasing and boundary sample values |
| Playback, scrub, rapid seek | latest frame wins; no stuck video/audio |
| Timeline audio + duplicate foreground | no doubled audio; mute/gain applies |
| Effect values + preview/export | same compositor output; title and alpha visible in output |
| Local save/reload | assets/branch/revision/parameters restored |
| Atomic batch contains invalid final step | no partial branch mutation |
| Manual vs agent same command | equivalent domain snapshot |
| Cancel draft or branch changes | original unchanged; stale apply rejected |
| Unsupported prompt/schema injection | no arbitrary execution or guessing |
| Model not loaded | clear unavailable state; no fabricated inference |
| Real person segmentation | actual frame-specific masks with progress, motion and documented model |
| Mask correction | source-time alignment; only corrected frame/branch changes |
| Mask job cancel | partial manifest cannot be attached |
| Branch create/switch/reload | independent snapshots; shared media blobs |
| Three-way independent edits | both changes retained |
| Divergent same field/delete-vs-edit | conflict shown, no auto overwrite |
| Merge timing collision | blocked or explicitly resolved then revalidated |
| Cherry-pick | one-parent new revision; duplicate no-op; conflicting edit blocked |
| Export missing mask or codec failure | actionable failure, no fake success |
| Export from branch | selected revision frozen, real playable file with sound |

Use Vitest for pure reducers, diff, merge, interpolation, plan validation and mask math. Use integration tests with IndexedDB shim where appropriate; browser tests for actual media/render/export. Provider/mock model tests prove protocol only, not real model performance. Report tests actually executed, exact command and results. Do not fabricate passing CI if browser or model unavailable. Prioritize high-risk tests over test count.

## 12. Performance, security, privacy and known constraints

- Target usable 720p playback and responsive UI on user's laptop, measure instead of promising 30fps. Show real frame render ms, mask inference time and count, export wall time; no fake dashboard. Use bounded caching, reuse canvas, revoke object URLs, close bitmaps and release model resources. Limit active decoders; lazy-load inference code/model and avoid running during playback if CPU constrained. Do not add a large telemetry stack. Record benchmark hardware/browser/clip length and test procedure. No invented comparison to Cardboard/Premiere.
- Files remain local; no analytics or telemetry by default. Treat media metadata, filenames and prompt as untrusted, escape text, strict schema, no arbitrary URL fetch, no eval, no executable generated code. Protect provider secrets server-side; no provider by default; never send footage to external services. User approval for each runtime API call, model download, external deployment, or credentials. Public demo is static local-first app; optional remote provider disabled absent secure service.
- Browser storage can be cleared; tell user keep original files. Manifest export is not full project backup unless masks/media bundled or relink supported. For P0 backup instructions must mention derived masks and re-generation if not included. No promises of professional colour management, arbitrary codecs, native frame-accurate decoding, 4K, GPU tracking or collaboration. Rotoscope is single-person semantic segmentation, not arbitrary object propagation, and fast-draft mode may flicker. Real-time MediaRecorder capture may drop frames or have minor A/V drift; document actual observed limitations. Optional P1 upgrade paths do not become blockers.

## 13. Outreach demo and engineering evidence

### 13.1 Screen recording storyboard (60–90 seconds)

- 0–8s: raw original clip + clean L Cut timeline; “What if an editing agent used the same tools as a human?”
- 8–25s: prompt, actual tool trace, generated person mask, editable foreground/background/title layers. If job is slow, speed up recording and label elapsed real time; do not fake speed.
- 25–40s: scrub moving person, title behind them, adjust feather and scale keyframe in Inspector. Toggle before/after. Demonstrate this is not flattened footage.
- 40–58s: commit `cinematic`, switch to `clean`, compare, cherry-pick a title change or merge independent changes. Show a real conflict briefly if available.
- 58–75s: export chosen branch, play actual exported video. Show GitHub and architecture: one typed command engine, local masks, immutable revision DAG. Label agent mode (LLM vs deterministic local) accurately.

Use only footage/music you have rights to post. The video may be edited in L Cut if export is validated; otherwise say which parts were edited elsewhere. Do not claim Cardboard affiliation or superiority. No fictional metrics.

### 13.2 README deliverables

Short GIF/screenshot of actual working editor, project purpose, install commands, supported browser and formats, model setup/license, local vs LLM modes, exact supported tool list, limitations, architecture, branch merge algorithm, test commands and observed results, demo script and roadmap. Add minimal Mermaid diagram:

```mermaid
flowchart TD
  UI[Manual editing UI] --> CMD[Validated command registry]
  AG[Agent planner] --> DRAFT[Isolated draft executor]
  DRAFT --> CMD
  ROTO[Local person segmentation] --> DRAFT
  CMD --> STATE[Immutable revision snapshots]
  STATE --> RENDER[Shared canvas compositor]
  STATE --> DAG[Branch DAG and three-way merge]
  RENDER --> PREVIEW[Preview]
  RENDER --> EXPORT[Real-time export]
```

### 13.3 LinkedIn post draft — only publish completed features

What if an AI video editor used the same editing engine as a human?

I've been rebuilding L Cut, a local-first browser video editor inspired by Cardboard's public engineering challenges. Instead of treating an AI edit as a flattened video, the editor represents it as validated, editable commands and project revisions.

[Keep only verified features: an editing agent that modifies actual clip/effect/keyframe parameters; local person masks with editable compositing; Git-inspired timeline branches, comparisons and conflict-aware merges.]

The demo shows [actual workflow], on [hardware/browser], with [measured results if available]. The project is an independent prototype, not a production NLE.

Demo: [actual link] | Source: [actual link]

I'd love technical feedback from people building browser-based creative tools and agentic editing systems, especially the Cardboard team.

### 13.4 Cold DM draft

Hey! I'm a CSE student and came across Cardboard's public list of hard problems in video editing. I built an independent prototype called L Cut to explore agent-controlled editable timelines, local subject compositing and Git-inspired timeline versioning [remove uncompleted capabilities]. Here's a short real demo and the source: [links]. I'd love to hear your feedback on the command engine and revision model, and explore whether I could contribute to your engineering team.

## 14. Quota strategy / exact prompts

No model or plan can guarantee completion within today's allowance. Check Codex `/status` or usage dashboard, and Antigravity's own quota if using it (separate product). Use GPT-6.2 Sol Light for most bounded implementation; GPT-6.3 Astra Light for domain/history/render design or a persistent hard bug. If Astra is already selected and allowance is sufficient, Light is a sensible starting point, not necessarily the lowest-cost model. Use Luna for small routine tests/docs if available. Escalate to Medium only for concrete hard blockers; avoid Max/Ultra, subagents, repeated repo scans, overly large context windows, and open-ended refactor. Actual usage depends on task, reasoning, context and tools. Runtime video editing API and coding quota are distinct. OpenAI guidance: https://learn.chatgpt.com/docs/models and https://help.openai.com/en/articles/20001625-understanding-chatgpt-and-codex-usage-limits.

**Initial prompt (paste into Codex/Antigravity in fresh directory):**

> Read implementation_plan.md once, then build L Cut from scratch. Implement the P0 milestones sequentially and use J-Cut only as an optional visual layout reference. Prioritize a working core timeline, shared command engine and real audio/video export before agentic rotoscoping and branch history. Do not reuse old L Cut. Use the fixed lightweight stack, implement exactly the bounded demo, and run each milestone's acceptance tests. Keep STATUS.md concise, commit locally at each passing gate, never push or delete existing repositories, and avoid optional features, broad rewrites or unbounded retries. If credentials, segmentation runtime, browser or quota prevent a gate, report the actual blocker and leave the last passing checkpoint runnable. No placeholder UI, invented results or fake AI. Start implementing Stage 0 and continue through Stage 5 only as budget and gates permit.

**Quota-saving continuation (start new session only if needed; do not reread whole repo):**

> Read STATUS.md and the relevant milestone section of implementation_plan.md. Inspect only affected files and the last failing test. Continue from the last passing checkpoint. Do not replan, redesign or revisit completed stages. Run the target gate and update STATUS.md with actual results. Stop at a stable checkpoint if blocked.

**Focused bug fix:**

> Fix only this reproducible failing gate: [command/error]. Identify the smallest root cause and patch, add one regression test, rerun affected checks. Preserve existing public contracts; no broad refactors or unrelated changes. Report actual output.

## 15. Source references and decisions

- J-Cut public repository/README (layout reference, documented functionality only; not an audit of its implementation): https://github.com/Aryan47-bit/J-Cut
- Cardboard public engineering problem list: https://www.cardboard.ai/hard-problems
- Canvas capture and codec capability: https://developer.mozilla.org/en-US/docs/Web/API/HTMLCanvasElement/captureStream and https://developer.mozilla.org/en-US/docs/Web/API/MediaRecorder/isTypeSupported_static
- MediaPipe web image segmentation official guide (verify model distribution/license and current API at implementation): https://ai.google.dev/edge/mediapipe/solutions/vision/image_segmenter/web_js
- SAM 2 optional future provider: https://github.com/facebookresearch/sam2
- OpenAI model guidance: https://learn.chatgpt.com/docs/models

**Explicitly chosen tradeoffs:** Canvas2D and real-time capture instead of a full WebGPU/WebCodecs renderer; local single-person inference before SAM2 tracking; optional real LLM provider with a functional, labelled offline command planner; snapshots plus operations instead of a distributed event store; conservative merges instead of automatic arbitrary timeline conflict resolution; static local-first web deployment before hosted backend. These decisions maximize likelihood of a working demonstration within a small budget, not full feature parity. If only stages 0–2 pass, publish as a core/agent prototype, not the full requested trio. If stages 3–4 pass as well, the demo is ready for final validation and outreach.
