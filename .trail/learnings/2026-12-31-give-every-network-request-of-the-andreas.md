---
title: "Give every network request of the display firmware one hard deadline, and never let the library reconnect after the certificate check"
author: Andreas
date: 2026-12-31
branch: cyd-audit-fixes
id: l-2994c559
scope: repo
status: active
src: agent
touches:
  - documentation/cyd-creator.md
---

## Decided
Each request of the device runtime gets one wall-clock budget. Once it is used up the network client looks closed, which ends every loop inside the Arduino HTTP library. After the certificate check the client is sealed: a dropped connection fails the request.
A change of the device template or of the build script needs a new builder version as well, because the published image tag never changes.

## Tried and ruled out
Raising or lowering the library's own timeouts: they limit single waits only, and the body loop has no limit at all.
A second worker task for app requests: boards without PSRAM have no room for its stack and a second TLS session.

## Watch out
The library reconnects on its own when the socket is gone, without the certificate check, and then sends the device token.
A body cut by the deadline looks like a success to the library when the server sent no length. Compare the size.
TLS connect and handshake cannot be interrupted, so a request can run a little over its budget.

In the code: cyd_net.h (Deadline, DeadlineClient, seal), cyd_http.cpp, cyd_link.cpp under internal/cydcreator/template/lib/cyd_template/src. Tests: TestTemplateRequestsHaveADeadline, TestTemplateLinkNeverReconnectsAfterThePinCheck, and TestGenerateCompilesInBuilder with CYD_BUILDER_IT=1 for a real compile.
