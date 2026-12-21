package main

import (
	"context"
	"fmt"
	"io"
	"math"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"time"

	"aurago/internal/phonon"
	"aurago/internal/wasbas/cactus"
	"aurago/internal/wasbas/compiler"
	"aurago/internal/wasbas/host"
	"aurago/internal/wasbas/interp"
	"aurago/internal/wasbas/ir"
	"aurago/internal/wasbas/models"
	"aurago/internal/wasbas/speech"
)

func init() {
	register("build", "--profile debug|ide|release -o OUT.wasm [--map OUT.map.json] [--passes LIST] [--pgo FILE] PATH", cmdBuild)
	register("run", "[--level 0|1|2] [--profile debug|ide|release] [--passes LIST] [--pgo-out FILE] [--pgo-scenario FILE] [--stdin FILE] [--keys TEXT] [--chaos SEED] [--fuel N] [--max-steps N] [--timeout-ms N] [--models DIR] [--engine FILE] [--ai-budget-ms N] [--speech DIR] [--speech-engine FILE] [--json] PATH", cmdRun)
}

func cmdBuild(args []string, stdout, stderr io.Writer) int {
	fl := newFlags("build", stderr)
	profileName := fl.String("profile", "", "build profile: debug, ide or release (required)")
	outPath := fl.String("o", "", "output .wasm file (required)")
	mapPath := fl.String("map", "", "debug map output file")
	pgo := fl.String("pgo", "", "use a call profile from run --level 0 --pgo-out (release only)")
	passList := fl.String("passes", "", "optimizer pass list (see wasbas-dev passes)")
	path, code := onePath(fl, args, stderr)
	if code != exitOK {
		return code
	}
	if *profileName == "" || *outPath == "" {
		fmt.Fprintln(stderr, "build: --profile and -o are required")
		return exitUsage
	}
	prof, err := ir.ParseProfile(*profileName)
	if err != nil {
		fmt.Fprintf(stderr, "build: %v\n", err)
		return exitUsage
	}
	opts, err := passFlag(*passList, ir.L2, prof)
	if err != nil {
		fmt.Fprintf(stderr, "build: %v\n", err)
		return exitUsage
	}
	p, ok := loadProject(path, stderr)
	if !ok {
		return exitUsage
	}
	if *pgo != "" {
		if err := applyPGO(*pgo, p, prof, &opts); err != nil {
			fmt.Fprintf(stderr, "build: --pgo: %v\n", err)
			return exitUsage
		}
	}
	res := compiler.BuildWith(context.Background(), p, prof, opts)
	printDiags(stderr, res.FileSet, res.Diagnostics)
	if res.Wasm == nil {
		return moduleExit(res.Diagnostics)
	}
	if err := os.WriteFile(*outPath, res.Wasm, 0o644); err != nil {
		fmt.Fprintf(stderr, "build: %v\n", err)
		return exitUsage
	}
	if *mapPath != "" {
		if err := os.WriteFile(*mapPath, res.DebugMap, 0o644); err != nil {
			fmt.Fprintf(stderr, "build: %v\n", err)
			return exitUsage
		}
	}
	fmt.Fprintf(stdout, "%s %d bytes (profile %s)\n", *outPath, len(res.Wasm), res.Profile)
	return exitOK
}

