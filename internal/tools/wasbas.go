package tools

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"io/fs"
	"log/slog"
	"path"
	"path/filepath"
	"regexp"
	"strings"
	"sync"
	"sync/atomic"
	"time"
	"unicode/utf8"

	"aurago/internal/config"
	"aurago/internal/phonon"
	"aurago/internal/security"
	"aurago/internal/wasbas/cactus"
	"aurago/internal/wasbas/host"
	"aurago/internal/wasbas/interp"
	"aurago/internal/wasbas/models"
	"aurago/internal/wasbas/reference"
	"aurago/internal/wasbas/service"
	"aurago/internal/wasbas/speech"
	"aurago/internal/webassets"
)

// The wasbas tool checks and runs WasBas BASIC programs headless (interpreter L1 through internal/wasbas/service),
// searches the language reference, saves .bas files below WasBas/ in the desktop workspace and opens them in the
// WasBas app. check, run and docs on inline code are pure computation; path reads need the desktop, save and open
// also its write gates (Part 0 P2-23, wasbas_workspace.go). Of WasBas, the tools package imports service, reference
// and host (Part 0 section 3; host for the P3 key, asset and command log types), so project and diagnostic values are
// used through the service results; interp, cactus and models only for the on-device AI provider of a run (wasbasAI),
// speech and phonon only for its speech provider (wasbasSpeech).

// Answer budget: the agent's inline floor (used when the caller passes none), the slack kept free for the wrapper the
// agent puts around an answer, and the smallest budget the answers are shaped for.
const (
	wasbasDefaultBudget = 6000
	wasbasBudgetSlack   = 600
	wasbasMinBudget     = 1500
)

// Answer shapes: stdout keeps its first 12 KB and last 4 KB (spec section 13); diagnostics, source excerpts,
// messages, queries and reference pages are clipped so that one answer stays readable.
const (
	wasbasStdoutHead   = 12 << 10
	wasbasStdoutTail   = 4 << 10
	wasbasMaxDiags     = 50
	wasbasLineRunes    = 200
	wasbasMessageRunes = 300
	wasbasMaxQuery     = 256
	wasbasDocRunes     = 1200
)

// Time limits: the default and the largest run time limit (spec section 13), the extra time a run may spend waiting
// for a run slot and compiling (Part 0 P2-17), the bound of a check, and one day of virtual clock in ms (P2-5).
const (
	wasbasDefaultTimeout = 5 * time.Second
	wasbasMaxTimeoutMs   = 30_000
	wasbasRunSlack       = 20 * time.Second
	wasbasCheckTimeout   = 20 * time.Second
	wasbasDayMs          = 86_400_000
)

// Graphics runs (P3 Part 0 section 10): the default and the largest frame limit, and the most key events per run.
const (
	wasbasDefaultFrames = 300
	wasbasMaxFrames     = 6000
	wasbasMaxKeyEvents  = 1000
)

// wasbasNamePattern is the project folder name rule of Part 0 P2-13; a trailing dot or space is refused separately.
var wasbasNamePattern = regexp.MustCompile(`^[A-Za-z0-9][A-Za-z0-9 _.-]{0,63}$`)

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
	// NoAI runs the program without the on-device models and without speech (a run for a remote A2A peer): its AI jobs
	// and its speech rows answer as when no model is installed.
	NoAI bool
}

// WasBasKeyEvent is one scripted key press of a run (P3 Part 0 sections 7.6 and 10). Key is a key name such as right,
// with or without the KEY_ prefix. It goes down at frame Frame (0 = before the first Flip) and stays down for Hold
// frames (0 counts as 1). The decoder sets -1 for a frame or hold that is not a whole number, which the tool refuses.
type WasBasKeyEvent struct {
	Frame int
	Key   string
	Hold  int
}

