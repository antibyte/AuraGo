---
title: "FRITZ!Box Cable needs native tuning order and a numeric RTSP address"
author: Andreas
date: 2026-12-23
branch: main
id: l-4c4f602e
scope: repo
status: active
src: agent
touches:
  - internal/server/desktop_fritz_deluxe_tv.go
  - internal/server/desktop_fritz_deluxe_test.go
---

## Decided
Keep the validated SAT>IP field order from the router. Restore the native order for previously alphabetized AVM records only when playing them. Resolve the configured router to IPv4 before giving FFmpeg the RTSP source. This preserves existing favorites and the UDP source filter.

## Tried and ruled out
On a real 6591 Cable, sorting the same free HD station's fields changed a working RTSP SETUP to 403. Restoring the exported order alone still failed through the router name on Windows with a UDP connect error. The same source filter and station worked through the router's IPv4 address. A browser then rejected one of the original HD video packets even though HLS segments arrived. A single retry with conversion provided decodable audio and video.

## Watch out
A successful channel import and playback of a static HLS file miss these failures. Exercise browser playback with both an older saved station and a fresh list. Keep the playlist host out of the media command.

In the code: internal/server/desktop_fritz_deluxe_tv.go (deluxeTuneQuery, deluxeCableSource), internal/server/desktop_fritz_deluxe_test.go (TestFritzDeluxeCableTuningOrder).