func cmdRun(args []string, stdout, stderr io.Writer) int {
	fl := newFlags("run", stderr)
	level := fl.Int("level", 1, "IR level 0, 1 or 2")
	profileName := fl.String("profile", "ide", "profile for level 2: debug, ide or release")
	stdinPath := fl.String("stdin", "", "file with input lines")
	keys := fl.String("keys", "", "InKey queue")
	chaos := false
	var seed uint64
	fl.Func("chaos", "chaos seed (level 2): suspending calls suspend at random", func(s string) error {
		v, err := strconv.ParseUint(s, 10, 64)
		if err != nil {
			return err
		}
		seed, chaos = v, true
		return nil
	})
	fuel := fl.Int("fuel", 1000000, "fuel refill at level 2")
	maxSteps := fl.Int64("max-steps", 0, "step limit (0 = interpreter default)")
	timeoutMs := fl.Int64("timeout-ms", 0, "wall-clock limit in ms (0 = interpreter default)")
	modelsDir := fl.String("models", "", "directory with the on-device model files (needle3.cact, whistle.cact, mirage.cact); a running model call cannot be interrupted except by ending the process")
	enginePath := fl.String("engine", "ui/js/vendor/wasbas/cactus.wasm", "Cactus engine file for --models (must be the pinned cactus.wasm)")
	aiBudgetMs := fl.Int64("ai-budget-ms", 0, "total time of the model calls of the run in ms (0 = 300000)")
	speechDir := fl.String("speech", "", "Phonon bundle folder with model/ and voices/ for Narrate and SpeechSound (files are checked against their pins; 150 s of synthesis per run)")
	speechEngine := fl.String("speech-engine", "ui/js/vendor/wasbas/wasbas-speech.wasm", "speech engine file for --speech (must be the pinned wasbas-speech.wasm)")
	asJSON := fl.Bool("json", false, "print the result as JSON")
	pgoOut := fl.String("pgo-out", "", "write a call profile on successful completion (level 0 only)")
	scenario := fl.String("pgo-scenario", "", "headless inputs and frame limit for --pgo-out (gallery expect.json format)")
	passList := fl.String("passes", "", "optimizer pass list (see wasbas-dev passes)")
	path, code := onePath(fl, args, stderr)
	if code != exitOK {
		return code
	}
	lvl, prof, ok := levelAndProfile(*level, *profileName, stderr)
	if !ok {
		return exitUsage
	}
	if chaos && lvl != ir.L2 {
		fmt.Fprintln(stderr, "run: --chaos needs --level 2")
		return exitUsage
	}
	if *pgoOut != "" && lvl != ir.L0 {
		fmt.Fprintln(stderr, "run: --pgo-out requires --level 0 to count calls before inlining")
		return exitUsage
	}
	copts, err := passFlag(*passList, lvl, prof)
	if err != nil {
		fmt.Fprintf(stderr, "run: %v\n", err)
		return exitUsage
	}
	if *fuel <= 0 || *fuel > math.MaxInt32 || *maxSteps < 0 || *timeoutMs < 0 {
		fmt.Fprintln(stderr, "run: --fuel must be in 1..2147483647; --max-steps and --timeout-ms must not be negative")
		return exitUsage
	}
	if *aiBudgetMs < 0 {
		fmt.Fprintln(stderr, "run: --ai-budget-ms must not be negative")
		return exitUsage
	}
	var ai *cactus.Provider
	if *modelsDir != "" {
		if !cactus.Supported() {
			fmt.Fprintln(stderr, "run: --models needs an amd64 or arm64 build")
			return exitUsage
		}
		engine, err := os.ReadFile(*enginePath)
		if err != nil {
			fmt.Fprintf(stderr, "run: --engine: %v\n", err)
			return exitUsage
		}
		if err := cactus.CheckEngine(engine); err != nil {
			fmt.Fprintln(stderr, "run: --engine is not the pinned cactus.wasm")
			return exitUsage
		}
		// The developer's own process: Ctrl-C ends it, so the fast mode that cannot interrupt a running call is fine.
		ai = cactus.NewProviderWith(engine, models.NewStore(*modelsDir, noFetch), cactus.Options{NoInterrupt: true})
		defer ai.Close()
	}
	var sp *speech.Provider
	if *speechDir != "" {
		if !speech.Supported() {
			fmt.Fprintln(stderr, "run: --speech needs an amd64 or arm64 build")
			return exitUsage
		}
		engine, err := os.ReadFile(*speechEngine)
		if err != nil {
			fmt.Fprintf(stderr, "run: --speech-engine: %v\n", err)
			return exitUsage
		}
		if err := speech.CheckEngine("wasbas-speech.wasm", engine); err != nil {
			fmt.Fprintln(stderr, "run: --speech-engine is not the pinned wasbas-speech.wasm")
			return exitUsage
		}
		if err := phonon.ModelReady(*speechDir); err != nil {
			fmt.Fprintf(stderr, "run: --speech: %v\n", err)
			return exitUsage
		}
		sp = speech.NewProvider(engine, *speechDir, "")
		defer sp.Close()
		if len(sp.Voices()) == 0 {
			fmt.Fprintln(stderr, "run: --speech: no installed voice in the folder's voices/")
			return exitUsage
		}
	}
	var stdin []string
	if *stdinPath != "" {
		data, err := os.ReadFile(*stdinPath)
		if err != nil {
			fmt.Fprintf(stderr, "run: %v\n", err)
			return exitUsage
		}
		stdin = inputLines(string(data))
	}
	p, ok := loadProject(path, stderr)
	if !ok {
		return exitUsage
	}
	res := compiler.IRWith(context.Background(), p, lvl, prof, copts)
	printDiags(stderr, res.FileSet, res.Diagnostics)
	if res.Module == nil {
		return moduleExit(res.Diagnostics)
	}
	opts := interp.Options{Stdin: stdin, Keys: *keys, Chaos: chaos, Seed: seed, Fuel: int32(*fuel), MaxSteps: *maxSteps, Timeout: time.Duration(*timeoutMs) * time.Millisecond, Assets: projectAssets(path)}
	if *scenario != "" {
		if *pgoOut == "" || *stdinPath != "" || *keys != "" {
			fmt.Fprintln(stderr, "run: --pgo-scenario requires --pgo-out and supplies its own stdin and keys")
			return exitUsage
		}
		if err := loadPGOScenario(*scenario, &opts); err != nil {
			fmt.Fprintf(stderr, "run: --pgo-scenario: %v\n", err)
			return exitUsage
		}
	}
	if *pgoOut != "" {
		opts.CallCounts = make(map[string]uint64)
	}
	if ai != nil {
		opts.AI = ai
		opts.AIBudget = time.Duration(*aiBudgetMs) * time.Millisecond
	}
	if sp != nil {
		opts.Speech = sp
	}
	r := interp.Run(context.Background(), res.Module, opts)
	frameGoal := opts.MaxFrames > 0 && r.Stop == interp.StopFrameLimit && r.Frames == opts.MaxFrames
	if *pgoOut != "" && (frameGoal || opts.MaxFrames == 0 && r.Stop == interp.StopDone) {
		if err := writePGO(*pgoOut, p, opts.CallCounts); err != nil {
			fmt.Fprintf(stderr, "run: --pgo-out: %v\n", err)
			return exitUsage
		}
	}
	if *asJSON {
		if err := writeJSON(stdout, runJSONOf(r)); err != nil {
			fmt.Fprintf(stderr, "run: %v\n", err)
			return exitUsage
		}
	} else {
		reportRun(stdout, stderr, res.Module, p.Entry, r)
	}
	if frameGoal {
		return exitOK
	}
	if opts.MaxFrames > 0 && r.Stop == interp.StopDone {
		fmt.Fprintln(stderr, "run: program ended before the requested frame limit")
		return exitStopped
	}
	return stopExit(r.Stop)
}