// ExecuteWasBas runs the wasbas tool. Output is one JSON object whose status is ok, error or policy_denied; open also
// carries the desktop event that opens the app. The answer never exceeds the budget derived from OutputBudget.
func ExecuteWasBas(ctx context.Context, cfg *config.Config, req WasBasRequest) (result VirtualDesktopExecution) {
	if ctx == nil {
		ctx = context.Background()
	}
	budget := wasbasBudget(req.OutputBudget)
	defer func() {
		if len(result.Output) > budget {
			result = wasbasFailure("error", "output_budget_exceeded", "The answer did not fit the inline budget.")
		}
	}()
	switch strings.ToLower(strings.TrimSpace(req.Operation)) {
	case "check":
		return wasbasCheck(ctx, cfg, req, budget)
	case "run":
		return wasbasRun(ctx, cfg, req, budget)
	case "docs":
		return wasbasDocs(req, budget)
	case "save":
		return wasbasSave(ctx, cfg, req)
	case "open":
		return wasbasOpen(ctx, cfg, req)
	default:
		return wasbasFailure("error", "invalid_request", "operation must be check, run, docs, save or open.")
	}
}

// ---- requests and failures ------------------------------------------------------------------------------------

// wasbasError is a failure answer that travels as an error from the loaders to the operation.
type wasbasError struct {
	status  string
	code    string
	message string
}

func (e *wasbasError) Error() string { return e.message }

func wasbasErr(status, code, message string) error {
	return &wasbasError{status: status, code: code, message: message}
}

// wasbasErrorResult turns a loader error or a service.RequestError (bad_path, no_entry, too_many_files, too_large)
// into the failure answer.
func wasbasErrorResult(err error) VirtualDesktopExecution {
	var we *wasbasError
	if errors.As(err, &we) {
		return wasbasFailure(we.status, we.code, we.message)
	}
	var re *service.RequestError
	if errors.As(err, &re) {
		return wasbasFailure("error", re.Code, wasbasClipRunes(re.Message, wasbasMessageRunes))
	}
	return wasbasFailure("error", "wasbas_failed", "WasBas could not handle this request.")
}

// wasbasSource is what a check or run works on: the project files and the path the answer shows (the workspace path,
// or the file name of inline code).
type wasbasSource struct {
	files []service.File
	path  string
}

// wasbasSources builds the files of a check or run. Inline code wins (path then only names the file); otherwise path
// names a .bas file or a project folder in the desktop workspace.
func wasbasSources(ctx context.Context, cfg *config.Config, req WasBasRequest) (wasbasSource, error) {
	if req.Code != "" {
		name := wasbasInlineName(req.Path)
		return wasbasSource{files: []service.File{{Path: name, Text: req.Code}}, path: name}, nil
	}
	if strings.TrimSpace(req.Path) == "" {
		return wasbasSource{}, wasbasErr("error", "invalid_request", "check and run need code (the BASIC source) or path (a .bas file or project folder below WasBas/).")
	}
	return wasbasLoad(ctx, cfg, req.Path)
}

// wasbasInlineName is the file name of inline code: the base name of path when it is a valid .bas name, else main.bas.
func wasbasInlineName(raw string) string {
	base := path.Base(strings.ReplaceAll(strings.TrimSpace(raw), "\x5c", "/"))
	if wasbasIsBas(base) && wasbasNamePattern.MatchString(base) {
		return base
	}
	return "main.bas"
}

// wasbasIsBas reports a name that ends in .bas (any case).
func wasbasIsBas(p string) bool {
	return len(p) > len(".bas") && strings.EqualFold(p[len(p)-len(".bas"):], ".bas")
}

// ---- check ----------------------------------------------------------------------------------------------------

type wasbasDiagOut struct {
	Code       string `json:"code"`
	Severity   string `json:"severity"`
	File       string `json:"file,omitempty"`
	Line       int    `json:"line"`
	Col        int    `json:"col"`
	Message    string `json:"message"`
	SourceLine string `json:"source_line,omitempty"`
}

type wasbasCheckOut struct {
	Status      string          `json:"status"`
	Operation   string          `json:"operation"`
	Path        string          `json:"path"`
	Entry       string          `json:"entry"`
	OK          bool            `json:"ok"`
	Errors      int             `json:"errors"`
	Warnings    int             `json:"warnings"`
	Diagnostics []wasbasDiagOut `json:"diagnostics"`
	Truncated   bool            `json:"truncated,omitempty"`
	Note        string          `json:"note,omitempty"`
}

