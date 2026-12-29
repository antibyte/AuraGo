package prelude_test

import (
	"fmt"
	"strings"
	"testing"

	"aurago/internal/wasbas/diag"
	"aurago/internal/wasbas/prelude"
	"aurago/internal/wasbas/sema"
)

// uses holds one small program per prelude module that touches its Public
// names, so that the inclusion scan (P4a-8) selects the module; an empty
// program would include nothing. Part E adds "exceptions".
var uses = map[string]string{
	"physics2d": "PhysicsFrame2D\n",
	"objects2d": "Dim s As New Sprite2D(CreateImage(4, 4))\nPhysics2D s\nPhysicsFrame2D\n",
	"physics3d": "PhysicsScene3D\nPrint Floor3D(0), Ball3D(0, 3, 0, 1), Box3D(4, 2, 0, 1, 1, 1), Cylinder3D(1, 6, 2, 1, 3)\nPhysicsFrame3D\n",
	"effects":   "Effect2D EffectName2D(1), 160, 90\nEffect3D EffectName3D(30), 0, 0, 0\n",
	"text":      `Print Join(Split("a,b", ","), "-")` + "\n",
	"llm":       "If LlmLoad(\"local\") Then Print LlmGenerate(\"Hi!\")\nLlmUnload\n",
	"particles": "Dim e As Integer = CreateParticles(500, 0)\n" +
		"ParticleRate e, 40, 1.5, 0.2\n" +
		"ParticleMotion e, 80, 270, 30, 0, 120, 0.3\n" +
		"ParticleShape e, \"circle\", 12, 6\n" +
		"ParticleLook e, &HFFFF00, &HFF0000, 8, 2, &HFF8000, 0.25\n" +
		"ParticleFade e, 1, 0, 0.1, 0.3\n" +
		"ParticleBlend e, 1\n" +
		"ParticleSpin e, -90, 90, False\n" +
		"ParticleDrag e, 0.5, 1\n" +
		"ParticleFrames e, 0, 0, 1\n" +
		"ParticlePosition e, 160, 120, True\n" +
		"ParticleBurst e, 20\n" +
		"ParticleBurstAt e, 10, 10, 5\n" +
		"Dim g As Integer = ParticleGround(200)\n" +
		"UpdateParticles 0.016\n" +
		"DrawParticles e\n" +
		"Print ParticleCount(e); ParticleCount(); g\n" +
		"FreeParticleZone g\n" +
		"FreeParticles e\n",
	"sprites": "Dim track As New SpritePath(0, 0)\nDim ship As New Sprite2D(CreateImage(6, 8))\n" +
		"track.LineTo(60, 10)\nship.Follow(track, 90)\nship.Update(0.1)\nship.Draw()\n",
	"collections": "Dim xs As New List(Of Integer)\n" +
		"xs.Add(3)\n" +
		"xs.Sort(Function(a, b) a - b)\n" +
		"Dim m As New Map(Of String, Integer)\n" +
		"m(\"a\") = xs(0)\n" +
		"Dim ks As List(Of String) = m.Keys()\n" +
		"Dim s As New Set(Of Long)\n" +
		"Dim q As New Queue(Of String)\n" +
		"q.Enqueue(\"x\")\n" +
		"Dim st As New Stack(Of Double)\n" +
		"st.Push(1.5)\n" +
		"Print xs.Count; ks(0); s.Add(4); q.Dequeue(); st.Pop()\n",
	"exceptions": "Try\n" +
		"    Throw New RuntimeError(5)\n" +
		"Catch e As RuntimeError When e.Number = 5\n" +
		"    Print e.Message; Err.Number; Err.Description\n" +
		"Catch e As Exception\n" +
		"    Print e.Message\n" +
		"Finally\n" +
		"    Print \"done\"\n" +
		"End Try\n" +
		"Dim x As Exception = New Exception(\"m\")\n" +
		"Dim r As RuntimeError = New RuntimeError(9)\n" +
		"Print r.Number; r.Message; x.Message\n",
	"g3d": "Dim cam As New Camera3D(70)\n" +
		"Dim box As Mesh = Mesh.Cube()\n" +
		"Dim lamp As New Light(\"point\", &HFFCC88, 40)\n" +
		"Dim mat As New Material()\n" +
		"Dim pivot As New Entity(CreatePivot())\n" +
		"mat.Map = Texture.FromImage(CreateImage(4, 4))\n" +
		"mat.ApplyTo(box)\n" +
		"box.Parent(pivot)\n" +
		"lamp.Reach(12)\n" +
		"cam.Position(0, 1, 5)\n" +
		"cam.Render()\n" +
		"Print box.WorldX(); lamp.Handle\n",
	"media": "Dim pix(,) As Integer = ImagePixels(1)\n" +
		"SetImagePixels 1, pix\n" +
		"Dim pts(2) As Vec2\n" +
		"Polygon pts, &HFF0000\n" +
		"FillPolygon pts, &H00FF00\n" +
		"Dim m() As Single = MicSamples(160)\n" +
		"Dim s() As Single = SoundSamples(1)\n" +
		"Print UBound(m); UBound(s); UBound(pix, 1)\n",
	"ai": "' Opens a door.\n" +
		"Tool Sub Open(target As String) When \"open\"\n" +
		"    Print target\n" +
		"End Sub\n" +
		"' Tool Sub Shut: closes a door.\n" +
		"Tool Sub Shut(target As String)\n" +
		"End Sub\n" +
		"Type Parcel\n" +
		"    Name As String\n" +
		"    Weight As Integer\n" +
		"End Type\n" +
		"Dim u As Understanding = Understand(\"open the door\")\n" +
		"Dim v As Understanding = Understand(\"open the door\", Open, Shut)\n" +
		"Dim j As Job(Of Understanding) = StartUnderstand(\"open\", Open)\n" +
		"Dim p As Parcel\n" +
		"Dim ok As Boolean = Extract(\"a box of 3 kg\", p)\n" +
		"Dim q As Job(Of Parcel) = StartExtract(\"a box\", p)\n" +
		"Dim a() As Single = Embed(\"hello\")\n" +
		"Dim e As Job(Of Single()) = StartEmbed(\"hello\")\n" +
		"Dim tr As Transcript = Transcribe(1, \"en\")\nPrint tr.Text\n" +
		"Dim sc As Scene = Describe(1, \"objects,text\")\nPrint sc.Style\n" +
		"Dim tc As ToolCall = u.Calls(0)\n" +
		"Print tc.Name; tc.Arguments; u.Rejected; v.Confidence; u.Reason; j.Done; q.Result.Name; ok\n" +
		"Print Similarity(a, e.Result); AiConfidence(); AiReason(); j.Success\n" +
		"j.Wait()\n" +
		"j.Cancel()\n",
	"qb": "'$DIALECT: QB\n" +
		"CLS\n" +
		"COLOR 20, 1\n" +
		"LOCATE 2, 3\n" +
		"SLEEP 1\n" +
		"RANDOMIZE 3\n" +
		"PRINT STRING$(2, 219); STRING$(2, \"ab\"); INPUT$(1); CHR$(200); ASC(\"x\"); RND; RND(0)\n",
	"qbscreen": "'$DIALECT: QB\n" +
		"SCREEN 13\n" +
		"PSET (1, 2), 3\n" +
		"PRINT POINT(1, 2)\n",
	"qbsound": "'$DIALECT: QB\n" +
		"SOUND 440, 2\n" +
		"PLAY \"MB CDE\"\n",
	"tasks": `Async Function ReadNumber() As Task(Of Integer)
    Return 42
End Function
Dim pending As TaskBase = ReadNumber()
pending.Wait()
Print pending.Done
Print Await ReadNumber()
`,
	"threads": "Function Sq(n As Integer) As Integer\n" +
		"    Return n * n\n" +
		"End Function\n" +
		"Sub Hello(n As Integer)\n" +
		"    Print n\n" +
		"End Sub\n" +
		"Dim a = Thread Sq(3)\n" +
		"Dim b As Thread(Of Boolean) = Thread Hello(4)\n" +
		"Thread Hello(5)\n" +
		"WaitAll(a, b)\n" +
		"UseCores 2\n" +
		"Dim any As Integer = WaitAny(a, b)\n" +
		"Dim base As ThreadBase = a\n" +
		"base.Cancel()\n" +
		"Print a.Result; b.Result; base.Done; any; CpuCount()\n" +
		"Try\n" +
		"    Print a.Result\n" +
		"Catch e As ThreadError\n" +
		"    Print e.Number; e.Message\n" +
		"End Try\n",
	"vec": "Dim a As Vec2 = Vec2(3, 4)\n" +
		"Dim b As Vec2 = -a + a * 2.0 - 2.0 * a / 2.0\n" +
		"Print a.Length(); a.Normalized().X; a.Dot(b); a = b; a <> b\n" +
		"Dim p As Vec3 = Vec3(1, 2, 3)\n" +
		"Dim q As Vec3 = -p + p * 2.0 - 2.0 * p / 2.0\n" +
		"Print p.Length(); p.Normalized().Z; p.Dot(q); p.Cross(q).X; p = q; p <> q\n",
}

