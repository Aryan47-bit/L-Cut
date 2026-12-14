# L Cut
Stage 5 synthetic demo verified. Final moving-person acceptance still pending.
Stages 0–2 and 4 passed. Stage 3 local inference works on test inputs. No LLM provider.
npm ci, node scripts/model.mjs --download (fresh checkout only), npm run dev. Keep original media.
Model checksum verified. npm run typecheck, npm run build, npm test (11), npm run test:e2e (9) passed.
Vite warns about Lucide client directives. Chrome 158.0.8127.108 on Intel i5-13420H.
MediaPipe selfie float16 v1 CPU processed 181 synthetic 640x360 frames in 10.5s, mostly empty.
Full suite reopened cinematic (6.038s video) and ellipse (6.043s video), expected 6.033s.
Both had 5.991s decoded audio and 440 positive zero crossings from 1 to 2s.
Title visibility and manual occlusion checked at 1, 3 and 5s. Real-time capture can drift or stall.
Branch reload, isolated correction, A/B, merge, pick, conflicts, stale heads and undo passed.
README.md has commands, tool list, architecture and demo. docs/workspace.png shows a manual mask.
Local-only MP4s in local-demo/ are from the separate 6.000s targeted run. No push or publication.
Next: use a rights-cleared moving-person clip with sound. Verify three distinct aligned model masks,
title occlusion, brush isolation and picture/audio after export. No such clip supplied yet.
