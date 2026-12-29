package builtins

import (
	"sort"
	"strings"
	"testing"

	"aurago/internal/wasbas/host"
	"aurago/internal/wasbas/types"
)

const tableOrder = "Len Mid Left Right InStr UCase LCase Trim LTrim RTrim Str Val Chr Asc String Space Replace Split Join Format " +
	"Abs Sgn Int Fix CInt CLng CSng CDbl Sqr Sin Cos Tan Atn Exp Log Rnd Randomize Min Max " +
	"Print Input LineInput InKey Sleep Cls Locate Color Width Timer End Stop " +
	"CopyArray LBound UBound ReDim Erase Data Read Restore CRLF LF TAB QUOTE"

// rtlibStmt lists the frozen rtlib names used by builtins (Part 0 section 4.9)
// and whether each takes a trailing stmt argument.
var rtlibStmt = map[string]bool{
	"rt_str_mid2": true, "rt_str_mid3": true, "rt_str_left": true, "rt_str_right": true,
	"rt_str_instr2": false, "rt_str_instr3": true, "rt_str_ucase": false, "rt_str_lcase": false,
	"rt_str_trim": false, "rt_str_ltrim": false, "rt_str_rtrim": false, "rt_str_i32": false,
	"rt_str_i64": false, "rt_str_bool": false, "rt_str_chr": true, "rt_str_asc": true,
	"rt_str_string_n": true, "rt_str_string_s": true, "rt_str_space": true, "rt_str_replace": false,
	"rt_sqr": true, "rt_log": true, "rt_rnd": false, "rt_rnd_arg": false,
	"rt_randomize_timer": false, "rt_rnd_seed": false,
	// QB overload lists (P4b-18, P4b-19); Part C4 adds them to rtlib.
	"rt_qbrnd": false, "rt_qbrnd_arg": false, "rt_qbrnd_timer": false, "rt_qbrnd_seed": false,
	"rt_qb_chr": true, "rt_qb_asc": true,
}

var hostNames = "print_str print_zone cls locate color width input_line inkey sleep timer slice rt_error end " +
	"math_sin math_cos math_tan math_atan math_exp math_log math_pow fmt_f64 fmt_f32 parse_f64 res_i32 res_f64 res_str"

var intrinsics = "len abs sgn int fix cint clng csng cdbl min max copyarray lbound ubound rgb"

// p3Graphics, p3Input and p3Sound are the P3 builtins in table order (P3 Part 0 section 4.2).
const p3Graphics = "Screen ScreenWidth ScreenHeight PSet Line Rect Circle Ellipse Triangle LineWidth SetAlpha SetBlend TextSize DrawText " +
	"Camera CameraOff LoadImage CreateImage FreeImage ImageWidth ImageHeight SetFrames DrawImage DrawSprite SetPixel GetPixel " +
	"Flip SetFPS DeltaTime FixedStep Millisecs RGB"

const p3Input = "KeyDown KeyHit MouseX MouseY MouseZ MouseDown MouseHit JoyCount JoyDown JoyAxis TouchCount TouchX TouchY"

const p3Sound = "LoadSound PlaySound StopSound FreeSound Sound Beep"

// p6Order is the P6 part of the table order (Phase 6, builtins/g3d.go and
// builtins/phys.go): one builtin per row 93..193 of P6 Part 0 section 5.
const p6Order = "RenderWorld WorldClearColor WorldFog WorldFogDensity WorldSky WorldSun WorldEnvironment WorldShadows WorldExposure " +
	"WorldBloom ClearWorld CreateCamera CameraFOV CameraRange CameraOrtho CameraPick PickedEntity PickedX PickedY PickedZ " +
	"CameraProject ProjectedX ProjectedY CreatePivot CreateCube CreateSphere CreateCylinder CreateCone CreatePlane CreateTorus " +
	"CreateMesh AddVertex AddTriangle VertexColor LoadMesh FindChild CopyEntity FreeEntity PositionEntity MoveEntity " +
	"TranslateEntity RotateEntity TurnEntity ScaleEntity PointEntity LookAt EntityParent ShowEntity HideEntity EntityX EntityY " +
	"EntityZ EntityPitch EntityYaw EntityRoll EntityDistance EntityPickable EntityColor EntityPBR EntityEmissive EntityAlpha " +
	"EntityWireframe EntityFlat EntityShadow EntityTexture LoadTexture CreateTexture TextureRepeat FreeTexture CreateLight " +
	"LightColor LightRange LightCone LightShadow CreateEmitter EmitterRate EmitterMotion EmitterLook EmitBurst CreatePoints " +
	"AddPoint Animate AnimationCount PhysicsGravity AddBody RemoveBody BodyMaterial BodyDamping ApplyImpulse SetVelocity " +
	"VelocityX VelocityY VelocityZ BodySleeping PhysicsStep CollisionCount CollisionA CollisionB CollisionSpeed EmitSound " +
	"SoundListener"