// wasbasCheck compiles the project without running it and reports every diagnostic with its source line.
func wasbasCheck(ctx context.Context, cfg *config.Config, req WasBasRequest, budget int) VirtualDesktopExecution {
	src, err := wasbasSources(ctx, cfg, req)
	if err != nil {
		return wasbasErrorResult(err)
	}
	p, err := service.Project(src.files, "")
	if err != nil {
		return wasbasErrorResult(err)
	}
	cctx, cancel := context.WithTimeout(ctx, wasbasCheckTimeout)
	defer cancel()
	resp := service.Check(cctx, p)
	lines := wasbasLines{}
	diags := make([]wasbasDiagOut, 0, len(resp.Diagnostics))
	errs, warns := 0, 0
	for _, d := range resp.Diagnostics {
		switch d.Severity {
		case "error":
			errs++
		case "warning":
			warns++
		}
		diags = append(diags, wasbasDiagOut{Code: d.Code, Severity: d.Severity, File: d.File, Line: d.Range.Start.Line, Col: d.Range.Start.Col, Message: wasbasClipRunes(d.Message, wasbasMessageRunes), SourceLine: lines.line(src.files, d.File, d.Range.Start.Line)})
	}
	keep, excerpts := min(len(diags), wasbasMaxDiags), true
	build := func() any {
		out := wasbasCheckOut{Status: "ok", Operation: "check", Path: src.path, Entry: resp.Entry, OK: errs == 0, Errors: errs, Warnings: warns, Diagnostics: make([]wasbasDiagOut, 0, keep)}
		for _, d := range diags[:keep] {
			if !excerpts {
				d.SourceLine = ""
			}
			out.Diagnostics = append(out.Diagnostics, d)
		}
		if keep < len(diags) {
			out.Truncated = true
			out.Note = fmt.Sprintf("%d more diagnostics are not shown; fix the first ones and check again.", len(diags)-keep)
		}
		return out
	}
	limit := func(n int) func() { return func() { keep = min(keep, n) } }
	return wasbasFit(budget, build, limit(20), limit(10), func() { excerpts = false }, limit(5), limit(1), limit(0))
}

// ---- run ------------------------------------------------------------------------------------------------------

type wasbasRunErrorOut struct {
	Number     int    `json:"number"`
	Message    string `json:"message"`
	File       string `json:"file,omitempty"`
	Line       int    `json:"line,omitempty"`
	Col        int    `json:"col,omitempty"`
	SourceLine string `json:"source_line,omitempty"`
}

type wasbasRunOut struct {
	Status           string             `json:"status"`
	Operation        string             `json:"operation"`
	Path             string             `json:"path"`
	Entry            string             `json:"entry"`
	Stop             string             `json:"stop"`
	ExitCode         int                `json:"exit_code"`
	Stdout           string             `json:"stdout"`
	StdoutBytes      int                `json:"stdout_bytes"`
	StdoutTruncated  bool               `json:"stdout_truncated"`
	Screen           string             `json:"screen,omitempty"`
	ScreenOmitted    bool               `json:"screen_omitted,omitempty"`
	Error            *wasbasRunErrorOut `json:"error,omitempty"`
	Steps            int64              `json:"steps"`
	VirtualMs        int64              `json:"virtual_ms"`
	Frames           int                `json:"frames"`
	Commands         *host.CommandLog   `json:"commands,omitempty"`
	AssetsMissing    []string           `json:"assets_missing,omitempty"`
	Diagnostics      []wasbasDiagOut    `json:"diagnostics,omitempty"`
	DiagnosticsTotal int                `json:"diagnostics_total,omitempty"`
	Note             string             `json:"note,omitempty"`
}

