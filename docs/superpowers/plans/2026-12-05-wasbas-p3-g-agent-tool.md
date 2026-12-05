# WasBas P3 — Part G: Agent tool

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking. Part 0 (`2026-12-05-wasbas-p3-0-overview.md`) is the binding contract. This part implements its section 3 row "G Agent tool", task G1 of section 13, section 10, and the G1 test of section 11 (P3-1: lean tests). The coordinator's correction 2 applies:
> - `frame` and `hold` are integers ≥ 0, and `hold` 0 counts as 1;
> - an unknown key or a bad frame or hold is an error result before the run, with the code `bad_key` as in `service.Run`;
> - at most 1000 events.

**Goal:** The `wasbas` agent tool runs P3 graphics programs headless:
- `frames` bounds the `Flip`s, and `key_events` scripts key presses;
- the `run` answer gains `frames`, `commands` and `assets_missing`;
- a `path` run loads its assets from the project folder in the desktop workspace;
- the manual explains graphics, input and sound.

**Architecture:**
- **`internal/tools/wasbas.go`**
  - **Request.** `WasBasRequest` gains `Frames int` and `KeyEvents []WasBasKeyEvent`. `WasBasKeyEvent{Frame, Key, Hold}` is tools' own type, so `internal/agent` does not import `host`.
  - **Validation.** `wasbasRunMedia` checks frames and key events before anything is read or compiled:
    - a negative `frames` is `invalid_request`; 0 means 300, and more than 6000 counts as 6000, as `timeout_ms` is clamped;
    - more than 1000 events is `invalid_request`;
    - a negative (or, from the decoder, non-integer) frame or hold is `bad_key`;
    - a key that `host.KeyCode` does not know is `bad_key`. A `KEY_` prefix is accepted and stripped.
    - Hold 0 becomes 1.
  - **Run.** `wasbasRun` passes `MaxFrames`, `KeyEvents` and `Assets` to `service.Run` (Part A, section 4.8).
  - **Answer.** `wasbasRunOut` gains:
    - `frames`, always present;
    - `commands *host.CommandLog`, omitted when counts and last are both empty;
    - `assets_missing`, omitted when empty.
  - **Budget.** New shortening steps keep the newest 32, 16, 8, 4 and then 0 entries of `commands.last`, cut `assets_missing` to 1, and finally drop `commands`. A note says so.
- **`internal/tools/wasbas_workspace.go`.** `wasbasRunAssets(ctx, cfg, rel)` builds the loader of a path run:
  - The project folder is `WasBas/<name>` of the run path. A `.bas` file directly in `WasBas/` has none, so its loader is nil.
  - It reads `<project folder>/<asset path>` with `OpenPreviewFile`, which refuses symlinks. It checks the size first, then reads through `io.LimitReader`.
  - Limits: at most 16 MiB per file, 64 MiB and 256 loads per run, counted under a mutex. Past a limit the asset counts as missing.
  - The desktop service is held until the run ends (`release`).
  - An inline `code` run passes nil.
- **`internal/agent/native_tools_wasbas.go`.** The schema gains `frames` (integer) and `key_events`, an array of objects in the repo's `{"type":"object","additionalProperties":true}` item pattern, with short hints. It stays at most 800 tokens.
- **`internal/agent/tool_args_wasbas.go`.** `decodeWasBasArgs` reads `frames` with `toolArgInt` and `key_events` with `wasbasKeyEvents`. The latter accepts an array, one object, or the same as a JSON string. An item that is not an object becomes an event without a key, and a frame or hold that is not a whole number of 0 or more becomes −1. So the tool refuses such a call instead of running a different script.
- **`internal/agent/wasbas_tool_test.go`** (change request 4). The pinned property set gains `frames` and `key_events`, and the decode test gains one case.
- **`prompts/tools_manuals/wasbas.md`**:
  - the `run` operation line changes;
  - "Graphics and sound come in a later version" is replaced by a pointer to a new section, "Graphics, input and sound", with one runnable JSON example;
  - `frame_limit`, `frames`, `commands` and `assets_missing` join the Results section, and `bad_key` the Errors section.
  - `TestWasBasManualExamplesAreValidCalls` runs the new example, and `TestToolSchemaManualSync` stays green.
- **Imports.** `internal/tools` imports `aurago/internal/wasbas/host` for `KeyEvent`, `AssetLoader`, `Command`, `CommandLog`, `KeyCode` and `ValidAssetPath` (change request 1).

**Tech Stack:** Go 1.27.4, module `aurago`; `github.com/sashabaranov/go-openai` for the schema; standard library (`encoding/json`, `io`, `math`, `slices`, `strconv`, `sync`).

**Files:**
- Modify `internal/tools/wasbas.go`
- Modify `internal/tools/wasbas_workspace.go`
- Modify `internal/tools/wasbas_test.go`
- Modify `internal/agent/native_tools_wasbas.go`
- Modify `internal/agent/tool_args_wasbas.go`
- Modify `internal/agent/wasbas_tool_test.go` (change request 4)
- Modify `prompts/tools_manuals/wasbas.md`

**Batches** (Part 0 section 13): G1 runs in batch 4. It needs A5: `service.RunOptions.MaxFrames`/`KeyEvents`/`Assets`, the `service.RunResponse` fields `Frames`/`Commands`/`AssetsMissing`, and the A2 `host` types and functions.

**Foreign failures.** A failure in `go test ./internal/tools …` or `go test ./internal/agent …` that names no Part G file is foreign: report it and do not fix it.

---

### Task G1: `frames`, `key_events`, output fields, workspace asset loader, schema, manual, test

**Files:**
- Modify: `internal/tools/wasbas.go`
- Modify: `internal/tools/wasbas_workspace.go`
- Modify: `internal/agent/native_tools_wasbas.go`
- Modify: `internal/agent/tool_args_wasbas.go`
- Modify: `prompts/tools_manuals/wasbas.md`
- Test: `internal/tools/wasbas_test.go`, `internal/agent/wasbas_tool_test.go`

