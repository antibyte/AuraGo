package opt

import (
	"context"
	"slices"
	"testing"

	"aurago/internal/wasbas/ir"
)

// registryLoopSrc has a counted loop inside a function, where the loop passes work.
const registryLoopSrc = "Function Sum(n As Integer) As Integer\n  Dim i As Integer, s As Integer\n  For i = 1 To n\n    s += i\n  Next\n  Sum = s\nEnd Function\nPrint Sum(10)\n"

// TestParsePasses pins the --passes grammar of Part 0 §5.0.
func TestParsePasses(t *testing.T) {
	base := BaseOptions()
	base.InlineBudget, base.InlineSingle = 60, 200
	none := Options{InlineBudget: 60, InlineSingle: 200}
	all := none
	setAllPasses(&all, true)
	only := func(name string) Options {
		o := none
		p, _ := passByName(name)
		*p.Field(&o) = true
		return o
	}
	noDCE := base
	noDCE.DCE = false
	for _, c := range []struct {
		spec string
		want Options
	}{
		{"", base},
		{"none,default", base},
		{" none , ", none},
		{"none,all", all},
		{"none,promote", only("promote")},
		{"-dce", noDCE},
		{"-gvn,gvn,none,sccp", only("sccp")},
	} {
		got, err := ParsePasses(c.spec, base)
		if err != nil || got != c.want {
			t.Errorf("ParsePasses(%q) = %+v, %v; want %+v", c.spec, got, err, c.want)
		}
	}
	const want = `unknown pass "bogus" (valid: constfold, copyprop, dce, simplifycfg, promote, sccp, gvn, licm, range, strbuild, inline, unroll, sra, strchar, selfinline, default, none, all)`
	if _, err := ParsePasses("gvn,bogus", base); err == nil || err.Error() != want {
		t.Errorf("unknown pass: got %v", err)
	}
}

// TestProfileSets pins the table order, the Field accessors and the pass sets of P5-6.
func TestProfileSets(t *testing.T) {
	names := []string{"constfold", "copyprop", "dce", "simplifycfg", "promote", "sccp", "gvn", "licm", "range", "strbuild", "inline", "unroll", "sra", "strchar", "selfinline"}
	if got := passNames(); !slices.Equal(got, names) {
		t.Fatalf("pass names %v", got)
	}
	if p, _ := passByName("strchar"); p.Desc != "compare Mid$(s, k, 1) with one-character constants as code units, without the string" {
		t.Errorf("strchar row: %q", p.Desc)
	}
	if p, _ := passByName("sra"); p.Desc != "scalar replacement of TYPE values that do not escape; their fields become SSA values" {
		t.Errorf("sra row: %q", p.Desc)
	}
	all := Options{ConstFold: true, CopyProp: true, DCE: true, SimplifyCFG: true, Promote: true, SCCP: true, GVN: true, LICM: true, Range: true, StrBuild: true, Inline: true, Unroll: true, SRA: true, StrChar: true, SelfInline: true}
	var viaFields Options
	setAllPasses(&viaFields, true)
	if viaFields != all {
		t.Fatalf("the Field accessors set %+v", viaFields)
	}
	release, ide := all, all
	release.InlineBudget, release.InlineSingle = 60, 200
	release.Specialize, release.HoistParams = true, true
	release.PackArrays = true
	ide.InlineBudget = 30
	ide.SelfInline = false
	if ForProfile(ir.ProfileDebug) != (Options{}) {
		t.Error("Debug runs no pass")
	}
	if ForProfile(ir.ProfileRelease) != release {
		t.Error("Release runs every pass with the inline budgets 60 and 200")
	}
	if ForProfile(ir.ProfileIDERun) != ide || ForProfile(ir.ProfileNone) != ide || DefaultOptions() != ide {
		t.Error("IDE-Run, ProfileNone and DefaultOptions run every pass with the inline budget 30")
	}
	if BaseOptions() != (Options{ConstFold: true, CopyProp: true, DCE: true, SimplifyCFG: true}) {
		t.Error("BaseOptions runs the four P1 passes")
	}
}

// TestPipelineRounds guards against ping-pong between passes (Part 0 §14): with every pass on,
// each fixpoint loop reaches its fixed point before maxRounds.
func TestPipelineRounds(t *testing.T) {
	for _, src := range []string{foldSrc, registryLoopSrc} {
		m := lowerSrc(t, src)
		rounds, err := pipeline(context.Background(), m, DefaultOptions())
		if err != nil {
			t.Fatal(err)
		}
		if rounds < 1 || rounds >= maxRounds {
			t.Fatalf("%d rounds, want 1..%d", rounds, maxRounds-1)
		}
	}
}