// wasbasRun compiles the project to IR and runs it headless on the interpreter (no chaos), holding one of the two run
// slots that the HTTP API shares (Part 0 P2-17). stdout keeps its head and tail; the screen is shown only when the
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
	if req.TimeoutMs > 0 {
		timeout = time.Duration(min(req.TimeoutMs, wasbasMaxTimeoutMs)) * time.Millisecond
	}
	// The AI provider (nil without ready models) is closed when the run ends, also on a panic or a cancelled context.
	// Its calls get their own time on top of the program's: the context grows by the AI budget.
	var ai interp.AI
	var answers *wasbasAIAnswers
	if !req.NoAI {
		ai = WasBasNewAI(cfg)
	}
	var aiTime time.Duration
	if ai != nil {
		defer ai.Close()
		aiTime = wasbasAIBudget
		answers = &wasbasAIAnswers{AI: ai}
		ai = answers
	}
	// The speech provider (nil without the Phonon model) is closed here as well; NoAI turns it off too. Its synthesis
	// time does not count against the program's time either: the context grows by the speech budget. It returns no
	// text to the program, so a run with speech needs no isolation.
	var sp interp.Speech
	if !req.NoAI {
		sp = WasBasNewSpeech(cfg)
	}
	var speechTime time.Duration
	if sp != nil {
		defer sp.Close()
		speechTime = wasbasSpeechBudget
	}
	rctx, cancel := context.WithTimeout(ctx, timeout+wasbasRunSlack+aiTime+speechTime)
	defer cancel()
	resp := service.Run(rctx, p, service.RunOptions{Stdin: req.Stdin, Keys: req.Keys, MaxSteps: max(req.MaxSteps, 0), Timeout: timeout, StartMs: wasbasStartMs(req.Seed), MaxFrames: frames, KeyEvents: events, Assets: assets, AI: ai, Speech: sp})
	if resp.Status == "busy" {
		return wasbasFailure("error", "busy", "Both WasBas run slots are busy; try again in a moment.")
	}
	lines := wasbasLines{}
	var runErr *wasbasRunErrorOut
	if e := resp.Error; e != nil {
		runErr = &wasbasRunErrorOut{Number: e.Number, Message: wasbasClipRunes(e.Message, wasbasMessageRunes), File: e.File, Line: e.Line, Col: e.Col, SourceLine: lines.line(src.files, e.File, e.Line)}
	}
	var diags []wasbasDiagOut
	if resp.Status == "compile_error" {
		for _, d := range resp.Diagnostics {
			diags = append(diags, wasbasDiagOut{Code: d.Code, Severity: d.Severity, File: d.File, Line: d.Range.Start.Line, Col: d.Range.Start.Col, Message: wasbasClipRunes(d.Message, wasbasMessageRunes), SourceLine: lines.line(src.files, d.File, d.Range.Start.Line)})
		}
	}
	screen := ""
	if resp.ScreenTouched {
		screen = resp.Screen
	}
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
	fit := wasbasFit
	if answers.answered() {
		fit = wasbasFitIsolated
	}
	return fit(budget, build, diagLimit(10), cut(6<<10, 2<<10), lastLimit(32), cut(3<<10, 1<<10), lastLimit(16), cut(1536, 512), func() { showScreen = false }, lastLimit(8), cut(768, 256), diagLimit(3), lastLimit(4), cut(256, 128), cut(0, 0), diagLimit(0), lastLimit(0), func() { missingKeep = min(missingKeep, 1) }, func() { showCommands = false })
}

// wasbasAIBudget is the time the AI calls of one run may use in total (service caps it at the same number); the run
// context grows by it when a provider is set.
const wasbasAIBudget = 300 * time.Second

// wasbasEngine holds the Cactus engine bytes of the binary's own embedded assets, read once.
var wasbasEngine struct {
	once sync.Once
	wasm []byte
	err  error
}

// wasbasNoFetch is the model store's download function: the interpreter never downloads a model.
func wasbasNoFetch(context.Context, string) (io.ReadCloser, error) {
	return nil, errors.New("wasbas: the interpreter never downloads models")
}

// wasbasAI returns the on-device model provider for one run, or nil. A provider exists only when the platform can run
// the engine, the embedded engine file passes the pinned check, there is a data directory and the model store below
// it already holds a ready model. The provider is the interruptible one (a call in the server process must be
// stoppable); the caller closes it. The result is a nil interface, never a typed nil pointer.
func wasbasAI(cfg *config.Config) interp.AI {
	if cfg == nil || cfg.Directories.DataDir == "" || !cactus.Supported() {
		return nil
	}
	store := models.NewStore(filepath.Join(cfg.Directories.DataDir, "wasbas-models"), wasbasNoFetch)
	ready := false
	for _, st := range store.StatusAll() {
		if st.State == "ready" {
			ready = true
			break
		}
	}
	if !ready {
		return nil
	}
	wasbasEngine.once.Do(func() {
		wasbasEngine.wasm, wasbasEngine.err = fs.ReadFile(webassets.Namespace("ui"), "js/vendor/wasbas/cactus.wasm")
		if wasbasEngine.err == nil {
			wasbasEngine.err = cactus.CheckEngine(wasbasEngine.wasm)
		}
		if wasbasEngine.err != nil {
			slog.Warn("WasBas on-device models are off: the engine file is unusable", "error", wasbasEngine.err)
		}
	})
	if wasbasEngine.err != nil {
		return nil
	}
	return cactus.NewProvider(wasbasEngine.wasm, store)
}