- [ ] **Step 1: Impact analysis for `wasbasRun`, `WasBasRequest`, `wasbasSchema` and `decodeWasBasArgs`**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "wasbasRun" --direction upstream --repo .
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "WasBasRequest" --direction upstream --repo .
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "wasbasSchema" --direction upstream --repo .
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "decodeWasBasArgs" --direction upstream --repo .
```

Expected:

| Symbol | Callers |
|---|---|
| `wasbasRun` | `ExecuteWasBas` (`internal/tools/wasbas.go`) |
| `WasBasRequest` | `ExecuteWasBas` and the operations in `internal/tools/wasbas*.go`, `decodeWasBasArgs`, `dispatchWasBas` (`internal/agent/wasbas_tool.go`), tests |
| `wasbasSchema` | the content schema builder (`internal/agent/native_tools_content.go:47`), tests |
| `decodeWasBasArgs` | `dispatchWasBas` (`internal/agent/wasbas_tool.go:16`), tests |

- Risk LOW or UNKNOWN. On HIGH or CRITICAL: stop and report.
- On UNKNOWN or an empty caller set, confirm with these greps and report:
  - `git grep -n "wasbasRun(" -- internal/tools`: the definition and the `ExecuteWasBas` switch only.
  - `git grep -n "WasBasRequest\|wasbasSchema()\|decodeWasBasArgs(" -- internal`: only `internal/tools/wasbas*.go`, `internal/agent/{native_tools_content,native_tools_wasbas,tool_args_wasbas,wasbas_tool}.go` and their tests.

- [ ] **Step 2: Write the failing tool test**

Edit: `internal/tools/wasbas_test.go`
Old:
```go
import (
	"context"
	"encoding/json"
	"fmt"
	"strings"
	"testing"
	"unicode/utf8"

	"aurago/internal/config"
)
```
New:
```go
import (
	"context"
	"encoding/json"
	"fmt"
	"slices"
	"strings"
	"testing"
	"unicode/utf8"

	"aurago/internal/config"
)
```

Edit: `internal/tools/wasbas_test.go`
Old:
```go
				t.Errorf("budget %d, %s: %d bytes (limit %d): %.300s", budget, req.Operation, len(exec.Output), wasbasBudget(budget), exec.Output)
			}
		}
	}
}
```
New:
```go
				t.Errorf("budget %d, %s: %d bytes (limit %d): %.300s", budget, req.Operation, len(exec.Output), wasbasBudget(budget), exec.Output)
			}
		}
	}
}

// Part 0 section 10: frames and key_events drive a graphics program headless. The answer carries the frame count,
// the command log and the missing asset, and an unknown key is refused before the run. The key script holds Right
// from frame 2 for 3 frames (section 7.6), so the rect's x is 10, 10, 15, 20, 25, 25 in frames 0-5. The load after the
// sixth Flip fails with error 53 on line 11, because an inline run has no assets.
func TestWasBasRunScriptsKeysAndReportsCommandsAndMissingAssets(t *testing.T) {
	code := wasbasProgram(
		"' key_events and a missing asset",
		"Dim x As Double = 10",
		"Dim f As Integer = 0",
		"Dim img As Integer",
		"Do",
		"    If KeyDown(KEY_RIGHT) Then x = x + 5",
		"    Cls RGB(0, 0, 0)",
		"    Rect x, 20, 8, 8, RGB(0, 255, 0)",
		"    Flip",
		"    f = f + 1",
		`    If f = 6 Then img = LoadImage("assets/missing.png")`,
		"Loop",
	)
	exec := ExecuteWasBas(context.Background(), nil, WasBasRequest{Operation: "run", Code: code, Frames: 10, KeyEvents: []WasBasKeyEvent{{Frame: 2, Key: "right", Hold: 3}}})
	var out struct {
		Status string `json:"status"`
		Stop   string `json:"stop"`
		Frames int    `json:"frames"`
		Error  *struct {
			Number int `json:"number"`
			Line   int `json:"line"`
		} `json:"error"`
		AssetsMissing []string `json:"assets_missing"`
		Commands      *struct {
			Counts map[string]int `json:"counts"`
			Last   []struct {
				Name string `json:"name"`
				Args []any  `json:"args"`
			} `json:"last"`
		} `json:"commands"`
	}
	if err := json.Unmarshal([]byte(exec.Output), &out); err != nil {
		t.Fatalf("the answer is not one JSON object: %v\n%s", err, exec.Output)
	}
	if out.Status != "ok" || out.Stop != "error" || out.Error == nil || out.Error.Number != 53 || out.Error.Line != 11 || out.Frames != 6 {
		t.Fatalf("run = %s", exec.Output)
	}
	if !slices.Equal(out.AssetsMissing, []string{"assets/missing.png"}) {
		t.Fatalf("assets_missing = %q", out.AssetsMissing)
	}
	if out.Commands == nil || out.Commands.Counts["wb_gfx.flip"] != 6 || out.Commands.Counts["wb_gfx.load_image"] != 1 {
		t.Fatalf("commands = %s", exec.Output)
	}
	var xs []float64
	for _, c := range out.Commands.Last {
		if c.Name == "wb_gfx.rect" && len(c.Args) > 0 {
			x, _ := c.Args[0].(float64)
			xs = append(xs, x)
		}
	}
	if !slices.Equal(xs, []float64{10, 10, 15, 20, 25, 25}) {
		t.Fatalf("rect x per frame = %v, want 10 10 15 20 25 25 (Right held in frames 2-4)", xs)
	}

	bad, exec := wasbasCall(t, nil, WasBasRequest{Operation: "run", Code: code, KeyEvents: []WasBasKeyEvent{{Frame: 0, Key: "warp"}}})
	if bad.Status != "error" || bad.Code != "bad_key" || bad.Message == "" {
		t.Fatalf("unknown key = %s", exec.Output)
	}
}
```

- [ ] **Step 3: Run the tool tests, expect a build failure**

```bash
go test ./internal/tools -run '(?i)wasbas' -count=1
```

Expected:
- `unknown field Frames in struct literal of type WasBasRequest`, `unknown field KeyEvents …` and `undefined: WasBasKeyEvent`.
- Last line: `FAIL	aurago/internal/tools [build failed]`.

- [ ] **Step 4: Extend `wasbas.go`**

Edit: `internal/tools/wasbas.go`
Old:
```go
	"aurago/internal/config"
	"aurago/internal/wasbas/reference"
	"aurago/internal/wasbas/service"
)
```
New:
```go
	"aurago/internal/config"
	"aurago/internal/wasbas/host"
	"aurago/internal/wasbas/reference"
	"aurago/internal/wasbas/service"
)
```

Edit: `internal/tools/wasbas.go`
Old:
```go
// also its write gates (Part 0 P2-23, wasbas_workspace.go). Of WasBas, the tools package imports only service and
// reference (Part 0 section 3), so project and diagnostic values are used through the service results.
```
New:
```go
// also its write gates (Part 0 P2-23, wasbas_workspace.go). Of WasBas, the tools package imports only service,
// reference and host (Part 0 section 3; host for the P3 key, asset and command log types), so project and diagnostic
// values are used through the service results.
```

Edit: `internal/tools/wasbas.go`
Old:
```go
	wasbasDayMs          = 86_400_000
)
```
New:
```go
	wasbasDayMs          = 86_400_000
)

