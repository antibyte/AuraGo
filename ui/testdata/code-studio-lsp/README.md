# Recorded answers of the language servers

One file per language that Code Studio has a language server for: what the real
servers of the Code Studio image answered on 2026-12-24 for a small file each,
with the capabilities and settings of `lsp-config.js`.

| File | Server |
| --- | --- |
| `go.json` | gopls v0.24.0 |
| `typescript.json` | typescript-language-server 6.1.0 with TypeScript 5.9.3 |
| `python.json` | Pyright 1.1.414 |
| `cpp.json` | clangd 14.0.6 |
| `wasbas.json` | wasbas-lsp 1.0.0 |

`path` and `text` are the file that was asked about, `capabilities` and
`hintMethod` what the server offers, `asked` what the server asked the editor,
and every other key the answer to the request of that name. `…Nowhere` are the
answers for a place without a symbol. An answer that is an error is kept as
`{ "error": { "code", "message" } }`.

The Node tests of `ui/js/desktop/apps/code-studio` read them through
`lsp-answers.fixture.cjs`, and `TestDesktopCodeStudioCodeIntelligenceBrowser`
gives them to the studio through a stand-in for the socket. They are recorded
and not written by hand because every server answers in its own way: record them
again when a server in the image is raised, and look at what changed.
