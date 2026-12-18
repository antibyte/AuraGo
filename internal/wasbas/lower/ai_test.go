package lower_test

import (
	"context"
	"strings"
	"testing"

	"aurago/internal/wasbas/conformance"
	"aurago/internal/wasbas/interp"
	"aurago/internal/wasbas/ir"
	"aurago/internal/wasbas/lower"
	"aurago/internal/wasbas/opt"
	"aurago/internal/wasbas/sema"
)

// aiRun lowers src, runs it in the Go interpreter against the scripted engine (the sidecar
// text) and returns the result. The L1 module is run as well and must print the same.
func aiRun(t *testing.T, src, script string) interp.Result {
	t.Helper()
	res := sema.CheckSource("main.bas", src, sema.DefaultOptions())
	if res.HasErrors() {
		t.Fatalf("sema errors: %+v", res.Diags)
	}
	var out [2]interp.Result
	for level := 0; level < 2; level++ {
		m, ds := lower.Program(res)
		if len(ds) > 0 || m == nil {
			t.Fatalf("lower: %+v", ds)
		}
		if level == 1 {
			if err := opt.Run(m, opt.DefaultOptions()); err != nil {
				t.Fatal(err)
			}
		}
		if err := ir.Verify(m); err != nil {
			t.Fatalf("verify L%d: %v", level, err)
		}
		ai, err := conformance.NewScriptAI([]byte(script))
		if err != nil {
			t.Fatal(err)
		}
		out[level] = interp.Run(context.Background(), m, interp.Options{AI: ai})
	}
	if out[0].Stdout != out[1].Stdout {
		t.Errorf("L0 and L1 differ:\nL0 %q\nL1 %q", out[0].Stdout, out[1].Stdout)
	}
	return out[0]
}

func aiCalls(calls ...string) string {
	var b strings.Builder
	b.WriteString(`{"answers":[`)
	for i, c := range calls {
		if i > 0 {
			b.WriteByte(',')
		}
		b.WriteString(`{"text":`)
		b.WriteString(quoteJSON(`{"function_calls":[` + c + `],"suppressed_calls":[],"confidence":0.7}`))
		b.WriteString(`}`)
	}
	b.WriteString(`]}`)
	return b.String()
}