// Graphics runs (P3 Part 0 section 10): the default and the largest frame limit, and the most key events per run.
const (
	wasbasDefaultFrames = 300
	wasbasMaxFrames     = 6000
	wasbasMaxKeyEvents  = 1000
)
```

Edit: `internal/tools/wasbas.go`
Old:
```go
// WasBasRequest is a decoded wasbas tool call. Code is inline source; Path names a .bas file or a project folder below
// WasBas/ (for save: the .bas file to write; next to Code it only names the file). Stdin holds the lines for Input and
// Line Input, Keys the InKey queue; MaxSteps, TimeoutMs and Seed (the virtual clock start) tune run. Query and Limit
// belong to docs. OutputBudget is the agent's inline limit in bytes (0 = 6,000).
type WasBasRequest struct {
	Operation    string
	Code         string
	Path         string
	Stdin        []string
	Keys         string
	MaxSteps     int64
	TimeoutMs    int
	Seed         int64
	Query        string
	Limit        int
	OutputBudget int
}
```
New:
```go
// WasBasRequest is a decoded wasbas tool call. Code is inline source; Path names a .bas file or a project folder below
// WasBas/ (for save: the .bas file to write; next to Code it only names the file). Stdin holds the lines for Input and
// Line Input, Keys the InKey queue; MaxSteps, TimeoutMs and Seed (the virtual clock start) tune run. Frames (the Flip
// limit, 0 = 300) and KeyEvents drive graphics programs (P3 Part 0 section 10). Query and Limit belong to docs.
// OutputBudget is the agent's inline limit in bytes (0 = 6,000).
type WasBasRequest struct {
	Operation    string
	Code         string
	Path         string
	Stdin        []string
	Keys         string
	MaxSteps     int64
	TimeoutMs    int
	Seed         int64
	Frames       int
	KeyEvents    []WasBasKeyEvent
	Query        string
	Limit        int
	OutputBudget int
}

// WasBasKeyEvent is one scripted key press of a run (P3 Part 0 sections 7.6 and 10). Key is a key name such as right,
// with or without the KEY_ prefix. It goes down at frame Frame (0 = before the first Flip) and stays down for Hold
// frames (0 counts as 1). The decoder sets -1 for a frame or hold that is not a whole number, which the tool refuses.
type WasBasKeyEvent struct {
	Frame int
	Key   string
	Hold  int
}
```

Edit: `internal/tools/wasbas.go`
Old:
```go
	ScreenOmitted    bool               `json:"screen_omitted,omitempty"`
	Error            *wasbasRunErrorOut `json:"error,omitempty"`
	Steps            int64              `json:"steps"`
	VirtualMs        int64              `json:"virtual_ms"`
	Diagnostics      []wasbasDiagOut    `json:"diagnostics,omitempty"`
```
New:
```go
	ScreenOmitted    bool               `json:"screen_omitted,omitempty"`
	Error            *wasbasRunErrorOut `json:"error,omitempty"`
	Steps            int64              `json:"steps"`
	VirtualMs        int64              `json:"virtual_ms"`
	Frames           int                `json:"frames"`
	Commands         *host.CommandLog   `json:"commands,omitempty"`
	AssetsMissing    []string           `json:"assets_missing,omitempty"`
	Diagnostics      []wasbasDiagOut    `json:"diagnostics,omitempty"`
```

Edit: `internal/tools/wasbas.go`
Old:
```go
// program touched it; compile diagnostics come only when the program does not build.
func wasbasRun(ctx context.Context, cfg *config.Config, req WasBasRequest, budget int) VirtualDesktopExecution {
	src, err := wasbasSources(ctx, cfg, req)
	if err != nil {
		return wasbasErrorResult(err)
	}
	p, err := service.Project(src.files, "")
	if err != nil {
		return wasbasErrorResult(err)
	}
	timeout := wasbasDefaultTimeout
```
New:
```go
// program touched it; compile diagnostics come only when the program does not build. frames and key_events drive a
// graphics program (P3 Part 0 section 10). A path run loads its assets from the project folder; inline code has none.
func wasbasRun(ctx context.Context, cfg *config.Config, req WasBasRequest, budget int) VirtualDesktopExecution {
	frames, events, err := wasbasRunMedia(req)
	if err != nil {
		return wasbasErrorResult(err)
	}
	src, err := wasbasSources(ctx, cfg, req)
	if err != nil {
		return wasbasErrorResult(err)
	}
	p, err := service.Project(src.files, "")
	if err != nil {
		return wasbasErrorResult(err)
	}
	var assets host.AssetLoader
	if req.Code == "" {
		loader, release := wasbasRunAssets(ctx, cfg, src.path)
		defer release()
		assets = loader
	}
	timeout := wasbasDefaultTimeout
```

Edit: `internal/tools/wasbas.go`
Old:
```go
	resp := service.Run(rctx, p, service.RunOptions{Stdin: req.Stdin, Keys: req.Keys, MaxSteps: max(req.MaxSteps, 0), Timeout: timeout, StartMs: wasbasStartMs(req.Seed)})
```
New:
```go
	resp := service.Run(rctx, p, service.RunOptions{Stdin: req.Stdin, Keys: req.Keys, MaxSteps: max(req.MaxSteps, 0), Timeout: timeout, StartMs: wasbasStartMs(req.Seed), MaxFrames: frames, KeyEvents: events, Assets: assets})
```

Edit: `internal/tools/wasbas.go`
Old:
```go
	head, tail, keep, showScreen := wasbasStdoutHead, wasbasStdoutTail, min(len(diags), 20), true
	build := func() any {
		stdout, truncated := wasbasHeadTail(resp.Stdout, head, tail)
		out := wasbasRunOut{Status: "ok", Operation: "run", Path: src.path, Entry: p.Entry, Stop: resp.Status, ExitCode: resp.ExitCode, Stdout: stdout, StdoutBytes: len(resp.Stdout), StdoutTruncated: truncated, Error: runErr, Steps: resp.Steps, VirtualMs: resp.VirtualMs}
		if showScreen {
			out.Screen = screen
		} else {
			out.ScreenOmitted = screen != ""
		}
		if len(diags) > 0 {
			out.Diagnostics = diags[:keep]
			out.DiagnosticsTotal = len(diags)
		}
		out.Note = wasbasRunNote(resp.Status, truncated, out.ScreenOmitted, keep < len(diags))
		return out
	}
	cut := func(h, t int) func() { return func() { head, tail = min(head, h), min(tail, t) } }
	diagLimit := func(n int) func() { return func() { keep = min(keep, n) } }
	return wasbasFit(budget, build, diagLimit(10), cut(6<<10, 2<<10), cut(3<<10, 1<<10), cut(1536, 512), func() { showScreen = false }, cut(768, 256), diagLimit(3), cut(256, 128), cut(0, 0), diagLimit(0))
}
```
New:
```go
	cmds := resp.Commands
	hasCommands := len(cmds.Counts) > 0 || len(cmds.Last) > 0
	head, tail, keep, showScreen := wasbasStdoutHead, wasbasStdoutTail, min(len(diags), 20), true
	lastKeep, missingKeep, showCommands := len(cmds.Last), len(resp.AssetsMissing), true
	build := func() any {
		stdout, truncated := wasbasHeadTail(resp.Stdout, head, tail)
		out := wasbasRunOut{Status: "ok", Operation: "run", Path: src.path, Entry: p.Entry, Stop: resp.Status, ExitCode: resp.ExitCode, Stdout: stdout, StdoutBytes: len(resp.Stdout), StdoutTruncated: truncated, Error: runErr, Steps: resp.Steps, VirtualMs: resp.VirtualMs, Frames: resp.Frames}
		if showScreen {
			out.Screen = screen
		} else {
			out.ScreenOmitted = screen != ""
		}
		if len(diags) > 0 {
			out.Diagnostics = diags[:keep]
			out.DiagnosticsTotal = len(diags)
		}
		if hasCommands && showCommands {
			out.Commands = &host.CommandLog{Counts: cmds.Counts, Last: wasbasNewest(cmds.Last, lastKeep)}
		}
		if n := min(missingKeep, len(resp.AssetsMissing)); n > 0 {
			out.AssetsMissing = resp.AssetsMissing[:n]
		}
		out.Note = wasbasRunNote(resp.Status, truncated, out.ScreenOmitted, keep < len(diags))
		if (hasCommands && (!showCommands || lastKeep < len(cmds.Last))) || missingKeep < len(resp.AssetsMissing) {
			out.Note = strings.TrimSpace(out.Note + " The command log or assets_missing was shortened to fit; commands.last keeps the newest calls.")
		}
		return out
	}
	cut := func(h, t int) func() { return func() { head, tail = min(head, h), min(tail, t) } }
	diagLimit := func(n int) func() { return func() { keep = min(keep, n) } }
	lastLimit := func(n int) func() { return func() { lastKeep = min(lastKeep, n) } }
	return wasbasFit(budget, build, diagLimit(10), cut(6<<10, 2<<10), lastLimit(32), cut(3<<10, 1<<10), lastLimit(16), cut(1536, 512), func() { showScreen = false }, lastLimit(8), cut(768, 256), diagLimit(3), lastLimit(4), cut(256, 128), cut(0, 0), diagLimit(0), lastLimit(0), func() { missingKeep = min(missingKeep, 1) }, func() { showCommands = false })
}

