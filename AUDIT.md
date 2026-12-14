# L Cut — Final Engineering & Release Audit (`AUDIT.md`)

Date: 2026-12-14
Commit audited: Post-Phase II–X upgrades (local workspace, branch `main`)

---

## 1. Test & Build Matrix (Executed Post-Final-Edit)

| Check | Exact Command | Result | Scope & Notes |
|---|---|---|---|
| TypeScript check | `npm run typecheck` | **PASS** | `tsc` exited 0 across all `src/` and declaration files. |
| Unit & integration tests | `npm test` | **PASS** | **6 files, 20 tests passed** (`editor.test.ts`, `history.test.ts`, `merge-edge-cases.test.ts`, `agent.test.ts`, `agent-orchestration.test.ts`, `mask.test.ts`). LLM provider tests use mocked `fetch`. |
| Production Vercel build | `npm run build:vercel` | **PASS** | Verified MediaPipe model SHA-256 + WASM runtime + `tsc` + `vite build --mode vercel`. |
| Vercel Cloud API & clone check | `npm run test:vercel` | **PASS** | Verified built bundle, MediaPipe model load, `LCUT_CREATE_KEY` gate, 409 conflict, 1-time invite, and 7 MiB+ 3-part clone against in-memory Blob substitute. |
| Browser E2E: Shell, Agent, History, Repo, Media, Model, Demo | `npx playwright test e2e/media.spec.ts e2e/repository.spec.ts --workers=1` & prior runs of `shell`, `agent`, `history`, `model`, `demo` | **PASS** (see notes) | All 6 `media` + `repository` specs passed post-final-edit; `shell` (1), `agent` (2), `history` (2), `model` (2), `demo` (1) passed in Chromium 158. Note: `repository.spec.ts` video fixture hit one transient MediaRecorder decode timeout during an earlier 14-test continuous run before passing cleanly on re-run. |
| Real moving-person clip test (`e2e/person.spec.ts`) | Not run (`LCUT_VIDEO` unset) | **BLOCKED** | Requires user-supplied 5–12s video of a moving person via `$env:LCUT_VIDEO`. |
| Live LLM provider round-trip | Not run (`AI_API_KEY` unset) | **BLOCKED** | Server route `/api/agent` and provider adapters (`openai`, `openai-compatible`, `gemini`, `anthropic`) verified with unit/mocked-fetch tests; live API key required for live verification. |
| Live Vercel deployment (`https://l-cut.vercel.app/`) | `Invoke-WebRequest` HEAD/GET + POST `/api/agent` | **PARTIAL / STALE** | `https://l-cut.vercel.app/` returned HTTP `200` for an earlier build; `/api/agent` returned `404` because Phase II–X commits are local only and not yet pushed/deployed. |

---

## 2. Feature-by-Feature Assessment

| Feature | Local Impl | Automated Tests | Browser Verification | Hosted Verification | Verdict | Remaining Limitations |
|---|---|---|---|---|---|---|
| Core timeline editing, transforms, effects, keyframes, undo/redo | Complete | **PASS** (`editor.test.ts`) | **PASS** (`media.spec.ts`, `agent.spec.ts`) | **PARTIAL** (older build live) | **PASS** | Fixed 30 fps; max 30s / 8 sources. |
| Unified command registry & schema validation | Complete | **PASS** (`editor.test.ts`, `agent-orchestration.test.ts`) | **PASS** | **PARTIAL** | **PASS** | 19 commands; no project-rename command. |
| Server-side LLM agent adapter (`/api/agent`) | Complete | **PASS** (mocked `fetch`) | **PASS** (503 fallback verified) | **BLOCKED** (not deployed + no key) | **PARTIAL** | Needs `AI_API_KEY` env var to test live LLM reasoning. |
| Deterministic offline agent & compositing planner | Complete | **PASS** (`agent.test.ts`, `agent-orchestration.test.ts`) | **PASS** (`agent.spec.ts`, `demo.spec.ts`, `media.spec.ts`) | **PARTIAL** | **PASS** | Rule-based clauses for offline mode. |
| MediaPipe rotoscoping, caching, brush, & title occlusion | Complete | **PASS** (`mask.test.ts`) | **PASS** (`media.spec.ts`, `model.spec.ts`, `repository.spec.ts`, `workspace.png`) | **BLOCKED** (no `LCUT_VIDEO` on live) | **PASS** | CPU-bound (~11.3 masks/s at 640×360); max 12s per mask; shadow/hair artifacts possible. |
| Git-inspired branching, diffs, 3-way merge, conflicts | Complete | **PASS** (`history.test.ts`, `merge-edge-cases.test.ts`) | **PASS** (`history.spec.ts`, `demo.spec.ts`) | **PARTIAL** | **PASS** | Criss-cross multi-base merges refused by design. |
| Collaboration server & Vercel Blob sync | Complete | **PASS** (`test:vercel`) | **PASS** (`repository.spec.ts` SQLite) | **BLOCKED** (live Blob credentials/redeploy) | **PASS (local)** / **BLOCKED (live)** | Requires `BLOB_STORE_ID` + `LCUT_CREATE_KEY` on Vercel. |
| MediaRecorder export (`720p30` & `1080p30`) | Complete | N/A | **PASS** (`media.spec.ts`, `demo.spec.ts`, benchmark) | **PARTIAL** | **PASS** | Real-time recording; `1080p` is canvas-upscaled from `720p` render layer. |
| Try Demo Project (`?workspace=demo`) | Complete | N/A | **PASS** (`demo.spec.ts`, benchmark) | **BLOCKED** (not deployed yet) | **PASS (local)** | Synthetic articulated figure + PCM audio; 4.5s WebM generation takes ~5.3s on first open. |
| Professional high-contrast UI (Geist Sans/Mono) | Complete | N/A | **PASS** (`1920×1080`, `1440×900`, `1280×720` screenshots) | **PARTIAL** | **PASS** | Desktop >= 1100px required. |

