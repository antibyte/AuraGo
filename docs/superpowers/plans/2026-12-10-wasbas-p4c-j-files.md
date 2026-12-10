# WasBas P4c — Part J: QB text files and storage

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** This part adds the following:
- the program store of P4b-29: `{"version":1,"data":{…},"files":{…}}`. It has one quota of 1 048 576 UTF-16 units and one file name rule, and both are identical in Go and JS;
- the 13 host rows `wb_io.*` (indexes 80–92) in the Go machine (`host/files.go`) and in the JS runtime (`storage.js`), with every error number of P4b-30;
- the QB file statements: `OPEN … FOR INPUT|OUTPUT|APPEND AS [#]n`, `CLOSE`, `KILL`, `PRINT #` (also with `USING`), `WRITE #`, `INPUT #` and `LINE INPUT #`;
- the QB-only builtins `EOF`, `LOF` and `FREEFILE`, and the both-dialect API `SaveData`, `LoadData` and `DeleteData`;
- WB4102 for the unsupported file forms;
- 12 conformance programs.

**Architecture:**
- **One store, two mirrors.** Each host keeps the store in memory and serves every read synchronously, so no import suspends. The Go `Machine` (L0–L2 oracle) uses `host/files.go`; the runner and Node use `storage.js`. Both use the same name rule, quota formula, unit counts, scanning rules, error numbers and check order. `TestMachineStorage` and the JS check "wb_io keeps the store" run the same script.
- **Names are map keys, never paths.** A QB file is an entry of `files`. Nothing in this part touches a file system, the network or browser storage. Only Part K's save handler writes, and it writes the whole store as one JSON document to one fixed path.
- **Commit on close.** OUTPUT and APPEND text belongs to the open slot until `CLOSE`, the end of the run or a stop. Only then does it become the file's content. Snapshots hold committed state only.
- **Errors at the statement.** Every row that can fail is a Stmt row. It raises at its statement id, or is taken by `ON ERROR`/`Try` like `LoadImage` (`stmtValue` in Go, `stmtGuard` in JS).
- **Host-side scanning.** `INPUT #` item scanning (quotes, commas, numeric fields) lives in the host (`read_item`), as P4b-30 decided.

**Tech Stack:** Go 1.27.4 standard library only (module `aurago`; `errors`, `unicode/utf8`, `strconv`, `strings`). The runtime is classic browser scripts. Node ≥ 22 runs the harness. Git Bash.

**Files:**

Created:
- `internal/wasbas/host/storage.go`, `storage_test.go` (J0): `Store`, `StoreFileName`, the store constants, `Units` and `Check` (used by K1)
- `internal/wasbas/host/files.go`, `files_test.go` (J1): the store and open-file table of a `Machine`, and the 13 `wb_io` operations
- `internal/wasbas/interp/storage.go` (J1): `ioCall`, the `wb_io` dispatch
- `ui/js/wasbas/runtime/storage.js` (J1): module `wb_io` and `host.storage`
- J2, planned (the Task J2 block is authoritative):
  - `parser/qb_files.go`, `sema/qb_files.go`, `lower/qb_files.go`, `builtins/storage.go`;
  - `testdata/parse/qb_files.bas` and `.ast`, `testdata/sema/qb_files.bas`;
  - `testdata/conformance/qb_file_*.bas` and `.out` (10 programs), `io_save_*.bas` and `.out` (2 programs).

Modified:
- J1:
  - `host/registry.go`, `host/machine.go`, `host/host_test.go`, `host/js_sync_test.go`;
  - `interp/media.go`;
  - `codegen/debugmap.go`;
  - `scripts/wasbas/node-host.mjs`, `scripts/wasbas/test-runtime-unit.mjs`;
  - `internal/server/wasbas_runner.go`, `wasbas_runner_test.go`.
- J2, planned:
  - `ast/qb.go` (OpenStmt, CloseStmt, KillStmt);
  - `parser/qb_stmt.go` (`fileStmt`, F.4), `qbwords/qbwords.go`;
  - `builtins/qb.go`, `builtins/builtins_test.go`;
  - `sema/coverage_test.go` (the pending set goes, CR-F1);
  - the lowering statement hooks;
  - `ui/wasbas-manual/` (`--html-only` outputs).

---

## Contract for later parts

### J.1 Order and anchors

**Batches:**
- **J0** runs in batch 8 as the first task of the batch, before F0, F1 and K1. It only creates two files in `internal/wasbas/host`, and K1 uses its API.
- **J1** runs in batch 9, after F1. J1 and F2 share no file: F2 edits `interp/hostcall.go`, which J1 leaves alone.
- **J2** runs in batch 10, after F2.

**Anchors J1 leaves for later parts:**
- `host/registry.go`: the `delete_data` row line, and the const block that ends with `IdxIoDeleteData`. `TestRegistryTable` pins 93.
- `host/js_sync_test.go`: `jsImportFiles` ends with `	{"wb_io", "storage.js"},`.
- `node-host.mjs`:
  - `RUNTIME_FILES` is `['core.js', 'console.js', 'gfx2d.js', 'input.js', 'audio.js', 'qb-screen.js', 'storage.js']`;
  - in `finish()`, `    out.store = host.storage ? host.storage.snapshot() : null;` is the last line before `    return out;`.
- **The runner page** loads `storage.js` right after `qb-screen.js`:
  - anchor in `wasbas_runner.go`: `` `<script src="` + o + `/js/wasbas/runtime/storage.js"></script>` + ``;
  - frozen test: `storage.js"></script><script src="ORIGIN/js/wasbas/runtime/screen-view.js"></script>`.

**J2 in shared files** follows F's anchor rule (F.1).
- It changes only its own lines and never an F anchor:
  - the `OPEN`/`#`/names lines in `qbwords.go`;
  - its own `Statements()` line after the `// P4c F2` line;
  - its builtins between `point,` and `erl,`;
  - the `p4bOrder` line;
  - `fileStmt` in `qb_stmt.go`.
- H1 (batch 11) therefore applies cleanly after J2.

### J.2 Store, names and quota (Go, J0, `internal/wasbas/host/storage.go`)

```go
const (
	StoreVersion  = 1       // the "version" of the JSON form
	StoreMaxUnits = 1 << 20 // quota: UTF-16 units over every data key and value, file name and content
	StoreKeyMax   = 64      // longest data key and file name, in UTF-16 units
	StoreFiles    = 255     // QB file numbers are 1..StoreFiles
)

// Store is a program's store; JSON {"version":1,"data":{…},"files":{…}} carries it with the version beside it.
type Store struct {
	Data  map[string]string `json:"data"`
	Files map[string]string `json:"files"`
}

func StoreFileName(name []uint16) (string, bool) // stored form of a QB file name, or "", false (error 64)
func (s *Store) Units() int                      // Σ units(key)+units(value) over Data, plus Σ units(name)+units(content) over Files
func (s *Store) Check() error                    // nil iff every data key is valid UTF-8 with 1..64 units, every file
                                                 // name equals its StoreFileName form, and Units() <= StoreMaxUnits
```

**The name rule** (P4b-30), as code in `StoreFileName` and in JS `fileName`:
1. Drop leading and trailing U+0020 only.
2. The rest has 1..64 units.
3. The first unit is not `.`.
4. Every unit is one of `A–Z a–z 0–9 _ - .`.
5. `A–Z` become `a–z`.

So `" Notes.TXT "` becomes `notes.txt`. `.x`, `..`, `a:b`, `dir/x`, a tab and `ü` are rejected.

**Data keys** are any text of 1..64 units (else error 5). They are case-sensitive and never normalized.

**Units** count UTF-16 code units: a JS `string.length`. In Go, a rune from U+10000 counts 2 and every other rune (or invalid byte) counts 1, which equals `len(UTF16(s))`.

**`Check` errors** are fixed texts that never quote a key or a name.

### J.3 The Machine store (Go, J1, `internal/wasbas/host/files.go`)

```go
// MachineOptions gains:
	Store *Store // the store at the start; nil = empty. The Machine copies it and never writes it.

const (
	FileInput  = 1
	FileOutput = 2
	FileAppend = 3
)
func (m *Machine) FileOpen(name []uint16, mode, num int32) int32         // wb_io.open
func (m *Machine) FileClose(num int32)                                   // wb_io.close; 0 = all
func (m *Machine) FileWrite(num int32, text []uint16) int32              // wb_io.write
func (m *Machine) FileZone(num int32) int32                              // wb_io.zone
func (m *Machine) FileReadLine(num int32) ([]uint16, int32)              // wb_io.read_line
func (m *Machine) FileReadItem(num int32, numeric bool) ([]uint16, int32) // wb_io.read_item
func (m *Machine) FileEOF(num int32) (int32, int32)                      // wb_io.eof: -1/0
func (m *Machine) FileLOF(num int32) (int32, int32)                      // wb_io.lof
func (m *Machine) FreeFile() (int32, int32)                              // wb_io.freefile
func (m *Machine) FileKill(name []uint16) int32                          // wb_io.kill
func (m *Machine) SaveData(key, value []uint16) int32                    // wb_io.save_data
func (m *Machine) LoadData(key []uint16) []uint16                        // wb_io.load_data ("" when missing)
func (m *Machine) DeleteData(key []uint16) int32                         // wb_io.delete_data
func (m *Machine) StoreUsed() int                                        // stored + pending (the quota measure)
func (m *Machine) StoreOut() *Store                                      // committed state as UTF-8; call FileClose(0) first
```

- **Return values.** Every int32 error result is 0 or the error number. Returned slices are copies.
- **`interp.Run`** leaves `MachineOptions.Store` nil (P4b-29: headless Go runs, agent runs and conformance use an empty store). Nothing in P4c fills it from Go.
- **Conformance.** Every conformance run (Go and Node) starts with an empty store, so a program that reads a file writes it first. There is no store sidecar.

### J.4 Registry rows 80–92 (J1)

| Idx | Row | JS sig | Params → Results | Stmt |
|---|---|---|---|---|
| 80 | `wb_io.open` | `siit` | name, mode, num, stmt | yes |
| 81 | `wb_io.close` | `i` | num (0 = all) | no |
| 82 | `wb_io.write` | `ist` | num, text, stmt | yes |
| 83 | `wb_io.zone` | `it` | num, stmt | yes |
| 84 | `wb_io.read_line` | `it` | num, stmt → VStr | yes |
| 85 | `wb_io.read_item` | `iit` | num, numeric (0/1), stmt → VStr | yes |
| 86 | `wb_io.eof` | `it` | num, stmt → VI32 (-1/0) | yes |
| 87 | `wb_io.lof` | `it` | num, stmt → VI32 | yes |
| 88 | `wb_io.freefile` | `t` | stmt → VI32 | yes |
| 89 | `wb_io.kill` | `st` | name, stmt | yes |
| 90 | `wb_io.save_data` | `sst` | key, value, stmt | yes |
| 91 | `wb_io.load_data` | `s` | key → VStr | no |
| 92 | `wb_io.delete_data` | `st` | key, stmt | yes (CR-J2) |

- **Flags.** No row has Fetch, Suspends, ErrCode or NoReturn. String results use the `wb.inkey` pattern: JS returns `host.writeStr(text)`, and codegen reads scratch.
- **Index constants:** `IdxIoOpen = 80`, then `IdxIoClose`, `IdxIoWrite`, `IdxIoZone`, `IdxIoReadLine`, `IdxIoReadItem`, `IdxIoEOF`, `IdxIoLOF`, `IdxIoFreeFile`, `IdxIoKill`, `IdxIoSaveData`, `IdxIoLoadData`, up to `IdxIoDeleteData = 92`.
- **Dispatch.** `interp/media.go`'s range check also admits 80..92 and records each call in the command log. Go `md.Record` and JS `defineImport` both log `wb_io` calls (CR-J7). `ioCall` in `interp/storage.go` performs the call.

### J.5 Error numbers (checked in this order; nothing changes on an error)

| Row | Errors |
|---|---|
| open | 5 mode not 1..3 · 52 num outside 1..255 · 55 num in use · 64 bad name · INPUT: 55 a writer has the name open, 53 missing · OUTPUT/APPEND: 55 any slot has the name open, 61 quota |
| close | none: a number outside 1..255 or not open is ignored |
| write, zone | 52 outside 1..255 or not open · 54 an INPUT file · 61 quota |
| read_line, read_item | 52 · 54 not an INPUT file · 62 at the end |
| eof | 52 · 54 not an INPUT file |
| lof | 52 |
| freefile | 67 when 1..255 are all open |
| kill | 64 bad name · 55 open in any slot · 53 missing |
| save_data | 5 key not 1..64 units · 61 quota |
| delete_data | 5 key not 1..64 units (a missing key is no error) |
| load_data | none ("" when missing) |

The message texts already exist (D1): 52, 53, 54, 55, 61, 62, 64 and 67.

### J.6 The quota as code (P4b-29, CR-J4)

```
stored  = Σ data (|key| + |value|) + Σ files (|name| + |content|)          (committed)
base(w) = |name| + |files[name]| when the name existed at OPEN, else 0     (fixed while open)
pend(w) = max(0, |name| + |text(w)| − base(w))                             (per OUTPUT/APPEND slot)
used    = stored + Σ pend(w)
```

- **Growth.** An operation that grows `used` by delta > 0 raises 61 when `used + delta > 1 048 576`, and then changes nothing. Operations that do not grow `used` never raise 61. `CLOSE`, `KILL` and `DeleteData` never grow it.
- **Close.** CLOSE moves `pend` into `stored` (`stored += |name| + |text| − base`), so `used` never rises.
- **Load.** A loaded store is not checked against the quota; K1 never stores an over-quota one.

### J.7 Text rules (CR-J6)

- **`PRINT #`** writes LF line ends. A comma pads with `14 − col % 14` spaces, where col counts the units after the last LF of the slot's text.
- **`LINE INPUT #`** reads to the next LF, drops one CR right before it, and consumes the LF.
- **`INPUT #`** (one `read_item` per variable):
  1. Skip spaces, CRs and LFs. At the end, raise 62.
  2. A `"` starts a quoted item that runs to the next `"`, or to the end.
  3. Otherwise the item runs to a comma, CR or LF. With numeric = 1, a space also ends it. Trailing spaces are dropped.
  4. Then skip spaces and consume one comma, CR LF, CR or LF.

  There is no 255-character limit.
- **`LOF`** counts UTF-16 units, also for an open writer.

### J.8 JS runtime (`ui/js/wasbas/runtime/storage.js`, J1)

- **Install.** It registers `R.modules.storage` and creates `host.imports.wb_io`. It reads `options.store` once in `createHost`: `{version, data, files}`; anything else gives an empty store. Entries that break J.2 are dropped (CR-J9).
- **`host.storage`:**
  - `changes`: a getter that counts committed changes (a writer CLOSE, KILL, SaveData, and DeleteData of an existing key);
  - `units()`: `used`;
  - `snapshot()`: a fresh `{version: 1, data, files}` of the committed state;
  - `closeAll()`: CLOSE 0.
- **Exports:** `R.storeFileName(name)` (the J.2 rule, or null) and `R.STORE_MAX_UNITS`.
- Keys are kept in Maps, so `__proto__` is an ordinary key.

### J.9 Node host (`scripts/wasbas/node-host.mjs`, J1)

- `runModule(input, { store })` passes `store` to `createHost`.
- `finish()` calls `host.storage.closeAll()` after the QB flush, then sets `out.store = host.storage.snapshot()`.
- `test-wasbas.mjs` does not compare `store`.

### J.10 Runner and IDE (K2; G1 keeps it)

- **`wb:run` gains `store`:** the object the IDE got from `GET /api/wasbas/save`, or null. The runner passes it as `R.createHost({…, store: msg.store})`.
- **At yields** the runner posts `{type: 'wb:store', store: host.storage.snapshot()}` when both hold:
  - `host.storage.changes !== lastPostedChanges`;
  - at least 500 ms have passed since the last post.

  **The runner throttles**; `storage.js` has no timers.
- **At exit**, for every status (done, error, stopped, trap), the runner first calls `host.storage.closeAll()` (P4b-30 lifetime). It then posts once if `changes !== lastPostedChanges` (CR-J8).
- **The IDE** PUTs each `wb:store` to `/api/wasbas/save?root=…`, one request at a time, where the latest store wins. It keeps the latest copy for the next `wb:run`.
- **Size limit.** A store within the quota fits K1's 8 MiB body limit unless it holds very many tiny entries or mostly JSON-escaped characters. K2 reports a refused PUT.

### J.11 Save route (K1)

- **Decode** with `DisallowUnknownFields` into:

  ```go
  var body struct {
  	Version int `json:"version"`
  	host.Store
  }
  ```
- **Accept** only `body.Version == host.StoreVersion` and `body.Store.Check() == nil`.
- **Encoding.** Write nil maps as `{}`. GET of a missing file returns `{"version":1,"data":{},"files":{}}`.
- **No paths from content.** No code derives a path, URL or storage key from a store name or data key. The store file path is fixed (§8.6).

### J.12 Language surface (J2; planned, the Task J2 block is authoritative)

| QB form | Host calls |
|---|---|
| `OPEN f$ FOR INPUT\|OUTPUT\|APPEND AS [#]n` | `open(f$, 1\|2\|3, n)` |
| `CLOSE` / `CLOSE [#]a, [#]b` | `close(0)` / `close(a)`, `close(b)` |
| `PRINT #n, …` (also `USING`) | `write` per piece, `zone` per comma, `write(LF)` unless the list ends with `;` or `,` |
| `WRITE #n, a, b$` | one `write` with the WRITE text and LF |
| `INPUT #n, a, b$` | `read_item(n, 1\|0)` per variable; numeric targets convert like QB `INPUT` |
| `LINE INPUT #n, s$` | `read_line(n)` |
| `EOF(n)`, `LOF(n)`, `FREEFILE` | `eof`, `lof`, `freefile` (QB-only builtins) |
| `KILL f$` | `kill(f$)` |
| `SaveData k$, v$` / `LoadData(k$)` / `DeleteData k$` | `save_data` / `load_data` / `delete_data` (both dialects, Phase 4) |

- **AST.** New nodes `OpenStmt`, `CloseStmt` and `KillStmt`. The `#n` forms use the existing `File Expr` fields of Print, Input, LineInput and Write.
- **WB4102:**
  - `FOR RANDOM|BINARY`, `ACCESS`, `LOCK`, `LEN =` and the legacy `OPEN "O", #1, f$`;
  - `GET #`, `PUT #`, `FIELD`, `LSET`, `RSET`, `SEEK`, `LOC`, `LOCK`, `UNLOCK`, `MKx$` and `CVx` (qbwords);
  - a literal file name containing `:`.
- `qbwords.Statements()` gains `open`, `close` and `kill`.
- **Corpus:** 12 programs.
  - `qb_file_print_input`, `qb_file_append`, `qb_file_input_items`, `qb_file_write_quotes`, `qb_file_print_using`, `qb_file_lof_freefile`, `qb_file_kill`, `qb_file_errors`, `qb_file_close_all`, `qb_file_names`;
  - `io_save_data` and `io_save_errors` (modern).

  That makes 10 for `qb_` and 12 outside `qbc_`.
- **Goldens:** parse `qb_files.bas` and sema `qb_files.bas` (WB4102).

### J.13 Items for L3 and the security review

