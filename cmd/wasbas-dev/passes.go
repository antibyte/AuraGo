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

// fuelThinDesc describes fuelthin, which is a resume toggle, not an opt pass (P5-5).
const fuelThinDesc = "no fuel check in short counted loops; the enclosing check pays their trips"

// cmdPasses prints the pass table: a header, one row per opt.Passes entry and the fuelthin row.
func cmdPasses(args []string, stdout, stderr io.Writer) int {
	if len(args) != 0 {
		fmt.Fprintln(stderr, "passes: takes no arguments")
		return exitUsage
	}
	fmt.Fprintf(stdout, "%-12s %-12s %s\n", "PASS", "PROFILES", "DESCRIPTION")
	for _, p := range opt.Passes {
		fmt.Fprintf(stdout, "%-12s %-12s %s\n", p.Name, passProfiles(p.Field), p.Desc)
	}
	fmt.Fprintf(stdout, "%-12s %-12s %s\n", "fuelthin", "debug,ide", fuelThinDesc)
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
// the command's own defaults). The empty LIST gives compiler.Options{}.
func passFlag(list string, level ir.Level, profile ir.Profile) (compiler.Options, error) {
	var rest []string
	var thin *bool
	setThin := func(on bool) { thin = &on }
	for _, item := range strings.Split(list, ",") {
		item = strings.TrimSpace(item)
		switch item {
		case "":
			continue
		case "fuelthin", "-fuelthin":
			setThin(item == "fuelthin")
			continue
		case "default":
			thin = nil
		case "none":
			setThin(false)
		case "all":
			setThin(true)
		default:
			if !knownPass(strings.TrimPrefix(item, "-")) {
				return compiler.Options{}, fmt.Errorf("--passes: unknown pass %q (valid: %s, fuelthin, default, none, all)", item, strings.Join(passListNames(), ", "))
			}
		}
		rest = append(rest, item)
	}
	o := compiler.Options{FuelThin: thin}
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

// passListNames lists the opt pass names in table order.
func passListNames() []string {
	names := make([]string, len(opt.Passes))
	for i, p := range opt.Passes {
		names[i] = p.Name
	}
	return names
}
