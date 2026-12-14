# L Cut — Engineering Status & Baseline Audit

Last updated: 2026-12-14 (Baseline prior to Phase II upgrades, commit `2c36857`)

## Phase I Baseline Classification

| Capability | Status | Evidence / Notes |
|---|---|---|
| Production build & TypeScript (`npm run typecheck`, `npm run build`) | **PASS** | `tsc` + `vite build` succeed cleanly (`dist/` bundles locally). |
| Unified editing command engine (`src/domain/editor.ts`) | **PASS** | 19 strict Zod-validated commands; 11/11 Vitest unit tests pass (`editor.test.ts`, `history.test.ts`, `agent.test.ts`, `mask.test.ts`). |
| Core timeline & UI (`Editor.tsx`, `Timeline.tsx`, `Animation.tsx`) | **PASS** | 11/11 Playwright E2E tests pass (`shell`, `agent`, `history`, `repository`, `media`). |
| Deterministic offline command agent (`src/agent/planner.ts`, `composite.ts`) | **PASS** | Clause parser, strict JSON command array execution, isolated `Draft` review/apply/discard. |
| LLM-powered agent & provider adapter | **NOT IMPLEMENTED** | `.env.example` declares `AI_PROVIDER`, `AI_MODEL`, `AI_API_KEY`, but no `/api/agent` route or LLM adapter exists. |
| Agent tool registry (editing + masking + VC inspection/actions) | **PARTIAL** | Raw `command` union exists; lacks structured named tool definitions, preconditions, context builder, and branch/mask tool exposure for LLM planning. |
| Rotoscoping & compositing (`src/roto/masks.ts`, `src/render/mask.ts`, `Brush.tsx`) | **PASS** | MediaPipe Selfie Segmenter float16 v1 + manual ellipse verified in `media.spec.ts` (synthetic 180 frames in ~15.5s CPU, 640×360) and `repository.spec.ts` (frame brush correction + reload). Real moving-person clip (`e2e/person.spec.ts`) requires `LCUT_VIDEO` (not present in repo). |
| Local Git-inspired version control (`src/history/merge.ts`, `History.tsx`, `store.ts`) | **PASS** | Immutable IndexedDB revisions, branching, A/B preview, three-way merge, conflict detection/resolution, cherry-pick, restore verified in `history.test.ts` and `history.spec.ts`. |
| Local & Vercel collaboration (`api/repos.js`, `server/cloud.mjs`, `server/repository.mjs`) | **PASS (local / mocked)** / **BLOCKED (live Vercel)** | Local SQLite tests pass (`repository.spec.ts`); `npm run test:vercel` passes with in-memory Blob substitute (`7 MiB+` 3-part clone, `LCUT_CREATE_KEY`, conflict 409). Live Vercel deployment not yet verified (`BLOB_STORE_ID` / `LCUT_CREATE_KEY` / deployment access). |
| Export pipeline (`src/media/player.ts`, `src/export/capture.ts`) | **PASS (720p30 real-time)** | Verified in `media.spec.ts`: WebM/MP4 `MediaRecorder` capture with 440 Hz tone sync (`6.04s` vs `6.033s`, 0 skipped frames, 0 drift corrections). Real-time recording; 1080p export not implemented. |
| Instant Demo Project (`Try Demo Project`) | **NOT IMPLEMENTED** | No built-in demo sequence/footage generator for zero-friction evaluation. |
| Architecture, Audit, Demo & Benchmark Docs | **NOT IMPLEMENTED / PARTIAL** | `README.md` exists; `ARCHITECTURE.md`, `AUDIT.md`, `DEMO.md`, and structured benchmark report missing. |

## Observed Baseline Issues to Address

1. No server-side LLM agent route (`/api/agent`), provider adapter, or structured context/tool registry — agent is currently deterministic regex/JSON only.
2. No `Try Demo Project` workflow with built-in moving-person synthetic footage, audible audio, multi-track timeline, baseline commit, and non-destructive reset.
3. `src/agent/Panel.tsx` does not distinguish Connected AI agent vs. Offline command mode vs. Provider unavailable vs. Execution error, nor support agent-initiated branch creation from natural language ("create a cinematic version on a new branch") or multi-step mask+composite orchestration from natural language.
4. Edge-case unit/integration tests and real-audio/export reliability verification need expansion (including missing media, rapid seek/undo, branch switch during playback, cancellation, conflict variants, and agent tool schema/rollback tests).
5. `README.md`, `ARCHITECTURE.md`, `DEMO.md`, `AUDIT.md`, `.env.example`, and reproducible benchmark metrics need completion.
