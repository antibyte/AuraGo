# What test tools really print

Recordings for the Node tests of the test parsers of Code Studio (`ui/js/desktop/apps/code-studio/test-parse-*.test.cjs`,
`test-events.test.cjs`, `test-scan.test.cjs`). `index.json` says for each one the tool with its version, the command, the exit
code, the format of the parser and the context it gets.

- Recorded on 25 December 2026 without network in the container image of Code Studio, the ones of Rust with cargo on Windows,
  because the image has no Rust. Nothing was changed afterwards but the folders of the computer it was recorded on.
- `sources.json` has the test files behind the recordings named `*-all`, as lists of lines. As files of their own they could be
  taken for tests of AuraGo.
- The key of the event lines is `recorded`. A real run has its own.
- In `vitest-report` and `jest-report` the tool ran without the reporter of `test-helpers.js`, as an old version would.
- `go-twin`: the package and its `_test` have a test of the same name. `go-count`: `-count=3`, and one of three runs fails.
  `rust-members`: two crates of a workspace with a test of the same name.
- `*-died`: a test ended the process. `*-killed`: a test never ended and the run was stopped from outside.
- The small projects behind them hold what goes wrong in real ones: names with quotes, `$`, brackets, line breaks and umlauts,
  tests that print what looks like an event, broken files, hooks that fail.
- `ui/embed.go` and the packaging of the assets leave out `testdata`.
