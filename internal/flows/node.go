package flows

import (
	"context"
	"errors"
	"fmt"
	"log/slog"
	"sort"
	"sync"
	"sync/atomic"
	"time"
)

// DefaultNodeTimeout applies when neither the node nor its definition sets a timeout.
const DefaultNodeTimeout = 120 * time.Second

// Effect is an outward effect of a node, shown before publishing.
type Effect string

const (
	EffectSendsMessage    Effect = "sends_message"
	EffectWritesFiles     Effect = "writes_files"
	EffectControlsDevices Effect = "controls_devices"
	EffectRunsCode        Effect = "runs_code"
	EffectDeletes         Effect = "deletes"
	EffectSystemChange    Effect = "system_change"
)

// Availability states of a node type.
const (
	AvailableState  = "available"
	NeedsSetupState = "needs_setup"
	BlockedState    = "blocked"
)

// Availability tells the UI and the validator whether a node type can run now.
type Availability struct {
	State         string `json:"state"`
	Code          string `json:"code,omitempty"`
	Reason        string `json:"reason,omitempty"`
	ConfigSection string `json:"config_section,omitempty"`
}

// Parameter kinds understood by the editor's form generator.
const (
	ParamText              = "text"
	ParamTextarea          = "textarea"
	ParamNumber            = "number"
	ParamBool              = "bool"
	ParamSelect            = "select"
	ParamSegmented         = "segmented"
	ParamMultiSelect       = "multiselect"
	ParamFile              = "file"
	ParamJSON              = "json"
	ParamKeyValue          = "keyvalue"
	ParamSecretRef         = "secret_ref"
	ParamConditionGroup    = "condition_group"
	ParamCron              = "cron"
	ParamDateTime          = "datetime"
	ParamFields            = "fields"
	ParamCases             = "cases"
	ParamTags              = "tags"
	ParamDecisionQuestions = "decision_questions"
	ParamDecisionImages    = "decision_images"
)

// Option is one choice of a select-like parameter.
type Option struct {
	Value    string `json:"value"`
	LabelKey string `json:"label_key,omitempty"`
	Label    string `json:"label,omitempty"`
	// CardLabelKey is an optional short word for the node card's second line (the control keeps
	// LabelKey). Only file.write's if_exists sets it; the node-types API sends it as card_label.
	CardLabelKey string `json:"card_label_key,omitempty"`
}

// Visibility shows a parameter only when another parameter has one of the given values.
type Visibility struct {
	Param  string   `json:"param"`
	Equals []string `json:"equals"`
}

