# Output Compression

AuraGo can automatically compress verbose tool outputs before they enter the LLM context window. This reduces token consumption by 40–70 % for common shell, test, and API commands without losing semantic content.

## How It Works

For oversized outputs, `tool_output_limit` truncation runs before compression in the tool execution pipeline:

```
Tool Output → tool_output_limit truncation → Output Compression → LLM Context
```

This keeps a hard safety cap on retained content first, then lets compression filter and deduplicate what will actually be passed back into context.

## Configuration

All settings live under `agent.output_compression` in `config.yaml`:

```yaml
agent:
    output_compression:
        enabled: true                # master toggle (default: true)
        min_chars: 500               # only compress outputs exceeding this size
        preserve_errors: true        # never compress error outputs
        shell_compression: true      # shell-specific filters
        python_compression: true     # Python traceback filtering
        api_compression: true        # JSON compaction for API responses
        repetitive_substitution:     # optional, disabled by default
            enabled: false
            lzw_enabled: true
            min_phrase_chars: 15
            min_occurrences: 3
            min_savings_percent: 15
            max_input_chars: 50000
            max_dictionary_entries: 16
        toon_json:                   # optional, disabled by default
            enabled: false
            min_savings_percent: 10
            max_rows: 200
        smart_crusher:               # generic JSON table compressor, enabled by default
            enabled: true
            max_rows: 50
        reversible:
            enabled: true                 # archive originals for later retrieval
            max_age_hours: 24
            primary_output_vault: true    # use output_ref views for large native outputs
            max_inline_chars: 0           # 0 = automatic from the model context
```

### Fields

| Field | Type | Default | Description |
|-------|------|---------|-------------|
| `enabled` | bool | `true` | Master toggle. Set to `false` to disable all compression. |
| `min_chars` | int | `500` | Only compress outputs exceeding this character count. Short outputs pass through unchanged. |
| `preserve_errors` | bool | `true` | When `true`, outputs containing error markers (`[EXECUTION ERROR]`, `fatal:`, `panic:`, etc.) are never compressed. |
| `shell_compression` | bool | `true` | Enable domain-specific filters for shell commands (git, docker, kubectl, go test, pytest, grep, find, ls/tree). |
| `python_compression` | bool | `true` | Enable Python traceback frame filtering (keeps user-code frames, omits library frames) and output deduplication. |
| `api_compression` | bool | `true` | Enable JSON compaction: removes null/empty fields from API responses. |
| `repetitive_substitution.enabled` | bool | `false` | Enable dictionary substitution for repetitive log-like outputs only. Skips errors, diffs, source/code reads, JSON documents, and exact-copy-sensitive tools. |
| `repetitive_substitution.lzw_enabled` | bool | `true` | Replace long repeated phrases when the parent toggle is enabled. |
| `toon_json.enabled` | bool | `false` | Enable TOON-style conversion for homogeneous arrays returned by known API tools. |
| `smart_crusher.enabled` | bool | `true` | Enable the generic JSON array-of-objects compressor. The default applies when the key is missing from `config.yaml`; an explicit `false` is kept. |
| `smart_crusher.max_rows` | int | `50` | Rows rendered before the compacted table is tail-truncated. |
| `reversible.enabled` | bool | `true` | Archive original outputs so compacted results can be expanded later. |
| `reversible.max_age_hours` | int | `24` | Cleanup age for archived original outputs. |
| `reversible.primary_output_vault` | bool | `true` | Store large native tool results as compact views plus `output_ref` by default. |
| `reversible.max_inline_chars` | int | `0` | Inline outputs up to this size (UTF-8 bytes) before using the primary output vault view. `0` = automatic (see below); a positive value fixes the limit. |

### Primary output vault and the inline limit

A successful native tool result larger than the inline limit is archived; the
model receives a vault reply with an `output_ref`, a short size summary and a
view of the output, and reads more with `read_tool_output`.

- **Automatic limit** (`max_inline_chars: 0`, the default): 3 % of the input
  capacity of the tightest model route of the current request (context window
  minus the completion reserve), counted at four bytes per token, clamped to
  6,000–32,000 bytes. A 32k context or an unknown model stays at 6,000 bytes;
  128k gives about 14.7 KB; 256k and larger reach about 30–32 KB. When the
  model calls several tools in one response, each result gets the budget
  divided by the square root of the number of calls (never below 6,000), so a
  wide batch cannot crowd out the newest tool rounds. Escaped external output
  (JSON or HTML wrapped as external data) runs at about 2–2.5 bytes per token,
  so a full-size result takes up to about 5 % of the input.
