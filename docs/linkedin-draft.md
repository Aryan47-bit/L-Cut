# LinkedIn draft

What happens when an editing agent uses the same tools as a human editor?

I built L Cut, a local-first browser video editor. Its deterministic command agent can split a clip, animate a zoom and insert a title in a single draft. I can preview the result, change the keyframes, or undo the entire edit in one step.

I also wanted to try different cuts without duplicating the footage. L Cut lets me branch a timeline, compare revisions at the same frame, cherry-pick an edit and resolve conflicting changes before merging.

The attached screenshot shows a manual mask hiding part of a title. I tested the exported video by reopening it in Chrome and sampling the picture and audio. I also tested local MediaPipe segmentation on a walking shot. The title stayed behind the walker in three sampled frames. Shadows near the shoes still need cleanup, so I added a brush that edits a single frame.

For editors who regularly make alternate cuts, which changes would you want to compare first?
