# Test utilities

## Purpose

Shared fixtures for Go tests; production packages must not depend on these helpers.

## Ownership

This package owns local HTTP/TLS servers, test asset packaging and storage fixtures.

## Local Contracts

- Use CheckCPUBudget for serial, repeatable CPU-bound tests. Check correctness on every run. Only an over-budget sample triggers up to two more measurements. Record wall time separately and fall back to elapsed time without process accounting. Race builds run the same workload and functional assertions and report the instrumented timings separately.

- HTTP fixtures bind IPv4 loopback. Unavailable local sockets may skip a fixture;
  validation runs requiring protocol coverage must check for skips.
- Default-client TLS fixtures start with RunTLSFixtureSubprocess and return when
  it reports true. Only that child may call TrustHTTPSTestServer; its irreversible
  fallback-root change must never affect the parent test process. The parent
  joins the child and reports its output/errors within the test deadline.
- Child trust covers httptest's built-in certificate only. Inject RootCAs for
  custom certificates. Network grants remain explicit in each test.
- Fixture subprocesses use `sandbox.FilterEnv`; parent credentials must not be inherited.
- Fixtures use synthetic data and never contact live providers or mutate accounts.
- `DirectoryLink` creates Unix directory symlinks or Windows junctions between test-owned directories. Required path-boundary tests fail rather than skip if fixture creation fails; callers own cleanup through `t.TempDir`.

- `RunWithGameMakerAssets` stages public Game Maker files for agent and server tests, including WebP previews next to GLB models. Keep production sources excluded.

## Work Guidance

Use the existing server helpers and register cleanup with the owning test.

## Verification

Run the caller's focused suite with local socket access and verify zero skips for
required protocol fixtures. TestTLSFixtureTrustStaysInSubprocess verifies that
fixture trust works in the child and remains absent in the parent afterward.

## Child DOX Index

None.
