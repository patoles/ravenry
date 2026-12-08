# Google Play listing graphics

What the Play Console store listing takes, ready to upload. Every phone
screenshot is the real Android app (debug build of this repository) in its
demo, on a headless emulator (the AVD ravenry-pixel, never a phone) at
1080 x 1920 (9:16, density 420, dark theme): the sample projects
paper-boat, garden-planner, notes-app, recipe-box and weather-widget, the
same moments as the App Store's iPhone pictures (docs/store/apple/UPLOAD.md).
No frame, no added text; the status bar is in demo mode (9:41, full
battery, Wi-Fi only); the demo's bar is on each, as the app draws it. The
files are numbered in the store's order.

Made by `apps/phone/tools/play-shots.mjs` after `./gradlew assembleDebug`
(apps/android): it starts its own read-only emulator with no window,
refuses anything that is not one (ro.kernel.qemu), opens the demo by touch,
takes each moment (and fails when one is not reached), keeps the
emulator's own notices out of the shade, writes each PNG without its alpha
channel and stops the emulator.

```sh
cd apps/android && ./gradlew assembleDebug
cd ../phone && node tools/play-shots.mjs <outDir>    # screenshot-<n>-<name>.png, then copied here as screenshot-<n>.png
```

| File | Size | What it shows |
| --- | --- | --- |
| `listing.md` | text | The listing's words (name, short and full description). |
| `icon-512.png` | 512 x 512 | The app icon, from `hub/brand/ravenry/icon-1024.png`. |
| `feature-1024x500.png` | 1024 x 500 | Feature graphic ("Image de présentation"): the Ravenry mark and name, the download page's line "Your agents, anywhere." on the page's black with its orange and blue glow, and screenshot-2 (notes-app's question on its own, picked 2026-12-08) in a plain phone outline. The November banner was rendered from HTML in headless Chromium (its source was never kept); since then only the phone's screen is swapped, by a script that pastes the new screenshot into the outline's screen area (227 x 404 at 679, 48, rounded corners). |
| `screenshot-1.png` | 1080 x 1920 | The Desk as it first meets a person: 3 calls, 2 working, the projects, Claude Code's plan usage (5 h 12%, week 38%), and Your calls with notes-app's question open on top, new, "Ship the beta to the testers?". |
| `screenshot-2.png` | 1080 x 1920 | The question alone, as a tap on its alert opens it: the recommended mark on Ship it ("Recommended: ship it. Sync was the last thing the testers asked for."), Ship it, Not yet, Or say it in words. |
| `screenshot-3.png` | 1080 x 1920 | A pick with pictures: three renders of the boat on the big wave, B chosen, the spray circled and a note pinned to it ("This, but less spray at the bow. It hides the boat."). |
| `screenshot-4.png` | 1080 x 1920 | A command to approve: recipe-box's `git push origin main && npm publish` on devbox, Ravenry's guess ("Publishing to npm can't be undone"), Approve behind a fingerprint, and Deny. |
| `screenshot-5.png` | 1080 x 1920 | The notification shade with the question's alert open: "Demo: notes-app needs you", its words, Ship it, Not yet and Open. |

Play's limits these meet: feature graphic PNG, exactly 1024 x 500, under
15 MB; phone screenshots PNG, 9:16, each side between 320 and 3840 px, at
least 1080 px, under 8 MB each, 5 of them (2 to 8 allowed, 4 or more for
promotion). No alpha channel in any of them.