func quoteJSON(s string) string {
	s = strings.ReplaceAll(s, `\`, `\\`)
	s = strings.ReplaceAll(s, `"`, `\"`)
	return `"` + s + `"`
}

func wantOut(t *testing.T, r interp.Result, want string) {
	t.Helper()
	if r.Stop != interp.StopDone || r.ExitCode != 0 || r.Stdout != want {
		t.Fatalf("stop %s exit %d, error %+v, internal %q\nstdout %q\nwant   %q", r.Stop, r.ExitCode, r.Error, r.Internal, r.Stdout, want)
	}
}

// TestAIToolSets runs two Tool Subs in two sets: only a call of the asked set runs, and a call
// of a Sub outside the set is refused without running it.
func TestAIToolSets(t *testing.T) {
	src := `' Opens something.
Tool Sub Open(target As String)
    Print "open " & target
End Sub
' Takes something.
Tool Sub Take(item As String)
    Print "take " & item
End Sub
Dim u As Understanding = Understand("take the lamp", Take)
Print "calls=" & u.Calls.Count & " rejected=" & u.Rejected & " reason=[" & u.Reason & "]"
Print u.Calls.Item(0).Name & ": " & u.Calls.Item(0).Arguments
Dim v As Understanding = Understand("open it", Open, Take)
Print "calls=" & v.Calls.Count & " rejected=" & v.Rejected
Dim w As Understanding = Understand("open it", Take)
Print "calls=" & w.Calls.Count & " rejected=" & w.Rejected & " reason=[" & w.Reason & "]"
`
	script := aiCalls(
		`{"name":"Take","arguments":{"item":"lantern"}}`,
		`{"name":"open","arguments":{"target":"door"}}`,
		`{"name":"Open","arguments":{"target":"door"}}`,
	)
	wantOut(t, aiRun(t, src, script), "take lantern\n"+
		"calls=1 rejected=0 reason=[]\n"+
		"Take: item = \"lantern\"\n"+
		"open door\n"+
		"calls=1 rejected=0\n"+
		"calls=0 rejected=1 reason=[refused: unknown tool Open]\n")
}

// TestAIRangeEnumDefault covers the converters: a Byte of 300 is refused with "out of range"
// and the Sub does not run; an Enum matches without case; an absent Optional takes its default.
func TestAIRangeEnumDefault(t *testing.T) {
	src := `Enum Color
    Red
    Green
End Enum
' Sets a level.
Tool Sub Level(n As Byte)
    Print "level " & n
End Sub
' Paints.
Tool Sub Paint(c As Color)
    Print "paint " & CInt(c)
End Sub
' Counts.
Tool Sub Count(label As String, Optional times As Integer = 7)
    Print label & times
End Sub
Dim u As Understanding = Understand("x", Level)
Print "calls=" & u.Calls.Count & " rejected=" & u.Rejected & " reason=[" & u.Reason & "]"
u = Understand("x", Level)
Print "calls=" & u.Calls.Count & " rejected=" & u.Rejected
u = Understand("x", Paint)
Print "calls=" & u.Calls.Count & " " & u.Calls.Item(0).Arguments
u = Understand("x", Paint)
Print "calls=" & u.Calls.Count & " reason=[" & u.Reason & "]"
u = Understand("x", Count)
Print "calls=" & u.Calls.Count
`
	script := aiCalls(
		`{"name":"Level","arguments":{"n":300}}`,
		`{"name":"Level","arguments":{"n":200}}`,
		`{"name":"Paint","arguments":{"c":"GREEN"}}`,
		`{"name":"Paint","arguments":{"c":"Blue"}}`,
		`{"name":"Count","arguments":{"label":"n="}}`,
	)
	wantOut(t, aiRun(t, src, script), "calls=0 rejected=1 reason=[refused: Level: value out of range]\n"+
		"level 200\n"+
		"calls=1 rejected=0\n"+
		"paint 1\n"+
		"calls=1 c = Green\n"+
		"calls=0 reason=[refused: Paint: c is no choice]\n"+
		"n=7\n"+
		"calls=1\n")
}

// TestAIExtractEmbed fills a Type, keeps a field whose value does not fit, and embeds a text
// into a 4-value Single().
func TestAIExtractEmbed(t *testing.T) {
	src := `' An order.
Type Order
    Item As String
    Count As Integer
    Tiny As Byte
    Fast As Boolean
End Type
Dim o As Order
o.Count = 99
o.Tiny = 5
Dim ok As Boolean = Extract("two oranges", o)
Print ok & " " & o.Item & " " & o.Count & " " & o.Tiny & " " & o.Fast
Dim p As Order
ok = Extract("nothing", p)
Print ok & " [" & p.Item & "] " & AiReason()
Dim v() As Single = Embed("lantern")
Print UBound(v) & " " & v(0) & " " & v(1) & " " & v(3)
Print Similarity(v, v)
`
	script := `{"answers":[
{"text":"{\"function_calls\":[{\"name\":\"Order\",\"arguments\":{\"Item\":\"orange\",\"Count\":2,\"Tiny\":300,\"Fast\":true}}],\"suppressed_calls\":[],\"confidence\":0.9}"},
{"text":"{\"function_calls\":[],\"suppressed_calls\":[],\"confidence\":0.1}"},
{"vector":[0.5,-0.25,0,1]}]}`
	wantOut(t, aiRun(t, src, script), "True orange 2 5 True\n"+
		"False [] no record\n"+
		"3 0.5 -0.25 1\n"+
		" 1\n")
}

// TestAIUnderstandBoundsCallsAndModelText: one answer runs at most 8 calls (the rest count as
// rejected), and a refusal text cuts a model supplied tool name or key to 40 units and turns
// control characters into spaces. L0 and L1 print the same (aiRun checks).
func TestAIUnderstandBoundsCallsAndModelText(t *testing.T) {
	src := `' Takes something.
Tool Sub Take(item As String)
    Print "take " & item
End Sub
Dim u As Understanding = Understand("take it", Take)
Print "calls=" & u.Calls.Count & " rejected=" & u.Rejected & " reason=[" & u.Reason & "]"
Dim v As Understanding = Understand("take that", Take)
Print "calls=" & v.Calls.Count & " rejected=" & v.Rejected & " reason=[" & v.Reason & "]"
Dim w As Understanding = Understand("take more", Take)
Print "calls=" & w.Calls.Count & " rejected=" & w.Rejected & " reason=[" & w.Reason & "]"
`
	var nine []string
	for i := 0; i < 9; i++ {
		nine = append(nine, `{"name":"Take","arguments":{"item":"x"}}`)
	}
	long := strings.Repeat("a", 60)
	script := aiCalls(
		strings.Join(nine, ","),
		`{"name":"bad\ntool`+long+`"}`,
		`{"name":"Take","arguments":{"k\u0001`+long+`":"x"}}`,
	)
	want := strings.Repeat("take x\n", 8) +
		"calls=8 rejected=1 reason=[]\n" +
		"calls=0 rejected=1 reason=[refused: unknown tool bad tool" + strings.Repeat("a", 32) + "]\n" +
		"calls=0 rejected=1 reason=[refused: Take: unknown argument k " + strings.Repeat("a", 38) + "]\n"
	wantOut(t, aiRun(t, src, script), want)
}
