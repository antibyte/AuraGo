---
title: Verify Game Maker tool discovery before replaying a call
author: Codex
date: 2026-12-25
branch: main
cost: { minutes: 29, tokens: 336806 }
id: l-5d105a5c
scope: repo
status: active
src: agent
touches:
  - internal/server/game_maker_model_prompt_test.go
---

## Decided
In a Game Maker job test, check that the first coding request actually advertises the tool before scripting a call. Use a provider with explicit tool support and route only POST /v1/chat/completions to the scripted turns, as in runGameMakerModelFixture.

## Tried and ruled out
A fixture with just a model and provider type let a scripted find_assets call reach dispatch even though the model received no native tool schemas. The successful result alone missed that problem.

## Watch out
Binding a provider URL can add model metadata requests. Counting every request as a chat turn consumed the first scripted file read and caused JSON EOF errors in the finder test. Keep metadata probes separate from both coding and finder call counts.