// p4bOrder is the P4b part of the table order (Phase 4, builtins/qb.go).
const p4bOrder = "CByte CSByte CShort CUShort Point Eof Lof FreeFile SaveData LoadData DeleteData Erl"

// p3Order is the P3 part of the table order: graphics, input with one KEY_
// constant per host.Keys row, then sound.
func p3Order() string {
	keys := make([]string, len(host.Keys))
	for i, k := range host.Keys {
		keys[i] = "KEY_" + k.Name
	}
	return p3Graphics + " " + p3Input + " " + strings.Join(keys, " ") + " " + p3Sound
}

func TestTableOrder(t *testing.T) {
	names := make([]string, len(All))
	for i, b := range All {
		names[i] = b.Name
	}
	want := tableOrder + " " + p3Order() + " " + p6Order + " LoopSound SoundLevel MicLevel SIMDActive GuiAdd GuiSet GuiGet GuiEvent JsonValid JsonError JsonType JsonHas JsonGet JsonValue JsonCount JsonKey JsonSet JsonRemove JsonQuote JsonPretty JsonCompact XmlValid XmlError XmlName XmlText XmlAttr XmlCount XmlChild XmlGet XmlSetText XmlSetAttr XmlEscape UrlEncode UrlDecode HttpGet HttpPost HttpRequest HttpStatus HttpBody HttpHeader SocketOpen SocketSend SocketAvailable SocketReceive NetState NetError NetClose FrameWidth FrameHeight FrameCount DrawSpriteQuad " +
		"SynthPatch SynthEnvelope SynthFilter SynthEffect SynthNote SynthStop MidiMessage LoadMidi LoadMod ModRow ModOrder LoadBfxr Bfxr SoundPlaying SoundPosition SoundDuration Speak Speaking StopSpeech SpeechVoice " +
		"HostCan HostMode HostVersion HostState HostResult HostError HostClose AgentAsk Decide FileRead FileWrite FileAppend FileExists FileList FileDelete FolderCreate FileReadBytes FileWriteBytes DbOpen DbClose DbCreateTable DbInsert DbSelect DbUpdate DbDelete DbQuery DocxCreate XlsxCreate PdfCreate ServerCall ServerUser ServerRole ServiceRequest ServiceSocketOpen ServiceSocketSend ServiceSocketReceive ServiceSocketClose ChannelOpen ChannelSend ChannelReceive ChannelBroadcast ChannelClose MicRequest MicOn MicOff MicRecord MicStart MicStop MicUtterance CamRequest CamOn CamOff CamImage CamFrame CamSnapshot CamWidth CamHeight AiWait AiReady AiProgress AiContext Narrate Narrating NarrationLevel StopNarrating SpeechSound NarratorWait NarratorReady NarratorProgress NarratorVoices NarratorVoice NarratorLanguage AnimationName PlayAnimation AnimationPlaying"
	for _, c := range host.PhysicsCommands {
		if !strings.HasPrefix(c.Basic, "__") {
			want += " " + c.Basic
		}
	}
	want += " " + p4bOrder
	if got := strings.Join(names, " "); got != want {
		t.Fatalf("All =\n%s\nwant\n%s", got, want)
	}
}

