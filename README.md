# L Cut
Use Node 24 and desktop Chrome. Run `npm ci` then `npm run dev`. Keep the same local origin for browser storage. No external AI service is enabled.
Run `npm run typecheck`, `npm run build` and `npm run test:e2e` (installed Chrome).
## Local editing
Import a Chrome-decodable video, image or audio file. Add to timeline, drag clip edges to trim, drag the body to move. Click the ruler to seek. Space plays, arrows step, S splits, Delete removes and Ctrl+Z undoes. Add titles on V2. L, M and V control track lock, mute and visibility.

Keep the tab visible for real-time MP4 or WebM recording. Seeking and capture can drift or skip frames. Maximum 30 seconds, eight sources up to 100 MiB each, 720p30. Keep originals and download the manifest separately. It contains metadata only. Clearing browser data loses edits and media. Manual recovery requires re-importing originals and rebuilding edits from the JSON. No automatic relink.

## Local command agent
Select a clip, open Agent and try `split at 2s, zoom in over 4s, add title Hello`. Compare Before and After, then apply or discard. Edits after a split target the right half. Inspect editable scale keys under Inspector. The supported commands panel lists typed JSON tools. No LLM adapter or paid service is active. Canvas blur may soften the frame edges. Animated properties use their keys until those keys are removed.

## Stage 3 preview
The local workspace already has the approved model. On a fresh checkout, run `node scripts/model.mjs --download` to fetch the pinned Google MediaPipe Selfie Segmenter float16 v1 and copy the matching npm WASM runtime. The script verifies SHA-256. Model and runtime files stay out of Git. See [MediaPipe Image Segmenter](https://ai.google.dev/edge/mediapipe/solutions/vision/image_segmenter/web_js). No footage leaves the browser. Use Inspector → Capabilities → Check model to verify setup.

Select a plain V1 clip up to 12s with V2 and V3 free. In Agent choose Subject composite prompt, Preview draft, then Before / After. Apply and select V3 to edit feather or paint on the green source overlay. Corrections affect one source frame. Inspector also offers a manual ellipse. For comparison, use a clear shot of one moving person. Check occlusion by scrubbing and reopen the downloaded export. Background blur can bleed across silhouettes. Source seeking is approximate. Backup requires retaining originals and regenerating masks and manual corrections after storage loss. The manifest has no mask pixels.

The included synthetic video and black frame test the runtime and editing pipeline. Moving-person acceptance is pending.

## Timeline history
Create a branch in History or enter a new branch name when applying an Agent draft. Switch with the top selector. Each branch has its own persistent undo and redo pointers. Original media and immutable masks are shared.

Select another branch head in History. A and B switch the monitor at the same playhead. Preview merge combines edits since the unique common ancestor. Timing and mask settings each stay together. Resolve competing changes with ours or theirs, inspect Show result, then confirm. Invalid combinations such as overlapping clips are blocked. Fast-forward advances the current pointer. Other merges record two parents. Undo follows the first parent.

Select a single-parent revision for Cherry-pick. It applies the difference from that parent as one new revision. Restore creates a new revision containing the selected snapshot. The revision list retains previous heads and shows parent IDs.
