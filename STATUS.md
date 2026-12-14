# L Cut
Stage 1 passed. Clean-room layout from the plan. Stage 0 browser server teardown fixed.
Run npm ci, npm run dev in desktop Chrome. Keep originals, browser data can be cleared.
npm run typecheck, npm run build, npm test (3), npm run test:e2e (2) passed.
Chrome fixture split at 2s, trim, move, undo, reload, play, export and re-import passed.
6s expected, 6.003s video, 5.944s decoded audio with nonzero energy. Real time, best effort.
Stage 2 passed. npm test (7), npm run typecheck, npm run build, npm run test:e2e (4).
Deterministic local planner only. Draft review, atomic undo/redo and stale tab rejection verified.
No external provider. Vite warns about Lucide use-client directive. No server rendering.
Last complete milestone is stage-2 (8c4fc02). Stage 3 preview only.
Model approved, downloaded locally and verified. Fresh setup: node scripts/model.mjs --download
npm test 8 passed. npm run typecheck and npm run build passed. npm run test:e2e 7 passed in Chrome.
Real CPU selfie v1 on non-person fixture: 181 frames at 640x360 in 16.8s, mostly empty as expected.
Synthetic alpha, source alignment, brush isolation, reload and composite export/re-import passed.
A full run stalled during capture. Disabled brush decoder during transport. Full rerun passed.
Next: test a user-supplied consenting moving-person video (pending), verify masks at three frames,
occlusion, correction, zoom and exported picture and sound. Do not advance until Stage 3 passes.
Stages 4 and 5 pending. No branch UI, compare, merge or cherry-pick yet.
