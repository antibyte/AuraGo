---
title: "A library the package registry dropped is installed from its source commit, with the version unchanged"
author: Andreas
date: 2027-01-01
branch: ci-fixes-2027-01-01
id: l-a1cac2c0
scope: repo
status: active
src: agent
touches:
  - ui/code_studio_debug_console_browser_test.go
  - ui/desktop_cyd_creator_designer_browser_test.go
  - ui/js/desktop/apps/cyd-creator-inspector.js
---

## Decided
The display library of the CYD Creator builder image comes from its upstream commit on GitHub, pinned by a hash over the content of the unpacked tree. The version stays the same. Apps, older installs and the template pin that exact version and build offline against the image, so a newer version would mean new reference builds for all boards and a look at a real board.
The typing check of the Code Studio debug console measures the keys while the program stands and judges the keys during the flood against them. It catches a console that blocks the editor. It does not catch how often the console draws.

In the code: `TestCodeStudioDebugConsoleBrowser`, `lab.times`; the median must stay below 160 ms or three times the median at rest. The log line names both pairs, also in green runs, so the next odd value on GitHub can be read there.
A theme swatch in the CYD Creator previews its theme only while the mouse is over it, not when it gets the focus. Every re-render of the inspector gives the focus back to the same swatch, and that focus switched the preview on again. An undone theme then stayed on the drawn board, and the designer browser test failed by chance on GitHub.

In the code: `swap()` in `cyd-creator-render.js` restores the focus by `data-cc-focus`; the theme grid is in `cyd-creator-inspector.js`.

## Tried and ruled out
- Waiting for the package registry: it lists only five versions of the library now and answers 404 for ours.
- A hash of the archive: GitHub does not promise the same archive bytes forever, so an unrelated change on their side would break the build.
- The next version the registry still has: it changes the firmware of every app for a problem that only concerns the download.
- The fixed limit of 100 ms. The same code gave medians from 48 to 128 ms over 14 runs on GitHub.
- A tighter limit relative to the keys at rest, to notice when the pause between two draws of the console is lost. With and without the pause (`DEBUG_RUSH_MS` 80 and 0) the times were the same at one, four and six times slowed CPU, and so was the number of draws: the page is busy taking in output, so the pause hardly ever holds a draw back.
- Mutations of the block filling. Filling every block at once changes nothing measurable either, because the console keeps only 5,000 lines. A 300 ms block in every draw does fail the check.

## Watch out
The registry can drop any other pinned library the same way. A pull request build that failed hours before the push already showed it. The published image still contains the old package, so a throwaway container is a good place to compare a replacement file by file.

In the code: `ARG LOVYANGFX_VERSION` and the step below it in `deploy/docker/Dockerfile.cyd-builder`, `TestBuilderLibrariesMatchTheGenerator`. `.piopm` must be written by hand, otherwise `cyd-build` does not accept the folder as the pinned package.
Whoever wants to protect the pause between draws needs a fixture that sends its output in small, frequent portions and counts the draws. Slowing the CPU six times fails the check also with healthy code.
A `focus` handler on any element with `data-cc-focus` also runs after each re-render, not only when a person moves there.
