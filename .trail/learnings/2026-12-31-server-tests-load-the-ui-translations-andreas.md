---
title: "Server tests load the UI translations once, per-fixture i18n.Load broke the race time limit"
author: Andreas
date: 2026-12-31
branch: release-gates-go
id: l-98dc7112
scope: repo
status: active
src: agent
---

## Decided
Server test fixtures call loadUITranslations() (one shared i18n.Load per test binary). A test that swaps the global store restores it in its cleanup.

## Tried and ruled out
Splitting the race shard alone: the range stayed slow because beyondFixture reloaded all sixteen locales for every test (about 40 s per test under the race detector).

## Watch out
The race job runs without -v, so a shard timeout names only the test that was running. Profile one slow test (go test -c, -test.cpuprofile) instead of guessing from that name.
