package host

import (
	"strings"
	"testing"

	"aurago/internal/wasbas/ir"
)

func TestRegistryTable(t *testing.T) {
	want := []string{"print_str", "print_zone", "cls", "locate", "color", "width", "input_line", "inkey", "sleep", "timer", "slice", "rt_error", "end", "math_sin", "math_cos", "math_tan", "math_atan", "math_exp", "math_log", "math_pow", "fmt_f64", "fmt_f32", "parse_f64", "res_i32", "res_f64", "res_str"}
	if len(Registry) != 370+len(PhysicsCommands) || index["wb_phys2.ball"] != 370 || IdxFxStamp != 369 || index["wb_fx.stamp"] != IdxFxStamp || index["wb_g3d.animation_name"] != IdxG3dAnimationName ||
		index["wb_g3d.play_animation"] != IdxG3dPlayAnimation || index["wb_g3d.animation_playing"] != IdxG3dAnimationPlaying ||
		IdxAiLlm != 350 || index["wb_ai.llm"] != IdxAiLlm || FirstTTS != 351 ||
		IdxTtsVoiceLanguage != 361 || index["wb_tts.voice_language"] != IdxTtsVoiceLanguage ||
		IdxDrawParticle != 362 || index["wb_gfx.draw_particle"] != IdxDrawParticle {
		t.Fatalf("Registry has %d rows, want 370 plus %d physics commands", len(Registry), len(PhysicsCommands))
	}
	if d, ok := Lookup("wb_ai.describe"); !ok || index["wb_ai.describe"] != 349 || IdxAiDescribe != 349 || IdxAiTranscribe != 348 || index["wb_ai.transcribe"] != 348 || !d.Stmt {
		t.Errorf("wb_ai.describe = %+v (index %d)", d, index["wb_ai.describe"])
	}
	if free, ok := Lookup("wb_ai.free"); !ok || index["wb_ai.free"] != 347 || IdxAiFree != 347 || FirstAI != 336 || free.Module != "wb_ai" {
		t.Errorf("wb_ai.free = %+v (index %d)", free, index["wb_ai.free"])
	}
	if cam, ok := Lookup("wb_cam.height"); !ok || index["wb_cam.height"] != 335 || IdxCamHeight != 335 || FirstMedia != 315 || cam.Module != "wb_cam" {
		t.Errorf("wb_cam.height = %+v (index %d)", cam, index["wb_cam.height"])
	}
	if wait, ok := Lookup("wb_par.wait"); !ok || !wait.Suspends || index["wb_par.wait"] != 312 || IdxParWait != 312 || FirstPar != 307 {
		t.Errorf("wb_par.wait = %+v (index %d)", wait, index["wb_par.wait"])
	}
	for i, imp := range Registry[:len(want)] {
		if imp.Module != "wb" || imp.Name != want[i] || imp.Phase != 1 || imp.Doc == "" {
			t.Errorf("row %d = %+v", i+1, imp)
		}
		errc := i == 3 || i == 4 || i == 5
		noret := i == 11 || i == 12
		susp := i == 6 || i == 8 || i == 10
		if imp.ErrCode != errc || imp.NoReturn != noret || imp.Suspends != susp {
			t.Errorf("row %d (%s): flags ErrCode=%v NoReturn=%v Suspends=%v", i+1, imp.Name, imp.ErrCode, imp.NoReturn, imp.Suspends)
		}
		if (i <= 7) != (imp.JSFile == "console.js") || (i > 7 && imp.JSFile != "core.js") {
			t.Errorf("row %d (%s): JSFile %q", i+1, imp.Name, imp.JSFile)
		}
		if (imp.Fetch != "") != (i == 6) {
			t.Errorf("row %d (%s): Fetch %q", i+1, imp.Name, imp.Fetch)
		}
	}
	if Registry[6].Fetch != "res_str" || len(Registry[6].Results) != 1 || Registry[6].Results[0] != VStr {
		t.Error("input_line must return VStr through res_str")
	}
	if len(Registry[19].Params) != 2 || Registry[22].Params[0] != VStr || Registry[21].Params[0] != VF32 {
		t.Error("math_pow/parse_f64/fmt_f32 signatures")
	}
}