**L3:**
- **To document:** the builtins `eof`, `lof`, `freefile` (QB), `savedata`, `loaddata` and `deletedata`; the words `open`, `close` and `kill`; code WB4102; the topic `qb-files`; the `documentation/wasbas.md` storage section.
- **`scripts/wasbas-manual/shot.html`** loads `storage.js` (F.10).
- **Differences appendix:**
  - files live in the program store, not on disk;
  - the name rule;
  - LOF counts UTF-16 units;
  - PRINT # writes LF;
  - CLOSE of an unopened number is ignored;
  - EOF of an output file gives 54;
  - no RANDOM, BINARY or devices.

**Security review of J1 (§2 exit 6):**
- No `os`, `fs`, `fetch`, `localStorage` or `indexedDB` in `files.go`, `storage.go` or `storage.js`.
- Go and JS apply the name rule unit for unit.
- Units: Go counts slice lengths, JS `.length`.
- Every import validates before it mutates.
- `over` is the only quota gate, and it guards every growth: open writer, write, zone, save_data.
- Readers share committed content, which no writer or KILL can change while they are open (55).
- `snapshot()` returns fresh objects.
- Loading copies `options.store` and drops invalid entries.

## Part 0 change requests

- **CR-J1 (§14, §3 row J): task J0 in batch 8.**
  - *Change:* a new task J0 creates `internal/wasbas/host/storage.go` and `storage_test.go`, holding `Store`, `StoreFileName`, the constants, `Units` and `Check` (J.2). It runs first in batch 8.
  - *Evidence:* §14 puts K1 in batch 8 and J1 in batch 9. §8.6 needs the P4b-30 name rule and the quota in K1. §8.3 places `Store` in `host/storage.go`.
  - *Reason:* K1 must validate with the same code the hosts use.
- **CR-J2 (§8.2 row 92): `wb_io.delete_data` becomes a Stmt row** with JS sig `st` and Params `VStr, VI32`.
  - *Evidence:* §8.2 itself limits the delete_data key to 1–64 units (error 5). `ui/js/wasbas/runtime/core.js:318` wraps only sigs containing `t` in `stmtGuard`. `interp/media.go:175` `stmtValue` reads the statement id from the last argument.
  - *Reason:* without a statement id the error can be neither located nor caught.
- **CR-J3 (§8.3): no exported `Machine.Store` field.**
  - *Change:* the store lives in an unexported `store storeState` with UTF-16 keys and values (J.3). `StoreOut()` and `StoreUsed()` expose it. `MachineOptions.Store *Store` is as specified, and `interp.Run` leaves it nil (P4b-29). J1 does not edit `interp/hostcall.go`, which F2 edits in batch 9 (`hostcall.go:30` builds the options).
  - *Reason:* BASIC strings are UTF-16 with possible lone surrogates. A `map[string]string` in UTF-8 would merge distinct keys and miscount units, so Go and JS would differ.
- **CR-J4 (P4b-29): the quota formula of J.6.**
  - *Change:* open writers count with `pend` over their base. Only growth can raise 61. CLOSE never fails.
  - *Reason:* P4b-29 says only "a write that would pass the quota". The formula makes the edge exact and the same in both hosts, and keeps every snapshot (committed, or final after CLOSE 0) within the quota.
- **CR-J5 (P4b-30): the error table and check order of J.5.**
  - *Change.* It adds:
    - 5 for an open mode outside 1..3;
    - 52 for a number that is not open (QB "Bad file name or number");
    - 54 for EOF of an output file;
    - CLOSE ignoring bad numbers (row 81 has no Stmt in §8.2).
  - *Reason:* P4b-30 lists the numbers but not every case or the order.
- **CR-J6 (P4b-30): the text rules of J.7.** These are PRINT # zones, LF line ends, LINE INPUT # dropping a CR, the INPUT # scanner and LOF in units. File names trim U+0020 only.
- **CR-J7 (§8.2 "Updates", P3 §7.8): `wb_io` calls are recorded in the command log** in Go (`md.Record` in `mediaCall`), because JS `defineImport` already records every import. The dispatch lives in a new file, `interp/storage.go`.
- **CR-J8 (§8.5): exit post and the `host.storage` API.**
  - *Change:* at exit the runner calls `closeAll()` and posts `wb:store` only when `changes` moved since the last post. It does not post unconditionally ("once at exit"). The `host.storage` API is defined in J.8.
  - *Reason:* a run that never changed the store sends no PUT.
- **CR-J9 (P4b-29): loading drops invalid entries without an error, and does not check the quota.** Go also drops data keys that are not valid UTF-8 (they cannot come from JSON, and they could collide in UTF-16).
- **CR-J10 (§20.2 anchor rule).** J1 edits two comment lines that F1 wrote but F's contract does not name as anchors:
  - the `modules()` doc comment in `codegen/debugmap.go` (it now names "storage");
  - "its nine assets" → "its ten assets" in `internal/server/wasbas_runner.go`.

  F1 runs a batch earlier and no other part edits these lines.

### Task J0: Store type, file name rule and quota check (batch 8, first)

**Files:**
- Create: `internal/wasbas/host/storage.go`, `internal/wasbas/host/storage_test.go`
- Test: `go test ./internal/wasbas/host/ -run '(?i)(TestStoreRules)' -count=1`, then the whole host package

Minimal tests (P4b-1, CR-J1): one table test of the name rule, the unit count (a rune above U+FFFF counts two) and `Check`, including the exact quota edge.

This task edits no existing symbol, so it needs no impact check and breaks no existing test.

- [ ] **Step 1: Write the failing test**

File: `internal/wasbas/host/storage_test.go`
```go
package host

import (
	"strings"
	"testing"
)

// TestStoreRules checks the stored form of QB file names (P4b-30), the unit
// count and Check (P4b-29) that the save route uses (Part K). storage.js
// mirrors the rules; TestMachineStorage and the JS unit check drive both.
func TestStoreRules(t *testing.T) {
	for _, c := range []struct {
		in, want string
		ok       bool
	}{
		{"  Notes.TXT ", "notes.txt", true},
		{"a_b-1.dat", "a_b-1.dat", true},
		{strings.Repeat("A", 64), strings.Repeat("a", 64), true},
		{strings.Repeat("a", 65), "", false},
		{".hidden", "", false},
		{"..", "", false},
		{"a:b", "", false},
		{"dir/x", "", false},
		{"   ", "", false},
		{"\ta", "", false},
		{string(rune(0xFC)) + "ber", "", false},
	} {
		got, ok := StoreFileName(UTF16(c.in))
		if got != c.want || ok != c.ok {
			t.Errorf("StoreFileName(%q) = %q, %v; want %q, %v", c.in, got, ok, c.want, c.ok)
		}
	}
	clef := string(rune(0x1D11E))
	s := &Store{Data: map[string]string{"k": "v" + clef}, Files: map[string]string{"a.txt": "xy"}}
	if s.Units() != 11 || s.Check() != nil {
		t.Errorf("Units %d, Check %v; want 11 and nil (a rune above U+FFFF counts two units)", s.Units(), s.Check())
	}
	full := &Store{Data: map[string]string{"k": strings.Repeat("v", StoreMaxUnits-1)}}
	if err := full.Check(); err != nil {
		t.Errorf("a store of exactly StoreMaxUnits units: %v", err)
	}
	for i, bad := range []*Store{
		{Data: map[string]string{"": "v"}},
		{Data: map[string]string{strings.Repeat("k", 65): "v"}},
		{Data: map[string]string{"\xff": "v"}},
		{Files: map[string]string{"A.txt": ""}},
		{Files: map[string]string{"../x": ""}},
		{Data: map[string]string{"k": strings.Repeat("v", StoreMaxUnits)}},
	} {
		if bad.Check() == nil {
			t.Errorf("bad store %d passes Check", i)
		}
	}
}
```

- [ ] **Step 2: Run the test and see it fail**

```bash
go test ./internal/wasbas/host/ -run '(?i)(TestStoreRules)' -count=1
```
Expected: FAIL, build failed with `undefined: StoreFileName`, `undefined: Store` and `undefined: StoreMaxUnits`.

- [ ] **Step 3: Write the store type and its rules**

File: `internal/wasbas/host/storage.go`
```go
package host

import (
	"errors"
	"unicode/utf8"
)

// The store of a program (P4b-29, P4c Part 0 section 8.3): SaveData values by
// key and QB text files by name. Its JSON form {"version":1,"data":{...},
// "files":{...}} is what the save route keeps in
// <project>/.wasbas/save/store.json (Part K) and what the runner receives in
// wb:run and posts in wb:store. A name never reaches a file system: a file is
// an entry of Files, and only the save route writes the whole store, to one
// fixed path. ui/js/wasbas/runtime/storage.js mirrors every rule here.
const (
	StoreVersion  = 1       // the "version" of the JSON form
	StoreMaxUnits = 1 << 20 // quota: UTF-16 units over every data key and value, file name and content
	StoreKeyMax   = 64      // longest data key and file name, in UTF-16 units
	StoreFiles    = 255     // QB file numbers are 1..StoreFiles
)

// Store is a program's store. Data keys are any text of 1..StoreKeyMax units;
// Files keys are names in the stored form of StoreFileName.
type Store struct {
	Data  map[string]string `json:"data"`
	Files map[string]string `json:"files"`
}

var (
	errStoreKey   = errors.New("a data key must be text of 1 to 64 UTF-16 units")
	errStoreName  = errors.New("a file name must have 1 to 64 of a-z 0-9 _ - . and must not start with a dot")
	errStoreQuota = errors.New("the store is larger than 1048576 UTF-16 units")
)

// StoreFileName returns the stored form of a QB file name (P4b-30) and true,
// or "" and false for a bad name (error 64). The stored form drops leading and
// trailing spaces (U+0020 only); it has 1..StoreKeyMax units, each one of
// A-Z a-z 0-9 _ - ., does not start with "." and is in lower case. JS:
// fileName in storage.js.
func StoreFileName(name []uint16) (string, bool) {
	i, j := 0, len(name)
	for i < j && name[i] == ' ' {
		i++
	}
	for j > i && name[j-1] == ' ' {
		j--
	}
	if j-i < 1 || j-i > StoreKeyMax || name[i] == '.' {
		return "", false
	}
	b := make([]byte, 0, j-i)
	for _, c := range name[i:j] {
		switch {
		case c >= 'A' && c <= 'Z':
			c += 'a' - 'A'
		case c >= 'a' && c <= 'z', c >= '0' && c <= '9', c == '_', c == '-', c == '.':
		default:
			return "", false
		}
		b = append(b, byte(c))
	}
	return string(b), true
}

// validDataKey reports whether k is a data key of 1..StoreKeyMax units (else
// error 5). Invalid UTF-8 is refused too: it cannot come from JSON, and two
// such keys could turn into the same UTF-16 key.
func validDataKey(k string) bool {
	n := strUnits(k)
	return utf8.ValidString(k) && n >= 1 && n <= StoreKeyMax
}

// strUnits is the UTF-16 length of s, len(UTF16(s)): a rune from U+10000
// counts two units, every other rune (and each invalid byte) one.
func strUnits(s string) int {
	n := 0
	for _, r := range s {
		if r >= 0x10000 {
			n += 2
		} else {
			n++
		}
	}
	return n
}

// Units is the store's size in UTF-16 units: every data key and value plus
// every file name and content (P4b-29).
func (s *Store) Units() int {
	n := 0
	for k, v := range s.Data {
		n += strUnits(k) + strUnits(v)
	}
	for k, v := range s.Files {
		n += strUnits(k) + strUnits(v)
	}
	return n
}

// Check reports whether s is a valid store: every data key passes
// validDataKey, every file name is in stored form and Units() is at most
// StoreMaxUnits. The errors never quote a key, a name or a value.
func (s *Store) Check() error {
	for k := range s.Data {
		if !validDataKey(k) {
			return errStoreKey
		}
	}
	for name := range s.Files {
		if n, ok := StoreFileName(UTF16(name)); !ok || n != name {
			return errStoreName
		}
	}
	if s.Units() > StoreMaxUnits {
		return errStoreQuota
	}
	return nil
}
```

- [ ] **Step 4: Run the tests and see them pass**

```bash
go test ./internal/wasbas/host/ -count=1
```
Expected: `ok  aurago/internal/wasbas/host`.

```bash
gofmt -l internal/wasbas/host/storage.go internal/wasbas/host/storage_test.go
```
Expected: no output.

- [ ] **Step 5: Check the graph changes and commit**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .
```
Expected: the new symbols `Store`, `StoreFileName`, `Units`, `Check`, `validDataKey`, `strUnits` and `TestStoreRules`, and no changed existing symbol. A partial or UNKNOWN result is expected for WasBas; note it in the report. If the result is `truncated`, re-run it.

```bash
bash C:/disposable/wasbas/commit-paths.sh -m "feat(wasbas): program store type with the QB file name rule, unit count and quota check" -- internal/wasbas/host/storage.go internal/wasbas/host/storage_test.go
```

### Task J1: The `wb_io` rows in Go and JS, the Node store option and the runner page (batch 9)

**Files:**
- Create: `internal/wasbas/host/files.go`, `internal/wasbas/host/files_test.go`, `internal/wasbas/interp/storage.go`, `ui/js/wasbas/runtime/storage.js`
- Modify: `internal/wasbas/host/registry.go`, `internal/wasbas/host/machine.go`, `internal/wasbas/host/host_test.go`, `internal/wasbas/host/js_sync_test.go`
- Modify: `internal/wasbas/interp/media.go`, `internal/wasbas/codegen/debugmap.go`
- Modify: `scripts/wasbas/node-host.mjs`, `scripts/wasbas/test-runtime-unit.mjs`
- Modify: `internal/server/wasbas_runner.go`, `internal/server/wasbas_runner_test.go`
- Test:
  - `go test ./internal/wasbas/host/`, `./internal/wasbas/interp/`, `./internal/wasbas/codegen/`;
  - the server runner tests;
  - `node scripts/wasbas/test-runtime-unit.mjs`, `npm run test:wasbas`;
  - the ui guards.

Minimal tests (P4b-1, §12 J1):
- one Go host test, `TestMachineStorage`, covering open, write, zone, close, read, eof, lof, freefile, kill, the data rows, every error number including 61 at the exact edge, and the commit;
- the same script in `test-runtime-unit.mjs`;
- `TestIoRows` and the row count 93;
- `js_sync_test`.

Interp gets no unit test here; J2's conformance programs run `wb_io` at L0, L1, L2 and in Node.

Tests this task breaks, and how it fixes them:
- **`TestRegistryTable`:** the count goes from 80 to 93.
- **`TestJSSyncImports`:** rows outside module `wb` must belong to a listed pair, so `jsImportFiles` gains `{"wb_io", "storage.js"}`.
- **`test-runtime-unit.mjs`:** the `RUNTIME_FILES` pin gains `storage.js`.
- **The server runner page test:** the frozen markup gains the `storage.js` script.
- **`test-runner-unit.mjs`:** it compares `Object.keys(R.modules)` with `RUNTIME_FILES`. Both gain `storage`, so it passes unchanged.

Review (§13): reader-agent and security-agent review this task with the checklist in J.13.

- [ ] **Step 1: Impact checks for every function this task edits**

```bash
for s in TestRegistryTable NewMachine mediaCall modules WasBasRunnerPage runModule; do node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "$s" --direction upstream --repo .; done
```
Expected: one report per symbol.
- **`TestRegistryTable`** has no callers.
- **`NewMachine`** is called by `Run` in `internal/wasbas/interp/hostcall.go` and by host tests.
- **`mediaCall`** is called by `hostCall`.
- **`modules`** (codegen) is called by `EmitContext` and `TestModulesFollowJSFiles`.
- **`WasBasRunnerPage`** is called by `handleWasBasRunner`.
- **`runModule`** is called by `scripts/test-wasbas.mjs` and the unit tests.
- **Risk.** LOW, MEDIUM or UNKNOWN is fine.
- **Ambiguous names.** `modules` is a common name. If GitNexus resolves to another symbol, or reports UNKNOWN, confirm the WasBas callers with `git grep -n "NewMachine(\|mediaCall(\|g\.modules()\|WasBasRunnerPage(\|runModule(" -- internal/wasbas internal/server scripts/wasbas scripts/test-wasbas.mjs` and go on.
- On HIGH or CRITICAL for the WasBas symbol itself, stop and report.

Adding the struct fields `MachineOptions.Store` and `Machine.store` is additive.

- [ ] **Step 2: Write the failing Go host tests**

Edit: `internal/wasbas/host/host_test.go`
Old:
```go
	if len(Registry) != 80 {
		t.Fatalf("Registry has %d rows, want 80", len(Registry))
	}
```
New:
```go
	if len(Registry) != 93 {
		t.Fatalf("Registry has %d rows, want 93", len(Registry))
	}
```

Edit: `internal/wasbas/host/host_test.go`
Old:
```go
// nameSet turns a space-separated list into a set.
```
New:
```go
// TestIoRows checks the storage rows of P4c Part 0 section 8.2 (indexes
// 80..92, CR-J2): module wb_io in storage.js with the JS signatures and
// results below (i = VI32, s = VStr), Phase 4, and no Fetch, Suspends,
// ErrCode or NoReturn.
func TestIoRows(t *testing.T) {
	want := strings.Fields("open:siit close:i write:ist zone:it read_line:it:s read_item:iit:s eof:it:i lof:it:i " +
		"freefile:t:i kill:st save_data:sst load_data:s:s delete_data:st")
	if IdxIoOpen != 80 || IdxIoDeleteData != 92 || len(Registry) != 93 || len(want) != 13 {
		t.Fatalf("IdxIoOpen %d, IdxIoDeleteData %d, %d rows; want 80, 92 and 93", IdxIoOpen, IdxIoDeleteData, len(Registry))
	}
	letter := map[ValType]string{VI32: "i", VStr: "s"}
	for i, w := range want {
		imp := Registry[IdxIoOpen+i]
		got := imp.Name + ":" + jsSig(imp)
		if len(imp.Results) == 1 {
			got += ":" + letter[imp.Results[0]]
		}
		if got != w || len(imp.Results) > 1 || imp.Module != "wb_io" || imp.JSFile != "storage.js" || imp.Phase != 4 || imp.Doc == "" ||
			imp.Fetch != "" || imp.Suspends || imp.ErrCode || imp.NoReturn {
			t.Errorf("row %d = %+v, want %s", IdxIoOpen+i+1, imp, w)
		}
	}
}

// nameSet turns a space-separated list into a set.
```

Edit: `internal/wasbas/host/js_sync_test.go`
Old:
```go
	{"wb_gfx", "qb-screen.js"},
```
New:
```go
	{"wb_gfx", "qb-screen.js"},
	{"wb_io", "storage.js"},
```

File: `internal/wasbas/host/files_test.go`
```go
package host

import (
	"strconv"
	"strings"
	"testing"
)

