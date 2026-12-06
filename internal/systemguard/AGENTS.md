# SystemGuard host probes

## Purpose

Collect read-only local evidence for the SystemGuard Desktop report.

## Ownership

This package owns the host probes and report evidence. The server owns authorization, run lifecycle and report delivery.

## Local Contracts

- Run fixed native utilities with bounded output and the caller's context. Apply `sandbox.FilterEnv` to the process environment before adding explicit probe inputs.
- Preserve observed listener addresses and keep partial platform coverage visible in the report.

## Work Guidance

Use the existing platform probes for host evidence and synthetic fixtures for platform-independent report tests.

## Verification

Run `go test ./internal/systemguard` and the audit environment guards in `internal/audit`.

## Child DOX Index
