---
title: Suspending a WasBas task still runs the result assignment
author: Andreas
date: 2026-12-23
branch: main
id: l-7368ad63
scope: repo
status: active
src: agent
touches:
  - AGENTS.md
  - documentation/desktop-icon-themes.md
  - documentation/findit.md
  - documentation/manuals/de/31-pixel.md
  - documentation/manuals/en/31-pixel.md
  - documentation/wasbas-manual/en/21-modules.md
  - documentation/wasbas-manual/en/37-generics.md
  - documentation/wasbas-manual/en/51-threads.md
  - documentation/wasbas-manual/en/appendix/e-differences.md
  - documentation/wasbas-manual/en/ref/a.md
---

## Decided
Return an initialized BASIC value on every cooperative task suspension. A task may deliver a record, an array or a scalar, and ordinary BASIC assignment still applies to the temporary result.

## Tried and ruled out
Using the zero constants from browser stack unwinding looked interchangeable. A record returned through a pending await instead produced a null source for a TYPE copy. The task wrapper invokes the closure and assigns its result before checking the suspension flag. The interpreter failed even though primitive results worked.

## Watch out
Do not share a continuation between two calls of the same procedure. The closure environment belongs to one task. Browser suspension can happen inside the scheduler itself.

In the code: internal/wasbas/lower/tasks.go supplies the BASIC default to resume.SplitTask in internal/wasbas/resume/task.go. Run thread_async_data and thread_async_flow through the interpreter and npm run test:wasbas after changing either layer.
