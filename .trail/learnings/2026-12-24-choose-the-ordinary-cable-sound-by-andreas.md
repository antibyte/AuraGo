---
title: Choose the ordinary cable sound by role across stations
author: Andreas
date: 2026-12-24
branch: main
id: l-6dad1e9a
scope: repo
status: active
src: agent
touches:
  - internal/server/desktop_fritz_deluxe_tv.go
---

## Decided
Select cable audio by its advertised role before language or default status. Identify the result by its ordinal among audio tracks. Keep a single available track, including a described one.

## Tried and ruled out
On a 6591 Cable, the first German track of Das Erste HD and ZDF HD was described and the next was marked for hearing assistance. The ordinary mix was third. On 3sat HD and arte HD the ordinary mix came first. Reopening the same channel also moved absolute stream indexes while the order within audio stayed stable. Neither a fixed track number nor German language alone worked across stations.

## Watch out
A successful picture and audible German speech do not verify the mix. Check the disposition flags on retune. Use a transport stream with distinguishable audio tags to check the selected HLS segment as well as an empty audio list for video-only sources.

In the code: internal/server/desktop_fritz_deluxe_audio.go (deluxeMainAudio), internal/server/desktop_fritz_deluxe_tv.go (deluxeHLSArgs), internal/server/desktop_fritz_deluxe_audio_test.go (TestFritzDeluxeCableAudioHLS).