// TestModulesCompile checks every prelude module (Part 0 section 7.1): its
// program compiles without any diagnostic, the module is included under its
// key, and its text declares each of its Public names.
func TestModulesCompile(t *testing.T) {
	for _, m := range prelude.Modules() {
		src, ok := uses[m.Name]
		if !ok {
			t.Errorf("%s: no program in uses", m.Name)
			continue
		}
		if m.Path != "@prelude/"+m.Name+".bas" {
			t.Errorf("%s: path %q", m.Name, m.Path)
		}
		res := sema.CheckSource("main.bas", src, sema.DefaultOptions())
		if len(res.Diags) > 0 {
			t.Errorf("%s: diagnostics:\n%s", m.Name, render(res.Diags))
		}
		if keys := moduleKeys(res); !strings.Contains(keys, "@prelude/"+m.Name) {
			t.Errorf("%s: modules %q", m.Name, keys)
		}
		text := strings.ToLower(m.Text)
		for _, n := range m.Names {
			n = strings.ToLower(n)
			if m.Name == "text" {
				// Builtins bind the internal prelude procedures by their prefixed names.
				n = "__" + n
			}
			if !strings.Contains(text, "public mustinherit class "+n) && !strings.Contains(text, "public class "+n) && !strings.Contains(text, "public type "+n) &&
				!strings.Contains(text, "public sub "+n+"(") && !strings.Contains(text, "public function "+n+"(") {
				t.Errorf("%s: no Public declaration of %s", m.Name, n)
			}
		}
	}
}

