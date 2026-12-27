package opt

import (
	"fmt"
	"strings"

	"aurago/internal/wasbas/ir"
)

// Options select the passes (one bool per row of Passes) and the inline budgets.
type Options struct {
	ConstFold, CopyProp, DCE, SimplifyCFG                     bool
	Promote, SCCP, GVN, LICM, Range, StrBuild, Inline, Unroll bool
	StrChar                                                   bool

	// SRA is scalar replacement of TYPE values (P5b-2); it runs in the fixpoint after copyprop.
	SRA bool

	// SelfInline copies small directly recursive functions into themselves (Release only: IDE-Run measured no gain).
	SelfInline bool

	// HoistParams lets LICM hoist the header loads of array parameters (Release only: in IDE-Run the loaded
	// values stay live across the fuel check of a short loop and heapsort measured 2-5% slower).
	HoistParams bool

	// PackArrays lets range narrow private Integer buffers in Release.
	PackArrays bool

	InlineBudget int          // base callee cost in IR values, 0 means 30
	InlineSingle int          // largest callee with exactly one call site in the module; 0 turns the rule off
	Specialize   bool         // specialize direct calls and recognize pure trig imports in Release
	Profile      *CallProfile // optional, source-matched CLI profile
}

// Pass is one row of the pass table.
type Pass struct {
	Name  string
	Desc  string
	Field func(o *Options) *bool
}

// Passes is the pass table, in this order: constfold, copyprop, dce, simplifycfg, promote, sccp,
// gvn, licm, range, strbuild, inline, unroll, sra, strchar, selfinline. It is the only source of pass names.
var Passes = []Pass{
	{Name: "constfold", Desc: "fold constant operations, passing checks and constant branches", Field: func(o *Options) *bool { return &o.ConstFold }},
	{Name: "copyprop", Desc: "replace copies and trivial block parameters", Field: func(o *Options) *bool { return &o.CopyProp }},
	{Name: "dce", Desc: "remove values without uses or effects", Field: func(o *Options) *bool { return &o.DCE }},
	{Name: "simplifycfg", Desc: "remove unreachable blocks, thread empty blocks, merge chains", Field: func(o *Options) *bool { return &o.SimplifyCFG }},
	{Name: "promote", Desc: "keep module variables that only the main program uses in SSA values", Field: func(o *Options) *bool { return &o.Promote }},
	{Name: "sccp", Desc: "sparse conditional constant propagation", Field: func(o *Options) *bool { return &o.SCCP }},
	{Name: "gvn", Desc: "global value numbering; removes repeated loads and dominated duplicate checks", Field: func(o *Options) *bool { return &o.GVN }},
	{Name: "licm", Desc: "hoist loop-invariant pure values and safe loads into a loop preheader", Field: func(o *Options) *bool { return &o.LICM }},
	{Name: "range", Desc: "integer ranges; removes bounds, null, overflow, division and narrowing checks that cannot fail", Field: func(o *Options) *bool { return &o.Range }},
	{Name: "strbuild", Desc: "turn s = s + x in a loop into a string builder", Field: func(o *Options) *bool { return &o.StrBuild }},
	{Name: "inline", Desc: "inline small non-recursive functions and specialize constant and profiled release calls", Field: func(o *Options) *bool { return &o.Inline }},
	{Name: "unroll", Desc: "fully unroll innermost loops with at most 8 iterations", Field: func(o *Options) *bool { return &o.Unroll }},
	{Name: "sra", Desc: "scalar replacement of TYPE values that do not escape; their fields become SSA values", Field: func(o *Options) *bool { return &o.SRA }},
	{Name: "strchar", Desc: "compare Mid$(s, k, 1) with one-character constants as code units, without the string", Field: func(o *Options) *bool { return &o.StrChar }},
	{Name: "selfinline", Desc: "copy small, directly recursive functions into themselves for a bounded number of levels", Field: func(o *Options) *bool { return &o.SelfInline }},
}

// DefaultOptions returns ForProfile(ir.ProfileIDERun).
func DefaultOptions() Options { return ForProfile(ir.ProfileIDERun) }

// BaseOptions turns on the four P1 passes: constfold, copyprop, dce and simplifycfg.
func BaseOptions() Options {
	return Options{ConstFold: true, CopyProp: true, DCE: true, SimplifyCFG: true}
}

// ForProfile returns the pass set of profile p (P5-6): no pass for Debug; every pass with the
// inline budgets 60 and 200 for Release; every pass with the inline budget 30 and no selfinline for IDE-Run,
// ProfileNone and any other value.
func ForProfile(p ir.Profile) Options {
	if p == ir.ProfileDebug {
		return Options{}
	}
	var o Options
	setAllPasses(&o, true)
	if p == ir.ProfileRelease {
		o.InlineBudget, o.InlineSingle = 60, 200
		o.Specialize = true
		o.HoistParams = true
		o.PackArrays = true
	} else {
		o.InlineBudget = 30
		o.SelfInline = false
	}
	return o
}

// ParsePasses applies a --passes list to base (Part 0 §5.0). Items are trimmed and empty items
// ignored. "default" restores base, "none" and "all" switch every pass, "name" turns one pass
// on and "-name" turns it off. The inline budgets always stay those of base.
func ParsePasses(spec string, base Options) (Options, error) {
	o := base
	for _, item := range strings.Split(spec, ",") {
		item = strings.TrimSpace(item)
		switch item {
		case "":
		case "default":
			o = base
		case "none":
			setAllPasses(&o, false)
		case "all":
			setAllPasses(&o, true)
		default:
			name, off := strings.CutPrefix(item, "-")
			p, ok := passByName(name)
			if !ok {
				return Options{}, fmt.Errorf("unknown pass %q (valid: %s, default, none, all)", item, strings.Join(passNames(), ", "))
			}
			*p.Field(&o) = !off
		}
	}
	return o, nil
}

// setAllPasses switches every pass of o; the inline budgets stay.
func setAllPasses(o *Options, on bool) {
	for _, p := range Passes {
		*p.Field(o) = on
	}
}

// passByName returns the row of Passes with this name.
func passByName(name string) (Pass, bool) {
	for _, p := range Passes {
		if p.Name == name {
			return p, true
		}
	}
	return Pass{}, false
}

// passNames lists the pass names in table order.
func passNames() []string {
	names := make([]string, len(Passes))
	for i, p := range Passes {
		names[i] = p.Name
	}
	return names
}
