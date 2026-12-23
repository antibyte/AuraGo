---
title: "A desktop app may load its own published files with its short-lived ticket, also from subfolders on Windows"
author: Andreas
date: 2026-12-23
branch: claude/eager-leavitt-992630
cost: { minutes: 60, tokens: 691633 }
id: l-fdecac77
scope: repo
status: active
src: agent
touches:
  - internal/desktop/service_integrity.go
  - ui/js/desktop/core/sdk-events-bootstrap.js
---

## Decided
A sandboxed desktop app has no origin, so the browser sends no session cookie for its styles, images and fonts. The short-lived ticket in the address now stands in for the cookie, but only for files the app's published manifest lists, for five minutes at most, and only while the login that asked for the ticket is alive. The ticket carries a one-way key of the login, never the login itself.

Manifest names are compared in both spellings (slash and backslash). The signature covers the names as they were stored, so existing manifests cannot be rewritten.

Context menus of apps are converted to desktop coordinates in the shell, not in the app library, so apps that are already published benefit too.

## Tried and ruled out
- Fixing only the login check: the first real browser run still showed every file refused, although the server test was green. That test had no subfolders. On Windows the manifest stores `css\style.css`, the lookup asked for `css/style.css`, and even signed-in requests were refused as untracked.
- Answering 404 when a missing file is deleted: clients delete several paths in a row and would stop halfway. Deleting stays idempotent.
- Allowing same-origin in the sandbox: gives the app the owner's login.

## Watch out
- Test app files with a subfolder, and once in a real browser: fonts, module scripts and fetch also need the CORS header, which a plain server test does not notice.
- A page loaded by the ticket alone must not receive new camera tickets, or access outlives the ticket.
- Every request hashes the whole app folder: about 7 ms for ten small files, 0.4 s for 200 files of 500 KB (measured on Windows).
- Widget frames have padding, so the frame's corner is not the origin of the app's coordinates.

In the code: `internal/server/desktop_app_ticket.go`, `IntegrityData.lists` in `internal/desktop/service_integrity.go`, `sdkContextMenuPoint` in `ui/js/desktop/core/sdk-events-bootstrap.js`, `internal/server/desktop_file_errors.go`; tests `TestDesktopAppTicketServesOnlyPublishedAppFiles`, `TestIntegrityListsBothPathSpellings`, `TestDesktopFileRoutesHideServerPaths`, `TestDesktopSDKContextMenuPositionBrowser`.
