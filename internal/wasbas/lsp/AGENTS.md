# WasBas language server

## Purpose

Answer the Language Server Protocol for WasBas sources so an editor gets diagnostics, completion, hover, definitions, references, document symbols, formatting and quick fixes from the compiler itself.

## Ownership

- `internal/wasbas/lsp` owns the protocol types, the document store, the analysis snapshots and the request handlers. It reads the existing compiler facts (`compiler.Check`, `sema.Index`, `builtins.All`, `lexer.Keywords`, `reference.SignatureLabels`, `format.Source`, `project.Load/FromFiles/Single`) and adds no module dependency.
- `cmd/wasbas-lsp` owns the stdio entry point: one session on stdin and stdout, `--version`, and `WASBAS_LSP_LOG=debug|info|warn|error` for the stderr log (default `warn`).
- The Code Studio bridge and image own where the server runs (`internal/server`, `deploy/docker/Dockerfile.code-studio`); the editor side owns the client (`ui/js/desktop/apps/code-studio/lsp*.js`).

## Local Contracts

- Advertised capabilities: `textDocumentSync` (open/close, full `change: 1`, `save` without text), `completionProvider` (trigger `.`), `hoverProvider`, `definitionProvider`, `referencesProvider`, `documentSymbolProvider`, `documentFormattingProvider` and `codeActionProvider` (quick fix). There is no signature help and no rename.
- Positions are LSP positions: zero-based lines and UTF-16 code units. Text lookups (`wordAt`, `lineColAt`) never read at or past the end of the text.
- Quick fixes travel in `diagnostic.data`; `textDocument/codeAction` uses that data and falls back to the snapshot entry with the same code and start position.
- Analysis is debounced by 150 ms. A request answers from the stored snapshot when it covers the document version, otherwise from an analysis on demand. `initialized` starts the first project analysis; after `shutdown` every request answers `InvalidRequest`.
- The project is the workspace root with the open documents as overlay. A focus file the project check does not cover is checked alone; the location-less project findings stay in the snapshot.
- `textDocument/formatting` returns one edit replacing the whole document, and none for a file with syntax errors, a QB file or an already formatted file.
- The log carries no document text, prompt or result.

## Work Guidance

- Keep the package free of new module dependencies and of CGO; the Code Studio image builds both commands with `CGO_ENABLED=0`.
- A new capability needs its type in `protocol.go`, its handler in `server.go` and a test in `server_test.go`.

## Verification

- `go vet ./internal/wasbas/lsp/ ./cmd/wasbas-lsp/` and `go test ./internal/wasbas/lsp/ ./internal/wasbas/reference/ -count=1`.
- The Code Studio side is covered by `go test ./internal/server -run 'CodeStudio|WasBas' -count=1`.

## Child DOX Index

No child guides.
