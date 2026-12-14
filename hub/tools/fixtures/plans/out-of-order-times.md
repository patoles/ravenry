### First pictures of a scanned room
Runs on its own. Started: 2026-12-13 23:54. Not in the plan: stop and ask.
Goal: "Map each piece of furniture of one scanned room to simple stylised models, render the room as an isometric miniature in 2 or 3 art styles side by side, plus a short turntable clip."
Rules: work the steps in order; tick a step [x] only with a Proof line holding real evidence (a command result, a number, a screenshot path you looked at); at a Gate, or at any outcome the plan did not foresee, mark it [?], write the Question and the Choices here, then stop and end your turn with the question; never skip a gate; after a hand-off, read this plan first and carry on from the first step not ticked.

- [x] Do: Map each piece of furniture of one scanned room to simple stylised models, render the room as an isometric miniature in 2 or 3 art styles side by side, plus a short turntable clip.
  - Question: The scan needs your hands and there is no scan on disk. How should the scan be made?
  - Choices: (a, recommended) a small capture app on the tablet | (b) a store app on the phone | (c) a synthetic room now, the real scan later
  - Answer (the person): "You cant find existing test datas?" Taken: a public scan as test data.
  - Proof: ./render.sh rebuilt everything from data/sample/CapturedRoom.json, exit 0, real 85.79 s (turntable 76 s). Looked at out/styles_side_by_side.png, out/style_clay.png and an 8-frame contact sheet of out/turntable.mp4 (1080x1080, 30 fps, 6.000 s). (00:22)
  - Answer: "You cant find existing test datas?" (23:56)

Log:
- 23:54 Made in a talk, with no done-when yet
- 23:54 Started from Talk
- 23:55 Stopped at step 1: the scan needs the person. Asked how to scan.
- 23:58 The person: use existing test data. Found a public scan (17 objects); building on it.
- 00:22 Step 1 done: 3 styles side by side, 6 s turntable, REPORT.md with coverage and the faked list.
- 00:22 Plan complete. Nothing committed.
- 01:15 The note on collisions (fridge inside wall): fixed. Worst visible penetration 0.05 cm (was 27.7 cm). render.sh 91 s. Nothing committed.
- 23:56 Step 1: you answered "You cant find existing test datas?"
