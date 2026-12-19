package main

import (
	"fmt"
	"io"
	"strings"

	"aurago/internal/wasbas/compiler"
	"aurago/internal/wasbas/ir"
	"aurago/internal/wasbas/opt"
)

func init() {
	register("passes", "(no arguments; prints the optimizer passes, their profiles and what they do)", cmdPasses)
}

// passToggle is a --passes item that is not an opt pass (P5-5, P5b-1): a compiler.Options field
// that is on when nil.
type passToggle struct {
	name     string
	profiles string
	desc     string
	field    func(o *compiler.Options) **bool
}

// passToggles lists the toggles in the order of the passes table and of the --passes error text.
var passToggles = []passToggle{
	{name: "fuelthin", profiles: "debug,ide", desc: "no fuel check in short counted loops; the enclosing check pays their trips", field: func(o *compiler.Options) **bool { return &o.FuelThin }},
	{name: "packed", profiles: "debug,ide,release", desc: "8/16-bit storage for small types and, in Release with range, proven private Integer buffers", field: func(o *compiler.Options) **bool { return &o.Packed }},
	{name: "resumeloops", profiles: "debug,ide,release", desc: "resumable loops stay reducible: fuel wrapper headers, loop-safe resume entries, rematerialized constants", field: func(o *compiler.Options) **bool { return &o.ResumeLoops }},
	{name: "peephole", profiles: "debug,ide,release", desc: "fold copies, negations and integer constants, including constant Integer division in Release", field: func(o *compiler.Options) **bool { return &o.Peephole }},
	{name: "literals", profiles: "ide,release", desc: "reuse short string literals in loops", field: func(o *compiler.Options) **bool { return &o.Literals }},
	{name: "arrayloops", profiles: "release", desc: "use bulk operations and specialize independent counted array updates", field: func(o *compiler.Options) **bool { return &o.ArrayLoops }},
	{name: "simd", profiles: "release", desc: "vectorize profitable repeated updates with SIMD128 (requires arrayloops)", field: func(o *compiler.Options) **bool { return &o.SIMD }},
}

// cmdPasses prints the pass table: a header, one row per opt.Passes entry and one row per toggle.
func cmdPasses(args []string, stdout, stderr io.Writer) int {
	if len(args) != 0 {
		fmt.Fprintln(stderr, "passes: takes no arguments")
		return exitUsage
	}
	fmt.Fprintf(stdout, "%-12s %-17s %s\n", "PASS", "PROFILES", "DESCRIPTION")
	for _, p := range opt.Passes {
		fmt.Fprintf(stdout, "%-12s %-17s %s\n", p.Name, passProfiles(p.Field), p.Desc)
	}
	for _, tg := range passToggles {
		fmt.Fprintf(stdout, "%-12s %-17s %s\n", tg.name, tg.profiles, tg.desc)
	}
	return exitOK
}

// passProfiles lists debug, ide and release, in this order, for the profiles whose pass set
// turns the pass on.
func passProfiles(field func(o *opt.Options) *bool) string {
	var on []string
	for _, p := range []ir.Profile{ir.ProfileDebug, ir.ProfileIDERun, ir.ProfileRelease} {
		o := opt.ForProfile(p)
		if *field(&o) {
			on = append(on, p.String())
		}
	}
	return strings.Join(on, ",")
}

// passFlag turns a --passes LIST into compiler options for one IR run (level, profile after
// the command's own defaults). The empty LIST gives compiler.Options{}. A toggle item sets its
// field ("name" on, "-name" off); "default" resets every toggle to nil (on), and "none" and
// "all" switch every toggle off or on. Every item except a toggle goes to opt.ParsePasses.
func passFlag(list string, level ir.Level, profile ir.Profile) (compiler.Options, error) {
	var o compiler.Options
	setToggle := func(tg passToggle, on bool) { *tg.field(&o) = &on }
	var rest []string
	for _, item := range strings.Split(list, ",") {
		item = strings.TrimSpace(item)
		name, off := strings.CutPrefix(item, "-")
		if tg, ok := toggleByName(name); ok {
			setToggle(tg, !off)
			continue
		}
		switch item {
		case "":
			continue
		case "default":
			for _, tg := range passToggles {
				*tg.field(&o) = nil
			}
		case "none", "all":
			for _, tg := range passToggles {
				setToggle(tg, item == "all")
			}
		default:
			if !knownPass(name) {
				return compiler.Options{}, fmt.Errorf("--passes: unknown pass %q (valid: %s, default, none, all)", item, strings.Join(passListNames(), ", "))
			}
		}
		rest = append(rest, item)
	}
	if len(rest) > 0 {
		set, err := opt.ParsePasses(strings.Join(rest, ","), passBase(level, profile))
		if err != nil {
			return compiler.Options{}, fmt.Errorf("--passes: %v", err)
		}
		o.Passes = &set
	}
	return o, nil
}

// passBase is the P5-6 pass set a --passes list starts from. At L2 it is the set of the
// profile, with ProfileNone meaning IDE-Run. Below L2 it is the Release set for Release and the
// IDE-Run set otherwise.
func passBase(level ir.Level, profile ir.Profile) opt.Options {
	if profile == ir.ProfileNone {
		profile = ir.ProfileIDERun
	}
	if level != ir.L2 && profile != ir.ProfileRelease {
		return opt.ForProfile(ir.ProfileIDERun)
	}
	return opt.ForProfile(profile)
}

// knownPass reports whether name is a row of opt.Passes.
func knownPass(name string) bool {
	for _, p := range opt.Passes {
		if p.Name == name {
			return true
		}
	}
	return false
}

// toggleByName returns the toggle with this name.
func toggleByName(name string) (passToggle, bool) {
	for _, tg := range passToggles {
		if tg.name == name {
			return tg, true
		}
	}
	return passToggle{}, false
}

// passListNames lists the opt pass names in table order, then the toggle names.
func passListNames() []string {
	names := make([]string, 0, len(opt.Passes)+len(passToggles))
	for _, p := range opt.Passes {
		names = append(names, p.Name)
	}
	for _, tg := range passToggles {
		names = append(names, tg.name)
	}
	return names
}
