# L Cut

**A browser-based non-linear video editor where human editors and AI agents operate through the same validated command engine, with on-device person segmentation and Git-inspired timeline version control.**

L Cut is an independent engineering project exploring three core video infrastructure problems in the browser:

1. **Agentic AI editing over a shared command registry** — Natural-language prompts plan typed, Zod-validated multi-step edits via a server-side LLM adapter (`/api/agent`) with deterministic offline fallback, isolated draft preview (`Before` / `After`), diff inspection, and atomic revision commits.
2. **On-device AI rotoscoping & layered compositing** — Frame-indexed MediaPipe Selfie Segmenter masks (plus manual ellipse fallback and per-frame alpha brush corrections) drive foreground/background separation, background blur/desaturation, and title occlusion behind moving subjects.
3. **Git-inspired video version control & collaboration** — Immutable IndexedDB revisions, timeline branching, A/B visual comparison, three-way merging with field-level conflict resolution, cherry-picking, and optional private repository sync via SQLite locally or private Vercel Blob storage in production.

> **Scope & Independence**: L Cut is an experimental engineering prototype inspired by publicly documented video infrastructure challenges. It is not affiliated with Cardboard.ai and does not claim feature parity with desktop suites such as Premiere Pro or DaVinci Resolve.

![L Cut studio workspace running the Demo Project with segmented foreground subject, keyframed zoom, audio waveform, and branch selector](docs/workspace.png)

---

## Live Demo & Try Demo Project

- **Hosted deployment**: https://l-cut.vercel.app/ *(currently serves an earlier build; push and redeploy to publish the latest `/api/agent`, 1080p export, and Demo Project updates)*
- **Instant local evaluation**: Click **Try Demo Project** in the Media panel (or visit `?workspace=demo`). L Cut generates an isolated `l-cut-demo` workspace containing a 4.5s synthetic moving-subject video (`demo-subject.webm`), an audible harmonic underscore (`demo-ambient.wav`), two populated tracks (`V1` + `A1`), and a baseline commit (`Baseline demo cut`) without touching your home project.

---

## Architecture Overview

```mermaid
flowchart TD
  UI[Manual UI Controls] --> CMD[Validated Command Registry · src/domain/editor.ts]
  AgentUI[Agent Panel · src/agent/Panel.tsx] --> Orch[Agent Orchestrator · src/agent/client.ts]
  Orch -->|POST /api/agent| LLM[Server LLM Adapter · server/agent.mjs]
  Orch -->|503 / Offline Mode| LocalPlan[Deterministic Planner · src/agent/planner.ts]
  LLM -->|Schema Validated + Bounded Retry| Draft[Isolated Draft + Diff]
  LocalPlan --> Draft
  MaskJob[MediaPipe Selfie Segmenter · src/roto/masks.ts] --> Draft
  Draft -->|Approve / Fork Branch| CMD
  CMD --> Store[Immutable Revisions · IndexedDB via Dexie]
  Store --> VC[3-Way Merge / Cherry-Pick / Compare · src/history/merge.ts]
  VC --> Store
  Store --> Render[Canvas 2D Compositor & Web Audio · src/media/player.ts]
  Render --> Preview[Program Monitor]
  Render --> Export[MediaRecorder Export · 720p30 / 1080p30]
```

See [ARCHITECTURE.md](ARCHITECTURE.md) for the complete data model, merge semantics, mask pipeline, and repository security model.

---

## Core Features

### Implemented & Verified
- **Unified Editing Command Engine** (`src/domain/editor.ts`): 19 strict Zod-validated commands (`addTrack`, `setTrackFlags`, `insertClip`, `moveClip`, `trimClip`, `splitClip`, `removeClip`, `duplicateClip`, `setTransform`, `setAudio`, `addEffect`, `setEffect`, `removeEffect`, `setKeyframe`, `removeKeyframe`, `setTitle`, `attachMask`, `updateMask`, `removeMask`). All manual UI controls and AI plans execute through `applyCommand` / `applyBatch`.
- **LLM & Offline Agent** (`server/agent.mjs`, `api/agent.js`, `src/agent/tools.ts`, `src/agent/client.ts`): Supports OpenAI, OpenAI-compatible endpoints, Google Gemini, and Anthropic via server-only environment variables, with bounded retries, cancellation, sanitization of untrusted clip/asset metadata, branch-target extraction, and transparent status indicators (`Connected AI agent`, `Offline command mode`, `Provider unavailable`, `Agent execution error`).
- **Rotoscoping & Compositing** (`src/roto/masks.ts`, `src/render/mask.ts`, `src/roto/Brush.tsx`): MediaPipe Selfie Segmenter float16 v1 (CPU/WASM), reusable cached masks in IndexedDB, manual ellipse fallback, feathering (0–30 px), inversion, foreground/background mode, per-frame alpha brush correction, and 3-layer compositing (`V1` background + effects, `V2` occluded title, `V3` masked foreground).
- **Git-Inspired Version Control** (`src/history/merge.ts`, `src/history/History.tsx`): Immutable snapshots with parent pointers, branch heads, A/B monitor comparison, classified field diffs (`added`, `modified`, `removed`), three-way merge with conflict selection (`ours` / `theirs`), single-parent cherry-pick, and snapshot restore.
- **Collaboration Server** (`server/repository.mjs`, `server/cloud.mjs`, `api/repos.js`): Local SQLite or Vercel private Blob storage supporting repository creation (`LCUT_CREATE_KEY`), one-time 24h editor/reviewer invitations, chunked 3 MiB transfers, optimistic concurrency checks (`409` on stale writes), pull requests, approvals, and protected `main`.
- **Real-Time Export** (`src/media/player.ts`, `src/export/capture.ts`): Canvas + Web Audio `MediaRecorder` export in `720p30` (native) or `1080p30` (scaled capture) using browser-supported WebM/MP4 codecs.