// ParamSpec describes one node parameter.
type ParamSpec struct {
	Name          string      `json:"name"`
	Kind          string      `json:"kind"`
	LabelKey      string      `json:"label_key,omitempty"`
	HelpKey       string      `json:"help_key,omitempty"`
	Label         string      `json:"label,omitempty"`
	Help          string      `json:"help,omitempty"`
	Required      bool        `json:"required,omitempty"`
	Templatable   bool        `json:"templatable,omitempty"`
	Default       any         `json:"default,omitempty"`
	Min           *float64    `json:"min,omitempty"`
	Max           *float64    `json:"max,omitempty"`
	Step          *float64    `json:"step,omitempty"`
	Options       []Option    `json:"options,omitempty"`
	OptionsSource string      `json:"options_source,omitempty"`
	VisibleIf     *Visibility `json:"visible_if,omitempty"`
	SensitiveSink bool        `json:"sensitive_sink,omitempty"`
	// OutputIndependent: the param reaches only the node's effect, never its output;
	// a ref here does not taint the output. A param that is also a SensitiveSink
	// still warns. Only set it after checking that Execute copies nothing of the
	// param into the output (the effect of the node, a file, a message, is what the
	// data is for, and what the node returns is built from other params and from
	// the tool's answer). The lint reads it; it is not part of the editor's API.
	OutputIndependent bool `json:"-"`
	// SecretTarget: the param decides where the node sends its vault secret (the address of a
	// request, where only data that can reach its scheme, user info, host or port counts, see
	// secretTargetFixed). While a ParamSecretRef param of the node is set,
	// untrusted data reaching it is an error (IssueUntrustedSecretTarget), not the
	// warning of a SensitiveSink. It takes effect together with SensitiveSink. The lint
	// reads it; it is not part of the editor's API.
	SecretTarget bool `json:"-"`
	// URLTarget: the param is a web address the node connects to. Untrusted data that can
	// reach its scheme, user info, host or port is an error (IssueUntrustedURLTarget), not
	// the warning of a SensitiveSink; data after a literal "https://host/" (the path, the
	// query, the fragment) keeps the warning. While a secret is set, SecretTarget decides
	// first. It takes effect together with SensitiveSink. The lint reads it; it is not part
	// of the editor's API.
	URLTarget bool `json:"-"`
	// FenceUntrusted: untrusted values (Env.Untrusted) that a template splices into the
	// param reach Execute inside the external-data fence, so a model that reads the param
	// can tell the author's text from outside data. A text param gets the whole-value fence
	// (fenceUntrusted). A structured model param is fenced per leaf (fenceUntrustedLeaves): a value
	// that a single-expression template reads keeps its JSON type, and its string leaves and
	// its keys that do not look like identifiers are fenced; a value spliced into text gets the
	// whole-value fence; the author's literal JSON stays as written. Set it on a param that
	// goes to a model as material. Structured params still validate resolved structural
	// fields before building the model request. The resolved param, and so the
	// run log, shows the fenced value. It is not part of the editor's API.
	FenceUntrusted bool        `json:"-"`
	Fields         []ParamSpec `json:"fields,omitempty"`
}

// FieldSpec describes one declared output field.
type FieldSpec struct {
	Name           string `json:"name"`
	Type           string `json:"type"`
	DescriptionKey string `json:"description_key,omitempty"`
	Primary        bool   `json:"primary,omitempty"`
}

// ExecuteFunc runs a node.
type ExecuteFunc func(ctx context.Context, in ExecInput) (ExecResult, error)

// NodeInput is the output of an upstream node delivered on an incoming edge.
type NodeInput struct {
	NodeID string
	Key    string
	Port   string
	Output map[string]any
}

// RunInfo identifies the run a node executes in.
type RunInfo struct {
	ID        string
	FlowID    string
	Mode      RunMode
	Revision  int
	StartedAt time.Time
}

// ExecInput is everything a node receives.
//
// Read-only contract: Params and Inputs (and any list or object inside them)
// can share memory with the run's data, because a single-expression template
// resolves to the referenced value itself, not a copy. A node's Execute must
// not modify them in place; clone before changing anything.
type ExecInput struct {
	Flow     *Flow
	Node     *Node
	Params   map[string]any
	Inputs   []NodeInput
	Env      *Env
	Run      RunInfo
	Services *Services
	Logger   *slog.Logger
	// Slot lets a node that only waits give the run's global slot back (SlotParker); nil without one.
	Slot           SlotParker
	block          *resolvedBlock
	scope          *blockRunScope
	childCollector *childCollector
	childFrame     string
}

// ExecResult is a node's output. Ports nil means the definition's default port.
type ExecResult struct {
	Output    map[string]any
	Ports     []string
	ItemCount int
	Stop      *StopSignal
}

// StopSignal ends the whole run (logic.stop).
type StopSignal struct {
	Status  RunStatus
	Message string
}

// NodeError is a node failure with a stable code.
type NodeError struct {
	Code    string
	Message string
}

func (e *NodeError) Error() string { return e.Code + ": " + e.Message }

// NewNodeError builds a NodeError with a formatted message.
func NewNodeError(code, format string, args ...any) *NodeError {
	return &NodeError{Code: code, Message: fmt.Sprintf(format, args...)}
}

