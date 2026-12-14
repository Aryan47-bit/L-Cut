# L Cut

A local browser video editor with editable command drafts, layered masks and branching timelines. This independent prototype uses a deterministic local planner and optional on-device MediaPipe inference.

![L Cut showing a manual ellipse in front of a title, with three editable tracks](docs/workspace.png)

## Start
Use Node 24 and desktop Chrome. Run `npm ci` then `npm run dev`. Keep the same local origin for browser storage. No external AI service is enabled.
Run `npm run typecheck`, `npm run build` and `npm run test:e2e` (installed Chrome).
## Deploy to Vercel

1. Import the Git repository in Vercel with the project root set to this directory. Leave the build settings at their repository defaults. [vercel.json](vercel.json) selects Vite, npm ci, `npm run build:vercel`, and the dist output. Use Node 24.x.
2. For browser-only editing, deploy without secrets. The build fetches and verifies the pinned MediaPipe model and copies the WASM runtime. No AI service credentials are required.
3. For collaboration, connect a **private** [Vercel Blob store](https://vercel.com/docs/vercel-blob) to the project. Check that Production receives `BLOB_STORE_ID`. [Vercel OIDC](https://vercel.com/changelog/vercel-blob-now-supports-oidc-authentication) supplies credentials automatically. Legacy connections with `BLOB_READ_WRITE_TOKEN` still work. Use a separate store for previews or keep credentials out of previews.
4. Set `LCUT_CREATE_KEY` as a server environment variable. Generate a random value with `node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"`. The minimum is 24 characters. Keep secrets out of Git and never prefix them with VITE_. Redeploy after changing settings.
5. On the stable production domain, check **Inspector → Capabilities → Check model**. Open **Repository → Connect**, enter the creation key, create a repository and push main. Use a one-time editor invitation from another browser profile on that domain. Invitees need only their invitation. Never enter a Blob token in the editor.

Local IndexedDB projects, browser credentials and local SQLite repositories stay on their original origin. No migration is performed. Keep the production domain and owner profile stable. For private teams, restrict access to the deployment. Treat storage and transfer usage as billable. Use footage and model weights you have permission to distribute.

The Vercel Function at `/api/repos` checks permissions and writes private repository state with version checks. Refresh and retry if the remote changes. Uploads and downloads use 3 MiB chunks under the [Vercel payload limit](https://vercel.com/docs/functions/limitations). The hosted metadata limit is 24 MiB uncompressed and 3 MiB gzipped per request or repository, including retained history. Interrupted uploads can leave unused private chunks. Collaboration targets small trusted teams.

**Local deployment check** — run `npm run build:vercel` and `npm run test:vercel` with Chrome installed. This runs the production bundle, model, creation-key check, conflict handling and a multi-part media clone against an in-memory Blob substitute. Verify the real Blob credentials and concurrent access on Vercel after deployment. Use `npm run build` for local SQLite preview.

## Shared repositories

The **Repository** button opens a Git-style workflow hosted by the L Cut server. It uses SQLite locally and private Blob storage on Vercel, separate from the source code repository. No GitHub account or API is involved.

1. In **Changes**, enter an author and a message to commit a named checkpoint. Earlier edits remain available as autosaved revisions. A commit stays local until you push.
2. From **Connect**, create a repository. On the initial main branch choose **Push main**. A push transfers the reachable branch history and its source media, titles, masks and corrections, including assets from older revisions. All members can download them.
3. In **People**, generate an editor or reviewer code. Give it privately to the intended collaborator. It works once and expires in 24 hours. A second browser profile on the same computer can join via **Repository → Connect → Join & clone**. A clone opens its own browser workspace. Connect lists local workspaces.
4. In **Branches**, create a branch, edit, commit, then push from Changes. In **Pull requests**, select the published source and target, add a title and open a request. Refresh to see new commits or comments. Pull both heads to compare them visually in History.
5. Reviewers can pull, comment and approve. Editors can also push and request merges. Only the owner can merge, remove people or change main protection. Protected main requires approval from someone other than the request author. Either head changing clears approvals. Review conflicts and the resulting field changes before merging.
6. **Pull main** after a merge. Pull only advances local history. If it diverged, change the destination name, pull the remote copy, then merge it into your working branch using History. Push rejects stale and non-fast-forward updates. There is no force push.

### Local hosting and limits

Use Node 24. The API runs with `npm run dev` and with `npm run build` followed by `npm run preview`. A static copy of dist alone has no repository server. The default server is local. Other computers need access to the same L Cut origin through a trusted, private HTTPS setup. Do not publish the development server. See the Vercel section for hosted collaboration.

This is a small-team prototype. Access uses browser-local credentials, with no email, account recovery or real-time coediting. Anyone with access to the local development server can create a repository. Keep the owner browser profile and origin. Clearing browser storage can lose owner access. Revocation blocks future server access and cannot recall downloaded copies. Back up the private `.lcut/repositories.sqlite` file while the server is stopped. Repository files and tokens do not belong in Git. Uploads precede the branch update and can remain on the server after an interrupted push. Keep shared histories small. Limits include 24 MiB of push JSON, 5,000 new revisions per push and 2 GiB of declared repository media.

Run `npm run test:e2e -- repository.spec.ts --workers=1` for the separate-profile workflow. The test server uses an in-memory database.

## Local editing
Import a Chrome-decodable video, image or audio file. Add to timeline, drag clip edges to trim, drag the body to move. Click the ruler to seek. Space plays, arrows step, S splits, Delete removes and Ctrl+Z undoes. Add titles on V2. L, M and V control track lock, mute and visibility.

Keep the tab visible for real-time MP4 or WebM recording. Seeking and capture can drift or skip frames. Maximum 30 seconds, eight sources up to 100 MiB each, 720p30. Keep originals and download the manifest separately. It contains metadata only. Clearing browser data loses edits and media. Manual recovery requires re-importing originals and rebuilding edits from the JSON. No automatic relink.

## Local command agent
Select a clip, open Agent and try `split at 2s, zoom in over 4s, add title Hello`. Compare Before and After, then apply or discard. Edits after a split target the right half. Inspect editable scale keys under Inspector. The supported commands panel lists typed JSON tools. No LLM adapter or paid service is active. Canvas blur may soften the frame edges. Animated properties use their keys until those keys are removed.

## Local masks
For a local checkout, run `node scripts/model.mjs --download` to fetch the pinned Google MediaPipe Selfie Segmenter float16 v1 and copy the matching npm WASM runtime. The script verifies SHA-256. Model and runtime files stay out of Git. See [MediaPipe Image Segmenter](https://ai.google.dev/edge/mediapipe/solutions/vision/image_segmenter/web_js). Inference runs in the browser. Explicit repository pushes share the associated footage. Use Inspector → Capabilities → Check model to verify setup.

Select a plain V1 clip up to 12s with V2 and V3 free. In Agent choose Subject composite prompt, Preview draft, then Before / After. Apply and select V3 to edit feather or paint on the green source overlay. Corrections affect one source frame. Inspector also offers a manual ellipse. For comparison, use a clear shot of one moving person. Check occlusion by scrubbing and reopen the downloaded export. Background blur can bleed across silhouettes. Source seeking is approximate. Backup requires retaining originals and regenerating masks and manual corrections after storage loss. The manifest has no mask pixels.

For a manual check, compare the green source overlay with the moving subject. Check hair, hands, shadows and shoes before approving. The model can include pavement between the feet and miss fine head detail.

## Timeline history
Create a branch in History or enter a new branch name when applying an Agent draft. Switch with the top selector. Each branch has its own persistent undo and redo pointers. Original media and immutable masks are shared.

Select another branch head in History. A and B switch the monitor at the same playhead. Preview merge combines edits since the unique common ancestor. Timing and mask settings each stay together. Resolve competing changes with ours or theirs, inspect Show result, then confirm. Invalid combinations such as overlapping clips are blocked. Fast-forward advances the current pointer. Other merges record two parents. Undo follows the first parent.

Select a single-parent revision for Cherry-pick. It applies the difference from that parent as one new revision. Restore creates a new revision containing the selected snapshot. The revision list retains previous heads and shows parent IDs.

## How edits reach the output

```mermaid
flowchart TD
  UI[Manual edit] --> CMD[Validated command registry]
  Agent[Local planner] --> Draft[Isolated draft]
  Model[MediaPipe mask job] --> Draft
  Draft -->|Approve| CMD
  CMD --> State[Immutable IndexedDB revisions]
  State --> History[Branch heads and three-way merge]
  History -->|Validated result| State
  State --> Render[Canvas compositor and Web Audio]
  Render --> Preview
  Render --> Export[MediaRecorder export]
```

## Command reference
Agent accepts a JSON array of 1–16 strict commands. Use IDs from Supported commands. For example, substitute a real clip ID in `[{"op":"setTransform","clipId":"CLIP_ID","values":{"opacity":0.7}}]`. Times are integer 30 fps frames. A failed command rejects the whole batch.

| Commands | Arguments |
|---|---|
| addTrack / setTrackFlags | id, kind, order, label / trackId, flags |
| insertClip / removeClip | clip / clipId |
| moveClip / trimClip | clipId, targetTrackId, start / clipId, newStart, newSourceIn, newDuration |
| splitClip / duplicateClip | clipId, timelineFrame, rightClipId / clipId, newId, trackId, start, optional audioEnabled |
| setTransform / setAudio / setTitle | clipId, values containing the fields to change |
| addEffect / setEffect / removeEffect | clipId and effectId for all. Add takes type and value. Set takes value or enabled. |
| setKeyframe / removeKeyframe | clipId, keyframe / clipId, property, frame |
| attachMask / updateMask / removeMask | clipId for all. Attach takes maskAssetId, mode, featherPx and invert. Update takes values. |

The [Zod schemas](src/domain/editor.ts) define valid fields and ranges. The [local planner](src/agent/planner.ts) maps supported phrases to these tools. The [composite workflow](src/agent/composite.ts) adds a masked foreground with audio disabled, a title, background effects and matched scale keys.

## Reproduce the demo
1. Import a rights-cleared 6–10 second video with audio and add it to V1 on main. Select the clip.
2. Run the subject composite prompt. Review the trace and switch between Before and After. Apply to a new branch named cinematic.
3. Select V3, change feather and paint a correction. Scrub adjacent frames. Select V2 to change the title.
4. Return to main. Create clean, change scale, then compare cinematic in History. Cherry-pick a title edit only onto a branch containing that title. Use a shared baseline clip for a conflicting scale edit.
5. Select the intended branch, export and re-import the file. Check picture and sound. Check the title remains behind the moving subject at several times.

## Verification
Run `npm test` and `npm run test:e2e` after model setup. Tests that need the model skip if it is missing. For the branch export checks alone run `npm run test:e2e -- -g "composite plumbing"`. Recordings and screenshots go under `test-results/` and are replaced by later test runs.

On an Intel Core i5-13420H with Chrome 158.0.8127.108, Node 24 and MediaPipe Tasks Vision 1.4.0, typecheck and build passed, along with 11 unit and 10 browser tests including the opt-in walking clip. An earlier synthetic run processed 181 synthetic 640×360 frames in 10.5 s on the CPU. The non-person fixture produced mostly empty masks as expected.

| Branch | Expected | Video | Audio | Picture sampled at 1, 3 and 5 s |
|---|---:|---:|---:|---|
| cinematic | 6.033 s | 6.038 s | 5.991 s | Center title visible, square moved |
| ellipse | 6.033 s | 6.043 s | 5.991 s | Manual mask covered center text, side text visible |

Both 1280×720 outputs reopened in Chrome. Each had 440 positive zero crossings between 1 and 2 s of the generated 440 Hz tone. The test allows 0.25 s duration error. These measurements cover synthetic compositing and capture. The separate walking clip has silent stereo audio, so audible sync on real footage remains unverified.

### Moving-person check
The optional [Playwright test](e2e/person.spec.ts) uses a local clip supplied at run time. Choose a 5–12 second shot with a single prominent, centered person crossing the middle title at roughly 12%, 49% and 86% of the clip. Use a video with a decodable audio track. In PowerShell run the following after model setup.

```powershell
$env:LCUT_VIDEO = 'C:\path\to\your-clip.mp4'
npm run test:e2e -- person.spec.ts
```

The test generates a draft, applies it to cinematic, forks review, changes both zoom endpoints and feather, paints and resets a diagnostic stroke, reloads, exports and reopens the result. It checks frame coverage, differences between masks, correction isolation, source alignment after split and trim, duration and audio energy. It also compares title pixels in the re-imported file with a title-only render and the masked preview. The dark foreground check is specific to this shot. Review the exported samples visually for other lighting and compositions.

The 11.89 s walk test generated 356 masks at 640×360 in 15.6 s. At 1.4, 5.8 and 10.2 s, the subject covered some title pixels and left others visible in the 11.874 s MP4. Both source audio channels decoded as silence and the export retained silence. The overlay showed some missing head detail and shadow leakage around the shoes.

The source remains outside Git. Test artifacts include footage in ignored directories. Keep these local unless you have permission to share them.

## Third-party software
The hosted API uses @vercel/blob under Apache-2.0 (node_modules/@vercel/blob/license.md). See [runtime licenses and notices](docs/THIRD_PARTY_NOTICES.txt). The [model setup script](scripts/model.mjs) fetches the Google selfie segmenter separately and checks its digest. Model weights and WASM downloads are excluded from Git. Check the model distribution terms before redistributing weights.
