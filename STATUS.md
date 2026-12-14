# L Cut
Stage 4 history gate passed with synthetic video. Stage 3 moving-person acceptance remains open.
Clean-room React editor. Run npm ci then npm run dev in desktop Chrome. Keep originals.
Stages 0–2 passed. Deterministic local agent only. No LLM service.
Stage 3 preview ca7353b. Model approved and installed locally. Fresh setup via node scripts/model.mjs --download.
Stage 4 adds branch heads, immutable parent history, A/B comparison, validated merge, pick and restore.
npm run typecheck and npm run build passed. npm test 11 passed. npm run test:e2e 9 passed in Chrome.
Verified independent cinematic and clean reload, branch-only correction, A/B, agent draft to branch,
independent title merge and pick, conflicting scales, stale source rejection, fast-forward, restore and undo.
Last ordinary capture expected 6s, measured 6.002s video and 5.921s audio with nonzero energy.
Composite fixture ran MediaPipe CPU on 181 non-person frames, 640x360 in 15.2s. Mostly empty as expected.
Composite exported and re-imported. Real-time capture can stall or drift. Storage is local to browser origin.
Next: verify segmentation, occlusion, brush, zoom and exported picture/audio on a consented moving-person clip.
Stage 5 final demo pending. See README.md for usage.
