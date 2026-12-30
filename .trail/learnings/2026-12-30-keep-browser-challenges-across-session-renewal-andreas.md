---
title: Keep browser challenges across session renewal and isolate new logins
author: Andreas
date: 2026-12-30
branch: main
cost: { minutes: 19, tokens: 44329 }
id: l-00d6559e
scope: repo
status: active
src: agent
touches:
  - internal/server/auth_session.go
  - internal/server/auth.go
---

## Decided

Bind a browser-only challenge that must survive AuraGo activity to a digest of the authenticated session nonce. Keep the opaque challenge in a separate path-scoped HttpOnly cookie. Validate the signed session before using its nonce.

## Tried and ruled out

Hashing the entire signed cookie seemed to isolate logins, but activity close to expiry signs a new value with the same nonce. That changed the challenge cookie name halfway through sign-in. A single fixed cookie name also lets the next login see stale verification state.

## Watch out

Exercise a renewed cookie and an independently created login with identical expiry. Only the former should recover the challenge. A nonce alone cannot establish authentication.

In the code: internal/server/auth_session.go, internal/server/auth.go, internal/server/desktop_dyndns.go. Run go test ./internal/server -run TestDesktopDynDNSSessionRenewal.