// projectAssets loads "assets/..." files from the folder of the program (or the project folder itself), so that
// programs with LoadSound and LoadImage run from the command line. It returns nil when there is no assets folder.
func projectAssets(path string) host.AssetLoader {
	dir := path
	if fi, err := os.Stat(path); err == nil && !fi.IsDir() {
		dir = filepath.Dir(path)
	}
	if fi, err := os.Stat(filepath.Join(dir, "assets")); err != nil || !fi.IsDir() {
		return nil
	}
	return func(p string) ([]byte, bool) {
		if !host.ValidAssetPath(p) {
			return nil, false
		}
		return readProjectAsset(dir, p)
	}
}

const maxProjectAsset = 64 << 20

// readProjectAsset reads one validated asset path below dir. It refuses links (symbolic links and junctions) in any
// part of the path, anything but a regular file, reserved Windows device names (with or without an extension), and
// files over 64 MiB; the size is taken from the open file and the read is bounded by it.
func readProjectAsset(dir, p string) ([]byte, bool) {
	cur := dir
	segs := strings.Split(p, "/")
	for i, seg := range segs {
		if reservedDeviceName(seg) {
			return nil, false
		}
		cur = filepath.Join(cur, seg)
		fi, err := os.Lstat(cur)
		if err != nil {
			return nil, false
		}
		if i < len(segs)-1 && fi.Mode()&(os.ModeSymlink|os.ModeIrregular) == 0 && fi.IsDir() {
			continue
		}
		if i == len(segs)-1 && fi.Mode().IsRegular() {
			break
		}
		return nil, false
	}
	f, err := os.Open(cur)
	if err != nil {
		return nil, false
	}
	defer f.Close()
	fi, err := f.Stat()
	if err != nil || !fi.Mode().IsRegular() || fi.Size() > maxProjectAsset {
		return nil, false
	}
	data, err := io.ReadAll(io.LimitReader(f, fi.Size()+1))
	if err != nil || int64(len(data)) > fi.Size() {
		return nil, false
	}
	return data, true
}