// asNodeError converts an error into a NodeError and returns nil only for a nil
// error. A typed-nil *NodeError wrapped in an error (a node that returns a nil
// *NodeError variable as its error) is reported as a failure with a fixed
// message instead of a nil pointer, so callers can always read Code and Message
// of a non-nil result.
func asNodeError(err error) *NodeError {
	if err == nil {
		return nil
	}
	var ne *NodeError
	if errors.As(err, &ne) {
		if ne == nil {
			return &NodeError{Code: "FLOW_NODE_FAILED", Message: "the node returned a nil error value"}
		}
		return ne
	}
	if errors.Is(err, context.DeadlineExceeded) {
		return &NodeError{Code: "FLOW_NODE_TIMEOUT", Message: "the node took too long"}
	}
	return &NodeError{Code: "FLOW_NODE_FAILED", Message: err.Error()}
}

// NodeDef defines a node type. UI metadata (keys, icon, color) is served by plan 1b's catalog API.
//
// The hooks OutputsFunc, OutputFieldsFunc, EffectsFunc, AvailabilityFunc and
// Validate see the raw node of a draft that may be half finished: parameters are
// unresolved (a template is still a string) and any value can be nil, of another
// type than expected, or huge. A hook must be pure, cheap, deterministic and must
// never panic. Validate and CollectEffects call hooks through catchPanic, and the
// engine recovers in describeNode and runNode, so a faulty definition cannot take
// down the caller, but the run then fails or the node is reported. Any other
// caller of a hook must go through catchPanic as well.
type NodeDef struct {
	// Only the schema adapter supplies this immutable source. Simulation
	// reconstructs a fresh definition without copying live callbacks.
	genericSource    *GenericTool
	Type             string
	Version          int
	Category         string
	Icon             string
	Color            string
	LabelKey         string
	DescriptionKey   string
	SummaryKey       string
	Label            string
	Description      string
	Trigger          bool
	Inputs           []string
	Outputs          []string
	OutputsFunc      func(n *Node) []string
	Params           []ParamSpec
	OutputFields     []FieldSpec
	OutputFieldsFunc func(n *Node) []FieldSpec
	PrimaryInput     string
	Tool             string
	Effects          []Effect
	EffectsFunc      func(n *Node) []Effect
	// SampleTextKeys names the translatable text fields of a trigger's built-in sample:
	// event variant ("" for the default sample) -> dotted field path -> i18n key.
	SampleTextKeys map[string]map[string]string
	// ErrorModes optionally restricts how runtime errors are handled for this
	// node. Empty keeps the historical stop/continue/error-port behavior.
	ErrorModes []ErrorMode
	// ContinuePort names the output port a failure is delivered on when the node's
	// on_error is "continue". Empty means the first non-error port. A node that branches
	// names its fail-closed branch (false of logic.if, default of logic.switch), so a
	// failed node never picks the branch that a success would have to earn. A name that
	// is not one of the node's ports is ignored.
	ContinuePort          string
	UntrustedOutput       bool
	DefaultTimeout        time.Duration
	AvailabilityFunc      func() Availability
	approvalAuthAvailable func() bool
	Validate              func(n *Node, vc ValidateContext) []Issue
	Execute               ExecuteFunc
}

// AllowsErrorMode reports whether mode is permitted for this definition. A nil
// or empty allowlist keeps the legacy set of error policies available.
func (d *NodeDef) AllowsErrorMode(mode ErrorMode) bool {
	if d == nil || len(d.ErrorModes) == 0 {
		return true
	}
	for _, allowed := range d.ErrorModes {
		if mode == allowed {
			return true
		}
	}
	return false
}

// catchPanic runs fn, a call into a node definition's hook, and returns the value
// of a panic in it, or nil when fn returned normally.
func catchPanic(fn func()) (panicked any) {
	defer func() { panicked = recover() }()
	fn()
	return nil
}

// InputPorts returns the input ports (none for triggers).
// The result can be the definition's own Inputs slice; treat it as read-only.
func (d *NodeDef) InputPorts() []string {
	if d.Trigger {
		return nil
	}
	if d.Inputs != nil {
		return d.Inputs
	}
	return []string{PortIn}
}

