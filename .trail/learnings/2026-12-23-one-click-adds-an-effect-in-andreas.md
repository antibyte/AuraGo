---
title: "One click adds an effect in Video Studio, and a test's double-click must send both clicks"
author: Andreas
date: 2026-12-23
branch: video-studio-ui
id: l-fa4c1926
scope: repo
status: active
src: agent
touches:
  - ui/desktop_video_studio_effects_browser_test.go
  - ui/js/desktop/apps/video-studio-effects-library.js
---

## Decided
In the Video Studio library the first click on an effect, look or transition already adds it, so one click is enough. A double-click adds it once, because the second click is ignored. Keyboard presses count as a click of their own.

## Tried and ruled out
The browser test failed with one effect too few after its double-click. It looked like a lost click in the app, but the test helper only sent the second half of a double-click. The app was right and the test was changed.

## Watch out
A browser test that wants a real double-click has to send the first click and then the second one. A test that sends only the second one passes with a double-click handler and fails as soon as the first click counts.

In the code: `wireEffectsLibrary` in `ui/js/desktop/apps/video-studio-effects-library.js` skips clicks with `event.detail > 1`. rod's `page.Mouse.Click(button, 2)` sends one press with a click count of 2; use `Click(button, 1)` and then `Click(button, 2)`, as in `ui/desktop_video_studio_effects_browser_test.go`.