// TestMachineStorage drives every wb_io operation of P4c Part 0 section 8.2
// on one store (P4b-29, P4b-30, CR-J4..CR-J6): open, write, zone, close, read,
// eof, lof, freefile, kill and the data rows, every error number, the quota
// edge, the commit on close and a dropped invalid entry. The check "wb_io
// keeps the store" in scripts/wasbas/test-runtime-unit.mjs runs the same steps
// on storage.js.
func TestMachineStorage(t *testing.T) {
	pad := strings.Repeat("x", StoreMaxUnits-100)
	old := " 12 , \"a, b\"  ,  c d  \r\n-3\n"
	line := "Hi" + strings.Repeat(" ", 12) + "x"
	src := &Store{Data: map[string]string{"pad": pad}, Files: map[string]string{"old.txt": old, "Bad.txt": "dropped"}}
	m := NewMachine(MachineOptions{Store: src})
	u := UTF16
	code := func(step string, got, want int32) {
		t.Helper()
		if got != want {
			t.Errorf("%s: %d, want %d", step, got, want)
		}
	}
	same := func(step, got, want string) {
		t.Helper()
		if got != want {
			t.Errorf("%s = %s, want %s", step, got, want)
		}
	}
	pair := func(v, rc int32) string { return strconv.Itoa(int(v)) + "/" + strconv.Itoa(int(rc)) }
	text := func(s []uint16, rc int32) string { return strconv.Quote(UTF8(s)) + "/" + strconv.Itoa(int(rc)) }
	if got := m.StoreUsed(); got != StoreMaxUnits-63 {
		t.Fatalf("StoreUsed at the start = %d, want %d (Bad.txt dropped)", got, StoreMaxUnits-63)
	}

	same("freefile", pair(m.FreeFile()), "1/0")
	code("open notes for output", m.FileOpen(u(" Notes.TXT "), FileOutput, 1), 0)
	code("write Hi", m.FileWrite(1, u("Hi")), 0)
	code("zone", m.FileZone(1), 0)
	code("write x", m.FileWrite(1, u("x\n")), 0)
	code("input while a writer has it", m.FileOpen(u("notes.txt"), FileInput, 2), 55)
	code("kill while open", m.FileKill(u("NOTES.txt")), 55)
	same("eof of a writer", pair(m.FileEOF(1)), "0/54")
	code("write to a number not open", m.FileWrite(3, u("a")), 52)
	code("write to number 256", m.FileWrite(256, u("a")), 52)
	code("number in use", m.FileOpen(u("a.txt"), FileOutput, 1), 55)
	code("bad name", m.FileOpen(u("a:b"), FileOutput, 2), 64)
	code("missing file", m.FileOpen(u("missing"), FileInput, 2), 53)
	code("bad mode", m.FileOpen(u("a.txt"), 4, 2), 5)
	m.FileClose(1)

	code("open notes for input", m.FileOpen(u("notes.txt"), FileInput, 2), 0)
	same("lof", pair(m.FileLOF(2)), "16/0")
	same("line input", text(m.FileReadLine(2)), strconv.Quote(line)+"/0")
	same("eof at the end", pair(m.FileEOF(2)), "-1/0")
	same("line input past the end", text(m.FileReadLine(2)), `""/62`)
	code("write to a reader", m.FileWrite(2, u("z")), 54)
	code("open old.txt", m.FileOpen(u("OLD.TXT"), FileInput, 1), 0)
	same("numeric item", text(m.FileReadItem(1, true)), `"12"/0`)
	same("quoted item", text(m.FileReadItem(1, false)), `"a, b"/0`)
	same("plain item", text(m.FileReadItem(1, false)), `"c d"/0`)
	same("eof inside", pair(m.FileEOF(1)), "0/0")
	same("line after the items", text(m.FileReadLine(1)), `"-3"/0`)
	same("eof after", pair(m.FileEOF(1)), "-1/0")
	same("item past the end", text(m.FileReadItem(1, false)), `""/62`)
	for n := int32(3); n <= StoreFiles; n++ {
		code("fill", m.FileOpen(u("old.txt"), FileInput, n), 0)
	}
	same("freefile when all are open", pair(m.FreeFile()), "0/67")
	m.FileClose(0)

	code("save with an empty key", m.SaveData(u(""), u("v")), 5)
	code("save k", m.SaveData(u("k"), u("v")), 0)
	same("load k", text(m.LoadData(u("k")), 0), `"v"/0`)
	same("load a missing key", text(m.LoadData(u("nope")), 0), `""/0`)
	code("save past the quota", m.SaveData(u("big"), u(strings.Repeat("y", 34))), 61)
	code("save up to the quota", m.SaveData(u("big"), u(strings.Repeat("y", 33))), 0)
	code("new file past the quota", m.FileOpen(u("z"), FileOutput, 1), 61)
	code("append without growth", m.FileOpen(u("notes.txt"), FileAppend, 1), 0)
	code("append past the quota", m.FileWrite(1, u("!")), 61)
	same("lof of the writer", pair(m.FileLOF(1)), "16/0")
	m.FileClose(1)
	code("delete big", m.DeleteData(u("big")), 0)
	code("delete with an empty key", m.DeleteData(u("")), 5)
	code("kill old.txt", m.FileKill(u("old.txt")), 0)
	code("kill it again", m.FileKill(u("old.txt")), 53)

	if got := m.StoreUsed(); got != StoreMaxUnits-70 {
		t.Errorf("StoreUsed at the end = %d, want %d", got, StoreMaxUnits-70)
	}
	out := m.StoreOut()
	if len(out.Data) != 2 || out.Data["pad"] != pad || out.Data["k"] != "v" || len(out.Files) != 1 || out.Files["notes.txt"] != line+"\n" {
		t.Errorf("StoreOut: %d data keys, files %q", len(out.Data), out.Files)
	}
	if len(src.Data) != 1 || len(src.Files) != 2 || src.Files["old.txt"] != old {
		t.Error("NewMachine changed the caller's store")
	}
}
```

- [ ] **Step 3: Run the host tests and see them fail**

```bash
go test ./internal/wasbas/host/ -count=1
```
Expected: FAIL, build failed. The errors include `undefined: IdxIoOpen`, `undefined: IdxIoDeleteData`, `unknown field Store in struct literal of type MachineOptions` and `m.FreeFile undefined`.

- [ ] **Step 4: Add the registry rows and their indexes**

Edit: `internal/wasbas/host/registry.go`
Old:
```go
	{Module: "wb_gfx", Name: "qb_present", Params: []ValType{VStr, VI32, VI32, VStr}, JSFile: "qb-screen.js", Phase: 4, Doc: "Shows the QB framebuffer: w*h palette indexes row by row and 768 palette units R, G, B; w = 0 hides the QB screen"},
```
New:
```go
	{Module: "wb_gfx", Name: "qb_present", Params: []ValType{VStr, VI32, VI32, VStr}, JSFile: "qb-screen.js", Phase: 4, Doc: "Shows the QB framebuffer: w*h palette indexes row by row and 768 palette units R, G, B; w = 0 hides the QB screen"},
	// P4c storage rows (P4c Part 0 section 8.2, Part J), indexes 80..92: module wb_io on the program's store.
	{Module: "wb_io", Name: "open", Params: []ValType{VStr, VI32, VI32, VI32}, Stmt: true, JSFile: "storage.js", Phase: 4, Doc: "OPEN name FOR mode (1 INPUT, 2 OUTPUT, 3 APPEND) AS num; 5 mode, 52 num, 55 in use, 64 name, 53 missing, 61 quota"},
	{Module: "wb_io", Name: "close", Params: []ValType{VI32}, JSFile: "storage.js", Phase: 4, Doc: "CLOSE num, 0 = all; commits OUTPUT and APPEND text; a number not open is ignored"},
	{Module: "wb_io", Name: "write", Params: []ValType{VI32, VStr, VI32}, Stmt: true, JSFile: "storage.js", Phase: 4, Doc: "Appends text to an OUTPUT or APPEND file; 52 not open, 54 INPUT file, 61 quota"},
	{Module: "wb_io", Name: "zone", Params: []ValType{VI32, VI32}, Stmt: true, JSFile: "storage.js", Phase: 4, Doc: "PRINT # comma: spaces to the next 14-unit zone of the current line; errors as write"},
	{Module: "wb_io", Name: "read_line", Params: []ValType{VI32, VI32}, Results: []ValType{VStr}, Stmt: true, JSFile: "storage.js", Phase: 4, Doc: "LINE INPUT #: the text to the next LF without a CR before it; 52 not open, 54 not INPUT, 62 at the end"},
	{Module: "wb_io", Name: "read_item", Params: []ValType{VI32, VI32, VI32}, Results: []ValType{VStr}, Stmt: true, JSFile: "storage.js", Phase: 4, Doc: "INPUT #: the next item, quoted or up to a comma or line end (numeric 1: also a space); errors as read_line"},
	{Module: "wb_io", Name: "eof", Params: []ValType{VI32, VI32}, Results: []ValType{VI32}, Stmt: true, JSFile: "storage.js", Phase: 4, Doc: "EOF(num): -1 at the end of an INPUT file, else 0; 52 not open, 54 not INPUT"},
	{Module: "wb_io", Name: "lof", Params: []ValType{VI32, VI32}, Results: []ValType{VI32}, Stmt: true, JSFile: "storage.js", Phase: 4, Doc: "LOF(num): the length in UTF-16 units; 52 not open"},
	{Module: "wb_io", Name: "freefile", Params: []ValType{VI32}, Results: []ValType{VI32}, Stmt: true, JSFile: "storage.js", Phase: 4, Doc: "FREEFILE: the lowest number 1..255 not open; 67 when all are open"},
	{Module: "wb_io", Name: "kill", Params: []ValType{VStr, VI32}, Stmt: true, JSFile: "storage.js", Phase: 4, Doc: "KILL name; 64 bad name, 55 open, 53 missing"},
	{Module: "wb_io", Name: "save_data", Params: []ValType{VStr, VStr, VI32}, Stmt: true, JSFile: "storage.js", Phase: 4, Doc: "SaveData key, value; 5 key not 1..64 units, 61 quota"},
	{Module: "wb_io", Name: "load_data", Params: []ValType{VStr}, Results: []ValType{VStr}, JSFile: "storage.js", Phase: 4, Doc: "LoadData(key): the value, or an empty String for a missing key"},
	{Module: "wb_io", Name: "delete_data", Params: []ValType{VStr, VI32}, Stmt: true, JSFile: "storage.js", Phase: 4, Doc: "DeleteData key; 5 key not 1..64 units; a missing key is no error"},
```

Edit: `internal/wasbas/host/registry.go`
Old:
```go
const IdxQbPresent = 79
```
New:
```go
const IdxQbPresent = 79

// Registry indexes of the storage imports (P4c Part 0 section 8.2), in row order.
const (
	IdxIoOpen = 80 + iota
	IdxIoClose
	IdxIoWrite
	IdxIoZone
	IdxIoReadLine
	IdxIoReadItem
	IdxIoEOF
	IdxIoLOF
	IdxIoFreeFile
	IdxIoKill
	IdxIoSaveData
	IdxIoLoadData
	IdxIoDeleteData
)
```

- [ ] **Step 5: Give the Machine its store**

Edit: `internal/wasbas/host/machine.go`
Old:
```go
// MachineOptions configure a Machine. MaxOutput 0 means unlimited; MaxFrames 0
// means no frame limit. KeyEvents and Assets feed the media state (section 7).
type MachineOptions struct {
```
New:
```go
// MachineOptions configure a Machine. MaxOutput 0 means unlimited; MaxFrames 0
// means no frame limit. KeyEvents and Assets feed the media state (section 7).
// Store is the program's store at the start (P4b-29); nil is an empty store.
// The Machine copies it and never writes it.
type MachineOptions struct {
```

Edit: `internal/wasbas/host/machine.go`
Old:
```go
	KeyEvents []KeyEvent
	Assets    AssetLoader
}
```
New:
```go
	KeyEvents []KeyEvent
	Assets    AssetLoader
	Store     *Store
}
```

Edit: `internal/wasbas/host/machine.go`
Old:
```go
	outBytes  int
	maxOutput int
}
```
New:
```go
	outBytes  int
	maxOutput int
	store     storeState
}
```

Edit: `internal/wasbas/host/machine.go`
Old:
```go
	m := &Machine{Screen: NewScreen(), ClockMs: o.StartMs, stdin: o.Stdin, keys: UTF16(o.Keys), maxOutput: o.MaxOutput}
```
New:
```go
	m := &Machine{Screen: NewScreen(), ClockMs: o.StartMs, stdin: o.Stdin, keys: UTF16(o.Keys), maxOutput: o.MaxOutput, store: loadStore(o.Store)}
```

- [ ] **Step 6: Write the store operations**

File: `internal/wasbas/host/files.go`
```go
package host

// The modes of wb_io.open (P4b-30).
const (
	FileInput  = 1
	FileOutput = 2
	FileAppend = 3
)

// storeZone is the PRINT # comma zone width, as on the console (section 6.5).
const storeZone = 14

// openFile is one OPEN slot (P4b-30). A reader shares the committed content:
// nobody can change it while the file is open (OUTPUT, APPEND and KILL give
// 55). A writer owns text, which becomes the content on CLOSE. base is the
// committed size of the name at OPEN (name plus content units, 0 for a new
// file) and pend the units the writer adds over base, which count toward the
// quota before the commit (CR-J4).
type openFile struct {
	name string
	mode int32
	text []uint16
	pos  int
	base int
	pend int
}

// storeState is a program's store (P4b-29) and its open-file table. data is
// keyed by unitKey, so a key keeps every UTF-16 unit as a JS Map key does;
// stored counts the committed units and pending the pend of every open
// writer. An operation that grows stored+pending past StoreMaxUnits fails
// with 61 and changes nothing. storage.js mirrors every operation here.
type storeState struct {
	data    map[string][]uint16
	files   map[string][]uint16
	stored  int
	pending int
	open    [StoreFiles + 1]*openFile
}

// loadStore copies src (nil: empty). Entries that break the rules of Check are
// dropped and the quota is not checked (CR-J9; JS: createStore).
func loadStore(src *Store) storeState {
	st := storeState{data: map[string][]uint16{}, files: map[string][]uint16{}}
	if src == nil {
		return st
	}
	for k, v := range src.Data {
		if !validDataKey(k) {
			continue
		}
		ku, vu := UTF16(k), UTF16(v)
		st.data[unitKey(ku)] = vu
		st.stored += len(ku) + len(vu)
	}
	for name, c := range src.Files {
		if n, ok := StoreFileName(UTF16(name)); !ok || n != name {
			continue
		}
		cu := UTF16(c)
		st.files[name] = cu
		st.stored += len(name) + len(cu)
	}
	return st
}

// unitKey turns UTF-16 units into a map key, two bytes per unit.
func unitKey(u []uint16) string {
	b := make([]byte, 2*len(u))
	for i, c := range u {
		b[2*i], b[2*i+1] = byte(c), byte(c>>8)
	}
	return string(b)
}

// keyUnits is the inverse of unitKey.
func keyUnits(k string) []uint16 {
	u := make([]uint16, len(k)/2)
	for i := range u {
		u[i] = uint16(k[2*i]) | uint16(k[2*i+1])<<8
	}
	return u
}

// over reports whether growing the store by delta units passes the quota.
// Only growth can fail, so CLOSE, KILL and DeleteData never do.
func (st *storeState) over(delta int) bool {
	return delta > 0 && st.stored+st.pending+delta > StoreMaxUnits
}

// using reports whether a slot has the file name open; writers limits the
// check to OUTPUT and APPEND slots.
func (st *storeState) using(name string, writers bool) bool {
	for _, f := range st.open {
		if f != nil && f.name == name && (!writers || f.mode != FileInput) {
			return true
		}
	}
	return false
}

// slot returns the file open as num, or 52 for a number outside 1..255 or not
// open; dir 'r' or 'w' adds 54 for the wrong direction.
func (st *storeState) slot(num int32, dir byte) (*openFile, int32) {
	if num < 1 || num > StoreFiles || st.open[num] == nil {
		return nil, 52
	}
	f := st.open[num]
	if (dir == 'r' && f.mode != FileInput) || (dir == 'w' && f.mode == FileInput) {
		return nil, 54
	}
	return f, 0
}

// add appends text to the writer f, or returns 61 when that passes the quota.
func (st *storeState) add(f *openFile, text []uint16) int32 {
	p := max(0, len(f.name)+len(f.text)+len(text)-f.base)
	if st.over(p - f.pend) {
		return 61
	}
	f.text = append(f.text, text...)
	st.pending += p - f.pend
	f.pend = p
	return 0
}

// close empties slot i; a writer's text becomes the file's content (P4b-30).
func (st *storeState) close(i int) {
	f := st.open[i]
	if f == nil {
		return
	}
	st.open[i] = nil
	if f.mode == FileInput {
		return
	}
	st.pending -= f.pend
	st.stored += len(f.name) + len(f.text) - f.base
	st.files[f.name] = f.text
}

// FileOpen is wb_io.open, OPEN name FOR mode AS num (P4b-30). It returns 0 or
// the error number, checked in this order: 5 mode not 1..3; 52 num outside
// 1..255; 55 num in use; 64 bad name; for INPUT 55 when a writer has the file
// open and 53 when it is missing; for OUTPUT and APPEND 55 when any slot has
// it open and 61 past the quota. APPEND starts from the content (or a new
// empty file), OUTPUT from nothing; the content changes on CLOSE.
func (m *Machine) FileOpen(name []uint16, mode, num int32) int32 {
	st := &m.store
	if mode < FileInput || mode > FileAppend {
		return 5
	}
	if num < 1 || num > StoreFiles {
		return 52
	}
	if st.open[num] != nil {
		return 55
	}
	n, ok := StoreFileName(name)
	if !ok {
		return 64
	}
	content, exists := st.files[n]
	if mode == FileInput {
		if st.using(n, true) {
			return 55
		}
		if !exists {
			return 53
		}
		st.open[num] = &openFile{name: n, mode: mode, text: content}
		return 0
	}
	if st.using(n, false) {
		return 55
	}
	f := &openFile{name: n, mode: mode}
	if exists {
		f.base = len(n) + len(content)
		if mode == FileAppend {
			f.text = append([]uint16(nil), content...)
		}
	}
	f.pend = max(0, len(n)+len(f.text)-f.base)
	if st.over(f.pend) {
		return 61
	}
	st.pending += f.pend
	st.open[num] = f
	return 0
}

// FileClose is wb_io.close: num 0 closes every slot in number order, any other
// number its slot; a number outside 1..255 or not open is ignored. Closing a
// writer commits its text and never grows the store.
func (m *Machine) FileClose(num int32) {
	if num == 0 {
		for i := 1; i <= StoreFiles; i++ {
			m.store.close(i)
		}
		return
	}
	if num >= 1 && num <= StoreFiles {
		m.store.close(int(num))
	}
}

// FileWrite is wb_io.write: it appends text to an OUTPUT or APPEND file; 52
// not open, 54 an INPUT file, 61 past the quota.
func (m *Machine) FileWrite(num int32, text []uint16) int32 {
	f, rc := m.store.slot(num, 'w')
	if rc != 0 {
		return rc
	}
	return m.store.add(f, text)
}

// FileZone is wb_io.zone, the comma of PRINT #: 14 - col%14 spaces, where col
// counts the units after the last LF; errors as FileWrite.
func (m *Machine) FileZone(num int32) int32 {
	f, rc := m.store.slot(num, 'w')
	if rc != 0 {
		return rc
	}
	col := 0
	for i := len(f.text) - 1; i >= 0 && f.text[i] != '\n'; i-- {
		col++
	}
	pad := make([]uint16, storeZone-col%storeZone)
	for i := range pad {
		pad[i] = ' '
	}
	return m.store.add(f, pad)
}