// TestInclusionScan checks the inclusion rule (P4a-8): the accessor keywords
// Get and Set are no mention (Part B change request 5), a Public name is.
func TestInclusionScan(t *testing.T) {
	cases := []struct{ src, keys string }{
		{"Class Box\n    Private v As Integer\n    Property Value As Integer\n        Get\n            Return v\n        End Get\n" +
			"        Set(x As Integer)\n            v = x\n        End Set\n    End Property\nEnd Class\n" +
			"Dim b As Box = New Box()\nb.Value = 2\nPrint b.Value\n", "main"},
		{"Dim v As Vec2 = Vec2(1, 2)\nPrint v.X\n", "@prelude/vec main"},
		// A name that the program declares itself is no mention of the ai module (H11).
		{"Dim job As Integer = 3\nPrint job\n", "main"},
	}
	for _, tc := range cases {
		res := sema.CheckSource("main.bas", tc.src, sema.DefaultOptions())
		if diag.HasErrors(res.Diags) {
			t.Errorf("%q: errors:\n%s", tc.src, render(res.Diags))
		}
		if got := moduleKeys(res); got != tc.keys {
			t.Errorf("%q: modules %q, want %q", tc.src, got, tc.keys)
		}
	}
}

// TestHashKeyType checks the key rule of __Hash (Part 0 section 7.3): a class
// key gives exactly one error, WB2301 at the user's instantiation site, and its
// message names __Hash.
func TestHashKeyType(t *testing.T) {
	src := "Class Box\nEnd Class\nDim m As New Map(Of Box, Integer)()\nPrint m.Count\n"
	res := sema.CheckSource("main.bas", src, sema.DefaultOptions())
	var errs []diag.Diagnostic
	for _, d := range res.Diags {
		if d.Severity == diag.Error {
			errs = append(errs, d)
		}
	}
	got := render(errs)
	if !strings.HasPrefix(got, "WB2301 3:14 ") || strings.Count(got, "\n") != 1 || !strings.Contains(got, "'__Hash'") {
		t.Fatalf("errors:\n%s", got)
	}
}

func moduleKeys(res *sema.Result) string {
	keys := make([]string, len(res.Program.Modules))
	for i, m := range res.Program.Modules {
		keys[i] = m.Key
	}
	return strings.Join(keys, " ")
}

func render(ds []diag.Diagnostic) string {
	var b strings.Builder
	for _, d := range ds {
		fmt.Fprintf(&b, "%s %d:%d %s\n", d.Code, d.Span.Start.Line, d.Span.Start.Col, d.Message)
	}
	return b.String()
}
