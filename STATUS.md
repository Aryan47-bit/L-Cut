# L Cut
Stages 0–5 verified for the bounded demo, including real moving-person inference and export.
npm ci, node scripts/model.mjs --download (fresh checkout only), npm run dev. Keep originals.
Typecheck, build, npm test (11) and npm run test:e2e -- --workers=1 (10) passed.
Set LCUT_VIDEO to the local MP4 before browser tests. See README.md for shot requirements.
Chrome 158.0.8127.108, Intel Core i5-13420H. Offline deterministic agent. No LLM provider.
MediaPipe Selfie Segmenter float16 v1 CPU, 356 masks at 640×360 in 15.6s on 11.889s walking clip.
Frames 42, 174, 306 showed distinct aligned masks. Some pavement, shadows and missing head detail.
At frame 120 a diagnostic brush stroke changed 491 pixels and zero on either adjacent frame.
Main and cinematic unaffected. Reset stroke before export. Matched zoom keys 1.08 and feather 3px restored.
Split/trim preserved source alignment. Reopened review MP4 1280×720, 11.874s vs 11.867s timeline.
Encoded title partly occluded at 1.4, 5.8 and 10.2s. Zero reported timeline skips or drift corrections.
Silent stereo source and export. Synthetic 440 Hz test passed. Audible sync on real footage untested.
Local-only results in local-demo/walk-review.mp4, walk-editor.png, person-masks.png and walk-export.png.
Typecheck/build passed with nonblocking Vite directive and import warnings. No push or publication.

## Shared repositories
Repository dialog and private SQLite-backed server implemented. See README.md for setup and limits.
Supports named commits, branch push/pull, invitations, editor/reviewer access, comments, approvals,
protected main, stale-head checks, PR merge and media/mask transfer. No public deployment.
Use Node 24 and npm run dev. Keep the same origin and owner profile. No account recovery.
Typecheck, build, 11 unit tests and all 14 distinct Chrome tests passed across regression and targeted runs.
npm run test:e2e -- --workers=1 passed 12 with optional person skipped before adding divergence test.
npm run test:e2e -- person.spec.ts repository.spec.ts --workers=1 passed all 5 with LCUT_VIDEO.
Separate temporary file-backed SQLite reopen and owner authentication passed. Local UI verified on 5173.
Node labels SQLite experimental. Vite reports a future config-loader import warning. Current build passes.

## Vercel
Vite + Node 24 API, pinned model build and private Blob storage. See README.md for deployment.
Local SQLite retained. Hosted collaboration uses BLOB_STORE_ID (OIDC) or a legacy read/write token, plus LCUT_CREATE_KEY.
Clean temporary npm ci, npm run build:vercel and npm run test:vercel passed in Chrome.
In-memory Blob substitute verified wrong key, stale write, invite and exact 7 MiB+ clone over three parts.
npm run typecheck, npm test (11) and repository.spec.ts (4) passed. No hosted deployment or live Blob test.
Next hosted check: production model, invite, push, clone and merge on stable origin. No automatic migration.
