# Desktop Office

## Purpose

Workbook and document preservation, editing, and assist.

## Ownership

`internal/office` owns this domain. The contracts below also bind related server, UI, config, asset, and test work through the root routing table.

## Local Contracts

- All DOCX/XLSX ZIP readers share explicit budgets: 128 MiB decoded data, 4096 parts and 16 MiB per XML part. XLSX decoding, legacy rewrite checks and editor CSV export share sparse row/column/cell preflight, a 1,000,000 aggregate expanded-row-slot cap across populated sheets, and explicit Excelize unzip limits before `GetRows` allocation. Preserve existing package roundtrips and opaque parts. Verify workbook-limit tests and the Office suite.

### Desktop Workbook Contract
- Agent writes retain explicit JSON numbers as XLSX numbers, string identifiers as text and the full used range. Only typed cell or range edits can rewrite exactly representable numeric cells, after comparing the original bytes. Keep legacy replacement and unsupported-feature guards. Verify `TestWorkbookToolNumbersAndUsedRange` and `TestExecuteOfficeWorkbookKeepsNumericCellsAndStringCodes`.
- Short numeric reports use a bounded default column width and fit-to-page setting (up to 40 rows and 160 estimated characters across). Keep custom geometry protected and larger sheets paginated. Verify `TestWorkbookNumericReportPrintWidth`.
- Tabellen uses exactly Univer OSS 1.7.0, Chart.js 4.6.4 and Excelize
  2.11.1. Dependency bounds are documented in
  `documentation/dependencies.md`.
  Vendor assets/fonts stay local and permissive; never add Pro components.
- `/api/desktop/office/workbook?representation=editor-v2` exposes typed native
  snapshots. PATCH requires ETag or create-only preconditions, applies the
  editor's structural journal atomically to the original package, and retains
  opaque parts. Preserve images, macros (never execute them), chart XML and
  unsupported extensions; reject edits that cannot retain their references.
- Legacy Office/agent writes cannot silently flatten complex XLSX. Same-format
  exports pass through complete packages; explicit simplified copies are separate.
- Apply the XLSX preservation check to ZIP packages without a file extension.
  Extensionless plain-text writes retain their existing behavior. Verify
  `TestLegacyWorkbookRewriteChecksExtensionlessFiles`.
- Legacy writes reject `.xltx`/`.xltm` templates, including uppercase extensions,
  before rebuilding or replacing their bytes. Reading and separate simplified
  CSV exports remain available. Verify `TestLegacyWorkbookRewriteRejectsTemplates`.
- Workbook assist is tool-free, uses only bounded explicit selection/context,
  and returns revision-bound proposals. The client applies only after approval.
- Both Office apps share revision-aware serial saves, asynchronous close guards
  and explicit IndexedDB recovery. Conflict copies carry original source bytes.
- Editor-v2 images embed PNG/JPEG bytes and use 96-DPI pixel dimensions and
  cell anchors. Managed images share native undo with charts/print settings.
  Omitted `images` preserves the current image set; explicit `[]` removes only
  managed pictures. Foreign/unsupported pictures and drawing extensions remain
  opaque and guard unsafe structural edits. Cap image inputs at 10 MiB/32 MP,
  the displayed image set at 256 objects/16 MiB, and insertion dimensions at 4096.

### Desktop Office Document Contract
- Agent HTML to DOCX creation supports simple tables with captions and visible HTTP(S) source links without user info. Keep native table and link preservation checks on subsequent legacy edits. Verify `TestDOCXIncludesHTMLTablesAndSources`.
- `office_document.write` accepts a document object or its single JSON encoding. DOCX `read` retains table boundaries and safe external hyperlink relationships in `document.html`. Keep plain text available and reject lossy legacy overwrites. Verify `TestOfficeDocumentAcceptsSingleEncodedObject` and `TestDOCXReadOnlySafeHyperlinks`.
- Autor uses the exact Apache-2.0 DOCX core 2.46.0, local fonts/WASM, and an MIT
  review extension; no paid Pro dependency. The UI remains Vanilla JavaScript.
- `/api/desktop/office/document?representation=docx` reads complete DOCX bytes;
  writes require `If-Match` or `If-None-Match: *` and use the desktop's atomic
  conditional-write path. Keep the legacy JSON API compatible.
- Legacy Office/agent writes must reject a DOCX they cannot preserve. Explicit
  simpler-format copies are allowed; DOCX-to-DOCX exports pass through full bytes.
- `/api/desktop/office/assist` is bounded, revision-bound and tool-free, without
  general chat history or file access. Applying a suggestion is a client decision.
- Desktop windows may install an asynchronous `beforeClose` guard. Await it before
  animation/disposal; refusal or errors leave the window open.
- `InsertDOCXImage` supports the `end` anchor only and adds an inline embedded
  PNG/JPEG before final section properties without rewriting other package parts.
  `InsertWorkbookImage` uses an existing sheet name and cell anchor. Both helpers
  accept/return complete bytes, use 96-DPI pixel dimensions, and leave revision
  checks, atomic conditional publication and file-change events to their adapters.

## Verification

- Run `go test ./internal/office` and the named cross-component checks in the contracts above when those paths change.

## Child DOX Index

None.
