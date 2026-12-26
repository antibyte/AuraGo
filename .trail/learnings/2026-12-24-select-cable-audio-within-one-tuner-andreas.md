---
title: Select cable audio within one tuner connection
author: Andreas
date: 2026-12-24
branch: main
cost: { minutes: 30, tokens: 96658 }
id: l-751fade3
scope: repo
status: active
replaces: l-6dad1e9a
src: agent
touches:
  - internal/server/desktop_fritz_deluxe_tv.go
  - documentation/fritz-deluxe.md
  - internal/server/AGENTS.md
  - internal/server/desktop_fritz_deluxe_audio.go
  - internal/server/desktop_fritz_deluxe_audio_test.go
  - internal/server/desktop_fritz_deluxe_test.go
  - ui/desktop_fritz_deluxe_browser_test.go
  - ui/js/desktop/apps/AGENTS.md
  - ui/js/desktop/apps/teevee-playback.js
  - ui/desktop_video_studio_browser_test.go
---

## Decided
Read the DVB audio roles from the very same stream that feeds playback. Prefer ordinary audio ahead of described, commentary and hearing-assistance tracks, then use language and default status. A single available track stays audible.
Select Game Maker model animations by name in WasBas. For a character with a separate library, copy only the animation sample data into the imported GLB, and look up each target node by bone name in the destination rig. Keep the original file order for numeric playback.

## Tried and ruled out
On a 6591 Cable, a fixed first track picked described audio on Das Erste HD and ZDF HD while it picked ordinary audio on other stations. Initial spot checks showed stable audio ordinals. Further immediate retunes changed even the audio order on 3sat HD and ZDF HD, leading to described audio or the hearing-assistance mix again. A separate probe of the same URL is unreliable even when the channel has not changed.
Using the manifest position as an animation index would select the wrong action on fifteen marine models. Copying an entire library GLB would also bring along a demonstration mesh and rig from another character. The marine library uses different node indices from the models.

## Watch out
Reserve only one tuner. Probe the bounded transport prefix in memory and give the HLS process the same prefix including the initial frames. Verify the chosen role using the same stream and test what reaches the actual HLS segment. A playing picture or a German language tag alone cannot verify the mix.

In the code: internal/server/desktop_fritz_deluxe_audio.go (deluxeMainAudio and deluxeRunTV), internal/server/desktop_fritz_deluxe_tv.go (deluxeHLSArgs), internal/server/desktop_fritz_deluxe_audio_test.go (TestFritzDeluxeCableAudioHLS).
A successful load says nothing about which bone moves. Check every remapped target and the motion of two copies. A normal Three.js clone retains shared skeleton references, which would let the original move its twin.

In the code: internal/server/wasbas_library_glb.go, TestWasBasLibraryAnimations and TestWasBasLibraryBrowser. Run node scripts/wasbas/test-g3d-unit.mjs for independent skins and one-shot poses.