- **Fixed limit**: any positive value. Configurations written by earlier
  templates contain `max_inline_chars: 6000` and keep that fixed limit; set `0`
  to switch them to the automatic limit.
- **Vault view**: the reply uses nearly the whole limit. Output with at least
  12 lines shows its head and its tail (logs end with their verdict) around an
  omission line; other output shows a prefix. The reply names the exact
  `read_tool_output` call for the rest (`view="range"` with line numbers, or
  `offset`). Views come from the tool's own text, so escaped external data is
  escaped only once.
- **`read_tool_output`**: takes the `output_ref` value as `ref` (`output_ref`
  is accepted too). The default `full` view pages through the output: every
  reply reports `next_offset` until the end. `grep` returns matching lines and,
  for long single-line output such as minified JSON, a window around each
  match; `jsonpath` reads the tool's JSON; `tail` keeps the end. Every reply
  fits the inline limit; `max_chars` (alias `limit`) shortens it further.
- Tools that page their own answers (`local_wikipedia`) size them to the same
  limit, so they are never archived.

### Relationship to `tool_output_limit`

- `tool_output_limit` (default: 50000) is a hard retention cap; oversized outputs are cut to this limit before compression.
- Output compression is semantic — it filters, deduplicates, and summarises the retained content.
- Recommended: keep `tool_output_limit` as a safety net, then let compression reduce the retained output further.

## Supported Filters

### Shell Filters (`shell_compression`)

| Command | Filter | What it does |
|---------|--------|-------------|
| `git status` | Status grouping | Groups files by state (staged/unstaged/untracked) with counts |
| `git log` | Oneline conversion | Converts verbose log to `--oneline` format, caps at 50 entries |
| `git diff` | Summary + hunks | Shows file-level summary + first 3 hunks |
| `docker ps` | Hash stripping | Strips container ID hashes, keeps names and status |
| `docker logs` | Timestamp + dedup | Strips timestamps, deduplicates, keeps tail |
| `docker compose` | Per-subcommand | `ps` (hash strip), `config` (collapse), `events` (dedup) |
| `go test` | Failure extraction | Extracts failing tests + summary line |
| `pytest` | Failure extraction | Extracts failing tests + short summary |
| `cargo test` | Failure extraction | Extracts failing tests + summary |
| `npm`/`yarn`/`pnpm` test | Failure extraction | Extracts failing tests + summary |
| `eslint`/`tsc`/`ruff`/`golangci-lint` | Lint summary | Groups by severity, shows first N issues per group |
| `grep`/`rg`/`ag` | Directory grouping | Groups matches by directory with counts |
| `find` | Directory grouping | Groups results by directory |
| `ls`/`tree`/`dir` | Directory grouping | Groups entries by directory |
| `curl`/`wget` | Content-aware | JSON compact, HTML strip tags, verbose header dedup |
| `systemctl` | Status/list | `status` (key-value extract), `list-units` (tabular) |
| `kubectl`/`k3s`/`k9s` | K8s-aware | `get` (tabular), `describe` (section dedup), `logs` (dedup+tail) |
| `helm` | Per-subcommand | `list` (tabular), `status` (key-value), `history` (tabular) |
| `terraform`/`tf` | Plan/apply/show | Plan summary, apply result, state list grouping |
| `df` | Disk summary | Tabular with usage bars |
| `du` | Directory grouping | Groups by directory with sizes |
| `ps` | Process table | Strips header, keeps key columns |
| `ss`/`netstat` | Connection table | Strips header, groups by state |
| `ping`/`ping6` | Ping summary | Shows first/last + statistics |
| `dig` | DNS summary | Shows answer section + query time |
| `nslookup`/`host` | DNS summary | Shows answer section |
| `cat`/`less`/`more` | Log-aware | Log content: dedup+tail; non-log: tail-focus |
| `tail`/`head` | Log-aware | Log content: dedup+tail; non-log: tail-focus |
| `stat` | Multi-file grouping | Groups by file, shows key fields |
| `tar`/`zip`/`unzip` | Archive listing | Groups by directory, truncates long listings |
| `rsync` | Transfer summary | Shows stats, groups transferred files by dir |
| **Text pipelines** | | |
| `sort` | Text pipeline | Dedup consecutive lines, tail-focus for large output |
| `uniq` | Text pipeline | Collapse whitespace, tail-focus for large output |
| `cut` | Text pipeline | Collapse whitespace, tail-focus for columnar data |
| `sed` | Text pipeline | Dedup + tail-focus for large transformed output |
| `awk`/`gawk`/`mawk` | Text pipeline | Dedup + tail-focus for large output |
| `xargs` | Text pipeline | Dedup + tail-focus for large output |
| `jq` | JSON minify | Minifies JSON via `json.Compact`, then dedup + tail-focus |
| `tr` | Text pipeline | Collapse whitespace, dedup |
| `column` | Text pipeline | Collapse whitespace, tail-focus |
| `diff` | Diff summary | Reuses git-diff compression logic |
| `comm` | Text pipeline | Collapse whitespace, dedup |
| `paste` | Text pipeline | Collapse whitespace, dedup |