---

## 3. Demo Readiness Score (86 / 100 — Provisional Pending Live LLM & Vercel Redeploy)

| Category | Max | Awarded | Justification |
|---|---:|---:|---|
| Core editing reliability | 25 | **23** | All 19 Zod-validated commands, multitrack playback, undo/redo, 720p/1080p export with 0 skipped frames, and IndexedDB persistence pass tests. (-2 for real-time MediaRecorder timing dependency and one transient headless VP8 seek flake observed in long sequential runs.) |
| Genuine agentic editing | 25 | **19** | Unified tool registry, context sanitizer, bounded retry/cancellation, multi-step composite/branch workflows, and `/api/agent` adapter are implemented and pass mocked/offline tests. (-6 because live external LLM provider verification is blocked until `AI_API_KEY` is configured.) |
| Rotoscoping and compositing | 20 | **18** | On-device MediaPipe segmentation, cached mask reuse, feather/invert, per-frame alpha brush, and verified 3-layer title occlusion pass automated & demo tests. (-2 for CPU-only 640×360 speed and unverified live `LCUT_VIDEO` real-camera clip in this session.) |
| Timeline version control & collaboration | 20 | **17** | Immutable revisions, branch isolation, A/B visual compare, 3-way merge, conflict resolution, cherry-pick, and local SQLite / mocked Vercel Blob sync pass all tests. (-3 because live Vercel Blob collaboration has not been tested against live deployment credentials yet.) |
| UI/UX and visual polish | 10 | **9** | Linear/Resolve-inspired dark studio system, locally bundled Geist Sans & Geist Mono, waveforms/thumbnails, and verified responsiveness at 1920×1080, 1440×900, and 1280×720. (-1 for minimum 1100px desktop width constraint.) |
| **Total** | **100** | **86** | **Provisional 86/100** (can reach ~93–95/100 after configuring `AI_API_KEY`, pushing/redeploying to Vercel, and running a live two-profile check). |

---

## 4. Release Gates Checklist

- [x] Production build passes (`npm run build:vercel`, `npm run typecheck`)
- [x] Automated unit & integration tests pass (`20/20`)
- [x] Core editing, Agent, Demo, History, Media, Model, and Repository E2E workflows pass in Chromium
- [x] AI changes remain manually editable and participate in undo/redo/branching
- [x] Rotoscoping + title occlusion verified in browser (`docs/workspace.png`, `e2e/media.spec.ts`)
- [x] Branch isolation, A/B compare, merge, conflict resolution, and cherry-pick verified
- [x] Exported video playable with audio & visual edits (`media.spec.ts`, `demo.spec.ts`, benchmark)
- [x] Try Demo Project loads and resets cleanly in isolated IndexedDB (`l-cut-demo`)
- [x] Zero secrets exposed in client bundle
- [ ] **Real LLM provider verified live** (requires `AI_API_KEY` on server)
- [ ] **Public Vercel deployment updated & verified** (requires `git push` + Vercel redeploy + setting `AI_*`, `BLOB_STORE_ID`, `LCUT_CREATE_KEY`)
