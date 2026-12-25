---
title: Select cable audio within one tuner connection
author: Andreas
date: 2026-12-24
branch: main
id: l-751fade3
scope: repo
status: active
replaces: l-6dad1e9a
src: agent
touches:
  - internal/server/desktop_fritz_deluxe_tv.go
---

## Decided
Read the DVB audio roles from the very same stream that feeds playback. Prefer ordinary audio ahead of described, commentary and hearing-assistance tracks, then use language and default status. A single available track stays audible.

## Tried and ruled out
On a 6591 Cable, a fixed first track picked described audio on Das Erste HD and ZDF HD while it picked ordinary audio on other stations. Initial spot checks showed stable audio ordinals. Further immediate retunes changed even the audio order on 3sat HD and ZDF HD, leading to described audio or the hearing-assistance mix again. A separate probe of the same URL is unreliable even when the channel has not changed.

## Watch out
Reserve only one tuner. Probe the bounded transport prefix in memory and give the HLS process the same prefix including the initial frames. Verify the chosen role using the same stream and test what reaches the actual HLS segment. A playing picture or a German language tag alone cannot verify the mix.

In the code: internal/server/desktop_fritz_deluxe_audio.go (deluxeMainAudio and deluxeRunTV), internal/server/desktop_fritz_deluxe_tv.go (deluxeHLSArgs), internal/server/desktop_fritz_deluxe_audio_test.go (TestFritzDeluxeCableAudioHLS).