// FileReadLine is wb_io.read_line (LINE INPUT #): the text up to the next LF
// without a CR right before it; the LF is consumed. 52 not open, 54 not an
// INPUT file, 62 at the end.
func (m *Machine) FileReadLine(num int32) ([]uint16, int32) {
	f, rc := m.store.slot(num, 'r')
	if rc != 0 {
		return nil, rc
	}
	if f.pos >= len(f.text) {
		return nil, 62
	}
	line, next := scanLine(f.text, f.pos)
	f.pos = next
	return append([]uint16(nil), line...), 0
}

// FileReadItem is wb_io.read_item (INPUT #, one variable): the next item as
// scanItem reads it; errors as FileReadLine.
func (m *Machine) FileReadItem(num int32, numeric bool) ([]uint16, int32) {
	f, rc := m.store.slot(num, 'r')
	if rc != 0 {
		return nil, rc
	}
	item, next, ok := scanItem(f.text, f.pos, numeric)
	if !ok {
		return nil, 62
	}
	f.pos = next
	return append([]uint16(nil), item...), 0
}

// FileEOF is wb_io.eof: -1 when an INPUT file is at its end, else 0; 52 not
// open, 54 not an INPUT file.
func (m *Machine) FileEOF(num int32) (int32, int32) {
	f, rc := m.store.slot(num, 'r')
	if rc != 0 {
		return 0, rc
	}
	if f.pos >= len(f.text) {
		return -1, 0
	}
	return 0, 0
}

// FileLOF is wb_io.lof: the length in UTF-16 units (for a writer, its text so
// far); 52 not open.
func (m *Machine) FileLOF(num int32) (int32, int32) {
	f, rc := m.store.slot(num, 0)
	if rc != 0 {
		return 0, rc
	}
	return int32(len(f.text)), 0
}

// FreeFile is wb_io.freefile: the lowest number not open, or 67.
func (m *Machine) FreeFile() (int32, int32) {
	for i := 1; i <= StoreFiles; i++ {
		if m.store.open[i] == nil {
			return int32(i), 0
		}
	}
	return 0, 67
}

// FileKill is wb_io.kill (KILL name): 64 bad name, 55 open in any slot, 53
// missing.
func (m *Machine) FileKill(name []uint16) int32 {
	st := &m.store
	n, ok := StoreFileName(name)
	if !ok {
		return 64
	}
	if st.using(n, false) {
		return 55
	}
	content, exists := st.files[n]
	if !exists {
		return 53
	}
	delete(st.files, n)
	st.stored -= len(n) + len(content)
	return 0
}

// SaveData is wb_io.save_data: 5 when the key does not have 1..StoreKeyMax
// units, 61 past the quota.
func (m *Machine) SaveData(key, value []uint16) int32 {
	st := &m.store
	if len(key) < 1 || len(key) > StoreKeyMax {
		return 5
	}
	k := unitKey(key)
	old := 0
	if v, ok := st.data[k]; ok {
		old = len(key) + len(v)
	}
	delta := len(key) + len(value) - old
	if st.over(delta) {
		return 61
	}
	st.data[k] = append([]uint16(nil), value...)
	st.stored += delta
	return 0
}

// LoadData is wb_io.load_data: the value of key, empty for a missing key.
func (m *Machine) LoadData(key []uint16) []uint16 {
	return append([]uint16(nil), m.store.data[unitKey(key)]...)
}

// DeleteData is wb_io.delete_data: 5 when the key does not have
// 1..StoreKeyMax units; a missing key is no error.
func (m *Machine) DeleteData(key []uint16) int32 {
	st := &m.store
	if len(key) < 1 || len(key) > StoreKeyMax {
		return 5
	}
	k := unitKey(key)
	if v, ok := st.data[k]; ok {
		delete(st.data, k)
		st.stored -= len(key) + len(v)
	}
	return 0
}

// StoreUsed is the quota measure: the committed units plus the pend of the
// open writers.
func (m *Machine) StoreUsed() int { return m.store.stored + m.store.pending }

// StoreOut returns the committed store as a new Store. Open writers are not in
// it; at the end of a run call FileClose(0) first (P4b-30). Keys and texts
// become UTF-8, so a lone surrogate turns into U+FFFD as it does through JSON.
func (m *Machine) StoreOut() *Store {
	out := &Store{Data: make(map[string]string, len(m.store.data)), Files: make(map[string]string, len(m.store.files))}
	for k, v := range m.store.data {
		out.Data[UTF8(keyUnits(k))] = UTF8(v)
	}
	for n, c := range m.store.files {
		out.Files[n] = UTF8(c)
	}
	return out
}

// scanLine returns the line of t that starts at pos (up to the next LF, a CR
// right before the LF dropped) and the position after the LF.
func scanLine(t []uint16, pos int) ([]uint16, int) {
	end := pos
	for end < len(t) && t[end] != '\n' {
		end++
	}
	next := end
	if end < len(t) {
		next++
	}
	if end > pos && t[end-1] == '\r' {
		end--
	}
	return t[pos:end], next
}

