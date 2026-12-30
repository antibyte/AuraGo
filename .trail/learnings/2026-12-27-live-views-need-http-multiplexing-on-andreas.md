---
title: Live views need HTTP multiplexing on both sides of the TLS listener
author: Andreas
date: 2026-12-27
branch: audit/browser-20261227
id: l-288a331f
scope: repo
status: active
src: agent
touches:
  - internal/tsnetnode/AGENTS.md
  - internal/tsnetnode/manager_hardening_test.go
  - internal/tsnetnode/tsnetnode.go
  - ui/AGENTS.md
  - ui/agent_skills_resource_dialog_test.go
  - ui/js/skills/main.js
  - ui/lang/skills/cs.json
  - ui/lang/skills/da.json
  - ui/lang/skills/de.json
  - ui/lang/skills/el.json
---

## Decided
Negotiate HTTP/2 on both the main tsnet TLS listener and the HTTP server. Several separate browser tabs with live updates must share a connection even when a log window is left open.

## Tried and ruled out
A passive desktop window alone did not reproduce the stall. Ending either the log view or another live page released a pending ordinary request immediately. Pausing the display did not release a connection. A timeout message alone hides the symptom. Enabling HTTP/2 on the HTTP server alone cannot make the already wrapped TLS listener advertise it.

## Watch out
Do not share events across authenticated tabs or turn on public access to avoid a connection limit. Keep the private MagicDNS and certificate preflight, tsnet certificate lookup and explicit HTTP fallback policy. If the Tailscale SDK adds an ALPN option for the private listener, prefer it over mirroring that preflight.

In the code: internal/tsnetnode/tsnetnode.go, mainTLSConfig and listenMainTLSWithContext. TestMainHTTPSMultiplexesLiveViews holds six event streams and sends another request using MaxConnsPerHost=1. Verify HTTP/1.1 separately.