// wasbasRunMedia checks frames and key_events before anything is read or compiled (P3 Part 0 section 10):
//   - frames: below 0 is invalid, 0 means the default 300, and more than 6000 counts as 6000;
//   - key_events: at most 1000 events;
//   - each event needs a frame and a hold that are whole numbers of 0 or more (hold 0 counts as 1);
//   - each key must be a name of the key table, with or without the KEY_ prefix.
//
// A bad event is the error bad_key, as in service.Run.
func wasbasRunMedia(req WasBasRequest) (int, []host.KeyEvent, error) {
	if req.Frames < 0 {
		return 0, nil, wasbasErr("error", "invalid_request", fmt.Sprintf("frames must be 1 to %d (default %d).", wasbasMaxFrames, wasbasDefaultFrames))
	}
	frames := req.Frames
	if frames == 0 {
		frames = wasbasDefaultFrames
	}
	frames = min(frames, wasbasMaxFrames)
	if len(req.KeyEvents) > wasbasMaxKeyEvents {
		return 0, nil, wasbasErr("error", "invalid_request", fmt.Sprintf("key_events holds at most %d events.", wasbasMaxKeyEvents))
	}
	events := make([]host.KeyEvent, 0, len(req.KeyEvents))
	for i, ev := range req.KeyEvents {
		if ev.Frame < 0 || ev.Hold < 0 {
			return 0, nil, wasbasErr("error", "bad_key", fmt.Sprintf("key_events[%d]: frame and hold must be whole numbers of 0 or more.", i))
		}
		name := strings.TrimSpace(ev.Key)
		if len(name) > len("KEY_") && strings.EqualFold(name[:len("KEY_")], "KEY_") {
			name = name[len("KEY_"):]
		}
		if _, ok := host.KeyCode(name); !ok {
			return 0, nil, wasbasErr("error", "bad_key", fmt.Sprintf("key_events[%d]: %q is not a key name; use a KEY_ constant without KEY_, for example right, space, enter or a.", i, wasbasClipRunes(ev.Key, 32)))
		}
		events = append(events, host.KeyEvent{Frame: ev.Frame, Key: name, Hold: max(ev.Hold, 1)})
	}
	return frames, events, nil
}

// wasbasNewest keeps the newest n calls of the command log's last list, oldest first (never nil).
func wasbasNewest(last []host.Command, n int) []host.Command {
	n = max(0, min(n, len(last)))
	return append([]host.Command{}, last[len(last)-n:]...)
}
```

- [ ] **Step 5: Add the workspace asset loader to `wasbas_workspace.go`**

Edit: `internal/tools/wasbas_workspace.go`
Old:
```go
import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"path"
	"sort"
	"strings"
	"unicode/utf8"

	"aurago/internal/config"
	"aurago/internal/desktop"
	"aurago/internal/wasbas/service"
)
```
New:
```go
import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"path"
	"sort"
	"strings"
	"sync"
	"unicode/utf8"

	"aurago/internal/config"
	"aurago/internal/desktop"
	"aurago/internal/wasbas/host"
	"aurago/internal/wasbas/service"
)
```

Edit: `internal/tools/wasbas_workspace.go`
Old:
```go
// Workspace limits. The project limits mirror internal/wasbas/project (a test keeps them equal), because the tools
// package may only import service and reference of WasBas (Part 0 section 3).
```
New:
```go
// Workspace limits. The project limits mirror internal/wasbas/project (a test keeps them equal), because the tools
// package may only import service, reference and host of WasBas (Part 0 section 3; host since P3).
```

Edit: `internal/tools/wasbas_workspace.go`
Old:
```go
func wasbasResult(v any, event *desktop.Event) VirtualDesktopExecution {
	return VirtualDesktopExecution{Output: wasbasEncode(v), Event: event}
}
```
New:
```go
func wasbasResult(v any, event *desktop.Event) VirtualDesktopExecution {
	return VirtualDesktopExecution{Output: wasbasEncode(v), Event: event}
}