func TestLookup(t *testing.T) {
	if Lookup("mid$") == nil || Lookup("mid$") != Lookup("MID") {
		t.Error("Mid$ alias lookup failed")
	}
	if b := Lookup("line input"); b == nil || b.Name != "LineInput" {
		t.Errorf("Line Input lookup = %v", b)
	}
	if b := Lookup("?"); b == nil || b.Name != "Print" {
		t.Errorf("? lookup = %v", b)
	}
	if Lookup("nope") != nil || Lookup("Integer") != nil {
		t.Error("unknown names must give nil")
	}
}

func TestRegistryInvariants(t *testing.T) {
	cats := map[string]bool{"string": true, "math": true, "console": true, "array": true, "data": true, "control": true, "constant": true, "graphics": true, "input": true, "sound": true, "storage": true, "3d": true, "physics": true, "gui": true, "network": true, "host": true}
	known := map[string]bool{}
	for _, n := range strings.Fields(hostNames) {
		known["wb."+n] = true
	}
	for _, imp := range host.Registry {
		if imp.Phase == 3 || imp.Phase == 6 || imp.Phase == 7 || imp.Phase == 8 || imp.Module == "wb_io" {
			known[imp.Module+"."+imp.Name] = true
		}
	}
	intr := map[string]bool{}
	for _, n := range strings.Fields(intrinsics) {
		intr[n] = true
	}
	for _, b := range All {
		if b.DocEN == "" || (b.Phase != 1 && b.Phase != 3 && b.Phase != 4 && b.Phase != 6 && b.Phase != 7) || !cats[b.Category] || len(b.Overloads) == 0 {
			t.Errorf("%s: doc %q phase %d category %q overloads %d", b.Name, b.DocEN, b.Phase, b.Category, len(b.Overloads))
		}
		if (b.Kind == ConstKind) != (b.Const != nil) {
			t.Errorf("%s: Const set iff ConstKind", b.Name)
		}
		for _, o := range append(append([]Overload(nil), b.Overloads...), b.QB...) {
			switch o.Bind {
			case BindSpecial:
				if b.Kind != SpecialKind || o.Target != b.Name {
					t.Errorf("%s: special binding mismatch", b.Name)
				}
			case BindConst:
				if b.Kind != ConstKind {
					t.Errorf("%s: const binding on non-const", b.Name)
				}
			case BindRtlib:
				want, ok := rtlibStmt[o.Target]
				if !ok || want != o.Stmt {
					t.Errorf("%s: rtlib target %q (stmt %v) is not frozen", b.Name, o.Target, o.Stmt)
				}
			case BindHost:
				if !known[o.Target] {
					t.Errorf("%s: unknown host import %q", b.Name, o.Target)
				}
			case BindIntrinsic:
				if !intr[o.Target] {
					t.Errorf("%s: unknown intrinsic %q", b.Name, o.Target)
				}
			case BindPrelude:
				module, proc, _ := strings.Cut(o.Target, ".")
				if !(strings.HasPrefix(module, "qb") && strings.HasPrefix(proc, "__Qb")) && !(module == "text" && (proc == "__Split" || proc == "__Join")) {
					t.Errorf("%s: prelude target %q is not a qb*.__Qb procedure", b.Name, o.Target)
				}
			}
			if b.Kind == FuncKind && o.Result == types.TVoid || b.Kind == SubKind && o.Result != types.TVoid {
				t.Errorf("%s: result %v does not fit kind %d", b.Name, o.Result, b.Kind)
			}
			seenOptional := false
			for _, p := range o.Params {
				if p.Optional != (p.Default != nil) {
					t.Errorf("%s: param %s Default iff Optional", b.Name, p.Name)
				}
				if seenOptional && !p.Optional {
					t.Errorf("%s: required param %s after an optional one", b.Name, p.Name)
				}
				seenOptional = seenOptional || p.Optional
				if (p.Type == nil) != p.AnyArray {
					t.Errorf("%s: param %s Type nil iff AnyArray", b.Name, p.Name)
				}
			}
		}
	}
}

func targets(b *Builtin) string {
	parts := make([]string, len(b.Overloads))
	for i, o := range b.Overloads {
		parts[i] = o.Target
	}
	return strings.Join(parts, " ")
}