// reservedDeviceName reports whether a path segment names a Windows device (CON, PRN, AUX, NUL, COM1-9, LPT1-9,
// CONIN$, CONOUT$), with or without an extension and with trailing dots or spaces. It applies on every system so
// that a project behaves the same everywhere.
func reservedDeviceName(seg string) bool {
	base := seg
	if i := strings.IndexByte(base, '.'); i >= 0 {
		base = base[:i]
	}
	base = strings.ToUpper(strings.TrimRight(base, " "))
	switch base {
	case "CON", "PRN", "AUX", "NUL", "CONIN$", "CONOUT$":
		return true
	}
	if len(base) == 4 && (strings.HasPrefix(base, "COM") || strings.HasPrefix(base, "LPT")) && base[3] >= '1' && base[3] <= '9' {
		return true
	}
	return false
}

// noFetch is the model store's download function: the developer CLI never downloads models either.
func noFetch(context.Context, string) (io.ReadCloser, error) {
	return nil, fmt.Errorf("wasbas-dev never downloads models; put the files into --models")
}

// inputLines splits stdin text like a conformance .in file: CRLF → LF, one trailing "\n"
// removed, and an empty text means no lines.
func inputLines(text string) []string {
	text = strings.ReplaceAll(text, "\r\n", "\n")
	if text == "" {
		return nil
	}
	return strings.Split(strings.TrimSuffix(text, "\n"), "\n")
}

// reportRun writes the program output to stdout and the run report to stderr (Part 0 §9).
func reportRun(stdout, stderr io.Writer, m *ir.Module, entry string, r interp.Result) {
	io.WriteString(stdout, r.Stdout)
	if r.Error != nil {
		fmt.Fprintf(stderr, "runtime error %d (%s) at %s:%d:%d\n", r.Error.Number, r.Error.Message, stmtFile(m, r.Error.Stmt, entry), r.Error.Line, r.Error.Col)
	}
	if r.Stop != interp.StopDone && r.Stop != interp.StopError {
		fmt.Fprintf(stderr, "stopped: %s\n", r.Stop)
	}
	if r.Internal != "" {
		fmt.Fprintf(stderr, "internal: %s\n", r.Internal)
	}
	if r.ExitCode != 0 {
		fmt.Fprintf(stderr, "exit code %d\n", r.ExitCode)
	}
}

// stmtFile returns the file of statement id stmt, or fallback when it is unknown.
func stmtFile(m *ir.Module, stmt int, fallback string) string {
	if stmt >= 0 && stmt < len(m.Stmts) {
		if fi := m.Stmts[stmt].File; fi >= 0 && fi < len(m.Files) {
			return m.Files[fi]
		}
	}
	return fallback
}

// stopExit maps a stop reason to the run exit code: 0 done, 4 runtime error, 3 internal, 5 other.
func stopExit(stop interp.StopReason) int {
	switch stop {
	case interp.StopDone:
		return exitOK
	case interp.StopError:
		return exitRuntime
	case interp.StopInternal:
		return exitInternal
	default:
		return exitStopped
	}
}

type runErrorJSON struct {
	Number  int    `json:"number"`
	Stmt    int    `json:"stmt"`
	Line    int    `json:"line"`
	Col     int    `json:"col"`
	Message string `json:"message"`
}

// runJSON is the `run --json` document; field order as in Part 0 §9.
type runJSON struct {
	Stop          string        `json:"stop"`
	ExitCode      int           `json:"exit_code"`
	Stdout        string        `json:"stdout"`
	Screen        string        `json:"screen"`
	ScreenTouched bool          `json:"screen_touched"`
	Error         *runErrorJSON `json:"error"`
	Steps         int64         `json:"steps"`
	VirtualMs     int64         `json:"virtual_ms"`
	Suspends      int           `json:"suspends"`
	Slices        int           `json:"slices"`
}

func runJSONOf(r interp.Result) runJSON {
	out := runJSON{Stop: string(r.Stop), ExitCode: r.ExitCode, Stdout: r.Stdout, Screen: r.Screen, ScreenTouched: r.ScreenTouched, Steps: r.Steps, VirtualMs: r.VirtualMs, Suspends: r.Suspends, Slices: r.Slices}
	if r.Error != nil {
		out.Error = &runErrorJSON{Number: r.Error.Number, Stmt: r.Error.Stmt, Line: r.Error.Line, Col: r.Error.Col, Message: r.Error.Message}
	}
	return out
}
