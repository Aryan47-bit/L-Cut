# L Cut
Use Node 24 and desktop Chrome. Run `npm ci` then `npm run dev`. Keep the same local origin for browser storage. No external AI service is enabled.
Run `npm run typecheck`, `npm run build` and `npm run test:e2e` (installed Chrome).
## Local editing
Import a Chrome-decodable video, image or audio file. Add to timeline, drag clip edges to trim, drag the body to move. Click the ruler to seek. Space plays, arrows step, S splits, Delete removes and Ctrl+Z undoes. Add titles on V2. L, M and V control track lock, mute and visibility.

Keep the tab visible for real-time MP4 or WebM recording. Seeking and capture can drift or skip frames. Maximum 30 seconds, eight sources up to 100 MiB each, 720p30. Keep originals and download the manifest separately. It contains metadata only. Clearing browser data loses edits and media. Manual recovery requires re-importing originals and rebuilding edits from the JSON. No automatic relink.