func TestOverloadDetails(t *testing.T) {
	if got := targets(Lookup("Str")); got != "rt_str_i32 rt_str_i64 wb.fmt_f32 wb.fmt_f64 rt_str_bool" {
		t.Errorf("Str targets = %s", got)
	}
	in := Lookup("InStr")
	if in.Overloads[0].Stmt || !in.Overloads[1].Stmt || len(in.Overloads[1].Params) != 3 {
		t.Error("InStr overloads are wrong")
	}
	loc := Lookup("Locate").Overloads[0]
	if !loc.Stmt || !loc.ErrCode || loc.Bind != BindHost || loc.Params[0].Default.I != -1 || loc.Params[1].Default.I != -1 {
		t.Errorf("Locate = %+v", loc)
	}
	w := Lookup("Width").Overloads[0]
	if w.Params[0].Optional || !w.Params[1].Optional || w.Params[1].Default.I != -1 {
		t.Errorf("Width = %+v", w)
	}
	sl := Lookup("Sleep")
	if !sl.Suspends || sl.Kind != SubKind || sl.Overloads[0].Params[0].Default.I != -1 {
		t.Errorf("Sleep = %+v", sl)
	}
	lb := Lookup("LBound").Overloads[0]
	if !lb.Params[0].AnyArray || lb.Params[0].Type != nil || lb.Params[1].Default.I != 1 || !lb.Stmt || lb.Result != types.TInteger {
		t.Errorf("LBound = %+v", lb)
	}
	ci := Lookup("CInt")
	if len(ci.Overloads) != 5 || ci.Overloads[4].Params[0].Type != types.TBoolean || ci.Overloads[2].Result != types.TInteger {
		t.Errorf("CInt overloads = %d", len(ci.Overloads))
	}
	for _, o := range Lookup("Sgn").Overloads {
		if o.Result != types.TInteger {
			t.Error("Sgn must return Integer for every overload")
		}
	}
	if m := Lookup("Max"); len(m.Overloads) != 4 || m.Overloads[1].Params[1].Type != types.TLong {
		t.Error("Max overloads are wrong")
	}
	if c := Lookup("crlf"); c.Const.S != "\r\n" || c.Const.Type != types.TString {
		t.Errorf("CRLF = %+v", c.Const)
	}
	if q := Lookup("QUOTE"); q.Const.S != "\"" || Lookup("TAB").Const.S != "\t" || Lookup("LF").Const.S != "\n" {
		t.Error("QUOTE/TAB/LF values are wrong")
	}
	if r := Lookup("Randomize"); r.Kind != SubKind || targets(r) != "rt_randomize_timer rt_rnd_seed" {
		t.Errorf("Randomize = %s", targets(r))
	}
}

// TestSmallConversions pins the P4b small-integer conversions (P4b-7): Phase 4,
// visible in both dialects, five overloads each on the "cint" intrinsic with
// the small type as result.
func TestSmallConversions(t *testing.T) {
	want := map[string]types.Type{"CByte": types.TByte, "CSByte": types.TSByte, "CShort": types.TShort, "CUShort": types.TUShort}
	for name, result := range want {
		b := LookupIn(name, false)
		if b == nil || b != LookupIn(name, true) || b.Phase != 4 || b.QBOnly || len(b.Overloads) != 5 {
			t.Errorf("%s = %+v", name, b)
			continue
		}
		for _, o := range b.Overloads {
			if o.Bind != BindIntrinsic || o.Target != "cint" || o.Result != result {
				t.Errorf("%s overload %+v", name, o)
			}
		}
	}
}