// Asset limits of a path run (P3 Part 0 section 10): the largest file, the bytes and the loads per run. A file past
// a limit counts as missing.
const (
	wasbasMaxAssetBytes = 16 << 20
	wasbasMaxAssetTotal = 64 << 20
	wasbasMaxAssetLoads = 256
)

// wasbasRunAssets is the asset loader of a path run. It reads <project folder>/<asset path> from the desktop
// workspace, where the project folder is WasBas/<name> of the run path. It returns a nil loader, so every asset is
// missing, when there is no project folder (a .bas file directly in WasBas/) or the workspace is not available.
// release frees the desktop service after the run. OpenPreviewFile refuses symlinks, and the size is checked before
// the bytes are read.
func wasbasRunAssets(ctx context.Context, cfg *config.Config, rel string) (host.AssetLoader, func()) {
	segs := strings.Split(rel, "/")
	if cfg == nil || !cfg.VirtualDesktop.Enabled || len(segs) < 2 || (len(segs) == 2 && wasbasIsBas(rel)) {
		return nil, func() {}
	}
	svc, release, err := getToolDesktopService(ctx, cfg)
	if err != nil {
		return nil, func() {}
	}
	projectDir := segs[0] + "/" + segs[1]
	var mu sync.Mutex
	loads, total := 0, int64(0)
	loader := func(p string) ([]byte, bool) {
		if !host.ValidAssetPath(p) {
			return nil, false
		}
		file, _, err := wasbasWorkspacePath(projectDir + "/" + p)
		if err != nil {
			return nil, false
		}
		mu.Lock()
		defer mu.Unlock()
		if loads >= wasbasMaxAssetLoads {
			return nil, false
		}
		loads++
		f, entry, _, err := svc.OpenPreviewFile(ctx, file)
		if err != nil {
			return nil, false
		}
		defer f.Close()
		if entry.Size > wasbasMaxAssetBytes || total+entry.Size > wasbasMaxAssetTotal {
			return nil, false
		}
		data, err := io.ReadAll(io.LimitReader(f, wasbasMaxAssetBytes+1))
		if err != nil || len(data) > wasbasMaxAssetBytes || total+int64(len(data)) > wasbasMaxAssetTotal {
			return nil, false
		}
		total += int64(len(data))
		return data, true
	}
	return loader, release
}
```

- [ ] **Step 6: Run the tool tests**

```bash
go test ./internal/tools -run '(?i)wasbas' -count=1
```

Expected:
- `ok  	aurago/internal/tools`.
- `TestWasBasRunScriptsKeysAndReportsCommandsAndMissingAssets` passes.
- The P2 tests still pass, including `TestWasBasAnswersStayWithinTheBudget` at budgets 0, 100, 1500 and 2500, and the untouched-screen check.

- [ ] **Step 7: Change the agent tests**

Edit: `internal/agent/wasbas_tool_test.go`
Old:
```go
	"aurago/internal/config"

	openai "github.com/sashabaranov/go-openai"
```
New:
```go
	"aurago/internal/config"
	"aurago/internal/tools"

	openai "github.com/sashabaranov/go-openai"
```

Edit: `internal/agent/wasbas_tool_test.go`
Old:
```go
	// stdin, keys, max_steps and seed are no ToolCall fields (Part 0 P2-25). frames and target come with P3 and P9 (P2-4).
	types := map[string]string{"operation": "string", "code": "string", "path": "string", "stdin": "array", "keys": "string", "max_steps": "integer", "timeout_ms": "integer", "seed": "integer", "query": "string", "limit": "integer"}
```
New:
```go
	// stdin, keys, max_steps, seed, frames and key_events are no ToolCall fields (Part 0 P2-25, P3 section 10). target
	// comes with P9 (P2-4).
	types := map[string]string{"operation": "string", "code": "string", "path": "string", "stdin": "array", "keys": "string", "max_steps": "integer", "timeout_ms": "integer", "seed": "integer", "query": "string", "limit": "integer", "frames": "integer", "key_events": "array"}
```

Edit: `internal/agent/wasbas_tool_test.go`
Old:
```go
	if items := props["stdin"].(map[string]interface{})["items"].(map[string]interface{}); items["type"] != "string" {
		t.Fatalf("stdin items = %v", items)
	}
```
New:
```go
	if items := props["stdin"].(map[string]interface{})["items"].(map[string]interface{}); items["type"] != "string" {
		t.Fatalf("stdin items = %v", items)
	}
	if items := props["key_events"].(map[string]interface{})["items"].(map[string]interface{}); items["type"] != "object" {
		t.Fatalf("key_events items = %v", items)
	}
```

Edit: `internal/agent/wasbas_tool_test.go`
Old:
```go
	req = decodeWasBasArgs(wasbasNativeCall(t, `{"operation":"docs","query":" Mid ","limit":3}`))
	if req.Operation != "docs" || req.Query != "Mid" || req.Limit != 3 {
		t.Fatalf("docs request = %+v", req)
	}
```
New:
```go
	req = decodeWasBasArgs(wasbasNativeCall(t, `{"operation":"docs","query":" Mid ","limit":3}`))
	if req.Operation != "docs" || req.Query != "Mid" || req.Limit != 3 {
		t.Fatalf("docs request = %+v", req)
	}
	// frames and key_events (P3). A frame that is not a whole number becomes -1, and an item that is not an object an
	// event without a key; the tool refuses both with bad_key.
	req = decodeWasBasArgs(wasbasNativeCall(t, `{"operation":"run","code":"x","frames":12,"key_events":[{"frame":2,"key":"right","hold":3},{"frame":4,"key":"space"},{"frame":1.5,"key":"a"},"bad"]}`))
	if req.Frames != 12 || !slices.Equal(req.KeyEvents, []tools.WasBasKeyEvent{{Frame: 2, Key: "right", Hold: 3}, {Frame: 4, Key: "space"}, {Frame: -1, Key: "a"}, {}}) {
		t.Fatalf("frames request = %+v", req)
	}
