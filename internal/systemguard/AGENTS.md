# SystemGuard host probes

## Purpose

Collect read-only local evidence for the SystemGuard Desktop report.

## Ownership

This package owns host probes, report evidence and comparisons. The server owns authorization, scheduling, persistence and delivery.

## Local Contracts

- Run fixed native utilities with bounded output and the caller's context. Apply `sandbox.FilterEnv` to the process environment before adding explicit probe inputs.
- Preserve observed listener addresses and keep partial platform coverage visible in the report.
- Compare complete sources independently. Missing or partial evidence cannot retire alerts or replace a reference. Ignore PID changes and temporary loss of process names. Compare local endpoints by a separate private hash when attribution is missing. Persist comparison keys and port/binding labels without addresses or service names.
- Keep report-local model IDs separate from stable alert identities. Acceptance is specific to the finding and severity. Do not display or count expired acceptance. Keep the pending notification until the finding is observed again. A confirmed resolution ends acceptance. Keep the latest 64 resolutions.

- Hash the executable and executable extension groups with bounded, cancellable reads under `os.Root`. Treat links, incomplete reads and exceeded budgets as unavailable. Keep only group digests and compare against the first complete monitored measurement. Keep the weekly summary independent of model output.

## Work Guidance

Use the existing platform probes for host evidence and synthetic fixtures for platform-independent report tests.

## Verification

Run `go test ./internal/systemguard`, server `TestSystemGuard*` and `TestSubprocessLaunchesDoNotInheritRawProcessEnvironment` in `internal/audit`.

## Child DOX Index