// TestQBLists pins the QB overload lists and Erl (B.2). It checks:
//   - which entries have a list;
//   - the QB results of CInt and CLng;
//   - that the Single math overloads use the Double overload's target;
//   - the QB rtlib names and the prelude bindings.
func TestQBLists(t *testing.T) {
	var names []string
	for _, b := range All {
		if b.QB != nil {
			names = append(names, b.Name)
		}
	}
	if got, want := strings.Join(names, " "), "Str Chr Asc String CInt CLng Sqr Sin Cos Tan Atn Exp Log Rnd Randomize Input Sleep Cls Locate Color"; got != want {
		t.Errorf("entries with a QB list = %s, want %s", got, want)
	}
	for name, result := range map[string]types.Type{"CInt": types.TShort, "CLng": types.TInteger} {
		q := Lookup(name).QB
		if len(q) != 5 || q[0].Bind != BindIntrinsic || q[0].Target != "cint" || q[4].Result != result || q[4].Params[0].Type != types.TBoolean {
			t.Errorf("%s QB = %+v", name, q)
		}
	}
	for _, name := range []string{"Sqr", "Sin", "Cos", "Tan", "Atn", "Exp", "Log"} {
		b := Lookup(name)
		q := b.QB
		if len(q) != 2 || q[0].Result != types.TSingle || q[0].Params[0].Type != types.TSingle || q[0].Target != b.Overloads[0].Target || q[0].Stmt != b.Overloads[0].Stmt || q[1].Result != types.TDouble {
			t.Errorf("%s QB = %+v", name, q)
		}
	}
	first := func(name string) Overload {
		if q := Lookup(name).QB; len(q) > 0 {
			return q[0]
		}
		return Overload{}
	}
	qbTargets := func(name string) string {
		var parts []string
		for _, o := range Lookup(name).QB {
			parts = append(parts, o.Target)
		}
		return strings.Join(parts, " ")
	}
	for name, want := range map[string]string{
		"Rnd": "rt_qbrnd rt_qbrnd_arg", "Randomize": "rt_qbrnd_timer rt_qbrnd_seed", "Chr": "rt_qb_chr", "Asc": "rt_qb_asc",
		"String": "qb.__QbString qb.__QbStringS", "Input": "qb.__QbInputChars", "Sleep": "qb.__QbSleep",
		"Cls": "qb.__QbCls", "Locate": "qb.__QbLocate", "Color": "qb.__QbColor",
		"Str": "qb.__QbStrI qb.__QbStrL qb.__QbStrS qb.__QbStrD qb.__QbStrB",
	} {
		if got := qbTargets(name); got != want {
			t.Errorf("%s QB targets = %q, want %q", name, got, want)
		}
	}
	if r := first("Rnd"); r.Result != types.TSingle || len(r.Params) != 0 {
		t.Errorf("Rnd QB = %+v", r)
	}
	if loc := first("Locate"); loc.Bind != BindPrelude || len(loc.Params) != 5 || loc.Params[0].Default.I != 0 || loc.Params[4].Default.I != 0 {
		t.Errorf("Locate QB = %+v", loc)
	}
	if cls := first("Cls"); len(cls.Params) != 1 || cls.Params[0].Default.I != -1 {
		t.Errorf("Cls QB = %+v", cls)
	}
	erl := LookupIn("ERL", true)
	if erl == nil || LookupIn("Erl", false) != nil || !erl.QBOnly || erl.Kind != SpecialKind || erl.Phase != 4 || erl.Category != "control" || len(erl.Overloads) != 1 || erl.Overloads[0].Bind != BindSpecial {
		t.Errorf("Erl = %+v", erl)
	}
}

func TestDollarAliases(t *testing.T) {
	var got []string
	for _, b := range All {
		for _, a := range b.Aliases {
			if strings.HasSuffix(a, "$") {
				got = append(got, a)
			}
		}
	}
	sort.Strings(got)
	want := []string{"Chr$", "InKey$", "LCase$", "LTrim$", "Left$", "Mid$", "RTrim$", "Right$", "Space$", "Str$", "String$", "Trim$", "UCase$"}
	if strings.Join(got, " ") != strings.Join(want, " ") {
		t.Errorf("$ aliases = %v, want %v", got, want)
	}
}