```

- [ ] **Step 8: Run the agent tests, expect two failures**

```bash
go test ./internal/agent -run '(?i)(wasbas|ToolSchemaManualSync)' -count=1
```

Expected:
- `--- FAIL: TestWasBasSchemaIsStrictCompactAndNamedSafely` with `properties = map[…]` (10 properties, want 12).
- `--- FAIL: TestWasBasNativeCallDecodesStdinKeysAndLimits` with `frames request = {…Frames:0 KeyEvents:[] …}`.
- Last line: `FAIL	aurago/internal/agent`. The other WasBas tests and `TestToolSchemaManualSync` pass.

- [ ] **Step 9: Extend the schema and the decoder**

Edit: `internal/agent/native_tools_wasbas.go`
Old:
```go
		"limit":      prop("integer", "docs: max results 1-25 (default 10)"),
	}, "operation")
```
New:
```go
		"limit":      prop("integer", "docs: max results 1-25 (default 10)"),
		"frames":     prop("integer", "run: Flip limit of a graphics program (default 300, max 6000)"),
		"key_events": map[string]interface{}{"type": "array", "items": map[string]interface{}{"type": "object", "additionalProperties": true}, "description": "run: key presses [{frame, key, hold}]; key is a KEY_ name without KEY_ (right, space, a), held for hold frames"},
	}, "operation")
```

Edit: `internal/agent/tool_args_wasbas.go`
Old:
```go
import (
	"fmt"
	"strconv"
	"strings"

	"aurago/internal/tools"
)
```
New:
```go
import (
	"encoding/json"
	"fmt"
	"math"
	"strconv"
	"strings"

	"aurago/internal/tools"
)
```

Edit: `internal/agent/tool_args_wasbas.go`
Old:
```go
// decodeWasBasArgs reads a wasbas call from native params first and falls back to the generic ToolCall fields of
// text-mode calls. code, path, query, limit, operation and timeout_ms are ToolCall fields of the same type; stdin,
// keys, max_steps and seed are not and come from Params only (Part 0 P2-25). Code that is only whitespace counts as
// none, so that path is used.
```
New:
```go
// decodeWasBasArgs reads a wasbas call from native params first and falls back to the generic ToolCall fields of
// text-mode calls. code, path, query, limit, operation and timeout_ms are ToolCall fields of the same type. stdin,
// keys, max_steps, seed, frames and key_events are not, and come from Params only (Part 0 P2-25, P3 section 10).
// Code that is only whitespace counts as none, so that path is used.
```

Edit: `internal/agent/tool_args_wasbas.go`
Old:
```go
		Limit:     firstNonEmptyInt(toolArgInt(tc.Params, 0, "limit"), tc.Limit),
	}
}
```
New:
```go
		Limit:     firstNonEmptyInt(toolArgInt(tc.Params, 0, "limit"), tc.Limit),
		Frames:    toolArgInt(tc.Params, 0, "frames"),
		KeyEvents: wasbasKeyEvents(tc.Params["key_events"]),
	}
}

// wasbasKeyEvents reads key_events: an array of {frame, key, hold} objects, one such object, or either as one JSON
// string. An item that is not an object, or anything else that is not such a value, becomes an event without a key.
// A frame or hold that is not a whole number of 0 or more becomes -1. The tool then refuses the call with bad_key
// instead of running a different script.
func wasbasKeyEvents(raw interface{}) []tools.WasBasKeyEvent {
	switch v := raw.(type) {
	case nil:
		return nil
	case string:
		if strings.TrimSpace(v) == "" {
			return nil
		}
		var parsed interface{}
		if json.Unmarshal([]byte(v), &parsed) != nil {
			return []tools.WasBasKeyEvent{{}}
		}
		if _, nested := parsed.(string); nested {
			return []tools.WasBasKeyEvent{{}}
		}
		return wasbasKeyEvents(parsed)
	case map[string]interface{}:
		return wasbasKeyEvents([]interface{}{v})
	case []interface{}:
		events := make([]tools.WasBasKeyEvent, 0, len(v))
		for _, item := range v {
			m, ok := item.(map[string]interface{})
			if !ok {
				events = append(events, tools.WasBasKeyEvent{})
				continue
			}
			events = append(events, tools.WasBasKeyEvent{Frame: wasbasEventInt(m, "frame"), Key: toolArgString(m, "key"), Hold: wasbasEventInt(m, "hold")})
		}
		return events
	}
	return []tools.WasBasKeyEvent{{}}
}