// WasBasNewAI is the provider source of a run: wasbasAI. Tests (also of the agent package) replace it with a scripted
// provider so that no model file is loaded.
var WasBasNewAI = wasbasAI

// wasbasSpeechBudget is the synthesis time of one run (interp's default; service caps it at the same number); the
// run context grows by it when a speech provider is set.
const wasbasSpeechBudget = 150 * time.Second

// wasbasSpeechEngine holds the speech engine bytes of the binary's own embedded assets, read and checked once.
var wasbasSpeechEngine struct {
	once sync.Once
	wasm []byte
	err  error
}

// wasbasSpeech returns the speech provider for one run, or nil. A provider exists only when the platform can run the
// engine, the Phonon model files below phonon.Root() pass their pins, the embedded engine file passes CheckEngine
// and at least one voice is installed. Downloaded voices come from <DataDir>/phonon/voices. The caller closes it.
// The result is a nil interface, never a typed nil pointer.
func wasbasSpeech(cfg *config.Config) interp.Speech {
	if cfg == nil || !speech.Supported() {
		return nil
	}
	root := phonon.Root()
	if root == "" || phonon.ModelReady(root) != nil {
		return nil
	}
	wasbasSpeechEngine.once.Do(func() {
		wasbasSpeechEngine.wasm, wasbasSpeechEngine.err = fs.ReadFile(webassets.Namespace("ui"), "js/vendor/wasbas/wasbas-speech.wasm")
		if wasbasSpeechEngine.err == nil {
			wasbasSpeechEngine.err = speech.CheckEngine("wasbas-speech.wasm", wasbasSpeechEngine.wasm)
		}
		if wasbasSpeechEngine.err != nil {
			slog.Warn("WasBas speech is off: the engine file is unusable", "error", wasbasSpeechEngine.err)
		}
	})
	if wasbasSpeechEngine.err != nil {
		return nil
	}
	p := speech.NewProvider(wasbasSpeechEngine.wasm, root, cfg.Directories.DataDir)
	if len(p.Voices()) == 0 {
		p.Close()
		return nil
	}
	return p
}

// WasBasNewSpeech is the speech provider source of a run: wasbasSpeech. Tests may replace it.
var WasBasNewSpeech = wasbasSpeech

// wasbasAIAnswers wraps the provider of a run and counts the calls that returned text of a model (complete, transcribe,
// describe). A run with no such answer is not changed in any way. Embed returns numbers only and is not counted. A
// call may come from a job on another goroutine, hence the atomic counter.
type wasbasAIAnswers struct {
	interp.AI
	n atomic.Int64
}

func (a *wasbasAIAnswers) Complete(ctx context.Context, system, tools, text string) (string, error) {
	out, err := a.AI.Complete(ctx, system, tools, text)
	if err == nil {
		a.n.Add(1)
	}
	return out, err
}

func (a *wasbasAIAnswers) Transcribe(ctx context.Context, pcm []float32, language, keywords string) (string, error) {
	out, err := a.AI.Transcribe(ctx, pcm, language, keywords)
	if err == nil {
		a.n.Add(1)
	}
	return out, err
}

func (a *wasbasAIAnswers) Describe(ctx context.Context, rgb []byte, w, h int, options, language string) (string, error) {
	out, err := a.AI.Describe(ctx, rgb, w, h, options, language)
	if err == nil {
		a.n.Add(1)
	}
	return out, err
}

// Reason forwards the optional interp.AIReasoner of the wrapped provider (an empty answer means "missing").
func (a *wasbasAIAnswers) Reason(model string) string {
	if r, ok := a.AI.(interp.AIReasoner); ok {
		return r.Reason(model)
	}
	return ""
}

// answered reports that a model returned text during the run; a nil receiver (no provider) is false.
func (a *wasbasAIAnswers) answered() bool { return a != nil && a.n.Load() > 0 }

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