### Python Filters (`python_compression`)

| Filter | What it does |
|--------|-------------|
| Traceback frame filtering | Keeps user-code frames, omits `site-packages/`, `/usr/lib/python`, etc. |
| Output dedup | Collapses consecutive identical lines |

### API Filters (`api_compression`)

| Tool | Filter | What it does |
|------|--------|-------------|
| Home Assistant | State list | Groups by domain, shows entity count per domain |
| Home Assistant | Service list | Groups by domain, shows service count per domain |
| GitHub | Repos/issues/PRs/commits | Tabular with key fields, truncates long lists |
| SQL query | Result table | Shows column headers + rows, truncates large results |
| Koofr | Directory list | Summarizes item counts, directories, file types, and first files; drops hashes/tags |
| `filesystem` | list_dir | Groups dirs first, shows file sizes, truncates at 50 entries |
| `filesystem` | read_file | Preserves content, compacts wrapper metadata |
| `filesystem` | batch | Summarizes succeeded items, details failed items |
| `file_reader_advanced` | content | Preserves content, compacts line range wrapper |
| `file_reader_advanced` | search_context | Shows match count, truncated line ranges, limit 15 matches |
| `file_reader_advanced` | count_lines | Compacts to single line count |
| `smart_file_read` | analyze | Compacts to essential metadata (path, size, mime, recommendation) |
| `smart_file_read` | structure | Shows format, root type, top-level keys |
| `smart_file_read` | sample/summarize | Preserves content, compacts wrapper |
| `list_processes` | PID list | Compacts to count + comma-separated PIDs |
| `read_process_logs` | Log body | Dedup + tail-focus on log content, shows PID header |
| `manage_daemon` | Daemon list | Compact per-daemon status line (skill, status, uptime) |
| `manage_daemon` | Daemon status | Single daemon compact format |
| `manage_plan` | Plan list | Per-plan summary with status bracket, title, task progress |
| `manage_plan` | Plan get | Tasks with status markers, priority, timestamps |
| Generic API | JSON compaction | Removes `null`, `""`, `[]`, `{}` fields from multi-line JSON |
| Generic API | Generic pipeline | ANSI strip → whitespace collapse → dedup → tail focus |

### Advanced Safe Compressors

These filters are disabled by default and only run after the existing domain-specific compressors. Each filter applies its own conservative rollback: the compacted result is kept only when it saves at least its `min_savings_percent` after the dictionary/table overhead — 15 % for repetitive substitution and 10 % for TOON JSON. Otherwise AuraGo feeds the original output into context.

| Filter | Scope | Safety behavior |
|--------|-------|-----------------|
| LZW repetition substitution | Log-like shell/process output | Replaces repeated phrases of at least 15 characters and 3 occurrences with collision-checked ASCII markers plus a small dictionary. Skips diffs, source reads, JSON documents, tool-call JSON, and error outputs. |
| TOON JSON | Known API tools only | Converts complete homogeneous JSON arrays of scalar objects to a compact table. Skips arbitrary `api_request`, file-reader outputs, code/config content, nested objects, trailing non-JSON content, and arrays that do not meet the savings threshold. |

### JSON Table Compressor (`smart_crusher`)

`smart_crusher` is a separate compressor for large JSON payloads. It is enabled by default and can be switched off on its own.

| Field | Type | Default | Description |
|-------|------|---------|-------------|
| `smart_crusher.enabled` | bool | `true` | Enable the generic JSON array-of-objects compressor. The default applies when the key is missing from `config.yaml`; an explicit `false` is kept. |
| `smart_crusher.max_rows` | int | `50` | Rows rendered before the compacted table is tail-truncated. |

It runs after the domain-specific filters on JSON input of at least 2,000 characters; output that TOON JSON already converted is left untouched. A homogeneous array of objects becomes a compact table: the keys present in at least 60 % of the objects form the columns, at most 20 columns are emitted, and the last 5 rows are kept when the table is truncated. Wider or more heterogeneous arrays fall back to minified JSON. The table is kept only when it saves at least 5 %, the minified fallback only when it saves at least 15 %; otherwise the original output is used.

`smart_crusher.enabled` and `reversible.enabled` honour an explicit `false` in `config.yaml` — an explicit opt-out is never replaced by a default. The same holds for `agent.importance_scoring.enabled` and `agent.auto_learning.enabled`.