// TestP3Rows checks the 51 media rows of P3 Part 0 section 4.1 (indexes 26..76).
func TestP3Rows(t *testing.T) {
	names := strings.Fields("wb_gfx.screen wb_gfx.screen_width wb_gfx.screen_height wb_gfx.clear wb_gfx.pset wb_gfx.line wb_gfx.rect " +
		"wb_gfx.circle wb_gfx.ellipse wb_gfx.triangle wb_gfx.line_width wb_gfx.set_alpha wb_gfx.set_blend wb_gfx.text_size " +
		"wb_gfx.draw_text wb_gfx.camera wb_gfx.camera_off wb_gfx.load_image wb_gfx.create_image wb_gfx.free_image " +
		"wb_gfx.image_width wb_gfx.image_height wb_gfx.set_frames wb_gfx.draw_image wb_gfx.draw_sprite wb_gfx.set_pixel " +
		"wb_gfx.get_pixel wb_gfx.flip wb_gfx.set_fps wb_gfx.delta_time wb_gfx.fixed_step wb_gfx.millisecs " +
		"wb_in.key_down wb_in.key_hit wb_in.mouse_x wb_in.mouse_y wb_in.mouse_z wb_in.mouse_down wb_in.mouse_hit " +
		"wb_in.joy_count wb_in.joy_down wb_in.joy_axis wb_in.touch_count wb_in.touch_x wb_in.touch_y " +
		"wb_snd.load_sound wb_snd.play_sound wb_snd.stop_sound wb_snd.free_sound wb_snd.tone wb_snd.beep")
	stmt := nameSet("wb_gfx.load_image wb_gfx.create_image wb_gfx.image_width wb_gfx.image_height wb_gfx.get_pixel wb_gfx.fixed_step wb_snd.load_sound")
	fetch := nameSet("wb_gfx.load_image wb_snd.load_sound")
	susp := nameSet("wb_gfx.load_image wb_gfx.flip wb_snd.load_sound")
	errc := nameSet("wb_gfx.screen wb_gfx.set_blend wb_gfx.text_size wb_gfx.camera wb_gfx.free_image wb_gfx.set_frames " +
		"wb_gfx.draw_image wb_gfx.draw_sprite wb_gfx.set_pixel wb_gfx.set_fps wb_snd.play_sound wb_snd.stop_sound wb_snd.free_sound wb_snd.tone")
	jsFile := map[string]string{"wb_gfx": "gfx2d.js", "wb_in": "input.js", "wb_snd": "audio.js"}
	if len(names) != 51 {
		t.Fatalf("%d names, want 51", len(names))
	}
	for i, name := range names {
		imp := Registry[26+i]
		if imp.Module+"."+imp.Name != name || imp.Phase != 3 || imp.Doc == "" || imp.JSFile != jsFile[imp.Module] || imp.NoReturn {
			t.Errorf("row %d = %+v, want %s", 27+i, imp, name)
		}
		wantFetch := ""
		if fetch[name] {
			wantFetch = "res_i32"
		}
		if imp.Stmt != stmt[name] || imp.Suspends != susp[name] || imp.ErrCode != errc[name] || imp.Fetch != wantFetch {
			t.Errorf("%s: Stmt=%v Suspends=%v ErrCode=%v Fetch=%q", name, imp.Stmt, imp.Suspends, imp.ErrCode, imp.Fetch)
		}
		if imp.ErrCode && (len(imp.Results) != 1 || imp.Results[0] != VI32) {
			t.Errorf("%s: an ErrCode row returns one VI32", name)
		}
		if imp.Stmt && imp.Params[len(imp.Params)-1] != VI32 {
			t.Errorf("%s: a Stmt row ends with the VI32 statement id", name)
		}
		strs := 0
		for _, p := range imp.Params {
			if p == VStr {
				strs++
			}
		}
		if strs > 1 {
			t.Errorf("%s: %d String parameters, P3-24 allows one", name, strs)
		}
	}
	if IdxGfxScreen != 26 || IdxGfxFlip != 53 || IdxInKeyDown != 58 || IdxSndLoadSound != 71 || IdxSndBeep != 76 {
		t.Error("the Idx constants do not match the rows")
	}
	if Registry[IdxGfxDeltaTime].Results[0] != VF64 || Registry[IdxInJoyAxis].Results[0] != VF64 || len(Registry[IdxGfxTriangle].Params) != 8 {
		t.Error("delta_time/joy_axis/triangle signatures")
	}
}

// TestP4Rows checks the two exception rows of P4a Part 0 section 9.2
// (indexes 77..78).
func TestP4Rows(t *testing.T) {
	if IdxErrTake != 77 || IdxRtExc != 78 || IdxQbPresent != 79 {
		t.Fatalf("IdxErrTake %d, IdxRtExc %d, IdxQbPresent %d; want 77, 78 and 79", IdxErrTake, IdxRtExc, IdxQbPresent)
	}
	take, exc := Registry[IdxErrTake], Registry[IdxRtExc]
	if take.Module != "wb" || take.Name != "err_take" || len(take.Params) != 0 || len(take.Results) != 1 || take.Results[0] != VI32 ||
		take.NoReturn || take.Stmt || take.ErrCode || take.Suspends || take.Fetch != "" {
		t.Errorf("row 78 = %+v", take)
	}
	if exc.Module != "wb" || exc.Name != "rt_exc" || len(exc.Params) != 3 || exc.Params[0] != VI32 || exc.Params[1] != VI32 ||
		exc.Params[2] != VStr || len(exc.Results) != 0 || !exc.NoReturn || exc.Stmt || exc.ErrCode || exc.Suspends {
		t.Errorf("row 79 = %+v", exc)
	}
	for _, imp := range []Import{take, exc} {
		if imp.JSFile != "core.js" || imp.Phase != 4 || imp.Doc == "" {
			t.Errorf("%s: JSFile %q Phase %d Doc %q", imp.Name, imp.JSFile, imp.Phase, imp.Doc)
		}
	}
}

