---
title: Verify DynDNS support before shipping a new anonymous Desktop request
author: Andreas
date: 2026-12-31
branch: main
cost: { minutes: 30, tokens: 377193 }
id: l-32a4c030
scope: repo
status: active
src: agent
touches:
  - cmd/aurago-dyndns/http.go
  - internal/dyndns/protocol.go
  - internal/server/desktop_dyndns.go
  - internal/server/desktop_dyndns_test.go
  - ui/js/desktop/apps/dyndns.js
---

## Decided

Roll out a new anonymous DynDNS action on the standalone registrar before shipping its Desktop caller. Probe with a fresh valid label using the actual Desktop HTTP client. Keep existing-account sign-in independently reachable.

## Tried and ruled out

The previous registrar accepted the new availability request at the HTTP layer and returned an expired-session error before any challenge existed. An HTTP success alone does not establish support. Public DNS also misses unpublished reservations and can lag withdrawals.

## Watch out

Treat an unsupported lookup as temporary unavailability and leave any pending verification session alone. If the registrar restarts, in-memory challenges expire independently of name ownership.

In the code: cmd/aurago-dyndns/http.go, internal/server/desktop_dyndns.go and TestDesktopDynDNSCheckBeforeLogin. The check response must include an explicit available boolean.