### Generic Fallback

When no domain-specific filter matches, the generic pipeline runs:
1. ANSI escape sequence stripping
2. Consecutive blank line collapse
3. Consecutive duplicate line dedup (2 or more identical lines → `[N identical lines omitted]` marker)
4. Tail focus for outputs from 150 lines (keep head 30 + tail 70)

## Disabling Compression

### Disable entirely

```yaml
agent:
    output_compression:
        enabled: false
```

### Disable only shell filters

```yaml
agent:
    output_compression:
        shell_compression: false
```

### Disable only for specific tools

There is no per-tool toggle. Use the category toggles (`shell_compression`, `python_compression`, `api_compression`) to control groups of filters.

## Dashboard Monitoring

The Dashboard's **Prompts** section shows an **Output Compression** card with:

- **Saved Characters** — total characters saved across all compressions
- **Savings Ratio** — average compression ratio (higher = more savings)
- **Compressed** — number of outputs that were compressed
- **Skipped** — number of outputs that were too short, errors, or disabled
- **Top Tools** — which tools benefit most from compression
- **Top Filters** — which filters are most active

API endpoint: `GET /api/dashboard/compression`

## Troubleshooting

### "My tool output is being modified incorrectly"

1. Check the Dashboard compression card to see which filter is being applied
2. Try disabling the specific category:
   ```yaml
   agent:
       output_compression:
           shell_compression: false  # if shell output is wrong
   ```
3. If the issue persists, disable compression entirely and file a bug report

### "Compression is not running"

1. Verify `enabled: true` in your config
2. Check that the output exceeds `min_chars` (default: 500 characters)
3. Error outputs are preserved by default (`preserve_errors: true`)

### "I want to see the original output"

Set `agent.debug_mode: true` in your config. The debug log will show:
```
DBG output compressed tool=execute_shell filter=git-status raw_chars=15000 compressed_chars=4200 ratio=0.28
```

## Architecture

```
internal/tools/outputcompress/
├── compressor.go      # Config, Compress(), DefaultConfig(), routing logic
├── dedup.go           # Generic pipeline: dedup, whitespace, tail-focus, ANSI strip
├── utils.go           # Shared JSON helpers, file sizes, timestamps, log compaction
├── shell.go           # Shell command routing to the domain-specific filters
├── shell_git.go       # git status/log/diff filters
├── shell_docker.go    # docker ps/logs/compose filters
├── shell_k8s.go       # kubectl/k3s/k9s filters
├── shell_lint.go      # eslint/tsc/ruff/golangci-lint summary
├── shell_infra.go     # aws, ansible, helm and terraform filters
├── shell_network.go   # ping, dig/nslookup and curl/wget filters
├── shell_files.go     # ls/tree, find, grep, cat/tail/head and stat filters
├── shell_archive.go   # tar/zip/unzip and rsync filters
├── shell_testrunners.go # go test, pytest, cargo and npm/yarn/pnpm filters
├── shell_system.go    # systemctl, df/du, process and connection tables
├── text_pipeline.go   # Text processing pipeline (sort, uniq, cut, sed, awk, jq, xargs, tr, column, diff)
├── python.go          # Python traceback frame filtering
├── filesystem.go      # Filesystem tool compressors (list_dir, read_file, batch)
├── file_reader.go     # file_reader_advanced compressors (content, search_context, count_lines)
├── smart_file.go      # smart_file_read compressors (analyze, structure, sample/summarize)
├── process.go         # Process tool compressors (list_processes, read_process_logs)
├── agent_status.go    # Agent status compressors (manage_daemon, manage_plan)
├── repetitive_substitution.go # Optional dictionary substitution for repetitive log-like output
├── toon.go            # Optional TOON-style conversion for known homogeneous API arrays
├── smart_crusher.go   # Generic JSON array-of-objects compressor
├── github.go          # GitHub API compressors (repos, issues, PRs, commits, workflows)
├── sql.go             # SQL query result compressors
├── koofr.go           # Koofr cloud storage compressors (directory lists)
├── homeassistant.go   # Home Assistant compressors (states, services)
├── analytics.go       # Thread-safe stats aggregator for dashboard
└── tests             # compressor_util_test.go, compressor_api_test.go, compressor_shell_test.go,
                      # compressor_infra_test.go, compressor_filesystem_test.go,
                      # compressor_integration_test.go, smart_crusher_test.go,
                      # repetitive_substitution_test.go, koofr_test.go (230 test functions)
```

Integration point: `internal/agent/tool_execution_policy.go` → `finalizeToolExecution()`
