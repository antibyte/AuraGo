---
title: Verify the PDF canvas lock across npm versions
author: Andreas
date: 2026-12-25
branch: main
id: l-e8b1295e
scope: repo
status: active
src: agent
touches:
  - package.json
  - package-lock.json
  - documentation/dependencies.md
---

## Decided
Validate `package.json` and `package-lock.json` with both npm 11.6 and 11.19 using npm ci --dry-run. Keep @napi-rs/canvas pinned as a development dependency while PDF.js lists it as optional and emf-converter lists an optional peer.

## Tried and ruled out
A successful npm install --package-lock-only did not prove the lock portable. One npm version kept only the platform packages and another dropped them, so a clean install failed in the other CLI.

## Watch out
If the optional declarations change, review `documentation/dependencies.md` and test removing the direct pin in a scratch copy. Verify a clean install before rebuilding the browser vendors.
