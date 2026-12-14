# L Cut — Engineering Status

Last updated: 2026-12-14 (Post Phase II–X upgrades)

## Verified Capability Summary

| Capability | Status | Verification Evidence |
|---|---|---|
| Production build & TypeScript (`npm run typecheck`, `npm run build`, `npm run build:vercel`) | **PASS** | `tsc` + Vite 8 client & Vercel builds succeed cleanly (`dist/` bundles Geist Sans/Mono locally). |
| Unified editing command engine (`src/domain/editor.ts`) | **PASS** | 19 strict Zod-validated commands; 20/20 Vitest unit & integration tests pass across 6 test files. |
| Agentic AI editing & tool registry (`server/agent.mjs`, `api/agent.js`, `src/agent/*`) | **PASS (local/offline & mocked LLM)** / **BLOCKED (live LLM key)** | Server-side `/api/agent` supports OpenAI, OpenAI-compatible, Gemini, and Anthropic with `AI_API_KEY`; offline deterministic fallback + multi-step compositing + branch targeting verified in `agent-orchestration.test.ts` and Playwright `agent.spec.ts` / `demo.spec.ts`. Live external LLM API call requires configuring `AI_API_KEY`. |
| Rotoscoping & compositing (`src/roto/masks.ts`, `src/render/mask.ts`, `Brush.tsx`) | **PASS** | MediaPipe Selfie Segmenter float16 v1 CPU + manual ellipse + cached mask reuse + frame correction brush verified in `mask.test.ts`, `model.spec.ts`, `media.spec.ts`, and `repository.spec.ts`. |
| Local Git-inspired version control (`src/history/merge.ts`, `History.tsx`, `store.ts`) | **PASS** | Immutable IndexedDB revisions, branching, A/B preview, three-way merge, conflict resolution (transform, effects, timing, masks, keyframes), cherry-pick, and restore verified in `history.test.ts`, `merge-edge-cases.test.ts`, and `history.spec.ts`. |
| Local & Vercel collaboration (`api/repos.js`, `server/cloud.mjs`, `server/repository.mjs`) | **PASS (local SQLite & in-memory Blob)** / **BLOCKED (live Vercel redeploy)** | Local SQLite multi-profile clone/push/PR/review/merge passes (`repository.spec.ts` 4/4); `npm run test:vercel` passes with in-memory Blob substitute. Live `https://l-cut.vercel.app/` returns HTTP 200 for an older build (without `/api/agent` — `404`) pending user-authorized push & redeploy. |
| Export pipeline (`src/media/player.ts`, `src/export/capture.ts`) | **PASS (720p30 & 1080p30 real-time)** | Verified WebM/MP4 `MediaRecorder` capture with audio sync (`0 skipped frames`, `0 drift corrections` in `media.spec.ts` and benchmark runs at 720p and 1080p). |
| Try Demo Project (`src/demo/demo.ts`) | **PASS** | Isolated `?workspace=demo` (`l-cut-demo` IndexedDB) with 4.5s moving-subject WebM + audible PCM WAV score, named baseline commit, prompt chips, and non-destructive reset verified in `e2e/demo.spec.ts`. |
| Professional high-contrast frontend | **PASS** | Local Geist Sans & Geist Mono, design tokens (`#0D0F13`/`#08090C`/`#17191F`/`#A78BFA`), collapsible panels, timeline waveforms/thumbnails/keyframes, verified across `1920×1080`, `1440×900`, and `1280×720`. |

## Remaining Blockers / External Prerequisites

1. **Live LLM verification**: No `AI_API_KEY` is configured in the workspace `.env`; real hosted LLM round-trips require setting `AI_PROVIDER`, `AI_MODEL`, and `AI_API_KEY` on the server/Vercel.
2. **Hosted Vercel redeploy**: Current local commits (`2c36857` onwards) have not been pushed or redeployed to `https://l-cut.vercel.app/`.
3. **Real camera footage (`e2e/person.spec.ts`)**: Requires supplying `LCUT_VIDEO` pointing to a local 5–12s clip of a moving person.
