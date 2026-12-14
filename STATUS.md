# L Cut
Stage 1 passed. Clean-room layout from the plan. Stage 0 browser server teardown fixed.
Run npm ci, npm run dev in desktop Chrome. Keep originals, browser data can be cleared.
npm run typecheck, npm run build, npm test (3), npm run test:e2e (2) passed.
Chrome fixture split at 2s, trim, move, undo, reload, play, export and re-import passed.
6s expected, 6.003s video, 5.944s decoded audio with nonzero energy. Real time, best effort.
Stage 2 passed. npm test (7), npm run typecheck, npm run build, npm run test:e2e (4).
Deterministic local planner only. Draft review, atomic undo/redo and stale tab rejection verified.
No external provider. Vite warns about Lucide use-client directive. No server rendering.
Next: Stage 3. Model download approved. Consented video pending.
