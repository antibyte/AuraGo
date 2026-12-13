# Hintertupfingen

## Purpose

Simulate persistent village days around a prophecy, seven wonders and independent witness decisions.

## Ownership

`village.go` owns the catalogues, clock, routines, effects, conditions for a decision, history window and save validation. `internal/desktop/oracle_village.go` owns SQLite. `internal/server/beyond_oracle.go` owns access, cancellation and the episode loop.

## Local Contracts

- Preserve numeric story, person, animal and location identities across saves, artwork and translations. A save holds only validated facts. Keep the 100 most recent entries in ascending day order.
- Dawn is a side-effect-free copy. A wonder changes the surroundings. Only a resident's own decision can grant success. Require all 16 hours and no pending decision at dusk. Reset and completed days share revision checks.

## Work Guidance

Keep a legal route to each pairing. Exclude transfers to an existing owner. Match new effects to the renderer, labels and sound cues. No network calls, wall clock or model prose in this package.

## Verification

Run `go test ./internal/beyond/oracle` and `go test ./internal/desktop ./internal/server -run 'OracleVillage|BeyondOracle'`.

## Child DOX Index

No child guides.