// wasbasEventInt reads an integer field of a key event. It returns 0 when the field is missing or null, -1 when it is
// not a whole number of 0 or more, else the value.
func wasbasEventInt(m map[string]interface{}, key string) int {
	raw, ok := m[key]
	if !ok || raw == nil {
		return 0
	}
	switch v := raw.(type) {
	case float64:
		if v == math.Trunc(v) && v >= 0 && v <= math.MaxInt32 {
			return int(v)
		}
	case string:
		if n, err := strconv.Atoi(strings.TrimSpace(v)); err == nil && n >= 0 {
			return n
		}
	case json.Number:
		if n, err := strconv.Atoi(v.String()); err == nil && n >= 0 {
			return n
		}
	}
	return -1
}
```

- [ ] **Step 10: Update the manual**

Edit: `prompts/tools_manuals/wasbas.md`
Old:
```markdown
- `run`: takes `code` or `path`, plus optional `stdin`, `keys`, `seed`, `max_steps` and `timeout_ms`. `max_steps` defaults to 50,000,000 (at most 500,000,000). `timeout_ms` defaults to 5000 (at most 30000). The run is headless: nothing is drawn, and the program cannot reach files or the network.
```
New:
```markdown
- `run`: takes `code` or `path`, plus optional `stdin`, `keys`, `seed`, `max_steps`, `timeout_ms`, `frames` and `key_events`. `max_steps` defaults to 50,000,000 (at most 500,000,000). `timeout_ms` defaults to 5000 (at most 30000). `frames` defaults to 300 (at most 6000). The run is headless: nothing is drawn or played (see Graphics, input and sound). A `path` run may load the project's `assets/` files; nothing else is reachable, not even the network.
```

Edit: `prompts/tools_manuals/wasbas.md`
Old:
````markdown
- Graphics and sound come in a later version. When unsure whether a statement or builtin exists, ask `docs`.

A runtime error stops the program. Integer division `\` by zero raises error 11, while `/` by zero gives infinity. Positive numbers print with a leading space (`Print "n ="; 5` prints `n = 5`).
````
New:
````markdown
- **Graphics, input and sound:** see the next section. When unsure whether a statement or builtin exists, ask `docs` (topics `graphics`, `game-loop` and `sound`).

A runtime error stops the program. Integer division `\` by zero raises error 11, while `/` by zero gives infinity. Positive numbers print with a leading space (`Print "n ="; 5` prints `n = 5`).

## Graphics, input and sound

Games and animations draw on a graphics screen (640x360 at start; `Screen w, h` resizes it) in a frame loop:
- **Drawing:** `Cls color`, `PSet`, `Line`, `Rect`, `Circle`, `Ellipse`, `Triangle`, `DrawText`, `RGB(r, g, b)`, `LineWidth`, `SetAlpha`, `SetBlend`, `TextSize`, `Camera`, `CameraOff`.
- **Images:** `LoadImage("assets/hero.png")`, `CreateImage`, `SetPixel`, `GetPixel`, `SetFrames`, `DrawImage`, `DrawSprite`, `ImageWidth`, `ImageHeight`, `FreeImage`.
- **Frame loop:** `Flip` shows the frame and waits for the next one; `DeltaTime`, `FixedStep`, `SetFPS`, `Millisecs`.
- **Input:** `KeyDown(KEY_RIGHT)`, `KeyHit(KEY_SPACE)`, `MouseX`, `MouseY`, `MouseDown`, `MouseHit`, `JoyDown`, `JoyAxis`, `TouchCount`.
- **Sound:** `LoadSound`, `PlaySound`, `StopSound`, `FreeSound`, `Sound freq, ms, wave`, `Beep`.

A headless `run` draws and plays nothing. Instead:
- `frames` ends the program after that many `Flip`s with stop `frame_limit` (default 300, at most 6000).
- `key_events` presses keys at given frames.
  - Example: `{"frame": 10, "key": "right", "hold": 30}` puts Right down after the tenth `Flip` and keeps it down for 30 frames.
  - `key` is a `KEY_` constant name without `KEY_` (`right`, `space`, `enter`, `a`).
  - `frame` counts from 0 (before the first `Flip`); `hold` defaults to 1.
  - At most 1000 events. An unknown key, or a bad `frame` or `hold`, is the error `bad_key`.
- Mouse, gamepad and touch read 0.
- `LoadImage` and `LoadSound` read `assets/...` from the project folder of a `path` run: at most 16 MiB per file, and 64 MiB and 256 loads per run. An inline `code` run has no assets. A missing asset raises error 53 and is listed in `assets_missing`.
- `commands` logs what was drawn and played (see Results).

```json
{"action": "wasbas", "operation": "run", "code": "Dim x As Double = 10\nDo\n    If KeyDown(KEY_RIGHT) Then x = x + 5\n    Cls RGB(0, 0, 0)\n    Rect x, 20, 8, 8, RGB(0, 255, 0)\n    Flip\nLoop\n", "frames": 20, "key_events": [{"frame": 5, "key": "right", "hold": 10}]}
```
````

Edit: `prompts/tools_manuals/wasbas.md`
Old:
```markdown
  - `step_limit`, `time_limit`, `output_limit`, `memory_limit` or `internal_error`
- `stdout`: the printed text. Long output keeps its first 12 KB and last 4 KB with a marker between; `stdout_truncated` and `stdout_bytes` say so.
- `screen`: the final 80x25 text screen, only when the program used `Locate`, `Cls`, `Color` or `Width`.
- `error`: `number`, `message`, `file`, `line`, `col` and `source_line` of the runtime error.
- `steps`, `virtual_ms` (the virtual clock at the end) and `exit_code`.

Answers stay inside the agent's inline budget. When an answer would not fit, the tool shortens diagnostics, stdout, the screen and reference pages, and `truncated` or a `note` says what was left out.
```
New:
```markdown
  - `frame_limit` (the program reached `frames`; the normal end of a game loop)
  - `step_limit`, `time_limit`, `output_limit`, `memory_limit` or `internal_error`
- `stdout`: the printed text. Long output keeps its first 12 KB and last 4 KB with a marker between; `stdout_truncated` and `stdout_bytes` say so.
- `screen`: the final 80x25 text screen, only when the program used `Locate`, `Cls`, `Color` or `Width`.
- `error`: `number`, `message`, `file`, `line`, `col` and `source_line` of the runtime error.
- `steps`, `virtual_ms` (the virtual clock at the end) and `exit_code`.
- `frames`: the number of completed `Flip`s.
- `commands`, only when the program drew, played or read input:
  - `counts`: the calls per host function, for example `wb_gfx.rect` or `wb_in.key_down`;
  - `last`: the newest 64 drawing and sound calls (input is only counted), oldest first. Each is `{"name": "wb_gfx.rect", "args": [15, 20, 8, 8, 65280, -1]}`, with the arguments in BASIC order (True is -1).
- `assets_missing`, only when an asset could not be loaded: its paths.

Answers stay inside the agent's inline budget. When an answer would not fit, the tool shortens diagnostics, stdout, the screen, the command log and reference pages, and `truncated` or a `note` says what was left out.
```

Edit: `prompts/tools_manuals/wasbas.md`
Old:
```markdown
- `invalid_request`: unknown operation, neither `code` nor `path`, `save` without `code`, or a query longer than 256 characters.
- `bad_path`: the path is not below `WasBas/`, is neither a `.bas` file nor a `WasBas/<name>` folder, or has a bad segment.
```
New:
```markdown
- `invalid_request`: unknown operation, neither `code` nor `path`, `save` without `code`, a query longer than 256 characters, a negative `frames`, or more than 1000 `key_events`.
- `bad_path`: the path is not below `WasBas/`, is neither a `.bas` file nor a `WasBas/<name>` folder, or has a bad segment.
- `bad_key`: a `key_events` entry has an unknown `key`, or a `frame` or `hold` that is not a whole number of 0 or more.
```

- [ ] **Step 11: Run the agent and tool tests**

```bash
go test ./internal/agent -run '(?i)(wasbas|ToolSchemaManualSync)' -count=1
go test ./internal/tools -run '(?i)wasbas' -count=1
```

Expected:
- `ok  	aurago/internal/agent`. This includes:
  - `TestWasBasSchemaIsStrictCompactAndNamedSafely`: 12 properties, at most 800 tokens;
  - `TestWasBasNativeCallDecodesStdinKeysAndLimits`;
  - `TestWasBasManualExamplesAreValidCalls`: the new example runs with `"status":"ok"` and stop `frame_limit`;
  - `TestToolSchemaManualSync`.
- `ok  	aurago/internal/tools`.

- [ ] **Step 12: gofmt and vet**

```bash
gofmt -l internal/tools/wasbas.go internal/tools/wasbas_workspace.go internal/tools/wasbas_test.go internal/agent/native_tools_wasbas.go internal/agent/tool_args_wasbas.go internal/agent/wasbas_tool_test.go
go vet ./internal/tools ./internal/agent
```

Expected:
- `gofmt` prints nothing. If it lists a file, run `gofmt -w` on that file and re-run the step-11 tests.
- `go vet` exits 0 with no output.

- [ ] **Step 13: Commit**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .
bash C:/disposable/wasbas/commit-paths.sh -m "feat(wasbas): agent tool runs graphics programs with frames, key events and project assets" -- internal/tools/wasbas.go internal/tools/wasbas_workspace.go internal/tools/wasbas_test.go internal/agent/native_tools_wasbas.go internal/agent/tool_args_wasbas.go internal/agent/wasbas_tool_test.go prompts/tools_manuals/wasbas.md
```

