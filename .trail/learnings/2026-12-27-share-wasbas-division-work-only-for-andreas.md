---
title: Share WasBas division work only for variable divisors
author: Andreas
date: 2026-12-27
branch: main
id: l-6aea4bf6
scope: repo
status: active
src: agent
touches:
  - internal/wasbas/codegen/locals.go
  - scripts/wasbas/bench-release.mjs
---

## Decided
Share signed division work in Release when the divisor is a variable and the same two operands feed both division and remainder in one block. Keep each BASIC statement's error checks in place. A remainder can succeed before a checked division overflows.

## Tried and ruled out
Pairing constant divisors too grew even unrelated floating-point programs. Their integer formatting helper computes quotient and remainder by ten. The constant case showed no reliable speedup to justify changing that common path. Keep existing constant strength reduction.

## Watch out
Compare against an unmodified compiler with passes enabled. Disabling the entire peephole pass also disables unrelated optimizations. Check both operand signs, both operation orders and the minimum signed integer divided by minus one.

In the code: internal/wasbas/codegen/divmod.go, TestReleasePairedDivMod, node scripts/wasbas/bench-release.mjs --baseline PATH and node scripts/wasbas/bench-pgo.mjs --baseline PATH pidigits.