// TestQbPresentRow checks the QB screen row of P4c Part 0 section 8.2 (index
// 79): two Strings around w and h, no result and no flags.
func TestQbPresentRow(t *testing.T) {
	imp := Registry[IdxQbPresent]
	if imp.Module != "wb_gfx" || imp.Name != "qb_present" || len(imp.Params) != 4 || imp.Params[0] != VStr || imp.Params[1] != VI32 ||
		imp.Params[2] != VI32 || imp.Params[3] != VStr || len(imp.Results) != 0 || imp.Stmt || imp.ErrCode || imp.Suspends ||
		imp.NoReturn || imp.Fetch != "" || imp.JSFile != "qb-screen.js" || imp.Phase != 4 || imp.Doc == "" {
		t.Errorf("row 80 = %+v", imp)
	}
}

// TestIoRows checks the storage rows of P4c Part 0 section 8.2 (indexes
// 80..92, CR-J2): module wb_io in storage.js with the JS signatures and
// results below (i = VI32, s = VStr), Phase 4, and no Fetch, Suspends,
// ErrCode or NoReturn.
func TestIoRows(t *testing.T) {
	want := strings.Fields("open:siit close:i write:ist zone:it read_line:it:s read_item:iit:s eof:it:i lof:it:i " +
		"freefile:t:i kill:st save_data:sst load_data:s:s delete_data:st")
	if IdxIoOpen != 80 || IdxIoDeleteData != 92 || len(want) != 13 {
		t.Fatalf("IdxIoOpen %d, IdxIoDeleteData %d, %d rows; want 80, 92 and 13", IdxIoOpen, IdxIoDeleteData, len(want))
	}
	letter := map[ValType]string{VI32: "i", VStr: "s"}
	for i, w := range want {
		imp := Registry[IdxIoOpen+i]
		got := imp.Name + ":" + jsSig(imp)
		if len(imp.Results) == 1 {
			got += ":" + letter[imp.Results[0]]
		}
		if got != w || len(imp.Results) > 1 || imp.Module != "wb_io" || imp.JSFile != "storage.js" || imp.Phase != 4 || imp.Doc == "" ||
			imp.Fetch != "" || imp.Suspends || imp.ErrCode || imp.NoReturn {
			t.Errorf("row %d = %+v, want %s", IdxIoOpen+i+1, imp, w)
		}
	}
}

// nameSet turns a space-separated list into a set.
func nameSet(s string) map[string]bool {
	m := map[string]bool{}
	for _, f := range strings.Fields(s) {
		m[f] = true
	}
	return m
}

func TestLookupAndUse(t *testing.T) {
	imp, ok := Lookup("wb.input_line")
	if !ok || !imp.Suspends {
		t.Fatal("Lookup(wb.input_line)")
	}
	if _, ok := Lookup("wb.nope"); ok {
		t.Fatal("Lookup must reject unknown names")
	}
	m := ir.NewModule("t")
	h := Use(m, "wb.parse_f64")
	if h.Index != 0 || h.Registry != 22 || len(h.Params) != 1 || !h.Params[0].Equal(ir.Ref(m.StrType())) || !h.Results[0].Equal(ir.F64) || h.FullName() != "wb.parse_f64" {
		t.Fatalf("Use(parse_f64) = %+v", h)
	}
	if Use(m, "wb.parse_f64") != h || len(m.Hosts) != 1 {
		t.Fatal("Use must reuse an existing import")
	}
	l := Use(m, "wb.locate")
	if l.Index != 1 || !l.ErrCode || len(l.Params) != 2 || !l.Results[0].Equal(ir.I32) {
		t.Fatalf("Use(locate) = %+v", l)
	}
	in := Use(m, "wb.input_line")
	if !in.Suspends || in.Fetch != "res_str" {
		t.Fatalf("Use(input_line) = %+v", in)
	}
	defer func() {
		if recover() == nil {
			t.Error("Use of an unknown import must panic")
		}
	}()
	Use(m, "wb.nope")
}