Expected:
- `detect-changes` lists:
  - `wasbasRun`, `WasBasRequest`, `wasbasRunOut`, `wasbasSchema` and `decodeWasBasArgs`;
  - the new `WasBasKeyEvent`, `wasbasRunMedia`, `wasbasNewest`, `wasbasRunAssets`, `wasbasKeyEvents` and `wasbasEventInt`;
  - the test and manual files.
- Re-run `detect-changes` while it reports `partial: true` or `truncated: true`.
- `commit-paths` prints the new commit with 7 files changed.

## Change requests to Part 0

Paths are relative to `C:\Users\Andi\Documents\repo\AuraGo`. "Part 0" means `docs/superpowers/plans/2026-12-05-wasbas-p3-0-overview.md`. The coordinator's corrections 1–4 are applied in Parts B, D and G above. Correction 1 (51 rows) does not touch these parts.

1. **`internal/tools` must import `host` (G1).**
   - Evidence: Part 0:158-161 extends the import rules only for `host`, `builtins` and `interp`. `internal/tools/wasbas.go:23-24` says tools imports only `service` and `reference` of WasBas.
   - The P3 API needs `host` here: `service.RunOptions.KeyEvents []host.KeyEvent`, `Assets host.AssetLoader` and `RunResponse.Commands host.CommandLog` (Part 0:445-451), plus `host.KeyCode` for the early check.
   - Proposed fix: add "`internal/tools` may import `host`" to section 3. `internal/agent` still does not import `host`: it uses tools' own `WasBasKeyEvent`.

2. **Section 5.2 reading path and path check (B2).**
   - Evidence:
     - Part 0:476-479 names `readRootBoundFile` at `server_routes_ui.go:421`. It actually lives at `internal/server/fileserver.go:191` and reads the whole file with no limit (`fileserver.go:201`).
     - The desktop `ReadFileBytes` (`internal/desktop/service_files.go:307`) only checks the desktop's `MaxFileSizeMB`, which defaults to 50 MiB.
     - Neither checks 16 MiB before reading.
     - `internal/server` may not import `project` (P2 Part B plan, Architecture: "imports only service, examples and reference").
   - What B2 does:
     - opens through the same root-bound file system as `readRootBoundFile` (`fileserver.go:192`), checks `Stat` first and reads through `io.LimitReader`;
     - runs `ValidatePath` through `service.Project([]service.File{{Path: p}}, "")`, which calls `project.ValidatePath` first (`internal/wasbas/service/service.go:60`);
     - answers 404 `not_found` while the desktop is off, like `/files/desktop/` (`server_routes_ui.go:1197`);
     - refuses a backslash as `bad_path` (section 7.4 excludes backslashes).
   - Proposed fix: reword section 5.2 "Reading" this way.

3. **Part D also edits `ui/desktop_wasbas_registration_test.go` (D1).**
   - Evidence: line 414 pins the exact call `IDE.createRunner({ host: nodes.runner, api, t, onStdout, onStatus, onExit, onShortcut, onBuild })`. Section 8 (Part 0:704) requires `assetRoot` and `onAudioBlocked` in that call. Section 3 row D (Part 0:151) does not list the file.
   - Proposed fix: add "modify `ui/desktop_wasbas_registration_test.go` (one marker line)" to row D.

4. **Part G also edits `internal/agent/wasbas_tool_test.go` (G1).**
   - Evidence: `TestWasBasSchemaIsStrictCompactAndNamedSafely` pins the property set (`internal/agent/wasbas_tool_test.go:71-73`, `len(props) != len(types)` is fatal), so the two new parameters break it. Section 3 row G (Part 0:153) lists only `native_tools_wasbas.go` and `tool_args_wasbas.go`.
   - Proposed fix: add the test file to row G.

5. **`bad_key` channel and range rules (G1).** Informational; no Part 0 conflict with correction 2.
   - Evidence: `service.Run` returns only `RunResponse` (`internal/wasbas/service/run.go:86`), while Part 0:454 and correction 2 speak of a `RequestError`.
   - G1 validates frame, hold and key itself with `host.KeyCode` before reading or compiling, so it never depends on the channel Part A chooses.
   - Choices G1 makes, to confirm in section 10:
     - `bad_key` for an unknown or empty key and for a negative or non-integer frame or hold (the decoder marks non-integers as −1);
     - `invalid_request` for more than 1000 events and for a negative `frames`;
     - `frames` 0 or missing means 300, and more than 6000 is clamped to 6000, as `timeout_ms` is clamped (`internal/tools/wasbas.go:282`);
     - a `KEY_` prefix in `key` is accepted and stripped;
     - `frames` is always in the run answer (0 for console programs).

6. **No system-line API in the console panel (D1).**
   - Evidence: section 6.2 (Part 0:507) asks for a "system line". `createConsole` in `ui/js/desktop/apps/wasbas/wasbas-console.js` returns only `appendStdout` (line 164), `clear`, `setStatus`, `showProblems`, `showBuild`, `showExit`, `selectTab` and `dispose`, and the file is not in row D.
   - D1 prints the hint through `appendStdout` as a line of its own.
   - Proposed fix: accept this. A styled system line would need `wasbas-console.js` in row D.

7. **`assetRoot` for a single file below a project (D1).** Informational.
   - Evidence: section 6.2 (Part 0:499) gives `null` only for an example or a file outside `WasBas/`. The asset route serves only `WasBas/<project>/assets/…` (Part 0:472).
   - D1 returns the first two segments, `WasBas/<name>`. So `WasBas/x/src/a.bas` uses `WasBas/x/assets/`, and a file directly in `WasBas/` gets `null`.
   - Proposed fix: state this in section 6.2.

8. **B1 lands before the scripts it loads exist (B1).** Informational.
   - Evidence: section 13 puts B1 in batch 1 (Part 0:880) and C2–C4, which create `input.js`, `gfx2d.js` and `audio.js`, in batch 2 (Part 0:881). Until then the runner iframe requests three missing scripts (404).
   - This is harmless: P2's `runner.js` does not use them, and no test loads the runner page in a browser before D2.
   - Proposed fix: none needed. Optionally move B1 to batch 2 after C4.
