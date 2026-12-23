package resume_test

import (
	"context"
	"strings"
	"testing"

	"aurago/internal/wasbas/interp"
	"aurago/internal/wasbas/ir"
	"aurago/internal/wasbas/lower"
	"aurago/internal/wasbas/opt"
	"aurago/internal/wasbas/project"
	"aurago/internal/wasbas/resume"
	"aurago/internal/wasbas/sema"
)

// underTryMain is a modern entry whose Try catches what the QB SUB Risky
// passes on.
var underTryMain = strings.Join([]string{
	"Import Util",
	"Dim i As Integer",
	"Dim n As Integer",
	"For i = 1 To 3",
	"    n = i",
	"    Try",
	"        Risky(n)",
	`        Print "back " & i`,
	"    Catch e As RuntimeError",
	`        Print "caught " & e.Number & " err " & Err.Number & " at " & e.File & ":" & e.Line`,
	"    End Try",
	"Next",
	`Print "end"`,
}, "\n") + "\n"

// underTryUtil is the QB module: ERROR 9 is resumed by its handler, and
// ERROR 6 (line 12) is passed on by ON ERROR GOTO 0 inside the handler.
var underTryUtil = strings.Join([]string{
	"'$DIALECT: QB",
	"SUB Risky (n&)",
	"    ON ERROR GOTO Oops",
	"    t& = 0",
	"    FOR k% = 1 TO 2000",
	"        t& = t& + k%",
	"    NEXT k%",
	"    IF n& = 2 THEN",
	"        ERROR 9",
	"    END IF",
	"    IF n& = 3 THEN",
	"        ERROR 6",
	"    END IF",
	`    PRINT "done " + LTRIM$(STR$(n&)) + " sum " + LTRIM$(STR$(t&))`,
	"    EXIT SUB",
	"Oops:",
	`    PRINT "handler " + LTRIM$(STR$(ERR))`,
	"    IF ERR = 6 THEN",
	"        ON ERROR GOTO 0",
	"    END IF",
	"    RESUME NEXT",
	"END SUB",
}, "\n") + "\n"

// compileUnderTry compiles the two-file project at L0, or at L2 for profile p.
func compileUnderTry(t *testing.T, l2 bool, p ir.Profile) *ir.Module {
	t.Helper()
	res := sema.CheckProject(project.FromFiles([]project.File{
		{Path: "main.bas", Text: underTryMain},
		{Path: "util.bas", Text: underTryUtil},
	}))
	if res.HasErrors() {
		t.Fatalf("sema errors: %+v", res.Diags)
	}
	m, diags := lower.Program(res)
	if len(diags) > 0 || m == nil {
		t.Fatalf("lower: %+v", diags)
	}
	if !l2 {
		return m
	}
	if err := opt.Run(m, opt.DefaultOptions()); err != nil {
		t.Fatalf("opt: %v", err)
	}
	if err := resume.Lower(m, resume.Options{Profile: p}); err != nil {
		t.Fatalf("resume.Lower(%s): %v", p, err)
	}
	return m
}

// TestOnErrorUnderTry runs a QB SUB with ON ERROR under a modern Try, at L0
// and at L2 with chaos seeds 1-3. The handler resumes one trapped error, and
// ON ERROR GOTO 0 inside the handler passes error 6 to the caller's Catch,
// with the line and file of the ERROR statement. Fuel suspensions inside the
// SUB keep the On Error state.
func TestOnErrorUnderTry(t *testing.T) {
	want := "done 1 sum 2001000\nback 1\nhandler 9\ndone 2 sum 2001000\nback 2\nhandler 6\ncaught 6 err 6 at util.bas:12\nend\n"
	r := interp.Run(context.Background(), compileUnderTry(t, false, ir.ProfileDebug), interp.Options{})
	if r.Stop != interp.StopDone || r.Stdout != want {
		t.Fatalf("L0: stop %s error %+v internal %q stdout %q, want %q", r.Stop, r.Error, r.Internal, r.Stdout, want)
	}
	suspends := 0
	for seed := uint64(1); seed <= 3; seed++ {
		got := interp.Run(context.Background(), compileUnderTry(t, true, ir.ProfileIDERun), interp.Options{Chaos: true, Seed: seed, Fuel: 100})
		if got.Stop != interp.StopDone || got.Stdout != want {
			t.Errorf("seed %d: stop %s error %+v internal %q stdout %q, want %q", seed, got.Stop, got.Error, got.Internal, got.Stdout, want)
		}
		suspends += got.Suspends
	}
	if suspends == 0 {
		t.Error("no suspension in three chaos runs")
	}
}