// wasbasRunNote explains a stop other than a plain end and says what the answer left out.
func wasbasRunNote(stop string, stdoutCut, screenCut, diagsCut bool) string {
	var notes []string
	switch stop {
	case "error":
		notes = append(notes, "The program stopped with a runtime error (see error).")
	case "compile_error":
		notes = append(notes, "The program does not compile (see diagnostics); nothing ran.")
	case "input_exhausted":
		notes = append(notes, "The program asked for more input than stdin had; pass one stdin line per Input.")
	case "step_limit":
		notes = append(notes, "The program hit the step limit (max_steps); it may loop forever.")
	case "time_limit":
		notes = append(notes, "The program hit the time limit (timeout_ms); it may loop forever.")
	case "output_limit":
		notes = append(notes, "The program printed more than the output limit (1 MiB).")
	case "memory_limit":
		notes = append(notes, "The program used more memory than allowed.")
	case "frame_limit":
		notes = append(notes, "The program hit the frame limit.")
	case "internal_error":
		notes = append(notes, "The interpreter failed; this is a WasBas bug, not a program error.")
	}
	if stdoutCut {
		notes = append(notes, "stdout shows its head and tail only (stdout_bytes is the full size).")
	}
	if screenCut {
		notes = append(notes, "The final screen was left out to fit.")
	}
	if diagsCut {
		notes = append(notes, "Not every diagnostic is shown (diagnostics_total); fix the first ones and run again.")
	}
	return strings.Join(notes, " ")
}

// wasbasHeadTail keeps the first head and the last tail bytes of s, cut at character boundaries, with a marker that
// counts the bytes in between. The flag is false when s fits.
func wasbasHeadTail(s string, head, tail int) (string, bool) {
	if len(s) <= head+tail {
		return s, false
	}
	for head > 0 && !utf8.RuneStart(s[head]) {
		head--
	}
	start := len(s) - tail
	for start < len(s) && !utf8.RuneStart(s[start]) {
		start++
	}
	return s[:head] + fmt.Sprintf("\n[... %d bytes omitted ...]\n", start-head) + s[start:], true
}

// wasbasStartMs is the virtual clock start of a run: seed mod one day, never negative (Part 0 P2-5).
func wasbasStartMs(seed int64) int64 {
	ms := seed % wasbasDayMs
	if ms < 0 {
		ms += wasbasDayMs
	}
	return ms
}

// ---- docs -----------------------------------------------------------------------------------------------------

type wasbasHitOut struct {
	Kind      string `json:"kind"`
	Name      string `json:"name"`
	Title     string `json:"title,omitempty"`
	Signature string `json:"signature,omitempty"`
	Doc       string `json:"doc,omitempty"`
	Example   string `json:"example,omitempty"`
}

type wasbasDocsOut struct {
	Status    string         `json:"status"`
	Operation string         `json:"operation"`
	Query     string         `json:"query"`
	Returned  int            `json:"returned"`
	Results   []wasbasHitOut `json:"results"`
	Truncated bool           `json:"truncated,omitempty"`
	Note      string         `json:"note,omitempty"`
}

// wasbasDocs searches the builtin reference and the language topics (reference.Search). An empty query lists the
// topics by id and title only.
func wasbasDocs(req WasBasRequest, budget int) VirtualDesktopExecution {
	query := strings.TrimSpace(req.Query)
	if utf8.RuneCountInString(query) > wasbasMaxQuery {
		return wasbasFailure("error", "invalid_request", fmt.Sprintf("query is longer than %d characters.", wasbasMaxQuery))
	}
	hits := reference.Search(query, max(req.Limit, 0))
	if query == "" {
		keep := len(hits)
		build := func() any {
			out := wasbasDocsOut{Status: "ok", Operation: "docs", Returned: keep, Results: make([]wasbasHitOut, 0, keep), Truncated: keep < len(hits), Note: "These are the language topics. Ask again with query set to a topic id, a keyword or a builtin name (for example Mid or InKey) to read the page."}
			for _, h := range hits[:keep] {
				out.Results = append(out.Results, wasbasHitOut{Kind: h.Kind, Name: h.Name, Title: h.Title})
			}
			return out
		}
		return wasbasFit(budget, build, func() { keep = min(keep, 10) }, func() { keep = min(keep, 5) })
	}
	keep, docRunes, examples := len(hits), wasbasDocRunes, true
	build := func() any {
		out := wasbasDocsOut{Status: "ok", Operation: "docs", Query: query, Returned: keep, Results: make([]wasbasHitOut, 0, keep)}
		shortened := false
		for _, h := range hits[:keep] {
			hit := wasbasHitOut{Kind: h.Kind, Name: h.Name, Title: h.Title, Signature: h.Signature, Doc: wasbasClipRunes(h.Doc, docRunes)}
			if examples {
				hit.Example = wasbasClipRunes(h.Example, docRunes)
			}
			shortened = shortened || hit.Doc != h.Doc || hit.Example != h.Example
			out.Results = append(out.Results, hit)
		}
		switch {
		case len(hits) == 0:
			out.Note = "Nothing matched. Try a builtin name (Mid, InKey, Rnd), a keyword (For, Select) or a topic id (procedures, arrays); an empty query lists the topics."
		case keep < len(hits) || shortened:
			out.Truncated = true
			out.Note = "Results were shortened to fit; ask for one name at a time (limit 1) to read a whole page."
		}
		return out
	}
	return wasbasFit(budget, build, func() { docRunes = 400 }, func() { examples = false }, func() { keep = min(keep, 5) }, func() { docRunes = 150 }, func() { keep = min(keep, 2) }, func() { keep = min(keep, 1) })
}