// OutputPorts returns the output ports of node n, including "error" when the node uses an error port.
// The returned slice is always a fresh copy, so callers may append to it.
// With a nil node OutputsFunc is not consulted: the ports come from Outputs, or
// are ["out"] when Outputs is nil, and no error port is added.
func (d *NodeDef) OutputPorts(n *Node) []string {
	var ports []string
	switch {
	case d.OutputsFunc != nil && n != nil:
		ports = append([]string(nil), d.OutputsFunc(n)...)
	case d.Outputs != nil:
		ports = append([]string(nil), d.Outputs...)
	default:
		ports = []string{PortOut}
	}
	if n != nil && n.Settings.OnError == ErrorPort {
		ports = append(ports, PortError)
	}
	return ports
}

// DefaultPort returns the first non-error output port or "".
func (d *NodeDef) DefaultPort(n *Node) string {
	var ports []string
	if catchPanic(func() { ports = d.OutputPorts(n) }) != nil {
		return ""
	}
	for _, p := range ports {
		if p != PortError {
			return p
		}
	}
	return ""
}

// Availability returns the current availability (available when no func is set).
func (d *NodeDef) Availability() Availability {
	if d.AvailabilityFunc == nil {
		return Availability{State: AvailableState}
	}
	return d.AvailabilityFunc()
}

// FieldsOf returns the declared output fields of node n (dynamic when OutputFieldsFunc is set).
// The result can be the definition's own OutputFields slice; treat it as read-only.
func (d *NodeDef) FieldsOf(n *Node) []FieldSpec {
	if d.OutputFieldsFunc != nil && n != nil {
		return d.OutputFieldsFunc(n)
	}
	return d.OutputFields
}

// EffectsOf returns the effects of node n.
// The result can be the definition's own Effects slice; treat it as read-only.
func (d *NodeDef) EffectsOf(n *Node) []Effect {
	if d.EffectsFunc != nil {
		return d.EffectsFunc(n)
	}
	return d.Effects
}

// Timeout returns the per-attempt timeout for node n. The node's timeout is
// clamped to MaxNodeTimeoutSeconds, so the result does not depend on the flow
// having been normalized.
func (d *NodeDef) Timeout(n *Node) time.Duration {
	if n != nil && n.Settings.TimeoutSeconds > 0 {
		secs := n.Settings.TimeoutSeconds
		if secs > MaxNodeTimeoutSeconds {
			secs = MaxNodeTimeoutSeconds
		}
		return time.Duration(secs) * time.Second
	}
	if d.DefaultTimeout > 0 {
		return d.DefaultTimeout
	}
	return DefaultNodeTimeout
}

// fenceMode says how a FenceUntrusted param fences the untrusted values it reads.
type fenceMode uint8

const (
	// fenceWhole fences each untrusted value as one text (fenceUntrusted).
	fenceWhole fenceMode = iota + 1
	// fenceLeaves keeps the JSON type of a value that a single-expression template reads, and
	// fences its string leaves and its non-identifier keys (fenceUntrustedLeaves). Structured
	// model parameters use it so that fenced names, IDs and types still face their validators.
	fenceLeaves
)

// fencedParams names the params that resolve with untrusted values fenced
// (ParamSpec.FenceUntrusted) and how; nil when there are none.
func (d *NodeDef) fencedParams() map[string]fenceMode {
	var out map[string]fenceMode
	for _, spec := range d.Params {
		if spec.FenceUntrusted {
			if out == nil {
				out = map[string]fenceMode{}
			}
			mode := fenceWhole
			if spec.Kind == ParamJSON || spec.Kind == ParamDecisionQuestions || spec.Kind == ParamFields {
				mode = fenceLeaves
			}
			out[spec.Name] = mode
		}
	}
	return out
}

// Registry holds the node definitions. It is safe for concurrent use; the
// registered definitions themselves must be treated as read-only.
type Registry struct {
	mu   sync.RWMutex
	defs map[string]*NodeDef
	gen  atomic.Uint64 // see Generation
}