func TestMachineStreamAndZones(t *testing.T) {
	m := NewMachine(MachineOptions{})
	for _, err := range []error{m.Print(UTF16("ab")), m.PrintZone(), m.Print(UTF16("c\n")), m.Print([]uint16{0xD800, 'x'})} {
		if err != nil {
			t.Fatal(err)
		}
	}
	want := "ab" + strings.Repeat(" ", 12) + "c\n" + string(rune(0xFFFD)) + "x"
	if got := m.Stdout(); got != want {
		t.Fatalf("Stdout = %q, want %q", got, want)
	}
	if got := m.Screen.Render(); got != want+"\n" {
		t.Fatalf("Render = %q", got)
	}
	if m.Touched {
		t.Fatal("printing must not set Touched")
	}
}

func TestMachineScreenOps(t *testing.T) {
	m := NewMachine(MachineOptions{})
	s := m.Screen
	if rc := m.Locate(3, 5); rc != 0 || s.Row != 3 || s.Col != 5 {
		t.Fatalf("Locate(3,5) = %d at %d,%d", rc, s.Row, s.Col)
	}
	if rc := m.Locate(26, -1); rc != 5 || s.Row != 3 || s.Col != 5 {
		t.Fatalf("Locate(26,-1) = %d at %d,%d", rc, s.Row, s.Col)
	}
	if rc := m.Locate(-1, 80); rc != 0 || s.Row != 3 || s.Col != 80 {
		t.Fatalf("Locate(-1,80) = %d at %d,%d", rc, s.Row, s.Col)
	}
	if rc := m.Color(16, 0); rc != 5 || s.FG != 7 {
		t.Fatalf("Color(16,0) = %d fg %d", rc, s.FG)
	}
	if rc := m.Color(15, -1); rc != 0 || s.FG != 15 || s.BG != 0 {
		t.Fatalf("Color(15,-1) = %d fg %d bg %d", rc, s.FG, s.BG)
	}
	if rc := m.Width(60, -1); rc != 5 || s.W != 80 {
		t.Fatalf("Width(60) = %d w %d", rc, s.W)
	}
	if rc := m.Width(40, -1); rc != 0 || s.W != 40 || s.H != 25 || s.Row != 1 || s.Col != 1 {
		t.Fatalf("Width(40) = %d: %dx%d at %d,%d", rc, s.W, s.H, s.Row, s.Col)
	}
	if rc := m.Width(80, 43); rc != 0 || s.W != 80 || s.H != 43 {
		t.Fatalf("Width(80,43) = %d: %dx%d", rc, s.W, s.H)
	}
	if rc := m.Width(80, 30); rc != 5 || s.H != 43 {
		t.Fatalf("Width(80,30) = %d", rc)
	}
	if err := m.Print(UTF16("x")); err != nil {
		t.Fatal(err)
	}
	m.Cls()
	if !m.Touched || s.Render() != "" || m.Stdout() != "x" {
		t.Fatalf("Cls: touched %v render %q stdout %q", m.Touched, s.Render(), m.Stdout())
	}
}

func TestMachineInputKeysClock(t *testing.T) {
	m := NewMachine(MachineOptions{Stdin: []string{"hello"}, Keys: "ab", StartMs: 1000})
	line, err := m.ReadLine()
	if err != nil || UTF8(line) != "hello" || m.Stdout() != "hello\n" {
		t.Fatalf("ReadLine = %q, %v; stdout %q", UTF8(line), err, m.Stdout())
	}
	if _, err := m.ReadLine(); err != ErrInputExhausted {
		t.Fatalf("second ReadLine error = %v", err)
	}
	var keys []string
	for i := 0; i < 3; i++ {
		keys = append(keys, UTF8(m.InKey()))
	}
	if strings.Join(keys, ",") != "a,b," {
		t.Fatalf("keys = %q", keys)
	}
	m.Sleep(250)
	m.Sleep(-1)
	if m.ClockMs != 1250 || m.Timer() != 1.25 {
		t.Fatalf("clock %d timer %v", m.ClockMs, m.Timer())
	}
}

func TestMachineOutputLimit(t *testing.T) {
	m := NewMachine(MachineOptions{MaxOutput: 4})
	if err := m.Print(UTF16("abc")); err != nil {
		t.Fatal(err)
	}
	if err := m.Print(UTF16("de")); err != ErrOutputLimit {
		t.Fatalf("error = %v, want ErrOutputLimit", err)
	}
	if m.Stdout() != "abc" {
		t.Fatalf("stdout = %q", m.Stdout())
	}
}

func TestPureImports(t *testing.T) {
	if MathF64(IdxMathPow, 2, 10) != 1024 || MathF64(IdxMathSin, 0, 0) != 0 || MathF64(IdxMathExp, 0, 0) != 1 {
		t.Error("MathF64")
	}
	if UTF8(FormatF64(0.1)) != "0.1" || UTF8(FormatF32(float64(float32(1)/3))) != "0.33333334" || ParseF64(UTF16("12.5")) != 12.5 {
		t.Error("FormatF64/FormatF32/ParseF64")
	}
}
