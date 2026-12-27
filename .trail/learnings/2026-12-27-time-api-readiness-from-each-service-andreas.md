---
title: "Time API readiness from each service launch, including rollback"
author: Andreas
date: 2026-12-27
branch: main
id: l-79da4ccf
scope: repo
status: active
src: agent
touches:
  - update.sh
  - internal/audit/tsnet_update_contract_test.go
  - cmd/aurago/healthcheck.go
---

## Decided
Give each API start its own bounded wait, including recovery of the previous service. A systemd Type=simple service can be active long before it listens. Compare the process start with the journal's shutdown signal and listener timestamps when diagnosing a refused connection.

## Tried and ruled out
A loopback HTTPS fixture that began listening after 63 seconds reproduced a rollback at 60 seconds with the actual CLI. The same probe succeeded at 63 seconds with a fresh startup budget. Compilation had already finished. Changing the Go build or the tsnet retry would not fix this failure.

## Watch out
The service verifies web assets before its first application lock message, so timing only from that message understates startup. The updater runs a temporary copy of the script taken before Git integration. A change to the checked-out script during that update will only affect a later invocation.

In the code: update.sh wait_for_core_ready, cmd/aurago/main.go, cmd/aurago/healthcheck.go, internal/audit/tsnet_update_contract_test.go TestUpdaterColdStartReadiness.
