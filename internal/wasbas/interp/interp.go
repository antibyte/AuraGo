// Package interp executes WasBas IR at L0, L1 and L2. It is the test oracle.
package interp

import (
	"context"
	"fmt"
	"time"

	"aurago/internal/wasbas/host"
	"aurago/internal/wasbas/ir"
)

// StopReason tells why a run ended.
type StopReason string

const (
	StopDone           StopReason = "done"
	StopError          StopReason = "error"
	StopStepLimit      StopReason = "step_limit"
	StopTimeLimit      StopReason = "time_limit"
	StopMemoryLimit    StopReason = "memory_limit"
	StopFrameLimit     StopReason = "frame_limit"
	StopOutputLimit    StopReason = "output_limit"
	StopInputExhausted StopReason = "input_exhausted"
	StopInternal       StopReason = "internal_error"
)

// Options configure a run. Zero values select the defaults of Part 0 §4.9.
type Options struct {
	Platform   *Platform
	Stdin      []string
	Keys       string
	Chaos      bool
	Seed       uint64
	Fuel       int32
	MaxSteps   int64
	Timeout    time.Duration
	MaxHeap    int64
	MaxDepth   int
	MaxOutput  int
	MaxFrames  int
	StartMs    int64
	KeyEvents  []host.KeyEvent   // headless key script (section 7.6)
	Assets     host.AssetLoader  // nil: every asset is missing
	CallCounts map[string]uint64 // optional caller-owned profile of user function entries
	Cores      int               // wb_par.cores; 0 means 4
	// ParSpawnLimit and ParWorkerLife are test hooks for hosts that cannot start or keep workers:
	// at most ParSpawnLimit spawns succeed (0: no limit) and a worker ends, as a normal end, after
	// it posted ParWorkerLife messages (0: it lives on).
	ParSpawnLimit int
	ParWorkerLife int
	// AI is the engine behind the wb_ai rows; nil means none (every job is unavailable).
	AI AI
	// AIBudget is the time all provider calls of a run may take together; 0 means 300 s.
	// The time a call takes is not counted against Timeout.
	AIBudget time.Duration
	// Speech is the engine behind the wb_tts rows; nil means no speech model (Narrate and SpeechSound raise 95).
	// Its creator closes it; Run does not.
	Speech Speech
	// SpeechBudget is the synthesis time all Speech calls of a run may take together; 0 means 150 s. After it,
	// SpeechSound raises 95. The time a call takes is not counted against Timeout.
	SpeechBudget time.Duration
}

// RuntimeError is a BASIC runtime error that stopped the program.
type RuntimeError struct {
	Number  int
	Stmt    int
	Line    int
	Col     int
	File    string // m.Files of the statement's file (P4b section 8.1)
	Message string
}

// Result describes a finished run. PixelHash is the hash of the last QB
// present ("" when no QB screen is shown) and QBFrame that frame (P4c Part 0
// section 8.3).
type Result struct {
	Stop          StopReason
	ExitCode      int
	Stdout        string
	Screen        string
	ScreenTouched bool
	Error         *RuntimeError
	Internal      string
	Steps         int64
	VirtualMs     int64
	Suspends      int
	Slices        int
	Commands      map[string]int
	Frames        int
	Log           host.CommandLog
	AssetsMissing []string
	PixelHash     string
	QBFrame       host.QBFrame
}

var runtimeMessages = map[int]string{3: "Return without GoSub", 4: "Out of DATA", 5: "Illegal function call", 6: "Overflow", 7: "Out of memory", 9: "Subscript out of range", 11: "Division by zero", 13: "Type mismatch", 20: "Resume without error", 28: "Out of stack space", 52: "Bad file name or number", 53: "File not found", 54: "Bad file mode", 55: "File already open", 61: "Disk full", 62: "Input past end of file", 64: "Bad file name", 67: "Too many files", 73: "Advanced feature unavailable", 80: "Thread was cancelled", 81: "Deadlock", 91: "Object variable not set", 92: "AI model not available", 93: "AI request failed", 94: "AI job was cancelled", 95: "Speech model not available", 96: "Speech voice not available", 1000: "Unhandled exception"}

// runtimeMessage mirrors diag.RuntimeMessage (interp may not import diag).
func runtimeMessage(n int) string {
	if s, ok := runtimeMessages[n]; ok {
		return s
	}
	return fmt.Sprintf("Runtime error %d", n)
}

func (o Options) withDefaults() Options {
	if o.Fuel == 0 {
		o.Fuel = 1_000_000
	}
	if o.MaxSteps == 0 {
		o.MaxSteps = 50_000_000
	}
	if o.Timeout == 0 {
		o.Timeout = 10 * time.Second
	}
	if o.MaxHeap == 0 {
		o.MaxHeap = 256 << 20
	}
	if o.MaxDepth == 0 {
		o.MaxDepth = 10_000
	}
	if o.MaxOutput == 0 {
		o.MaxOutput = 1 << 20
	}
	return o
}

// stopSignal ends execution; it travels as a panic value and protect recovers it.
type stopSignal struct {
	reason StopReason
	err    *RuntimeError
	exit   int
	msg    string
}

// hostFunc executes one call.host. args hold int64 (i32/i64), float64 (f32/f64)
// or *strObj values in IR order; the results use the same encoding.
type hostFunc func(it *interp, h *ir.HostImport, args []any) []any