### Experimental / Known Limitations
- **Real-time recording export**: Uses `MediaRecorder` synchronized to `requestAnimationFrame` rather than offline frame-by-frame WebCodecs muxing; heavy effects or slow CPUs can drop frames, and maximum sequence length is capped at 30 seconds (900 frames at 30 fps).
- **CPU-bound segmentation**: MediaPipe runs on CPU/WASM at up to `640×360` (~11.3 masks/sec on i5-13420H), capped at 12s (360 frames) per mask job. Fine hair and cast shadows can bleed.
- **Browser compatibility**: Verified on desktop Chromium/Chrome (`MediaRecorder`, `CanvasRenderingContext2D.filter`, IndexedDB). Safari/Firefox media codec support varies.
- **MP4 vs WebM**: Chrome `MediaRecorder` outputs H.264/AAC MP4 where supported and falls back to VP9/VP8 Opus WebM; exact container depends on browser `MediaRecorder.isTypeSupported`.

---

## Local Setup & Environment Configuration

Requires **Node.js 24.x** and desktop Chrome/Chromium.

```bash
npm ci
node scripts/model.mjs --download   # Downloads & SHA-256 verifies MediaPipe model + WASM runtime
npm run dev
```

Open http://localhost:5173/ (or click **Try Demo Project** in the Media panel).

### Environment Variables (`.env`, server-only — never prefix with `VITE_`)

| Variable | Purpose |
|---|---|
| `AI_PROVIDER` | `openai`, `openai-compatible`, `gemini`, `anthropic`, or `none` (default offline fallback) |
| `AI_MODEL` | Model identifier (e.g. `gpt-4o-mini`, `gemini-2.5-flash`, `claude-3-5-sonnet-latest`) |
| `AI_API_KEY` | Server-side API key for the chosen LLM provider |
| `AI_BASE_URL` | Required only when `AI_PROVIDER=openai-compatible` (e.g. `http://localhost:11434/v1`) |
| `BLOB_STORE_ID` | Vercel Blob private store ID (auto-injected by Vercel OIDC) |
| `LCUT_CREATE_KEY` | Random 24+ character key gating hosted repository creation |

---

## Testing & Benchmarks

```bash
npm run typecheck           # TypeScript strict check
npm test                    # 20 Vitest unit & integration tests across 6 suites
npm run build:vercel        # Production build + MediaPipe model verification
npm run test:vercel         # Built Vercel bundle + in-memory Blob collaboration check
npm run test:e2e -- --workers=1   # Playwright Chromium E2E suite
```

### Measured Benchmarks (2026-12-14)
- **Environment**: 13th Gen Intel Core i5-13420H (12 cores, 16 GB RAM), Windows 11 (`win32 10.0.26300`), HeadlessChrome `158.0.0.0`, Vite dev server (`127.0.0.1`).
- **Workspace**: Demo sequence (`4.47s` / `134 frames`, `640×360` moving-subject WebM + `4.5s` PCM WAV).

| Operation | Measured Result |
|---|---|
| Initial application load | `1042 ms` |
| Demo project media synthesis & seeding | `5266 ms` |
| Offline agent plan + validation | `149 ms` |
| Apply draft to new branch (`cinematic`) | `149 ms` |
| Branch switch (`cinematic` → `main`) | `118 ms` |
| MediaPipe CPU segmentation (`133 frames · 640×360`) | `11.8 s` (`11927 ms`, ~11.3 masks/s) |
| Export `720p30` (`4.44s` WebM) | `4946 ms` · `559,227 bytes` · `0` skipped frames / `0` drift |
| Export `1080p30` (`4.44s` WebM) | `4827 ms` · `807,786 bytes` · `0` skipped frames / `0` drift |

---

## Security & Privacy Considerations

- **Server-side secrets**: `AI_API_KEY`, `BLOB_STORE_ID`, and `LCUT_CREATE_KEY` are read exclusively inside server functions (`api/agent.js`, `api/repos.js`, `server/*`) and never bundled into `dist/`.
- **Prompt injection defense**: Imported filenames, clip titles, and project labels are sanitized (`buildAgentContext`) and explicitly framed as untrusted data to the LLM planner. All agent outputs pass strict Zod schema validation and project invariants before generating a draft.
- **Private repositories**: Every `/api/repos` and `/api/agent` request enforces same-origin `POST` with `x-lcut: 1`. Collaboration endpoints verify bearer tokens per repository member and enforce branch protection and optimistic ETag concurrency.

---

## Related Documentation

- [ARCHITECTURE.md](ARCHITECTURE.md) — Internal data model, command registry, mask storage, merge algorithm, and server protocols.
- [AUDIT.md](AUDIT.md) — Evidence-based QA report, test matrix, release gates, and demo readiness score.
- [DEMO.md](DEMO.md) — 60–90 second LinkedIn recording storyboard, draft post, and engineering DM.
- [STATUS.md](STATUS.md) — Current implementation status and remaining blockers.
