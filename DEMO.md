# L Cut — Demo Storyboard & Outreach Materials

## 60–90 Second Video Recording Plan

**Setup before recording**:
- Open L Cut in desktop Chrome at `1440×900` (or `1920×1080`).
- If showcasing live LLM planning, configure `AI_PROVIDER`, `AI_MODEL`, and `AI_API_KEY` in `.env` and confirm the green **Connected AI agent** badge in the Agent panel (or keep offline mode transparent as **Offline command mode**).
- Prepare a clean 6–10s clip of a person moving across frame with clear audio (or click **Try Demo Project** for the zero-setup synthetic studio demo).

### Shot-by-Shot Timeline

- **0:00 – 0:10 | Interface & Raw Footage**
  - Show the L Cut workstation (`L CUT` topbar, Media panel, Program monitor, Inspector, multitrack Timeline).
  - Scrub the raw clip on `V1` (and audio waveform on `A1`) to establish the unedited baseline.
- **0:10 – 0:25 | Natural-Language Prompt → Validated Command Plan**
  - Open the **Agent** tab. Type a multi-step instruction (e.g., `"Create a cinematic version on a new branch, add a smooth zoom over four seconds"` or `"Isolate the person, blur and desaturate the background, add a title behind the person, and slowly zoom in."`).
  - Highlight the **Execution trace**, **Before / After** toggle, and structured **Changes** diff before clicking **Apply to new branch** (`cinematic`).
- **0:25 – 0:40 | On-Device Subject Masking & Title Occlusion**
  - Scrub across the timeline in `cinematic`: show `V3` (foreground person mask), `V2` (`L CUT` title occluded behind the moving subject), and `V1` (blurred & desaturated background).
- **0:40 – 0:50 | Manual Refinement of AI Output**
  - Select `V3` in the timeline; open **Inspector** to adjust **Feather px** (e.g., `2` → `5 px`), inspect the interpolated **Scale** keyframes (`f0 = 1`, `f120 = 1.12`), and paint/reset a single-frame lavender brush correction on the mask overlay.
- **0:50 – 1:05 | Git-Inspired Branching & Visual Comparison**
  - Switch back to **History**. Create or select `main` vs `cinematic` in **Branch heads**, toggle **A · Current** / **B · Incoming** on the Program monitor, and inspect the color-coded `added` / `modified` field diff.
- **1:05 – 1:20 | Three-Way Merge & Conflict Resolution**
  - Show a conflicting transform/effect change between two branches, click **Preview merge**, resolve the highlighted conflict explicitly (`ours` / `theirs`), and click **Confirm merge** (or open **Repository** to show local SQLite PR review & merge).
- **1:20 – 1:30 | Real Export & Summary**
  - Click **Export** (`720p` or `1080p`), show the downloaded WebM/MP4 playing back with occluded title, background blur, zoom keyframes, and audio intact.

---

## Draft LinkedIn Post

> I built **L Cut** — an experimental browser-based video editor exploring three hard problems in AI-native video tooling:
>
> 1. **Human + AI parity over one command engine**: Instead of treating AI edits as opaque renders, every prompt runs through the same Zod-validated 19-command timeline engine (`applyBatch`) used by manual controls. You can preview Before/After, inspect the exact field diff, apply atomically, and manually tweak every generated keyframe or effect afterward.
> 2. **On-device rotoscoping & occlusion compositing**: MediaPipe Selfie Segmenter runs directly in the browser (WASM/CPU) to produce frame-indexed masks in IndexedDB, supporting feathered foreground/background separation, title occlusion behind moving subjects, and sparse per-frame brush corrections.
> 3. **Git-inspired video version control**: Every edit writes an immutable snapshot. You can branch timelines, A/B compare revisions in the monitor, cherry-pick single edits, and run three-way merges with explicit conflict resolution (`ours`/`theirs`).
>
> Built with React, TypeScript, Canvas 2D, Web Audio, MediaPipe, Dexie/IndexedDB, and a local/Vercel collaboration backend.
>
> Repo: https://github.com/Aryan47-bit/L-Cut
>
> Would love feedback from video engineers and creative-tools builders.

---

## Concise Engineering DM (Cardboard.ai Team)

> Hi [Name] — I've been studying the video infrastructure problems your team wrote about at Cardboard, and I built an independent browser-based prototype called **L Cut** to explore three of them firsthand:
>
> - **Unified human/AI command engine**: An LLM + offline deterministic planner that emits strict Zod-validated edit plans against the exact same command registry as the UI, with isolated draft diffs and atomic rollback.
> - **Editable on-device masking**: MediaPipe frame-indexed segmentation stored in IndexedDB with per-frame brush overrides and multi-track title occlusion.
> - **Git-style timeline branching**: Immutable revisions, A/B visual comparison, cherry-picks, and three-way conflict resolution (plus a private Vercel Blob / SQLite PR prototype).
>
> Would really value 2 minutes of your perspective on the architecture or trade-offs if you have a moment: https://github.com/Aryan47-bit/L-Cut