type interp struct {
	gui  guiState
	ctx  context.Context
	m    *ir.Module
	opts Options
	host hostFunc

	funcs   []*cfunc
	layouts map[*ir.HeapType]*layout
	strs    []*strObj
	gReg    map[*ir.Global]reg
	gI      []int64
	gF      []float64
	gR      []any

	steps    int64
	deadline time.Time
	heap     int64
	depth    int
	stmt     int

	mode int64
	fuel int64
	cont []*structObj

	tmpI []int64
	tmpF []float64
	tmpR []any

	commands map[string]int

	// catchable is set when the module imports wb.err_take (P4a Part 0
	// section 9.2); a failing Stmt import then records its error in errTaken.
	catchable bool
	errTaken  int32

	// Thread instances (par.go): mc is the run's machine, par the scheduler shared by all
	// instances, pin this instance and qStart the step count at which it got the baton.
	mc     *host.Machine
	par    *parSched
	pin    *parInst
	qStart int64

	aiSt  *aiState  // wb_ai jobs (ai.go)
	ttsSt *ttsState // wb_tts state of the run (tts.go)
}

func newInterp(ctx context.Context, m *ir.Module, opts Options) (*interp, error) {
	opts = opts.withDefaults()
	it := &interp{ctx: ctx, m: m, opts: opts, layouts: map[*ir.HeapType]*layout{}, gReg: map[*ir.Global]reg{}, commands: map[string]int{}, stmt: -1}
	it.deadline = time.Now().Add(opts.Timeout)
	it.fuel = int64(opts.Fuel)
	for _, s := range m.Strings {
		it.strs = append(it.strs, &strObj{u: s})
	}
	for _, g := range m.Globals {
		switch fileOf(g.Type) {
		case kInt:
			it.gReg[g] = reg{kInt, int32(len(it.gI))}
			it.gI = append(it.gI, 0)
		case kFlt:
			it.gReg[g] = reg{kFlt, int32(len(it.gF))}
			it.gF = append(it.gF, 0)
		default:
			it.gReg[g] = reg{kRef, int32(len(it.gR))}
			it.gR = append(it.gR, nil)
		}
	}
	for _, h := range m.Hosts {
		if h.Registry == host.IdxErrTake {
			it.catchable = true
		}
	}
	it.funcs = make([]*cfunc, len(m.Funcs))
	for i, f := range m.Funcs {
		it.funcs[i] = &cfunc{f: f}
	}
	for _, cf := range it.funcs {
		if err := it.compile(cf); err != nil {
			return nil, fmt.Errorf("func %s: %w", cf.f.Name, err)
		}
	}
	return it, nil
}

// protect runs fn and converts stop signals and Go panics into a stopSignal.
func (it *interp) protect(fn func()) (sig *stopSignal) {
	defer func() {
		if r := recover(); r != nil {
			if s, ok := r.(stopSignal); ok {
				sig = &s
				return
			}
			sig = &stopSignal{reason: StopInternal, msg: fmt.Sprint(r)}
		}
	}()
	fn()
	return nil
}

func (it *interp) rtErr(num, stmt int) *RuntimeError {
	e := &RuntimeError{Number: num, Stmt: -1, Message: runtimeMessage(num)}
	if stmt >= 0 && stmt < len(it.m.Stmts) {
		s := it.m.Stmts[stmt]
		e.Stmt, e.Line, e.Col = stmt, s.Line, s.Col
		if s.File >= 0 && s.File < len(it.m.Files) {
			e.File = it.m.Files[s.File]
		}
	}
	return e
}

func (it *interp) raise(num, stmt int) {
	panic(stopSignal{reason: StopError, err: it.rtErr(num, stmt)})
}

func (it *interp) halt(reason StopReason, msg string) {
	panic(stopSignal{reason: reason, msg: msg})
}

func (it *interp) alloc(n int64) {
	it.heap += n
	if it.heap > it.opts.MaxHeap {
		it.halt(StopMemoryLimit, "heap limit exceeded")
	}
}

func (it *interp) poll() {
	if it.pin != nil && it.pin.id != 0 && it.steps-it.qStart >= parQuantum {
		it.parYield()
	}
	if time.Now().After(it.deadline) {
		it.halt(StopTimeLimit, "time limit exceeded")
	}
	if it.ctx != nil && it.ctx.Err() != nil {
		it.halt(StopTimeLimit, "cancelled")
	}
}

// callFunc calls f with boxed args (int64, float64 or heap objects) and returns boxed results.
func (it *interp) callFunc(f *ir.Func, args []any) []any {
	cf := it.funcs[f.Index]
	fr := newFrame(cf)
	for i, r := range cf.params {
		setAny(fr, r, args[i])
	}
	out := &frame{i: make([]int64, len(f.Results)), f: make([]float64, len(f.Results)), r: make([]any, len(f.Results))}
	dsts := make([]reg, len(f.Results))
	for i, t := range f.Results {
		dsts[i] = reg{fileOf(t), int32(i)}
	}
	it.depth++
	it.run(cf, fr, out, dsts)
	it.depth--
	res := make([]any, len(dsts))
	for i, d := range dsts {
		res[i] = getAny(out, d)
	}
	return res
}