// Generation counts the changes of the registered set. Register, Replace, a RemoveWhere
// that removed something and a ReplaceWhere that removed or added something each add one,
// under the write lock and after the change; reads and failed calls add nothing.
//
// A cache of anything derived from the registry (the server keeps the encoded palette)
// keys on it. Read the generation before reading the registry: a change that races the
// read then leaves the cached value under the older generation, which the next lookup
// misses, and a reader that sees the new generation also sees the new set.
func (r *Registry) Generation() uint64 { return r.gen.Load() }

// NewRegistry returns an empty registry.
func NewRegistry() *Registry {
	return &Registry{defs: map[string]*NodeDef{}}
}

// Register adds a definition; duplicate or empty types fail.
func (r *Registry) Register(def *NodeDef) error {
	if def == nil || def.Type == "" {
		return errors.New("node definition needs a type")
	}
	if def.Version <= 0 {
		def.Version = 1
	}
	r.mu.Lock()
	defer r.mu.Unlock()
	if _, exists := r.defs[def.Type]; exists {
		return fmt.Errorf("node type %q is already registered", def.Type)
	}
	r.defs[def.Type] = def
	r.gen.Add(1)
	return nil
}

// MustRegister is Register that panics; use it only during start-up wiring.
func (r *Registry) MustRegister(def *NodeDef) {
	if err := r.Register(def); err != nil {
		panic(err)
	}
}

// Replace adds or overwrites a definition. Like MustRegister it panics on
// misuse: a nil definition or one without a type is a programming error.
func (r *Registry) Replace(def *NodeDef) {
	if def == nil || def.Type == "" {
		panic("flows: Replace needs a definition with a type")
	}
	if def.Version <= 0 {
		def.Version = 1
	}
	r.mu.Lock()
	defer r.mu.Unlock()
	r.defs[def.Type] = def
	r.gen.Add(1)
}

// RemoveWhere deletes all definitions matching pred and returns how many were removed.
// pred runs while the registry is locked and must not call back into the registry.
func (r *Registry) RemoveWhere(pred func(*NodeDef) bool) int {
	r.mu.Lock()
	defer r.mu.Unlock()
	removed := 0
	for typ, def := range r.defs {
		if pred(def) {
			delete(r.defs, typ)
			removed++
		}
	}
	if removed > 0 {
		r.gen.Add(1)
	}
	return removed
}

// ReplaceWhere removes all definitions matching pred and adds defs (a later def
// replaces an earlier one of the same type) under one write lock, so a concurrent
// Lookup sees the old set or the new one, never a gap in between. It returns how
// many definitions were removed. Like Replace it panics on a nil definition or one
// without a type; that is checked before anything changes. A nil pred removes
// nothing. pred runs while the registry is locked and must not call back into the
// registry; if it panics, the registry is left unchanged.
func (r *Registry) ReplaceWhere(pred func(*NodeDef) bool, defs []*NodeDef) int {
	for _, def := range defs {
		if def == nil || def.Type == "" {
			panic("flows: ReplaceWhere needs definitions with a type")
		}
	}
	for _, def := range defs {
		if def.Version <= 0 {
			def.Version = 1
		}
	}
	r.mu.Lock()
	defer r.mu.Unlock()
	var stale []string
	if pred != nil {
		for typ, def := range r.defs {
			if pred(def) {
				stale = append(stale, typ)
			}
		}
	}
	for _, typ := range stale {
		delete(r.defs, typ)
	}
	for _, def := range defs {
		r.defs[def.Type] = def
	}
	if len(stale) > 0 || len(defs) > 0 {
		r.gen.Add(1)
	}
	return len(stale)
}

// Lookup returns the definition of typ.
func (r *Registry) Lookup(typ string) (*NodeDef, bool) {
	r.mu.RLock()
	defer r.mu.RUnlock()
	def, ok := r.defs[typ]
	return def, ok
}

// All returns all definitions sorted by type.
func (r *Registry) All() []*NodeDef {
	r.mu.RLock()
	defer r.mu.RUnlock()
	out := make([]*NodeDef, 0, len(r.defs))
	for _, def := range r.defs {
		out = append(out, def)
	}
	sort.Slice(out, func(i, j int) bool { return out[i].Type < out[j].Type })
	return out
}