// ---- answers --------------------------------------------------------------------------------------------------

// wasbasLines splits project files into lines on first use, for the source excerpts of diagnostics and runtime errors.
type wasbasLines map[string][]string

// line returns line n (1-based) of file, trimmed and clipped, or "" when there is none.
func (l wasbasLines) line(files []service.File, file string, n int) string {
	if file == "" || n < 1 {
		return ""
	}
	lines, seen := l[file]
	if !seen {
		for _, f := range files {
			if f.Path == file {
				lines = strings.Split(strings.ReplaceAll(f.Text, "\r\n", "\n"), "\n")
				break
			}
		}
		l[file] = lines
	}
	if n > len(lines) {
		return ""
	}
	return wasbasClipRunes(strings.TrimSpace(lines[n-1]), wasbasLineRunes)
}

func wasbasBudget(requested int) int {
	if requested <= 0 {
		requested = wasbasDefaultBudget
	}
	return max(requested-wasbasBudgetSlack, wasbasMinBudget)
}

// wasbasEncode writes v as one line of JSON without HTML escaping, so that BASIC comparisons keep < and > readable.
func wasbasEncode(v any) string {
	var buf bytes.Buffer
	enc := json.NewEncoder(&buf)
	enc.SetEscapeHTML(false)
	if err := enc.Encode(v); err != nil {
		return `{"status":"error","code":"wasbas_failed","message":"result could not be encoded"}`
	}
	return strings.TrimRight(buf.String(), "\n")
}

// wasbasFit encodes the answer and applies the shortening steps one after the other until it fits the budget.
func wasbasFit(budget int, build func() any, steps ...func()) VirtualDesktopExecution {
	out := wasbasEncode(build())
	for _, step := range steps {
		if len(out) <= budget {
			break
		}
		step()
		out = wasbasEncode(build())
	}
	return VirtualDesktopExecution{Output: out}
}

// wasbasFitIsolated is wasbasFit for a run in which a model answered: the whole answer is wrapped as external data
// (the program's output may carry text that a model read from a picture or a sound), and the size check counts the
// wrapper, whose escaping makes the text longer. The result says that model text is in it.
func wasbasFitIsolated(budget int, build func() any, steps ...func()) VirtualDesktopExecution {
	wrap := func() string { return security.IsolateExternalData(wasbasEncode(build())) }
	out := wrap()
	for _, step := range steps {
		if len(out) <= budget {
			break
		}
		step()
		out = wrap()
	}
	return VirtualDesktopExecution{Output: out, ModelText: true}
}

type wasbasFailureOut struct {
	Status  string `json:"status"`
	Code    string `json:"code"`
	Message string `json:"message"`
}

func wasbasFailure(status, code, message string) VirtualDesktopExecution {
	return VirtualDesktopExecution{Output: wasbasEncode(wasbasFailureOut{Status: status, Code: code, Message: message})}
}

// wasbasClipRunes keeps at most maxRunes characters of s (the last one becomes an ellipsis when s is cut).
func wasbasClipRunes(s string, maxRunes int) string {
	s = strings.ToValidUTF8(s, string(utf8.RuneError))
	if maxRunes <= 0 {
		return ""
	}
	if utf8.RuneCountInString(s) <= maxRunes {
		return s
	}
	return string([]rune(s)[:maxRunes-1]) + "…"
}
