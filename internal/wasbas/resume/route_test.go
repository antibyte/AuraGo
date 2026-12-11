package resume_test

import (
	"context"
	"fmt"
	"path/filepath"
	"reflect"
	"strings"
	"testing"

	"aurago/internal/wasbas/analysis"
	"aurago/internal/wasbas/compiler"
	"aurago/internal/wasbas/diag"
	"aurago/internal/wasbas/ir"
	"aurago/internal/wasbas/project"
)

// routeCombo is one build setting of TestRouteInvariant; before is the level the resume lowering
// starts from (L0 for Debug, which never optimizes at L2).
type routeCombo struct {
	name    string
	before  ir.Level
	profile ir.Profile
	thin    bool
}

var routeCombos = []routeCombo{
	{"ide", ir.L1, ir.ProfileIDERun, true},
	{"ide-thin-off", ir.L1, ir.ProfileIDERun, false},
	{"release", ir.L1, ir.ProfileRelease, true},
	{"debug", ir.L0, ir.ProfileDebug, true},
}

// loadProject loads the program at path as a fresh project.
func loadProject(t *testing.T, path string) *project.Project {
	t.Helper()
	p, err := project.Load(path)
	if err != nil {
		t.Fatalf("%s: %v", path, err)
	}
	return p
}

// buildIR builds p at level for profile with the given fuel thinning and resume loops.
func buildIR(t *testing.T, p *project.Project, level ir.Level, profile ir.Profile, thin, loops bool) *ir.Module {
	t.Helper()
	res := compiler.IRWith(context.Background(), p, level, profile, compiler.Options{FuelThin: &thin, ResumeLoops: &loops})
	if diag.HasErrors(res.Diagnostics) || res.Module == nil {
		t.Fatalf("%s %s: %v", level, profile, res.Diagnostics)
	}
	return res.Module
}

// routeViolations checks P5b Part 0 17.6 H3 item 7 on the L2 module after: every resumable
// function that is reducible in before stays reducible, and no successor of its state blocks
// lies in a loop. states counts the state blocks it checked.
func routeViolations(before, after *ir.Module) (bad []string, states int) {
	reducible := map[string]bool{}
	for _, f := range before.Funcs {
		reducible[f.Name] = !analysis.Loops(f).Irreducible
	}
	for _, f := range after.Funcs {
		if !f.Resumable || !reducible[f.Name] {
			continue
		}
		fo := analysis.Loops(f)
		if fo.Irreducible {
			bad = append(bad, f.Name+" became irreducible")
			continue
		}
		for _, b := range f.Blocks {
			if b.ResumeState < 0 {
				continue
			}
			states++
			for _, e := range b.Term.Succs {
				if l := fo.Innermost(e.To); l != nil {
					bad = append(bad, fmt.Sprintf("%s: state %d enters the loop of b%d", f.Name, b.ResumeState, l.Header.ID))
				}
			}
		}
	}
	return bad, states
}

// TestRouteInvariant (P5b Part 0 17.9 H3) checks the invariant on the bench programs and on the
// two H3 conformance programs in four build settings. yield_resume_loops_nested holds the two
// hand-written functions of 17.9: Weigh (nested For loops with Sleep 0 in the inner one) and the
// main For loop that calls the suspending Sub Tick. With ResumeLoops off the nested program must
// break the invariant, so the check has teeth.
func TestRouteInvariant(t *testing.T) {
	paths, err := filepath.Glob(filepath.Join("..", "testdata", "bench", "*.bas"))
	if err != nil || len(paths) == 0 {
		t.Fatalf("bench programs: %v (%d found)", err, len(paths))
	}
	nested := filepath.Join("..", "testdata", "conformance", "yield_resume_loops_nested.bas")
	paths = append(paths, nested, filepath.Join("..", "testdata", "conformance", "yield_resume_loops_qb.bas"))
	for _, path := range paths {
		name := strings.TrimSuffix(filepath.Base(path), ".bas")
		for _, c := range routeCombos {
			before := buildIR(t, loadProject(t, path), c.before, c.profile, c.thin, true)
			after := buildIR(t, loadProject(t, path), ir.L2, c.profile, c.thin, true)
			bad, states := routeViolations(before, after)
			for _, s := range bad {
				t.Errorf("%s %s: %s", name, c.name, s)
			}
			if strings.HasPrefix(name, "yield_") && states == 0 {
				t.Errorf("%s %s: no state block in a reducible resumable function", name, c.name)
			}
		}
	}
	before := buildIR(t, loadProject(t, nested), ir.L1, ir.ProfileIDERun, true, false)
	after := buildIR(t, loadProject(t, nested), ir.L2, ir.ProfileIDERun, true, false)
	if bad, _ := routeViolations(before, after); len(bad) == 0 {
		t.Error("with ResumeLoops off yield_resume_loops_nested breaks no invariant; the check has no teeth")
	}
}

// weaveSrc: the QB SUB Weave holds an irreducible GOTO loop (First and Second are both entered
// from the top) and sleeps; its never-taken recursive call keeps it from being inlined.
const weaveSrc = "'$DIALECT: QB\n" +
	"DEFINT A-Z\n" +
	"CALL Weave(1)\n" +
	"CALL Weave(2)\n" +
	"END\n" +
	"\n" +
	"SUB Weave (start)\n" +
	"    IF start < 0 THEN CALL Weave(start + 1)\n" +
	"    k = start\n" +
	"    IF k MOD 2 = 1 THEN GOTO Second\n" +
	"First:\n" +
	"    PRINT \"first\"; k\n" +
	"    k = k + 1\n" +
	"    SLEEP 1\n" +
	"Second:\n" +
	"    PRINT \"second\"; k\n" +
	"    k = k + 1\n" +
	"    IF k < 5 THEN GOTO First\n" +
	"END SUB\n"

// funcNamed finds a function by name, ignoring case (QB names).
func funcNamed(m *ir.Module, name string) *ir.Func {
	for _, f := range m.Funcs {
		if strings.EqualFold(f.Name, name) {
			return f
		}
	}
	return nil
}

// succIDs lists every block of f as its ID followed by its successor IDs.
func succIDs(f *ir.Func) [][]int {
	out := make([][]int, len(f.Blocks))
	for i, b := range f.Blocks {
		row := []int{int(b.ID)}
		for _, e := range b.Term.Succs {
			row = append(row, int(e.To.ID))
		}
		out[i] = row
	}
	return out
}

// TestRouteSkipsIrreducible (P5b Part 0 17.9 H3): H3 leaves the irreducible Weave as before; its
// Release L2 blocks are the same with ResumeLoops on and off.
func TestRouteSkipsIrreducible(t *testing.T) {
	l1 := buildIR(t, project.Single("weave.bas", weaveSrc), ir.L1, ir.ProfileRelease, true, true)
	if f := funcNamed(l1, "Weave"); f == nil || !analysis.Loops(f).Irreducible {
		t.Fatal("Weave is not an irreducible function at L1")
	}
	var shapes [2][][]int
	for i, loops := range []bool{false, true} {
		m := buildIR(t, project.Single("weave.bas", weaveSrc), ir.L2, ir.ProfileRelease, true, loops)
		f := funcNamed(m, "Weave")
		if f == nil || !f.Resumable {
			t.Fatalf("Loops %v: Weave is missing or not resumable", loops)
		}
		shapes[i] = succIDs(f)
	}
	if !reflect.DeepEqual(shapes[0], shapes[1]) {
		t.Errorf("ResumeLoops changed the blocks of the irreducible Weave:\noff %v\non  %v", shapes[0], shapes[1])
	}
}