// scanItem reads one INPUT # item of t from pos (CR-J6). It skips spaces, CRs
// and LFs (ok false at the end). A quoted item runs to the next quote or the
// end; any other item runs to a comma, CR or LF (numeric: also a space) and
// loses its trailing spaces. Then it skips spaces and consumes one comma,
// CR LF, CR or LF. JS: readItem in storage.js.
func scanItem(t []uint16, pos int, numeric bool) ([]uint16, int, bool) {
	for pos < len(t) && (t[pos] == ' ' || t[pos] == '\r' || t[pos] == '\n') {
		pos++
	}
	if pos >= len(t) {
		return nil, pos, false
	}
	var item []uint16
	if t[pos] == '"' {
		end := pos + 1
		for end < len(t) && t[end] != '"' {
			end++
		}
		item, pos = t[pos+1:end], min(end+1, len(t))
	} else {
		end := pos
		for end < len(t) && t[end] != ',' && t[end] != '\r' && t[end] != '\n' && !(numeric && t[end] == ' ') {
			end++
		}
		item, pos = t[pos:end], end
		for len(item) > 0 && item[len(item)-1] == ' ' {
			item = item[:len(item)-1]
		}
	}
	for pos < len(t) && t[pos] == ' ' {
		pos++
	}
	if pos < len(t) && t[pos] == ',' {
		pos++
	} else if pos < len(t) && t[pos] == '\r' {
		pos++
		if pos < len(t) && t[pos] == '\n' {
			pos++
		}
	} else if pos < len(t) && t[pos] == '\n' {
		pos++
	}
	return item, pos, true
}
```

- [ ] **Step 7: Run the host tests; only the JS sync test still fails**

```bash
go test ./internal/wasbas/host/ -count=1
```
Expected: FAIL only in `TestJSSyncImports`, with `read ui/js/wasbas/runtime/storage.js: …` (the file does not exist yet). `TestMachineStorage`, `TestIoRows`, `TestRegistryTable` and `TestStoreRules` pass.

- [ ] **Step 8: Write the failing JS unit check**

Edit: `scripts/wasbas/test-runtime-unit.mjs`
Old:
```js
check('loadRuntime loads the runtime files once; each registers its module in load order', () => {
  assert.deepEqual(RUNTIME_FILES, ['core.js', 'console.js', 'gfx2d.js', 'input.js', 'audio.js', 'qb-screen.js']);
```
New:
```js
check('wb_io keeps the store: files, items, data, every error number and the quota edge (P4c Part 0 §8.2, P4b-29, P4b-30)', () => {
  const MAX = 1048576;
  const pad = 'x'.repeat(MAX - 100);
  const old = ' 12 , "a, b"  ,  c d  \r\n-3\n';
  const line = 'Hi' + ' '.repeat(12) + 'x';
  const src = { version: 1, data: { pad: pad }, files: { 'old.txt': old, 'Bad.txt': 'dropped' } };
  const host = newHost({ store: src });
  const io = host.imports.wb_io;
  const s = (text) => [SCRATCH, host.writeStr(text)];
  const s2 = (a, b) => {
    const units = new Uint16Array(host.memory.buffer);
    for (let i = 0; i < a.length; i++) units[SCRATCH / 2 + i] = a.charCodeAt(i);
    for (let i = 0; i < b.length; i++) units[SCRATCH / 2 + a.length + i] = b.charCodeAt(i);
    return [SCRATCH, a.length, SCRATCH + 2 * a.length, b.length];
  };
  const str = (n) => host.readStr(SCRATCH, n);
  const err = (n) => (e) => e instanceof R.WasBasRuntimeError && e.number === n && e.stmt === 7;
  assert.equal(host.storage.units(), MAX - 63);

  assert.equal(io.freefile(7), 1);
  io.open(...s(' Notes.TXT '), 2, 1, 7);
  io.write(1, ...s('Hi'), 7);
  io.zone(1, 7);
  io.write(1, ...s('x\n'), 7);
  assert.throws(() => io.open(...s('notes.txt'), 1, 2, 7), err(55));
  assert.throws(() => io.kill(...s('NOTES.txt'), 7), err(55));
  assert.throws(() => io.eof(1, 7), err(54));
  assert.throws(() => io.write(3, ...s('a'), 7), err(52));
  assert.throws(() => io.write(256, ...s('a'), 7), err(52));
  assert.throws(() => io.open(...s('a.txt'), 2, 1, 7), err(55));
  assert.throws(() => io.open(...s('a:b'), 2, 2, 7), err(64));
  assert.throws(() => io.open(...s('missing'), 1, 2, 7), err(53));
  assert.throws(() => io.open(...s('a.txt'), 4, 2, 7), err(5));
  io.close(1);

  io.open(...s('notes.txt'), 1, 2, 7);
  assert.equal(io.lof(2, 7), 16);
  assert.equal(str(io.read_line(2, 7)), line);
  assert.equal(io.eof(2, 7), -1);
  assert.throws(() => io.read_line(2, 7), err(62));
  assert.throws(() => io.write(2, ...s('z'), 7), err(54));
  io.open(...s('OLD.TXT'), 1, 1, 7);
  assert.equal(str(io.read_item(1, 1, 7)), '12');
  assert.equal(str(io.read_item(1, 0, 7)), 'a, b');
  assert.equal(str(io.read_item(1, 0, 7)), 'c d');
  assert.equal(io.eof(1, 7), 0);
  assert.equal(str(io.read_line(1, 7)), '-3');
  assert.equal(io.eof(1, 7), -1);
  assert.throws(() => io.read_item(1, 0, 7), err(62));
  for (let n = 3; n <= 255; n++) io.open(...s('old.txt'), 1, n, 7);
  assert.throws(() => io.freefile(7), err(67));
  io.close(0);

  assert.throws(() => io.save_data(...s2('', 'v'), 7), err(5));
  io.save_data(...s2('k', 'v'), 7);
  assert.equal(str(io.load_data(...s('k'))), 'v');
  assert.equal(str(io.load_data(...s('nope'))), '');
  assert.throws(() => io.save_data(...s2('big', 'y'.repeat(34)), 7), err(61));
  io.save_data(...s2('big', 'y'.repeat(33)), 7);
  assert.throws(() => io.open(...s('z'), 2, 1, 7), err(61));
  io.open(...s('notes.txt'), 3, 1, 7);
  assert.throws(() => io.write(1, ...s('!'), 7), err(61));
  assert.equal(io.lof(1, 7), 16);
  io.close(1);
  io.delete_data(...s('big'), 7);
  assert.throws(() => io.delete_data(...s(''), 7), err(5));
  io.kill(...s('old.txt'), 7);
  assert.throws(() => io.kill(...s('old.txt'), 7), err(53));

  assert.equal(host.storage.units(), MAX - 70);
  assert.equal(host.storage.changes, 6);
  const snap = host.storage.snapshot();
  assert.deepEqual(Object.keys(snap.data), ['pad', 'k']);
  assert.ok(snap.version === 1 && snap.data.pad === pad && snap.data.k === 'v');
  assert.deepEqual(snap.files, { 'notes.txt': line + '\n' });
  assert.deepEqual(Object.keys(src.files), ['old.txt', 'Bad.txt']);
  assert.equal(R.storeFileName('  Notes.TXT '), 'notes.txt');
  assert.equal(R.storeFileName('.x'), null);
});

check('loadRuntime loads the runtime files once; each registers its module in load order', () => {
  assert.deepEqual(RUNTIME_FILES, ['core.js', 'console.js', 'gfx2d.js', 'input.js', 'audio.js', 'qb-screen.js', 'storage.js']);
```

- [ ] **Step 9: Run the JS unit tests and see them fail**

```bash
node scripts/wasbas/test-runtime-unit.mjs
```
Expected: exit 1 with two `FAIL` blocks:
- the `wb_io keeps the store` check, because `host.storage` is undefined;
- the `loadRuntime` check, because of the `RUNTIME_FILES` pin.

The last line is `wasbas runtime unit: 2 of <n> checks failed`.

- [ ] **Step 10: Write storage.js**

File: `ui/js/wasbas/runtime/storage.js`
```js
// WasBas storage (P4c Part 0 sections 8.2-8.5; P4b-29, P4b-30). Classic script loaded after qb-screen.js: the 13
// imports of module "wb_io" on the program's store {data, files}. data holds SaveData values by key; files holds
// the QB text files of OPEN, PRINT #, WRITE #, INPUT #, LINE INPUT #, EOF, LOF, FREEFILE and KILL. DOM-free, so
// Node loads it through vm. The store comes from options.store ({version, data, files}: the IDE's copy; anything
// else is an empty store) and lives in memory only. This file never touches a file system, the network or browser
// storage, and a name is only ever a Map key. host.storage.snapshot() hands the committed store to the runner,
// which posts it to the IDE (wb:store, Part K). The name rule, the quota, the unit counts, the error numbers and
// their order mirror internal/wasbas/host/storage.go and files.go exactly (P4c Part J contract).
(function () {
  'use strict';

  const R = (globalThis.WasBasRuntime = globalThis.WasBasRuntime || {});
  R.modules = R.modules || {};

  const MAX_UNITS = 1048576; // quota: UTF-16 units over every data key and value, file name and content
  const KEY_MAX = 64; // longest data key and file name, in units
  const FILES = 255; // QB file numbers are 1..255
  const ZONE = 14; // the PRINT # comma zone
  const INPUT = 1;
  const APPEND = 3;

  function fail(number, stmt) {
    throw new R.WasBasRuntimeError(number, stmt);
  }

  // fileName returns the stored form of a QB file name, or null (error 64): without leading and trailing spaces
  // (U+0020 only), 1..64 units of A-Z a-z 0-9 _ - ., not starting with '.', in lower case. Go: StoreFileName.
  function fileName(name) {
    let i = 0;
    let j = name.length;
    while (i < j && name.charCodeAt(i) === 32) i++;
    while (j > i && name.charCodeAt(j - 1) === 32) j--;
    if (j - i < 1 || j - i > KEY_MAX || name.charCodeAt(i) === 46) return null;
    let out = '';
    for (let k = i; k < j; k++) {
      let c = name.charCodeAt(k);
      if (c >= 65 && c <= 90) c += 32;
      else if (!((c >= 97 && c <= 122) || (c >= 48 && c <= 57) || c === 95 || c === 45 || c === 46)) return null;
      out += String.fromCharCode(c);
    }
    return out;
  }

  // validKey reports whether a data key has 1..64 units (else error 5).
  function validKey(key) {
    return key.length >= 1 && key.length <= KEY_MAX;
  }

  // createStore copies src.data and src.files into Maps. An entry whose value is not a String, whose data key does
  // not have 1..64 units or whose file name is not in stored form is dropped; the quota is not checked (Go:
  // loadStore). stored counts the committed units, pending the units the open writers add over their base.
  function createStore(src) {
    const st = { data: new Map(), files: new Map(), stored: 0, pending: 0, open: new Array(FILES + 1).fill(null), changes: 0 };
    const data = src && typeof src.data === 'object' && src.data !== null ? src.data : {};
    for (const key of Object.keys(data)) {
      const value = data[key];
      if (typeof value !== 'string' || !validKey(key)) continue;
      st.data.set(key, value);
      st.stored += key.length + value.length;
    }
    const files = src && typeof src.files === 'object' && src.files !== null ? src.files : {};
    for (const name of Object.keys(files)) {
      const text = files[name];
      if (typeof text !== 'string' || fileName(name) !== name) continue;
      st.files.set(name, text);
      st.stored += name.length + text.length;
    }
    return st;
  }

  // over reports whether growing the store by delta units passes the quota. Only growth can fail.
  function over(st, delta) {
    return delta > 0 && st.stored + st.pending + delta > MAX_UNITS;
  }

  // using reports whether a slot has the file open; writers limits the check to OUTPUT and APPEND slots.
  function using(st, name, writers) {
    for (let n = 1; n <= FILES; n++) {
      const f = st.open[n];
      if (f && f.name === name && (!writers || f.mode !== INPUT)) return true;
    }
    return false;
  }

  // slot returns the file open as num, or throws 52 for a number outside 1..255 or not open; dir 'r' or 'w' throws
  // 54 for the wrong direction.
  function slot(st, num, stmt, dir) {
    const f = num >= 1 && num <= FILES ? st.open[num] : null;
    if (!f) fail(52, stmt);
    if ((dir === 'r' && f.mode !== INPUT) || (dir === 'w' && f.mode === INPUT)) fail(54, stmt);
    return f;
  }

  // add appends text to the writer f, or throws 61 when that passes the quota.
  function add(st, f, text, stmt) {
    const p = Math.max(0, f.name.length + f.text.length + text.length - f.base);
    if (over(st, p - f.pend)) fail(61, stmt);
    f.text += text;
    st.pending += p - f.pend;
    f.pend = p;
  }

  // close empties slot n; a writer's text becomes the file's content (P4b-30). It never fails or grows the store.
  function close(st, n) {
    const f = st.open[n];
    if (!f) return;
    st.open[n] = null;
    if (f.mode === INPUT) return;
    st.pending -= f.pend;
    st.stored += f.name.length + f.text.length - f.base;
    st.files.set(f.name, f.text);
    st.changes++;
  }

  // readLine returns the text from pos to the next LF without a CR right before it, and the position after the LF.
  function readLine(t, pos) {
    let end = t.indexOf('\n', pos);
    if (end < 0) end = t.length;
    const next = end < t.length ? end + 1 : end;
    if (end > pos && t.charCodeAt(end - 1) === 13) end--;
    return { item: t.slice(pos, end), pos: next };
  }

  // readItem reads one INPUT # item from pos, or returns null at the end. Go: scanItem, whose comment has the rules.
  function readItem(t, pos, numeric) {
    while (pos < t.length && (t.charCodeAt(pos) === 32 || t.charCodeAt(pos) === 13 || t.charCodeAt(pos) === 10)) pos++;
    if (pos >= t.length) return null;
    let item;
    if (t.charCodeAt(pos) === 34) {
      let end = t.indexOf('"', pos + 1);
      if (end < 0) end = t.length;
      item = t.slice(pos + 1, end);
      pos = Math.min(end + 1, t.length);
    } else {
      let end = pos;
      while (end < t.length) {
        const c = t.charCodeAt(end);
        if (c === 44 || c === 13 || c === 10 || (numeric && c === 32)) break;
        end++;
      }
      let k = end;
      while (k > pos && t.charCodeAt(k - 1) === 32) k--;
      item = t.slice(pos, k);
      pos = end;
    }
    while (pos < t.length && t.charCodeAt(pos) === 32) pos++;
    if (pos < t.length && t.charCodeAt(pos) === 44) {
      pos++;
    } else if (pos < t.length && t.charCodeAt(pos) === 13) {
      pos++;
      if (pos < t.length && t.charCodeAt(pos) === 10) pos++;
    } else if (pos < t.length && t.charCodeAt(pos) === 10) {
      pos++;
    }
    return { item: item, pos: pos };
  }

  // plain turns a Map into a fresh plain object; defineProperty keeps a key such as "__proto__" an own property.
  function plain(map) {
    const out = {};
    for (const [key, value] of map) Object.defineProperty(out, key, { value: value, enumerable: true, writable: true, configurable: true });
    return out;
  }

  function installStorage(host, options) {
    if (!host.imports.wb_io) host.imports.wb_io = {};
    const st = createStore(options ? options.store : null);
    const def = function (name, sig, fn) {
      R.defineImport(host, 'wb_io', name, sig, fn);
    };

    def('open', 'siit', function (name, mode, num, stmt) {
      if (mode < INPUT || mode > APPEND) fail(5, stmt);
      if (num < 1 || num > FILES) fail(52, stmt);
      if (st.open[num]) fail(55, stmt);
      const n = fileName(name);
      if (n === null) fail(64, stmt);
      const exists = st.files.has(n);
      if (mode === INPUT) {
        if (using(st, n, true)) fail(55, stmt);
        if (!exists) fail(53, stmt);
        st.open[num] = { name: n, mode: mode, text: st.files.get(n), pos: 0, base: 0, pend: 0 };
        return;
      }
      if (using(st, n, false)) fail(55, stmt);
      const base = exists ? n.length + st.files.get(n).length : 0;
      const text = mode === APPEND && exists ? st.files.get(n) : '';
      const p = Math.max(0, n.length + text.length - base);
      if (over(st, p)) fail(61, stmt);
      st.pending += p;
      st.open[num] = { name: n, mode: mode, text: text, pos: 0, base: base, pend: p };
    });
    def('close', 'i', function (num) {
      if (num === 0) {
        for (let n = 1; n <= FILES; n++) close(st, n);
      } else if (num >= 1 && num <= FILES) {
        close(st, num);
      }
    });
    def('write', 'ist', function (num, text, stmt) {
      add(st, slot(st, num, stmt, 'w'), text, stmt);
    });
    def('zone', 'it', function (num, stmt) {
      const f = slot(st, num, stmt, 'w');
      const col = f.text.length - f.text.lastIndexOf('\n') - 1;
      add(st, f, ' '.repeat(ZONE - (col % ZONE)), stmt);
    });
    def('read_line', 'it', function (num, stmt) {
      const f = slot(st, num, stmt, 'r');
      if (f.pos >= f.text.length) fail(62, stmt);
      const r = readLine(f.text, f.pos);
      f.pos = r.pos;
      return host.writeStr(r.item);
    });
    def('read_item', 'iit', function (num, numeric, stmt) {
      const f = slot(st, num, stmt, 'r');
      const r = readItem(f.text, f.pos, numeric !== 0);
      if (r === null) fail(62, stmt);
      f.pos = r.pos;
      return host.writeStr(r.item);
    });
    def('eof', 'it', function (num, stmt) {
      const f = slot(st, num, stmt, 'r');
      return f.pos >= f.text.length ? -1 : 0;
    });
    def('lof', 'it', function (num, stmt) {
      return slot(st, num, stmt, '').text.length;
    });
    def('freefile', 't', function (stmt) {
      for (let n = 1; n <= FILES; n++) {
        if (!st.open[n]) return n;
      }
      return fail(67, stmt);
    });
    def('kill', 'st', function (name, stmt) {
      const n = fileName(name);
      if (n === null) fail(64, stmt);
      if (using(st, n, false)) fail(55, stmt);
      if (!st.files.has(n)) fail(53, stmt);
      st.stored -= n.length + st.files.get(n).length;
      st.files.delete(n);
      st.changes++;
    });
    def('save_data', 'sst', function (key, value, stmt) {
      if (!validKey(key)) fail(5, stmt);
      const old = st.data.has(key) ? key.length + st.data.get(key).length : 0;
      const delta = key.length + value.length - old;
      if (over(st, delta)) fail(61, stmt);
      st.data.set(key, value);
      st.stored += delta;
      st.changes++;
    });
    def('load_data', 's', function (key) {
      const value = st.data.get(key);
      return host.writeStr(value === undefined ? '' : value);
    });
    def('delete_data', 'st', function (key, stmt) {
      if (!validKey(key)) fail(5, stmt);
      if (!st.data.has(key)) return;
      st.stored -= key.length + st.data.get(key).length;
      st.data.delete(key);
      st.changes++;
    });

    // host.storage is the runner's view (Part K): changes counts committed changes, units() is the quota measure,
    // snapshot() a fresh {version: 1, data, files} of the committed store, closeAll() CLOSE 0 at the end of a run.
    host.storage = {
      get changes() {
        return st.changes;
      },
      units: function () {
        return st.stored + st.pending;
      },
      snapshot: function () {
        return { version: 1, data: plain(st.data), files: plain(st.files) };
      },
      closeAll: function () {
        for (let n = 1; n <= FILES; n++) close(st, n);
      },
    };
  }

  R.storeFileName = fileName;
  R.STORE_MAX_UNITS = MAX_UNITS;
  R.modules.storage = installStorage;
})();
```

- [ ] **Step 11: Load storage.js in the Node host, commit at the end and return the store**

Edit: `scripts/wasbas/node-host.mjs`
Old:
```js
export const RUNTIME_FILES = ['core.js', 'console.js', 'gfx2d.js', 'input.js', 'audio.js', 'qb-screen.js'];
```
New:
```js
export const RUNTIME_FILES = ['core.js', 'console.js', 'gfx2d.js', 'input.js', 'audio.js', 'qb-screen.js', 'storage.js'];
```

Edit: `scripts/wasbas/node-host.mjs`
Old:
```js
export async function runModule(input, opts = {}) {
```
New:
```js
// P4c Part J (P4c Part 0 section 8.5): option store ({version, data, files}; default an empty store) is the program's
// store at the start. finish() closes every open file, which commits OUTPUT and APPEND text, and the result has
// store, the committed store {version: 1, data, files} (null without storage.js).
export async function runModule(input, opts = {}) {
```

Edit: `scripts/wasbas/node-host.mjs`
Old:
```js
    recordCommands: !!opts.recordCommands,
  });
```
New:
```js
    recordCommands: !!opts.recordCommands,
    store: opts.store,
  });
```

Edit: `scripts/wasbas/node-host.mjs`
Old:
```js
    out.pix = host.qbScreen ? host.qbScreen.hash : '';
```
New:
```js
    out.pix = host.qbScreen ? host.qbScreen.hash : '';
    if (host.storage) host.storage.closeAll();
    out.store = host.storage ? host.storage.snapshot() : null;
```

- [ ] **Step 12: Run the JS unit tests and the host tests and see them pass**

```bash
node scripts/wasbas/test-runtime-unit.mjs
```
Expected: `wasbas runtime unit: <n> checks OK`, exit 0.

```bash
go test ./internal/wasbas/host/ -count=1
```
Expected: `ok  aurago/internal/wasbas/host`. `TestJSSyncImports` now finds the 13 `def(…)` lines in `storage.js`.

- [ ] **Step 13: Dispatch wb_io in the interpreter**

File: `internal/wasbas/interp/storage.go`
```go
package interp

import "aurago/internal/wasbas/host"

// ioCall performs one wb_io import (P4c Part 0 section 8.2, Part J) on the
// store of mc; mediaCall has recorded it. A Stmt row raises its error at the
// statement id in the last argument, or records it for wb.err_take in a
// catchable module (stmtValue); a String result is then "".
func (it *interp) ioCall(mc *host.Machine, idx int, args []any) []any {
	switch idx {
	case host.IdxIoOpen:
		return it.stmtErr(mc.FileOpen(argU16(args, 0), argI32(args, 1), argI32(args, 2)), args)
	case host.IdxIoClose:
		mc.FileClose(argI32(args, 0))
	case host.IdxIoWrite:
		return it.stmtErr(mc.FileWrite(argI32(args, 0), argU16(args, 1)), args)
	case host.IdxIoZone:
		return it.stmtErr(mc.FileZone(argI32(args, 0)), args)
	case host.IdxIoReadLine:
		s, rc := mc.FileReadLine(argI32(args, 0))
		return it.stmtStr(s, rc, args)
	case host.IdxIoReadItem:
		s, rc := mc.FileReadItem(argI32(args, 0), argI32(args, 1) != 0)
		return it.stmtStr(s, rc, args)
	case host.IdxIoEOF:
		v, rc := mc.FileEOF(argI32(args, 0))
		return it.stmtValue(v, rc, args)
	case host.IdxIoLOF:
		v, rc := mc.FileLOF(argI32(args, 0))
		return it.stmtValue(v, rc, args)
	case host.IdxIoFreeFile:
		v, rc := mc.FreeFile()
		return it.stmtValue(v, rc, args)
	case host.IdxIoKill:
		return it.stmtErr(mc.FileKill(argU16(args, 0)), args)
	case host.IdxIoSaveData:
		return it.stmtErr(mc.SaveData(argU16(args, 0), argU16(args, 1)), args)
	case host.IdxIoLoadData:
		return []any{it.newStr(mc.LoadData(argU16(args, 0)))}
	case host.IdxIoDeleteData:
		return it.stmtErr(mc.DeleteData(argU16(args, 0)), args)
	}
	return nil
}

// stmtErr finishes a Stmt row without a result: no value, or the error that
// stmtValue raises or records.
func (it *interp) stmtErr(rc int32, args []any) []any {
	if rc != 0 {
		it.stmtValue(0, rc, args)
	}
	return nil
}

// stmtStr finishes a Stmt row with a String result: the text, or "" after
// stmtValue recorded the error in a catchable module.
func (it *interp) stmtStr(u []uint16, rc int32, args []any) []any {
	if rc != 0 {
		it.stmtValue(0, rc, args)
		u = nil
	}
	return []any{it.newStr(u)}
}

// argU16 is the UTF-16 text of a String argument; the host copies what it
// keeps.
func argU16(args []any, i int) []uint16 { return args[i].(*strObj).u }
```

Edit: `internal/wasbas/interp/media.go`
Old:
```go
// mediaCall performs one wb_gfx, wb_in or wb_snd import on mc.Media and reports
// false for any other import. It records the call before it runs it (section
// 7.8) and charges new image pixel memory to the heap limit.
func (it *interp) mediaCall(mc *host.Machine, h *ir.HostImport, args []any) ([]any, bool) {
	if (h.Registry < host.IdxGfxScreen || h.Registry > host.IdxSndBeep) && h.Registry != host.IdxQbPresent {
		return nil, false
	}
	md := mc.Media
	md.Record(h.FullName(), logArgs(h.Registry, args))
```
New:
```go
// mediaCall performs one wb_gfx, wb_in, wb_snd or wb_io import on mc.Media or,
// for wb_io (P4c Part J, ioCall), on mc's store, and reports false for any
// other import. It records the call before it runs it (section 7.8) and
// charges new image pixel memory to the heap limit.
func (it *interp) mediaCall(mc *host.Machine, h *ir.HostImport, args []any) ([]any, bool) {
	isIO := h.Registry >= host.IdxIoOpen && h.Registry <= host.IdxIoDeleteData
	if (h.Registry < host.IdxGfxScreen || h.Registry > host.IdxSndBeep) && h.Registry != host.IdxQbPresent && !isIO {
		return nil, false
	}
	md := mc.Media
	md.Record(h.FullName(), logArgs(h.Registry, args))
	if isIO {
		return it.ioCall(mc, h.Registry, args), true
	}
```

- [ ] **Step 14: List storage among the debug map modules**

Edit: `internal/wasbas/codegen/debugmap.go`
Old:
```go
// "core" always, then "console", "gfx2d", "input", "audio" and "qb-screen"
// (P4c) for the JSFiles of the emitted imports.
```
New:
```go
// "core" always, then "console", "gfx2d", "input", "audio", "qb-screen" and
// "storage" (P4c) for the JSFiles of the emitted imports.
```

Edit: `internal/wasbas/codegen/debugmap.go`
Old:
```go
	for _, m := range []string{"console", "gfx2d", "input", "audio", "qb-screen"} {
```
New:
```go
	for _, m := range []string{"console", "gfx2d", "input", "audio", "qb-screen", "storage"} {
```

- [ ] **Step 15: Run the interp and codegen packages**

```bash
go test ./internal/wasbas/interp/ ./internal/wasbas/codegen/ -count=1
```
Expected: `ok  aurago/internal/wasbas/interp` and `ok  aurago/internal/wasbas/codegen`. No program imports `wb_io` yet.

- [ ] **Step 16: Write the failing runner page test**

Edit: `internal/server/wasbas_runner_test.go`
Old:
```go
qb-screen.js"></script><script src="ORIGIN/js/wasbas/runtime/screen-view.js"></script>
```
New:
```go
qb-screen.js"></script><script src="ORIGIN/js/wasbas/runtime/storage.js"></script><script src="ORIGIN/js/wasbas/runtime/screen-view.js"></script>
```

```bash
go test ./internal/server -run '(?i)wasbas' -count=1
```
Expected: FAIL in the runner page test, because the served page lacks the `storage.js` script.

- [ ] **Step 17: Load storage.js on the runner page**

Edit: `internal/server/wasbas_runner.go`
Old:
```go
// inline script or style; its nine assets are named in the CSP, which allows 'wasm-unsafe-eval'
```
New:
```go
// inline script or style; its ten assets are named in the CSP, which allows 'wasm-unsafe-eval'
```

Edit: `internal/server/wasbas_runner.go`
Old:
```go
		`<script src="` + o + `/js/wasbas/runtime/qb-screen.js"></script>` +
```
New:
```go
		`<script src="` + o + `/js/wasbas/runtime/qb-screen.js"></script>` +
		`<script src="` + o + `/js/wasbas/runtime/storage.js"></script>` +
```

```bash
go test ./internal/server -run '(?i)wasbas' -count=1
```
Expected: `ok  aurago/internal/server`. The CSP already allows every file under `/js/wasbas/runtime/`.

- [ ] **Step 18: Formatting, the Node suite and the ui guards**

```bash
gofmt -l internal/wasbas/host internal/wasbas/interp internal/wasbas/codegen/debugmap.go internal/server/wasbas_runner.go internal/server/wasbas_runner_test.go
```
Expected: no output.

```bash
npm run test:wasbas
```
Expected: exit 0.
- The runtime, runner and editor unit tests pass. `test-runner-unit.mjs` sees `storage` in both `R.modules` and `RUNTIME_FILES`.
- Every conformance case runs in every profile with the same case and run counts as before this task.
- `storage.js` stays under the line budget.

```bash
go test ./ui -run '(?i)(wasbas|ShippedWebAssetsLoadNothingExternal)' -count=1
```
Expected: `ok  aurago/ui` (`storage.js` loads nothing external).

- [ ] **Step 19: Check the graph changes and commit**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .
```
Expected:
- the changed symbols include `NewMachine`, `mediaCall`, `modules`, `WasBasRunnerPage`, `runModule`, `TestRegistryTable` and `jsImportFiles`;
- the new symbols include `FileOpen`, `FileReadItem`, `scanItem`, `StoreOut`, `ioCall`, `installStorage`, `fileName`, `TestMachineStorage` and `TestIoRows`.

A partial or UNKNOWN result is expected for WasBas; note it in the report. If the result is `truncated`, re-run it.

```bash
bash C:/disposable/wasbas/commit-paths.sh -m "feat(wasbas): wb_io storage rows in Go and JS with one quota and name rule, Node store option, runner page loads storage.js" -- internal/wasbas/host/registry.go internal/wasbas/host/machine.go internal/wasbas/host/files.go internal/wasbas/host/files_test.go internal/wasbas/host/host_test.go internal/wasbas/host/js_sync_test.go internal/wasbas/interp/media.go internal/wasbas/interp/storage.go internal/wasbas/codegen/debugmap.go ui/js/wasbas/runtime/storage.js scripts/wasbas/node-host.mjs scripts/wasbas/test-runtime-unit.mjs internal/server/wasbas_runner.go internal/server/wasbas_runner_test.go
```


### Task J2: QB file statements, EOF/LOF/FREEFILE, the SaveData API and their lowering (batch 10)

Batch 10, after F2. J2 needs J1's rows 80–92 (`wb_io.*`) and the F2 anchors listed in F.4 and CR-F17.

**Files:**
- Create:
  - `internal/wasbas/parser/qb_files.go`, `internal/wasbas/sema/qb_files.go`, `internal/wasbas/lower/qb_files.go`, `internal/wasbas/builtins/storage.go`
  - `internal/wasbas/testdata/parse/qb_files.bas`, `internal/wasbas/testdata/parse/qb_files.ast` (generated)
  - `internal/wasbas/testdata/sema/qb_files.bas`
  - `internal/wasbas/testdata/conformance/` `.bas` and `.out` for: `qb_file_print_input`, `qb_file_append`, `qb_file_input_items`, `qb_file_write_quotes`, `qb_file_print_using`, `qb_file_lof_freefile`, `qb_file_kill`, `qb_file_errors`, `qb_file_close_all`, `qb_file_names`, `io_save_data`, `io_save_errors`
- Modify:
  - `internal/wasbas/ast/qb.go`
  - `internal/wasbas/parser/qb_stmt.go` (`fileStmt`), `internal/wasbas/parser/stmt.go` (`parsePrint` split)
  - `internal/wasbas/qbwords/qbwords.go`
  - `internal/wasbas/builtins/qb.go`, `internal/wasbas/builtins/builtins_test.go`
  - `internal/wasbas/sema/stmts.go`, `internal/wasbas/sema/qb_stmts.go`, `internal/wasbas/sema/coverage_test.go`
  - `internal/wasbas/lower/stmt.go`, `internal/wasbas/lower/io.go`, `internal/wasbas/lower/qb_stmts.go`, `internal/wasbas/lower/qb_using.go`
  - `ui/wasbas-manual/*` (generated)
- Test: the parser, ast, builtins, sema, lower, reference, conformance and manual packages, plus `npm run test:wasbas`.

**Minimal tests (P4b-1, §12 J2):**
- 12 conformance programs: 10 `qb_file_*` and 2 `io_save_*`. They run every statement at L0, L1, L2 (chaos and release) and in Node, with an empty store.
- The parse golden `qb_files.bas` checks the node shapes and every WB4102 parser form.
- The sema expectation file `qb_files.bas` checks WB4102 in the parser and in sema, and one WB2101.
- No new Go unit test.

**Tests this task breaks, and how it fixes them:**
- builtins `TestTableOrder`: Step 4 changes `p4bOrder`.
- builtins `TestRegistryInvariants`: Step 4 adds the category `storage` and admits the `wb_io` targets.
- sema `TestCoverage`: Step 4 deletes the pending set (CR-F1), because WB4102 now has an expectation.
- manual `TestFresh`: six new builtins change the hashed reference data. Step 15 regenerates it.
- No test or golden pins WB4001 for the file forms. I checked `internal/wasbas/**/*_test.go` and `testdata`. The handbook mentions WB4001 for files only in prose, which L3 updates.

**Review (§13):** reader-agent reviews this task with the batch.

- [ ] **Step 1: Impact checks for every function this task edits**

```bash
for s in fileStmt parsePrint inspectQB Statements init qbBuiltins TestTableOrder TestRegistryInvariants execStmt lineInput qbStmt printUsing TestCoverage print writeStmt input; do node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "$s" --direction upstream --repo .; done
```
Expected: one report per symbol.
- **Ambiguous names.** `init`, `Statements`, `qbStmt` (parser, sema and lower), `printUsing` (sema and lower), `lineInput` (sema and lower), `print`, `input` and `execStmt` are ambiguous. Judge only the WasBas definitions this task edits.
- **On UNKNOWN or a foreign symbol**, confirm with this command and go on:
  `git grep -n "func (p \*parser) fileStmt\|func parsePrint\|func inspectQB\|func Statements\|func qbBuiltins\|func (c \*checker) execStmt\|func (c \*checker) lineInput\|func (c \*checker) qbStmt\|func (c \*checker) printUsing\|func (fs \*fnState) print(\|func (fs \*fnState) printUsing\|func (fs \*fnState) writeStmt\|func (fs \*fnState) qbStmt\|func (fs \*fnState) input(\|func (fs \*fnState) lineInput" -- internal/wasbas`
- **Possible HIGH.** Every program goes through the lower `print`, `input` and `lineInput` and the parser's `parsePrint`, so these may come back HIGH. On any HIGH or CRITICAL, stop and report the risk and the caller count. Wait for the coordinator's go.
- **No impact check needed** for the new AST node types and new functions; they are additive.

- [ ] **Step 2: Write the parse golden source and the sema expectation file**

File: `internal/wasbas/testdata/parse/qb_files.bas`
```basic
'$DIALECT: QB
' qb_files: the QB file statements of P4c J2 and the file forms that WasBas lacks (WB4102).
OPEN "a.txt" FOR OUTPUT AS #1
OPEN f$ FOR INPUT AS 2
OPEN "b" FOR APPEND AS #n%
PRINT #1, "x", 1; 2;
PRINT #1, USING "##"; 5
PRINT #1,
WRITE #1, a, b$
WRITE#1, 3
INPUT #2, a, b$
LINE INPUT #2, l$
CLOSE
CLOSE #1, 2
CLOSE#3
KILL "a.txt"
x = EOF(2) + LOF(2) + FREEFILE
OPEN "r" FOR RANDOM AS #1
OPEN "b" FOR BINARY AS #1
OPEN "a" FOR INPUT ACCESS READ AS #1
OPEN "a" FOR INPUT SHARED AS #1
OPEN "a" FOR OUTPUT AS #1 LEN = 80
OPEN "O", #1, "a"
OPEN "COM1:" FOR OUTPUT AS #1
KILL "a:b"
GET #1, 1, x
LSET a$ = "x"
OPEN "a" FOR READING AS #1
```

File: `internal/wasbas/testdata/sema/qb_files.bas`
```basic
'$DIALECT: QB
' qb_files: the file forms that WasBas lacks are WB4102 (P4c J2); the supported file statements check clean.
OPEN "a.txt" FOR OUTPUT AS #1
PRINT #1, "x"; 1
WRITE #1, 2, "y"
CLOSE
OPEN "a.txt" FOR INPUT AS #1
INPUT #1, a, b$
LINE INPUT #1, c$
PRINT EOF(1); LOF(1); FREEFILE
CLOSE #1
KILL "a.txt"
SAVEDATA "k", "v": PRINT LOADDATA("k"): DELETEDATA "k"
OPEN "r" FOR RANDOM AS #1 ' expect: WB4102 @14:1
OPEN "b" FOR BINARY AS #1 ' expect: WB4102 @15:1
OPEN "a" FOR INPUT ACCESS READ AS #1 ' expect: WB4102 @16:1
OPEN "a" FOR INPUT LOCK READ AS #1 ' expect: WB4102 @17:1
OPEN "a" FOR OUTPUT AS #1 LEN = 80 ' expect: WB4102 @18:1
OPEN "O", #1, "a" ' expect: WB4102 @19:1
OPEN "LPT1:" FOR OUTPUT AS #1 ' expect: WB4102 @20:1
GET #1, 1, x ' expect: WB4102 @21:1
PUT#1, 1, x ' expect: WB4102 @22:1
FIELD #1, 10 AS f$ ' expect: WB4102 @23:1
SEEK #1, 1 ' expect: WB4102 @24:1
p = LOC(1) ' expect: WB4102 @25:5
k$ = MKI$(5) ' expect: WB4102 @26:6
KILL 5 ' expect: WB2101 @27:6
```

- [ ] **Step 3: Write the 12 conformance programs**

Every run starts with an empty store (J.3), so each program writes what it reads. Each `.out` file ends with one newline after its last line, and keeps leading spaces exactly. The outputs follow J.5, J.7 and J1's `files.go`.

File: `internal/wasbas/testdata/conformance/qb_file_print_input.bas`
```basic
'$DIALECT: QB
' qb_file_print_input: PRINT # writes numbers, strings and ',' zones like PRINT; LINE INPUT # and EOF read the lines back
OPEN "notes.txt" FOR OUTPUT AS #1
PRINT #1, "Hi", "x"
PRINT #1, 12; -3; "end"
PRINT #1, "no newline";
PRINT #1, "!"
PRINT #1,
CLOSE #1
OPEN "notes.txt" FOR INPUT AS #2
DO WHILE NOT EOF(2)
    LINE INPUT #2, l$
    PRINT "["; l$; "]"
LOOP
CLOSE #2
```
File: `internal/wasbas/testdata/conformance/qb_file_print_input.out` (the first line has exactly 12 spaces between `Hi` and `x`)
```text
[Hi            x]
[ 12 -3 end]
[no newline!]
[]
```

File: `internal/wasbas/testdata/conformance/qb_file_append.bas`
```basic
'$DIALECT: QB
' qb_file_append: APPEND adds lines at the end, OUTPUT starts the file again, and CLOSE commits the text
OPEN "log.txt" FOR OUTPUT AS #1
PRINT #1, "one"
CLOSE #1
OPEN "log.txt" FOR APPEND AS #1
PRINT #1, "two"
CLOSE #1
OPEN "LOG.TXT" FOR APPEND AS 3
PRINT #3, "three"
CLOSE 3
GOSUB Show
OPEN "log.txt" FOR OUTPUT AS #1
PRINT #1, "fresh"
CLOSE
GOSUB Show
END
Show:
OPEN "log.txt" FOR INPUT AS #1
WHILE NOT EOF(1)
    LINE INPUT #1, l$
    PRINT l$; "|";
WEND
PRINT
CLOSE #1
RETURN
```
File: `internal/wasbas/testdata/conformance/qb_file_append.out`
```text
one|two|three|
fresh|
```

File: `internal/wasbas/testdata/conformance/qb_file_input_items.bas`
```basic
'$DIALECT: QB
' qb_file_input_items: INPUT # reads quoted items, items up to a comma or line end, and numbers up to a space
q$ = CHR$(34)
OPEN "items.txt" FOR OUTPUT AS #1
PRINT #1, " 12 , " + q$ + "a, b" + q$ + "  ,  c d  "
PRINT #1, "-3 4.5"
WRITE #1, 7, "x y", -2.5
CLOSE #1
OPEN "items.txt" FOR INPUT AS #1
INPUT #1, n%, a$, b$
PRINT n%; "["; a$; "]["; b$; "]"
INPUT #1, x, y!
PRINT x; y!; "|"
INPUT #1, k&, s$, z#
PRINT k&; "["; s$; "]"; z#; EOF(1); "|"
CLOSE #1
```
File: `internal/wasbas/testdata/conformance/qb_file_input_items.out`
```text
 12 [a, b][c d]
-3  4.5 |
 7 [x y]-2.5 -1 |
```

File: `internal/wasbas/testdata/conformance/qb_file_write_quotes.bas`
```basic
'$DIALECT: QB
' qb_file_write_quotes: WRITE # quotes strings, puts commas between items and ends the line; LINE INPUT # shows the text
OPEN "w.txt" FOR OUTPUT AS #1
a% = 5: b = -2.5: c$ = "hi, there"
WRITE #1, a%, b, c$
WRITE #1,
WRITE #1, "x", 1 / 4
CLOSE #1
OPEN "w.txt" FOR INPUT AS #1
WHILE NOT EOF(1)
    LINE INPUT #1, l$
    PRINT "<"; l$; ">"
WEND
CLOSE #1
```
File: `internal/wasbas/testdata/conformance/qb_file_write_quotes.out`
```text
<5,-2.5,"hi, there">
<>
<"x",.25>
```

File: `internal/wasbas/testdata/conformance/qb_file_print_using.bas`
```basic
'$DIALECT: QB
' qb_file_print_using: PRINT # USING formats like PRINT USING and writes the text to the file
OPEN "u.txt" FOR OUTPUT AS #1
PRINT #1, USING "##.##|"; 3.14159; 2
PRINT #1, USING "[&]"; "ab";
PRINT #1, "!"
CLOSE #1
OPEN "u.txt" FOR INPUT AS #1
LINE INPUT #1, a$
LINE INPUT #1, b$
CLOSE #1
PRINT a$
PRINT b$
```
File: `internal/wasbas/testdata/conformance/qb_file_print_using.out`
```text
 3.14| 2.00|
[ab]!
```

File: `internal/wasbas/testdata/conformance/qb_file_lof_freefile.bas`
```basic
'$DIALECT: QB
' qb_file_lof_freefile: FREEFILE gives the lowest free number; LOF counts UTF-16 units, also while a file is written
f% = FREEFILE
PRINT f%; "free"
OPEN "a.txt" FOR OUTPUT AS f%
PRINT #f%, "abc"
PRINT LOF(f%); FREEFILE; "lof free"
OPEN "b.txt" FOR APPEND AS #2
PRINT FREEFILE; "free"
CLOSE #1
PRINT FREEFILE; "free"
OPEN "a.txt" FOR APPEND AS #1
PRINT #1, "de"
PRINT LOF(1); LOF(2); "lof"
CLOSE
OPEN "a.txt" FOR INPUT AS #3
PRINT LOF(3); EOF(3); "lof eof"
```
File: `internal/wasbas/testdata/conformance/qb_file_lof_freefile.out`
```text
 1 free
 4  2 lof free
 3 free
 1 free
 7  0 lof
 7  0 lof eof
```

File: `internal/wasbas/testdata/conformance/qb_file_kill.bas`
```basic
'$DIALECT: QB
' qb_file_kill: KILL removes a closed file; KILL of an open file raises 55, and a missing file raises 53
ON ERROR GOTO Trap
OPEN "k.txt" FOR OUTPUT AS #1
PRINT #1, "x"
KILL "k.txt"
CLOSE #1
OPEN "K.TXT" FOR INPUT AS #1
PRINT LOF(1); "units"
CLOSE #1
KILL "k.txt"
OPEN "k.txt" FOR INPUT AS #1
KILL "k.txt"
PRINT "done"
END
Trap:
PRINT ERR; "error"
RESUME NEXT
```
File: `internal/wasbas/testdata/conformance/qb_file_kill.out`
```text
 55 error
 2 units
 53 error
 53 error
done
```

File: `internal/wasbas/testdata/conformance/qb_file_errors.bas`
```basic
'$DIALECT: QB
' qb_file_errors: 52 for a number not open or out of range, 55 in use, 54 wrong direction, 64 bad name, 62 past the end
' expect-error: 62 @ 18
ON ERROR GOTO Trap
PRINT #3, "x"
OPEN "e.txt" FOR OUTPUT AS #256
OPEN "e.txt" FOR OUTPUT AS #1
OPEN "f.txt" FOR OUTPUT AS #1
PRINT EOF(1); "eof"
OPEN "my file.txt" FOR OUTPUT AS #2
OPEN "e.txt" FOR INPUT AS #2
CLOSE #1
OPEN "e.txt" FOR INPUT AS #2
PRINT #2, "no"
PRINT LOF(9); "lof"
PRINT "trapped"
ON ERROR GOTO 0
LINE INPUT #2, l$
PRINT "not reached"
END
Trap:
PRINT ERR; "error"
RESUME NEXT
```
File: `internal/wasbas/testdata/conformance/qb_file_errors.out`
```text
 52 error
 52 error
 55 error
 54 error
 64 error
 55 error
 54 error
 52 error
trapped
```

File: `internal/wasbas/testdata/conformance/qb_file_close_all.bas`
```basic
'$DIALECT: QB
' qb_file_close_all: CLOSE with numbers closes those files, CLOSE alone closes the rest; a closed number raises 52
' expect-error: 52 @ 15
OPEN "a.txt" FOR OUTPUT AS #1
OPEN "b.txt" FOR OUTPUT AS #2
OPEN "c.txt" FOR OUTPUT AS #3
PRINT #1, "A": PRINT #2, "B": PRINT #3, "C"
CLOSE #1, 2
PRINT FREEFILE; "free"
CLOSE
CLOSE 9
OPEN "c.txt" FOR INPUT AS #1
LINE INPUT #1, c$
PRINT LOF(1); c$
PRINT #3, "late"
```
File: `internal/wasbas/testdata/conformance/qb_file_close_all.out`
```text
 1 free
 2 C
```

File: `internal/wasbas/testdata/conformance/qb_file_names.bas`
```basic
'$DIALECT: QB
' qb_file_names: names lose outer spaces and compare without case; other characters and a leading dot raise 64
ON ERROR GOTO Trap
OPEN " Notes.TXT " FOR OUTPUT AS #1
PRINT #1, "kept"
CLOSE #1
OPEN "NOTES.txt" FOR INPUT AS #1
LINE INPUT #1, a$
PRINT a$
CLOSE #1
FOR i% = 1 TO 4
    READ n$
    ok% = -1
    OPEN n$ FOR OUTPUT AS #2
    IF ok% THEN PRINT n$; " ok"
    CLOSE #2
NEXT i%
END
Trap:
PRINT ERR; "for "; n$
ok% = 0
RESUME NEXT
DATA "a-b_c.1", ".hidden", "x y", "dir/x"
```
File: `internal/wasbas/testdata/conformance/qb_file_names.out`
```text
kept
a-b_c.1 ok
 64 for .hidden
 64 for x y
 64 for dir/x
```

File: `internal/wasbas/testdata/conformance/io_save_data.bas`
```basic
' io_save_data: SaveData keeps a text under a case-sensitive key, LoadData reads it ("" when missing), DeleteData removes it
SaveData "best", "42"
SaveData "Best", "case"
Print LoadData("best") & "|" & LoadData("Best") & "|" & LoadData("none") & "|"
SaveData "best", "43"
DeleteData "Best"
DeleteData "never"
Print LoadData("best") & "|" & LoadData("Best") & "|"
Dim score As Integer = CInt(Val(LoadData("best"))) + 1
SaveData "best", "" & score
Print "best=" & LoadData("best")
```
File: `internal/wasbas/testdata/conformance/io_save_data.out`
```text
42|case||
43||
best=44
```

File: `internal/wasbas/testdata/conformance/io_save_errors.bas`
```basic
' io_save_errors: a key needs 1 to 64 units (error 5), a store past 1 048 576 units raises 61, DeleteData checks its key
' expect-error: 5 @ 16
Sub Keep(k As String, v As String)
    Try
        SaveData k, v
        Print "saved " & Len(k) & " " & Len(LoadData(k))
    Catch e As RuntimeError
        Print "error " & e.Number & " " & e.Message
    End Try
End Sub
Keep("", "x")
Keep(String(64, "k"), "x")
Keep(String(65, "k"), "x")
Keep("big", Space(1048576))
DeleteData String(64, "k")
DeleteData ""
Print "not reached"
```
File: `internal/wasbas/testdata/conformance/io_save_errors.out`
```text
error 5 Illegal function call
saved 64 1
error 5 Illegal function call
error 61 Disk full
```

- [ ] **Step 4: Update the pinned tests**

Edit: `internal/wasbas/builtins/builtins_test.go`
Old:
```go
const p4bOrder = "CByte CSByte CShort CUShort Point Erl"
```
New:
```go
const p4bOrder = "CByte CSByte CShort CUShort Point Eof Lof FreeFile SaveData LoadData DeleteData Erl"
```

Edit: `internal/wasbas/builtins/builtins_test.go`
Old:
```go
	cats := map[string]bool{"string": true, "math": true, "console": true, "array": true, "data": true, "control": true, "constant": true, "graphics": true, "input": true, "sound": true}
```
New:
```go
	cats := map[string]bool{"string": true, "math": true, "console": true, "array": true, "data": true, "control": true, "constant": true, "graphics": true, "input": true, "sound": true, "storage": true}
```

Edit: `internal/wasbas/builtins/builtins_test.go`
Old:
```go
		if imp.Phase == 3 {
			known[imp.Module+"."+imp.Name] = true
```
New:
```go
		if imp.Phase == 3 || imp.Module == "wb_io" {
			known[imp.Module+"."+imp.Name] = true
```

Edit: `internal/wasbas/sema/coverage_test.go`
Old:
```go
// pending lists the P4c codes whose sema expectations arrive with later tasks
// (P4b Part 0 section 10.1): F2 removes WB4105, and J2 removes WB4102 and
// deletes the set.
var pending = map[diag.Code]bool{"WB4102": true}

// TestCoverage requires every WB1-WB4 catalog code to appear in an expectation
// of some testdata/sema program (Part 0 section 8.2), except the pending ones.
func TestCoverage(t *testing.T) {
```
New:
```go
// TestCoverage requires every WB1-WB4 catalog code to appear in an expectation
// of some testdata/sema program (Part 0 section 8.2).
func TestCoverage(t *testing.T) {
```

Edit: `internal/wasbas/sema/coverage_test.go`
Old:
```go
		if needsExpect(e.Code) && !seen[e.Code] && !pending[e.Code] {
```
New:
```go
		if needsExpect(e.Code) && !seen[e.Code] {
```

- [ ] **Step 5: Run the tests and see them fail**

```bash
go test ./internal/wasbas/builtins/ ./internal/wasbas/sema/ -run '(?i)(TestTableOrder|TestExpect|TestCoverage)' -count=1
go test ./internal/wasbas/conformance/ -run 'TestConformance/cases/(qb_file_|io_save_)' -count=1
```
Expected: FAIL.
- builtins: `All =` lacks `Eof … DeleteData`.
- sema: `qb_files.bas` reports WB4001 for the file statements and unknown names for the storage builtins, not the expected codes. TestCoverage passes.
- conformance: all 12 cases fail with compile errors.

- [ ] **Step 6: Add the AST nodes**

Edit: `internal/wasbas/ast/qb.go`
Old:
```go
	Proc   string // e.g. "__QbLine"
	Args   []Expr
}
```
New:
```go
	Proc   string // e.g. "__QbLine"
	Args   []Expr
}

// OpenStmt is OPEN name FOR mode AS [#]number (QB, P4c J2). Mode is the
// wb_io.open mode: 1 INPUT, 2 OUTPUT, 3 APPEND.
type OpenStmt struct {
	Base
	Name   Expr
	Mode   int
	Number Expr
}

// CloseStmt is CLOSE [[#]n {, [#]n}] (QB, P4c J2). No Numbers closes every
// file.
type CloseStmt struct {
	Base
	Numbers []Expr
}

// KillStmt is KILL name (QB, P4c J2).
type KillStmt struct {
	Base
	Name Expr
}
```

Edit: `internal/wasbas/ast/qb.go`
Old:
```go
func (*QBCallStmt) stmtNode() {}
```
New:
```go
func (*QBCallStmt) stmtNode() {}

func (*OpenStmt) stmtNode() {}

func (*CloseStmt) stmtNode() {}

func (*KillStmt) stmtNode() {}
```

Edit: `internal/wasbas/ast/qb.go`
Old:
```go
	case *QBCallStmt:
		each(n.Args, f)
	}
}
```
New:
```go
	case *QBCallStmt:
		each(n.Args, f)
	case *OpenStmt:
		Inspect(n.Name, f)
		Inspect(n.Number, f)
	case *CloseStmt:
		each(n.Numbers, f)
	case *KillStmt:
		Inspect(n.Name, f)
	}
}
```

`Clone` and `Fprint` work by reflection, so they need no change.

- [ ] **Step 7: Parse the file statements**

File: `internal/wasbas/parser/qb_files.go`
```go
package parser

import (
	"strings"

	"aurago/internal/wasbas/ast"
	"aurago/internal/wasbas/lexer"
)

// The QB file statements of P4c Part J (J.12). OPEN, CLOSE and KILL are
// qbStmtWords entries; PRINT #, INPUT #, LINE INPUT # and WRITE # reach
// fileStmt (qb_stmt.go) from their statement parsers. The forms WasBas lacks
// are WB4102 at the statement word: FOR RANDOM or BINARY, an ACCESS, SHARED
// or LOCK clause, LEN =, the legacy OPEN mode, #n, name, and a literal file
// name with ':' (a DOS device or drive). GET, PUT, FIELD, LSET, RSET, SEEK,
// LOCK, UNLOCK and the record functions are qbwords entries with that code.
func init() {
	qbStmtWords["open"] = parseOpen
	qbStmtWords["close"] = parseClose
	qbStmtWords["close#"] = parseClose
	qbStmtWords["kill"] = parseKill
	qbStmtWords["write#"] = parseWriteFile
}

// fileUnsupported reports the file form feature that WasBas lacks (WB4102)
// at the word t and skips the statement.
func (p *parser) fileUnsupported(t lexer.Token, feature string) ast.Stmt {
	p.errorAt(t.Span, "WB4102", "feature", feature)
	return p.skipBad(t)
}

// fileMode is the wb_io.open mode of the word after FOR: 1 INPUT, 2 OUTPUT,
// 3 APPEND, or 0.
func fileMode(t lexer.Token) int {
	switch {
	case t.Kind == lexer.INPUT:
		return 1
	case isWord(t, "output"):
		return 2
	case isWord(t, "append"):
		return 3
	}
	return 0
}

// deviceName reports a literal file name with ':' after the word t and
// returns its WB4102 feature, such as OPEN "COM1:".
func deviceName(t lexer.Token, name ast.Expr) (string, bool) {
	lit, ok := name.(*ast.StringLit)
	if !ok || !strings.Contains(lit.Value, ":") {
		return "", false
	}
	return strings.ToUpper(t.Text) + " \"" + lit.Value + "\"", true
}

// parseOpen parses OPEN name FOR INPUT|OUTPUT|APPEND AS [#]n.
func parseOpen(p *parser) ast.Stmt {
	t := p.next()
	s := &ast.OpenStmt{Name: p.parseExpr()}
	if p.kind() == lexer.COMMA {
		return p.fileUnsupported(t, "OPEN mode, #n, name")
	}
	if _, ok := p.expect(lexer.FOR, "'For'"); !ok {
		return p.skipBad(t)
	}
	m := p.cur()
	if s.Mode = fileMode(m); s.Mode == 0 {
		if isWord(m, "random") || isWord(m, "binary") {
			return p.fileUnsupported(t, "FOR "+strings.ToUpper(m.Text))
		}
		p.errorAt(m.Span, "WB1010", "expected", "INPUT, OUTPUT or APPEND", "found", describe(m))
		return p.skipBad(t)
	}
	p.next()
	if c := p.cur(); isWord(c, "access") || isWord(c, "lock") || c.Kind == lexer.SHARED {
		return p.fileUnsupported(t, strings.ToUpper(c.Text))
	}
	if _, ok := p.expect(lexer.AS, "'As'"); !ok {
		return p.skipBad(t)
	}
	p.got(lexer.HASH)
	s.Number = p.parseExpr()
	if isWord(p.cur(), "len") {
		return p.fileUnsupported(t, "LEN =")
	}
	if feature, ok := deviceName(t, s.Name); ok {
		return p.fileUnsupported(t, feature)
	}
	s.S = p.span(t.Span.Start)
	return s
}

// parseClose parses CLOSE [[#]n {, [#]n}]; CLOSE alone closes every file.
// "CLOSE#1" is the word CLOSE with the suffix '#', then the number.
func parseClose(p *parser) ast.Stmt {
	t := p.next()
	s := &ast.CloseStmt{}
	for !p.isEOS() {
		p.got(lexer.HASH)
		s.Numbers = append(s.Numbers, p.parseExpr())
		if !p.got(lexer.COMMA) {
			break
		}
	}
	s.S = p.span(t.Span.Start)
	return s
}

// parseKill parses KILL name.
func parseKill(p *parser) ast.Stmt {
	t := p.next()
	s := &ast.KillStmt{Name: p.parseExpr()}
	if feature, ok := deviceName(t, s.Name); ok {
		return p.fileUnsupported(t, feature)
	}
	s.S = p.span(t.Span.Start)
	return s
}

// parseWriteFile parses WRITE#n, items: the word WRITE with the suffix '#'.
func parseWriteFile(p *parser) ast.Stmt {
	t := p.next()
	return p.fileStmt(t, "WRITE #")
}

// fileInput parses the targets of INPUT #n, (no prompt).
func (p *parser) fileInput(t lexer.Token, file ast.Expr) ast.Stmt {
	s := &ast.InputStmt{File: file}
	s.Targets = append(s.Targets, p.parseTarget())
	for p.got(lexer.COMMA) {
		s.Targets = append(s.Targets, p.parseTarget())
	}
	s.S = p.span(t.Span.Start)
	return s
}

// fileLineInput parses the target of LINE INPUT #n,.
func (p *parser) fileLineInput(t lexer.Token, file ast.Expr) ast.Stmt {
	s := &ast.LineInputStmt{File: file, Target: p.parseTarget()}
	s.S = p.span(t.Span.Start)
	return s
}

// fileWrite parses the items of WRITE #n, [items].
func (p *parser) fileWrite(t lexer.Token, file ast.Expr) ast.Stmt {
	s := &ast.WriteStmt{File: file}
	if !p.isEOS() {
		s.Items = append(s.Items, p.parseExpr())
		for p.got(lexer.COMMA) {
			s.Items = append(s.Items, p.parseExpr())
		}
	}
	s.S = p.span(t.Span.Start)
	return s
}
```

Edit: `internal/wasbas/parser/qb_stmt.go`
Old:
```go
// fileStmt rejects PRINT #, INPUT #, WRITE # and LINE INPUT # until P4c
// (§4.10). t is the statement's first token; the current token is the HASH.
func (p *parser) fileStmt(t lexer.Token, feature string) ast.Stmt {
	p.errorAt(t.Span, "WB4001", "feature", feature)
	return p.skipBad(t)
}
```
New:
```go
// fileStmt parses the file forms PRINT #, INPUT #, LINE INPUT # and WRITE #
// (P4c J2, J.12; the forms are in qb_files.go): the number and its comma,
// then the rest of the form. t is the statement's first token; the current
// token is the HASH, or the number after the word WRITE#. feature names the
// form.
func (p *parser) fileStmt(t lexer.Token, feature string) ast.Stmt {
	p.got(lexer.HASH)
	file := p.parseExpr()
	if _, ok := p.expect(lexer.COMMA, "','"); !ok {
		return p.skipBad(t)
	}
	switch feature {
	case "PRINT #":
		return p.printRest(t, &ast.PrintStmt{File: file})
	case "INPUT #":
		return p.fileInput(t, file)
	case "LINE INPUT #":
		return p.fileLineInput(t, file)
	}
	return p.fileWrite(t, file)
}
```

Edit: `internal/wasbas/parser/stmt.go`
Old:
```go
		return p.fileStmt(t, "PRINT #")
	}
	if p.qb && isWord(p.cur(), "using") {
```
New:
```go
		return p.fileStmt(t, "PRINT #")
	}
	return p.printRest(t, s)
}

// printRest parses the items of a Print, and PRINT USING in a QB file. t is
// PRINT; s carries the file of PRINT # (P4c J2).
func (p *parser) printRest(t lexer.Token, s *ast.PrintStmt) ast.Stmt {
	if p.qb && isWord(p.cur(), "using") {
```

The rest of the old `parsePrint` body (the item loop, `s.S` and `return s`) now closes `printRest`.

- [ ] **Step 8: Update the qbwords table**

The F2 lines `add(statements, later, "SOUND", "PLAY")` and `"common", …, "key"}` are H1's anchors, so they stay as they are.

Edit: `internal/wasbas/qbwords/qbwords.go`
Old:
```go
	hardware = "WB4101"
```
New:
```go
	hardware = "WB4101"
	files    = "WB4102"
```

Edit: `internal/wasbas/qbwords/qbwords.go`
Old:
```go
	add(statements, later, "OPEN", "CLOSE", "KILL", "GET", "PUT", "FIELD", "LSET", "RSET", "SEEK", "LOCK", "UNLOCK")
```
New:
```go
	// The file forms of P4c that WasBas does not support (WB4102); OPEN, CLOSE
	// and KILL are parser statements (P4c J2).
	add(statements, files, "GET", "PUT", "FIELD", "LSET", "RSET", "SEEK", "LOCK", "UNLOCK")
```

Edit: `internal/wasbas/qbwords/qbwords.go`
Old:
```go
	// "WRITE#1" lexes as the name WRITE with the suffix '#'; so do the other file words.
	for _, w := range []string{"CLOSE", "GET", "PUT", "FIELD", "SEEK", "LOCK", "UNLOCK", "WRITE"} {
		statements[strings.ToLower(w)+"#"] = Word{later, w + " #"}
	}
	add(names, later, "EOF", "LOF", "FREEFILE", "LOC", "MKI$", "MKL$", "MKS$", "MKD$",
		"CVI", "CVL", "CVS", "CVD")
```
New:
```go
	// "GET#1" lexes as the name GET with the suffix '#'; so do the other file
	// words. CLOSE# and WRITE# are parser statements.
	for _, w := range []string{"GET", "PUT", "FIELD", "SEEK", "LOCK", "UNLOCK"} {
		statements[strings.ToLower(w)+"#"] = Word{files, w + " #"}
	}
	add(names, files, "LOC", "MKI$", "MKL$", "MKS$", "MKD$", "CVI", "CVL", "CVS", "CVD")
```

Edit: `internal/wasbas/qbwords/qbwords.go`
Old:
```go
	out = append(out, "screen", "pset", "preset", "circle", "paint", "draw", "palette") // P4c F2
```
New:
```go
	out = append(out, "screen", "pset", "preset", "circle", "paint", "draw", "palette") // P4c F2
	out = append(out, "open", "close", "kill")
```
J2's line has no trailing comment (CR-J11), so gofmt keeps F2's line as it is.

- [ ] **Step 9: Add the storage builtins**

File: `internal/wasbas/builtins/storage.go`
```go
package builtins

// storageFn makes a P4c storage builtin (Part J, J.12): category "storage",
// Phase 4, and a Sub when o returns nothing. qbOnly hides it outside QB files
// (EOF, LOF and FREEFILE); SaveData, LoadData and DeleteData exist in both
// dialects. Every overload binds a wb_io row (P4c Part 0 section 8.2).
func storageFn(name, doc string, qbOnly bool, o Overload) *Builtin {
	b := fn(name, "storage", doc, nil, o)
	if o.Result == tV {
		b.Kind = SubKind
	}
	b.Phase = 4
	b.QBOnly = qbOnly
	return b
}
```

Edit: `internal/wasbas/builtins/qb.go`
Old:
```go
		point,
		erl,
	}
```
New:
```go
		point,
		storageFn("Eof", "Returns -1 when the INPUT file n is at its end, else 0.", true, withStmt(ov(BindHost, "wb_io.eof", tI, arg("n", tI)))),
		storageFn("Lof", "Returns the length of the open file n in UTF-16 units.", true, withStmt(ov(BindHost, "wb_io.lof", tI, arg("n", tI)))),
		storageFn("FreeFile", "Returns the lowest file number from 1 to 255 that is not open.", true, withStmt(ov(BindHost, "wb_io.freefile", tI))),
		storageFn("SaveData", "Stores the text value under key (1 to 64 characters) in the program's store.", false, withStmt(ov(BindHost, "wb_io.save_data", tV, arg("key", tStr), arg("value", tStr)))),
		storageFn("LoadData", "Returns the text stored under key, or an empty String when there is none.", false, ov(BindHost, "wb_io.load_data", tStr, arg("key", tStr))),
		storageFn("DeleteData", "Removes key and its text from the program's store; a missing key is no error.", false, withStmt(ov(BindHost, "wb_io.delete_data", tV, arg("key", tStr)))),
		erl,
	}
```
The Stmt flags match rows 86–92: every row is Stmt except `load_data`. The lower `TestBuiltinBindings` checks this.

- [ ] **Step 10: Check the file statements in sema**

File: `internal/wasbas/sema/qb_files.go`
```go
package sema

import (
	"aurago/internal/wasbas/ast"
	"aurago/internal/wasbas/types"
)

// The QB file statements of P4c Part J (J.12): OPEN, CLOSE and KILL here. The
// file numbers of PRINT #, INPUT #, LINE INPUT # and WRITE # are checked with
// their statements. A file number converts to Integer like an ON index
// (qbInt); a file name must be a String (WB2101 otherwise).

func init() { stmtHandlers = append(stmtHandlers, (*checker).qbFileStmt) }

// qbFileStmt checks OPEN, CLOSE and KILL.
func (c *checker) qbFileStmt(s ast.Stmt) bool {
	switch s := s.(type) {
	case *ast.OpenStmt:
		c.qbFileName(s.Name)
		c.qbInt(s.Number)
	case *ast.CloseStmt:
		for _, n := range s.Numbers {
			c.qbInt(n)
		}
	case *ast.KillStmt:
		c.qbFileName(s.Name)
	default:
		return false
	}
	return true
}

// qbFileName checks a file name and records its conversion to String.
func (c *checker) qbFileName(e ast.Expr) {
	if t := c.expr(e); t != nil {
		c.coerce(e, t, types.TString, ctxConvert)
	}
}
```

Edit: `internal/wasbas/sema/stmts.go`
Old:
```go
	case *ast.InputStmt:
		if s.Prompt != nil {
```
New:
```go
	case *ast.InputStmt:
		c.qbInt(s.File) // INPUT # (P4c J2)
		if s.Prompt != nil {
```

Edit: `internal/wasbas/sema/stmts.go`
Old:
```go
func (c *checker) lineInput(s *ast.LineInputStmt) {
	if s.Prompt != nil {
```
New:
```go
func (c *checker) lineInput(s *ast.LineInputStmt) {
	c.qbInt(s.File) // LINE INPUT # (P4c J2)
	if s.Prompt != nil {
```

Edit: `internal/wasbas/sema/qb_stmts.go`
Old:
```go
	case *ast.WriteStmt:
		// File is nil in P4b; J2 checks WRITE #.
```
New:
```go
	case *ast.WriteStmt:
		c.qbInt(s.File)
```

Edit: `internal/wasbas/sema/qb_stmts.go`
Old:
```go
// printUsing types the PRINT USING format as String (B.4). The items are
// checked by printStmt as for every Print. PRINT # (File) is J2's.
func (c *checker) printUsing(s *ast.PrintStmt) {
	if s.Using == nil {
```
New:
```go
// printUsing converts the PRINT # file number to Integer (P4c J2) and types
// the PRINT USING format as String (B.4). The items are checked by printStmt
// as for every Print.
func (c *checker) printUsing(s *ast.PrintStmt) {
	c.qbInt(s.File)
	if s.Using == nil {
```

- [ ] **Step 11: Lower the file statements**

File: `internal/wasbas/lower/qb_files.go`
```go
package lower

import (
	"aurago/internal/wasbas/ast"
	"aurago/internal/wasbas/ir"
	"aurago/internal/wasbas/types"
)

// The QB file statements of P4c Part J (J.12). Each one calls the wb_io rows
// of the program's store. The rows with a statement id raise their errors at
// the statement (J.5); in catchable mode host() adds the error test. PRINT #,
// WRITE #, INPUT # and LINE INPUT # evaluate the file number first.

// openStmt lowers OPEN name FOR mode AS n.
func (fs *fnState) openStmt(s *ast.OpenStmt) {
	name := fs.strValue(s.Name)
	n := fs.intExpr(s.Number)
	fs.host("wb_io.open", name, fs.i32(int64(s.Mode)), n, fs.stmtVal())
}

// closeStmt lowers CLOSE: without numbers it closes every file (wb_io.close 0).
func (fs *fnState) closeStmt(s *ast.CloseStmt) {
	if len(s.Numbers) == 0 {
		fs.host("wb_io.close", fs.i32(0))
		return
	}
	for _, e := range s.Numbers {
		fs.host("wb_io.close", fs.intExpr(e))
	}
}

// killStmt lowers KILL name.
func (fs *fnState) killStmt(s *ast.KillStmt) {
	fs.host("wb_io.kill", fs.strValue(s.Name), fs.stmtVal())
}

// strValue evaluates e as a String.
func (fs *fnState) strValue(e ast.Expr) *ir.Value {
	v, t := fs.exprT(e)
	return fs.convert(v, t, types.TString)
}

// fileOut returns the writer of PRINT # and WRITE #: each call appends its
// text to file n with wb_io.write.
func (fs *fnState) fileOut(n *ir.Value) func(*ir.Value) {
	return func(v *ir.Value) { fs.host("wb_io.write", n, v, fs.stmtVal()) }
}

// filePrint lowers PRINT #n: the pieces of a PRINT in a QB file, each one a
// wb_io.write; a comma is wb_io.zone, and the line ends with LF unless the
// list ends with ';' or ','. PRINT # USING goes through printUsing.
func (fs *fnState) filePrint(s *ast.PrintStmt) {
	n := fs.intExpr(s.File)
	out := fs.fileOut(n)
	if s.Using != nil {
		fs.printUsing(s, out)
		return
	}
	newline := true
	for _, item := range s.Items {
		if item.Value != nil {
			out(fs.filePiece(item.Value))
		}
		switch item.Sep {
		case ';':
			newline = false
		case ',':
			fs.host("wb_io.zone", n, fs.stmtVal())
			newline = false
		default:
			newline = true
		}
	}
	if newline {
		out(fs.strConst("\n"))
	}
}

// filePiece is the PRINT text of one value in a QB file, as printValue makes
// it: a number with its sign space and a trailing space, anything else as
// toStr.
func (fs *fnState) filePiece(e ast.Expr) *ir.Value {
	v, t := fs.exprT(e)
	if types.IsNumeric(t) {
		num := fs.rt("rt_str_print_num", fs.qbNumText(v, t))
		return fs.rt("rt_str_concat", num, fs.strConst(" "))
	}
	return fs.toStr(v, t)
}

// fileWrite lowers WRITE #n: the line of writeStmt (strings in quotes,
// numbers as qbNumText, commas between the items, then LF), built with
// rt_str_concat and written with one wb_io.write.
func (fs *fnState) fileWrite(s *ast.WriteStmt) {
	n := fs.intExpr(s.File)
	cat := func(a, b *ir.Value) *ir.Value { return fs.rt("rt_str_concat", a, b) }
	text := fs.strConst("")
	for i, e := range s.Items {
		if i > 0 {
			text = cat(text, fs.strConst(","))
		}
		v, t := fs.exprT(e)
		switch {
		case isStrKind(t):
			q := fs.strConst("\"")
			text = cat(cat(cat(text, q), fs.toStr(v, t)), q)
		case types.IsNumeric(t):
			text = cat(text, fs.qbNumText(v, t))
		default:
			text = cat(text, fs.toStr(v, t))
		}
	}
	fs.fileOut(n)(cat(text, fs.strConst("\n")))
}

// fileInput lowers INPUT #n, targets: one wb_io.read_item per target, numeric
// (1) for a number target, which converts the item like Val (P0-21).
func (fs *fnState) fileInput(s *ast.InputStmt) {
	n := fs.intExpr(s.File)
	for _, target := range s.Targets {
		lv := fs.lvalue(target)
		if isStrKind(lv.t) {
			item := fs.host("wb_io.read_item", n, fs.i32(0), fs.stmtVal())
			lv.store(fs.convert(item, types.TString, lv.t))
			continue
		}
		item := fs.host("wb_io.read_item", n, fs.i32(1), fs.stmtVal())
		lv.store(fs.convert(fs.host("wb.parse_f64", item), types.TDouble, lv.t))
	}
}

// fileLineInput lowers LINE INPUT #n, target (wb_io.read_line).
func (fs *fnState) fileLineInput(s *ast.LineInputStmt) {
	n := fs.intExpr(s.File)
	line := fs.host("wb_io.read_line", n, fs.stmtVal())
	lv := fs.lvalue(s.Target)
	lv.store(fs.convert(line, types.TString, lv.t))
}
```

Edit: `internal/wasbas/lower/stmt.go`
Old:
```go
	if s.Using != nil {
		fs.printUsing(s) // PRINT USING: qb_using.go
		return
	}
	if s.File != nil {
		panic(internalf("file output is not lowered"))
	}
```
New:
```go
	if s.File != nil {
		fs.filePrint(s) // PRINT #: qb_files.go
		return
	}
	if s.Using != nil {
		fs.printUsing(s, func(v *ir.Value) { fs.printStr(s, v) }) // PRINT USING: qb_using.go
		return
	}
```

Edit: `internal/wasbas/lower/qb_using.go`
Old:
```go
import (
	"aurago/internal/wasbas/ast"
	"aurago/internal/wasbas/types"
)
```
New:
```go
import (
	"aurago/internal/wasbas/ast"
	"aurago/internal/wasbas/ir"
	"aurago/internal/wasbas/types"
)
```

Edit: `internal/wasbas/lower/qb_using.go`
Old:
```go
// suppresses the newline. All text goes out through printStr (P4b §7.2).
// PRINT # USING is J2's.
func (fs *fnState) printUsing(s *ast.PrintStmt) {
	if s.File != nil {
		panic(internalf("file output is not lowered"))
	}
	fv, ft := fs.exprT(s.Using)
```
New:
```go
// suppresses the newline. Every piece goes to out: printStr on the console
// (P4b §7.2), wb_io.write for PRINT # USING (P4c J2).
func (fs *fnState) printUsing(s *ast.PrintStmt, out func(*ir.Value)) {
	fv, ft := fs.exprT(s.Using)
```

Edit: `internal/wasbas/lower/qb_using.go`
Old:
```go
		if kind == usingString {
			fs.printStr(s, fs.callFunc(fs.l.preludeFunc("qb", "__QbUsingStr"), u, fs.convert(v, t, types.TString)))
		} else {
			fs.printStr(s, fs.callFunc(fs.l.preludeFunc("qb", "__QbUsingNum"), u, fs.convert(v, t, types.TDouble)))
		}
		newline = item.Sep == 0
	}
	fs.printStr(s, fs.callFunc(fs.l.preludeFunc("qb", "__QbUsingEnd"), u))
	if newline {
		fs.printStr(s, fs.strConst("\n"))
	}
}
```
New:
```go
		if kind == usingString {
			out(fs.callFunc(fs.l.preludeFunc("qb", "__QbUsingStr"), u, fs.convert(v, t, types.TString)))
		} else {
			out(fs.callFunc(fs.l.preludeFunc("qb", "__QbUsingNum"), u, fs.convert(v, t, types.TDouble)))
		}
		newline = item.Sep == 0
	}
	out(fs.callFunc(fs.l.preludeFunc("qb", "__QbUsingEnd"), u))
	if newline {
		out(fs.strConst("\n"))
	}
}
```

Edit: `internal/wasbas/lower/io.go`
Old:
```go
func (fs *fnState) input(s *ast.InputStmt) {
```
New:
```go
func (fs *fnState) input(s *ast.InputStmt) {
	if s.File != nil {
		fs.fileInput(s) // INPUT #: qb_files.go
		return
	}
```

Edit: `internal/wasbas/lower/io.go`
Old:
```go
func (fs *fnState) lineInput(s *ast.LineInputStmt) {
```
New:
```go
func (fs *fnState) lineInput(s *ast.LineInputStmt) {
	if s.File != nil {
		fs.fileLineInput(s) // LINE INPUT #: qb_files.go
		return
	}
```

Edit: `internal/wasbas/lower/qb_stmts.go`
Old:
```go
	case *ast.WriteStmt:
		fs.writeStmt(s)
```
New:
```go
	case *ast.WriteStmt:
		fs.writeStmt(s)
	case *ast.OpenStmt:
		fs.openStmt(s)
	case *ast.CloseStmt:
		fs.closeStmt(s)
	case *ast.KillStmt:
		fs.killStmt(s)
```

Edit: `internal/wasbas/lower/qb_stmts.go`
Old:
```go
// WRITE # is J2's.
func (fs *fnState) writeStmt(s *ast.WriteStmt) {
	if s.File != nil {
		panic(internalf("file output is not lowered"))
	}
```
New:
```go
// WRITE # goes to fileWrite (qb_files.go).
func (fs *fnState) writeStmt(s *ast.WriteStmt) {
	if s.File != nil {
		fs.fileWrite(s)
		return
	}
```

- [ ] **Step 12: Generate the parse golden and review it**

```bash
go test ./internal/wasbas/parser -run 'TestParseGoldens/qb_files$' -update -count=1
```
Expected: `ok  aurago/internal/wasbas/parser`, and `internal/wasbas/testdata/parse/qb_files.ast` is written.

Open `qb_files.ast` and check it against this list. On any mismatch, fix the parser, not the golden.
- **Lines 3–5 are OpenStmt nodes:**

  | Line | Mode | Name | Number |
  |---|---|---|---|
  | 3 | `mode=2` | StringLit `a.txt` | IntLit 1 |
  | 4 | `mode=1` | Ident `f` with suffix `$` | IntLit 2 |
  | 5 | `mode=3` | StringLit `b` | Ident `n` with suffix `%` |

- **Lines 6–8 are PrintStmt nodes with `File:` IntLit 1:**
  - line 6 has three items with the separators `,`, `;` and `;`;
  - line 7 has `Using:` StringLit `##` and one item;
  - line 8 has no items.
- **Lines 9–10 are WriteStmt nodes with `File:`:** two items on line 9, one item (3) on line 10.
- **Lines 11–12:** line 11 is an InputStmt with `File:` and two targets and no prompt; line 12 is a LineInputStmt with `File:` and the target `l$`.
- **Lines 13–15 are CloseStmt nodes:** line 13 has no children; line 14 has `Numbers:` 1 and 2; line 15 has `Numbers:` 3.
- **Line 16** is a KillStmt with `Name:` StringLit `a.txt`.
- **Line 17** is an AssignStmt whose value adds the calls `EOF(2)` and `LOF(2)` and the name `FREEFILE`.
- **Lines 18–28** are BadStmt nodes.
- **The diagnostics are exactly these, in this order:**
  - WB4102 at:
    - 18:1 'FOR RANDOM'
    - 19:1 'FOR BINARY'
    - 20:1 'ACCESS'
    - 21:1 'SHARED'
    - 22:1 'LEN ='
    - 23:1 'OPEN mode, #n, name'
    - 24:1 'OPEN "COM1:"'
    - 25:1 'KILL "a:b"'
    - 26:1 'GET'
    - 27:1 'LSET'
  - WB1010 at 28:14 (expected INPUT, OUTPUT or APPEND).

- [ ] **Step 13: Run the package tests and see them pass**

```bash
go test ./internal/wasbas/ast/ ./internal/wasbas/parser/ ./internal/wasbas/builtins/ ./internal/wasbas/sema/ ./internal/wasbas/lower/ ./internal/wasbas/reference/ -count=1
```
Expected: six `ok` lines. If a sema expectation or a lower test fails, fix the code, not the test.

- [ ] **Step 14: Run the conformance corpus in Go and in Node**

```bash
go test ./internal/wasbas/conformance/ -count=1
npm run test:wasbas
```
Expected:
- `ok  aurago/internal/wasbas/conformance`. The 12 new cases pass at L0, L1, L2-ide-chaos1..3 and L2-release, and build for all three profiles.
- `npm run test:wasbas` exits 0.

**If a case fails in only one host,** the Go and JS mirrors of J1 disagree. Compare the step against `TestMachineStorage` and the "wb_io keeps the store" check, and fix the host.

**If a case fails in both hosts,** compare the output with J.7, then with the lowering here.

- [ ] **Step 15: Generate the handbook HTML**

```bash
node scripts/wasbas-manual/build.mjs --html-only
```
Expected: exit 0. Files under `ui/wasbas-manual/` change, because the reference data now lists the six storage builtins.

- [ ] **Step 16: Run the handbook tests**

```bash
go test ./internal/wasbas/manual -run '(?i)(TestFresh|TestCoverage)' -count=1
```
Expected: `ok  aurago/internal/wasbas/manual`. Coverage is partial (F0), so the new names are only logged:
- `eof`, `lof`, `freefile`, `savedata`, `loaddata`, `deletedata`;
- `open`, `close`, `kill`.

- [ ] **Step 17: Check the formatting**

```bash
gofmt -l internal/wasbas/ast internal/wasbas/parser internal/wasbas/qbwords internal/wasbas/builtins internal/wasbas/sema internal/wasbas/lower
```
Expected: no output.

- [ ] **Step 18: Analyze the graph changes**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .
```
Expected: the report does not say `partial: true` or `truncated: true`; if it does, run it again.

**Changed symbols:**
- parser: `fileStmt`, `parsePrint`
- ast: `inspectQB`
- qbwords: `init`, `Statements`
- builtins: `qbBuiltins`
- sema: `execStmt`, `lineInput`, `qbStmt`, `printUsing`
- lower: `print`, `printUsing`, `writeStmt`, `qbStmt`, `input`, `lineInput`
- tests: `p4bOrder`, `TestRegistryInvariants`, the sema `TestCoverage`

**Removed:** the sema `pending` var.

**New symbols:**
- ast: `OpenStmt`, `CloseStmt`, `KillStmt`
- parser: `parseOpen`, `parseClose`, `parseKill`, `parseWriteFile`, `fileUnsupported`, `fileMode`, `deviceName`, `fileInput`, `fileLineInput`, `fileWrite`, `printRest`
- builtins: `storageFn`
- sema: `qbFileStmt`, `qbFileName`
- lower: `openStmt`, `closeStmt`, `killStmt`, `strValue`, `fileOut`, `filePrint`, `filePiece`, `fileWrite`, `fileInput`, `fileLineInput`

Changes outside this task's paths belong to other sessions. Leave them alone.

- [ ] **Step 19: Commit**

```bash
bash C:/disposable/wasbas/commit-paths.sh -m "feat(wasbas): QB text files (OPEN, CLOSE, KILL, PRINT #, WRITE #, INPUT #, LINE INPUT #), EOF, LOF, FREEFILE and SaveData/LoadData/DeleteData" -- internal/wasbas/ast/qb.go internal/wasbas/parser/qb_files.go internal/wasbas/parser/qb_stmt.go internal/wasbas/parser/stmt.go internal/wasbas/qbwords/qbwords.go internal/wasbas/builtins/storage.go internal/wasbas/builtins/qb.go internal/wasbas/builtins/builtins_test.go internal/wasbas/sema/qb_files.go internal/wasbas/sema/stmts.go internal/wasbas/sema/qb_stmts.go internal/wasbas/sema/coverage_test.go internal/wasbas/lower/qb_files.go internal/wasbas/lower/stmt.go internal/wasbas/lower/io.go internal/wasbas/lower/qb_stmts.go internal/wasbas/lower/qb_using.go internal/wasbas/testdata/parse/qb_files.bas internal/wasbas/testdata/parse/qb_files.ast internal/wasbas/testdata/sema/qb_files.bas internal/wasbas/testdata/conformance/{qb_file_print_input,qb_file_append,qb_file_input_items,qb_file_write_quotes,qb_file_print_using,qb_file_lof_freefile,qb_file_kill,qb_file_errors,qb_file_close_all,qb_file_names,io_save_data,io_save_errors}.{bas,out} $(git status --porcelain --untracked-files=all -- ui/wasbas-manual | cut -c4-)
```
Expected: one commit on main with these 44 paths plus the regenerated `ui/wasbas-manual` files.

---

## Part 0 change requests from Task J2

- **CR-J11 (F.4 `Statements()` anchor, gofmt).**
  - *Change:* J2 inserts `	out = append(out, "open", "close", "kill")` after F2's `// P4c F2` line, without the trailing `// P4c J2` comment that F.4 shows.
  - *Reason:* gofmt aligns the trailing comments of consecutive lines, so a commented J2 line would get padding that depends on F2's line. This is the same reasoning as CR-H4. Order in `Statements()` does not matter, because `manual.ExpectedNames` builds a set.
- **CR-J12 (§6.2): the six storage builtins get the new category `storage`.**
  - *Change:* `builtins_test`'s `cats` gains `storage`.
  - *Reason:* Part 0 names no category for them, and none of the existing categories fits.
- **CR-J13 (J.12, notes for L3).** These are the language details J2 fixes, which L3 documents:
  - **The comma is required.** `PRINT #`, `WRITE #`, `INPUT #` and `LINE INPUT #` need the comma after the number, else WB1010. `WRITE #n,` alone writes an empty line.
  - **No prompt.** `INPUT #` has no prompt.
  - **`CLOSE 0`.** An explicit `CLOSE 0` closes every file, because row 81 reads 0 as "all".
  - **Device and drive names.** A literal name with `:` is WB4102 in `OPEN` and `KILL`. A computed name with `:` gives runtime error 64.
  - **The WB4102 feature texts:**
    - `FOR RANDOM`, `FOR BINARY`
    - `ACCESS`, `SHARED`, `LOCK`, `LEN =`
    - `OPEN mode, #n, name`
    - `OPEN "<name>"`, `KILL "<name>"`
    - `GET`, `PUT`, `FIELD`, `LSET`, `RSET`, `SEEK`, `LOCK`, `UNLOCK`
    - the `#` forms `GET #` … `UNLOCK #`
    - `LOC`, `MKI$`, `MKL$`, `MKS$`, `MKD$`, `CVI`, `CVL`, `CVS`, `CVD`
  - **New reserved names.** `SaveData`, `LoadData` and `DeleteData` are now builtin names in both dialects. No program in the repo uses them. I grepped every `.bas`, `.json` and `.mjs` file.

## Self-review

**Part 0 coverage (§16 J2, §20.3):**

| Item | Where |
|---|---|
| File statements | Steps 6–8 and 10–11 |
| EOF, LOF, FREEFILE (QB-only) and SaveData, LoadData, DeleteData (both dialects, Phase 4) | Step 9 |
| WB4102, in the parser and in sema through qbwords | Steps 7–8 |
| Lowering onto rows 80–92 | Step 11 |
| Pending set deleted (CR-F1) | Step 4 |
| Tests | Steps 2–3, with the parse golden generated in Step 12 |
| Handbook refresh (`--html-only`) | Step 15 |

The tests are 10 `qb_file_*` and 2 `io_save_*` programs, the parse golden `qb_files.bas` and the sema WB4102 expectations.

The J.12 table is fully implemented. `WRITE #` writes once, and `PRINT #` writes once per piece plus a `zone` per comma.

**Anchor rule (F.1).** J2 changes only lines that F.4 assigns to it, or lines that no other part names:
- **qbwords:** the `OPEN` line, the `#` loop with the names line, and one new line in the const block and one in `Statements()`. H1's lines `add(statements, later, "SOUND", "PLAY")` and `"common", …, "key"}` stay unchanged and keep their positions.
- **builtins:** `qb.go` changes only between `point,` and `erl,`, and `p4bOrder` is replaced.
- **parser:** `fileStmt` in `qb_stmt.go`.
- **lower:** the `qb_stmts.go` cases go after the `WriteStmt` case, not at F2's `QBCallStmt` anchor.
- **coverage_test:** the F0/F2 pending block and its condition.

No other part edits `parser/stmt.go`, `sema/stmts.go`, `sema/qb_stmts.go`, `lower/stmt.go`, `lower/io.go`, `lower/qb_using.go` or `ast/qb.go`. CR-F17 and the H, G and K chunks confirm this.

**Placeholder scan.** There is no TBD and no "similar to". Only two outputs are generated, each with its own step: `qb_files.ast` (Step 12, with a checklist) and `ui/wasbas-manual` (Step 15).

**Type consistency:**
- **`OpenStmt.Mode`** is an `int` with values 1, 2, 3, and `fs.i32(int64(s.Mode))` turns it into the `wb_io.open` mode. The parser, sema and lowering use the same field names: `Name`, `Mode`, `Number`, `Numbers` and the existing `File` fields.
- **Call arity:** every `fs.host("wb_io.*", …)` call passes the J.4 parameter count, including the trailing `stmtVal()` on Stmt rows. Every builtin overload matches its row, which `TestBuiltinBindings` checks.
- **`printUsing`** has a new signature, and both callers are updated: `print` and `filePrint`.
- **Names:** all new names are unique in their packages (checked by grep).

**Not verified against code:**
- **J1 and F2 are not on main yet.** Every Old block that touches J1 or F2 output is taken from the New texts in J-1.md and F-2.md. Every other Old block matches main byte for byte.
- **The `.out` texts are derived by hand.** They come from J.7, J1's `files.go`, and the existing QB print, PRINT USING and WRITE conformance outputs. Examples are `qb_write`, `qb_using_digits` and `qb_using_strings`.
