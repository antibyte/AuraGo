# Incognito

## Purpose

Resolve one watch-only physical comedy about three independent raccoons.

## Ownership

`stage.go` owns the five missions, private senses, adjacent signals, gestures, score and outcome. `internal/server/beyond_incognito.go` owns cast selection, human dialogue and the model calls.

## Local Contracts

- Keep the seat order head, paws, feet. Build three private views before a simultaneous transition. Only the head talks to the human. The host gets the public gestures and spoken line, never the other roles' histories.
- Validate the complete action set before changing state. Keep thresholds, beat checks and the 15-round cap in Go. Never serialize private observations or let a model assign a score.

## Work Guidance

Pair each required move with a sensory clue. Coordinate any mission reordering with the stage backgrounds, hosts, props, sound beds and all desktop locales.

## Verification

Run `go test ./internal/beyond/incognito` and `go test ./internal/server -run BeyondRaccoon`.

## Child DOX Index

No child guides.