// TestP3Bindings checks every Phase 3 builtin against the host registry: the
// target exists and is Phase 3, and Stmt/ErrCode/params/Suspends agree (P3-12).
func TestP3Bindings(t *testing.T) {
	n := 0
	bound := map[string]bool{}
	for _, b := range All {
		if b.Phase != 3 {
			continue
		}
		n++
		for _, o := range b.Overloads {
			if o.Bind != BindHost {
				continue
			}
			imp, ok := host.Lookup(o.Target)
			if !ok || (imp.Phase != 3 && o.Target != "wb_gfx.draw_image_rect") {
				t.Errorf("%s: target %q is not a Phase 3 import", b.Name, o.Target)
				continue
			}
			bound[o.Target] = true
			want := len(o.Params)
			if imp.Stmt {
				want++
			}
			if o.ErrCode != imp.ErrCode || (o.Stmt && !o.ErrCode) != imp.Stmt || len(imp.Params) != want || b.Suspends != imp.Suspends {
				t.Errorf("%s: overload %+v does not fit %+v", b.Name, o, imp)
			}
		}
	}
	if n != 131 {
		t.Errorf("%d Phase 3 builtins, want 131 (51 + 80 key constants)", n)
	}
	cls := Lookup("Cls")
	if len(cls.Overloads) != 2 || cls.Overloads[1].Target != "wb_gfx.clear" || len(cls.Overloads[1].Params) != 1 || cls.Overloads[1].Stmt || cls.DocEN != "Clears the text screen; with a colour it clears the graphics screen." {
		t.Errorf("Cls = %+v", cls)
	}
	bound["wb_gfx.clear"] = true
	for _, imp := range host.Registry {
		if imp.Phase == 3 && !bound[imp.Module+"."+imp.Name] {
			t.Errorf("import %s.%s has no builtin", imp.Module, imp.Name)
		}
	}
	if k := Lookup("KEY_RIGHT"); k == nil || k.Kind != ConstKind || k.Const.I != 205 || k.Const.Type != types.TInteger || k.Category != "input" {
		t.Errorf("KEY_RIGHT = %+v", k)
	}
	if r := Lookup("Rect").Overloads[0]; len(r.Params) != 6 || r.Params[5].Type != types.TBoolean || r.Params[5].Default.I != -1 {
		t.Errorf("Rect = %+v", r)
	}
}

// TestP6Bindings checks the Phase 6 builtins of P6 Part 0 section 5: one
// builtin per Phase 6 row, in row order, each with one host overload whose
// Stmt, parameters, result and Suspends fit the row, the category of the row's
// module and a German doc.
func TestP6Bindings(t *testing.T) {
	var rows []host.Import
	for _, imp := range host.Registry {
		if imp.Phase == 6 {
			rows = append(rows, imp)
		}
	}
	cat := map[string]string{"wb_g3d": "3d", "wb_phys": "physics", "wb_snd": "sound"}
	n := 0
	for _, b := range All {
		if b.Phase != 6 {
			continue
		}
		if n >= len(rows) || len(b.Overloads) != 1 {
			t.Fatalf("%s: Phase 6 builtin %d has no row of its own or more than one overload", b.Name, n)
		}
		imp, o := rows[n], b.Overloads[0]
		n++
		want := len(o.Params)
		if imp.Stmt {
			want++
		}
		if o.Bind != BindHost || o.Target != imp.Module+"."+imp.Name || o.ErrCode || o.Stmt != imp.Stmt || len(imp.Params) != want ||
			(o.Result == types.TVoid) != (len(imp.Results) == 0) || b.Suspends != imp.Suspends || b.Category != cat[imp.Module] || b.DocDE == "" {
			t.Errorf("%s: %+v does not fit row %s.%s", b.Name, o, imp.Module, imp.Name)
		}
	}
	if n != 101 || len(rows) != 101 {
		t.Errorf("%d Phase 6 builtins and %d Phase 6 rows, want 101 each", n, len(rows))
	}
}

// TestAIBindings checks the four AI readiness builtins against rows 336-339.
func TestAIBindings(t *testing.T) {
	for name, target := range map[string]string{"AiWait": "wb_ai.ready_wait", "AiReady": "wb_ai.ready", "AiProgress": "wb_ai.progress", "AiContext": "wb_ai.context"} {
		b := Lookup(name)
		if b == nil || len(b.Overloads) != 1 || b.Phase != 7 || b.DocDE == "" || !IsAI(b) || IsDevice(b) {
			t.Fatalf("%s = %+v", name, b)
		}
		o := b.Overloads[0]
		imp, ok := host.Lookup(o.Target)
		if !ok || o.Target != target || o.ErrCode != imp.ErrCode || b.Suspends != imp.Suspends {
			t.Errorf("%s: overload %+v does not fit %+v", name, o, imp)
		}
	}
	if !Lookup("AiWait").Suspends || IsAI(Lookup("MicOn")) {
		t.Error("AiWait must suspend and MicOn must not be AI")
	}
}
