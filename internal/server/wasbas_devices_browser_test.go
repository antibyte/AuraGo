package server

import (
	"log/slog"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"github.com/go-rod/rod"
	"github.com/go-rod/rod/lib/launcher"
)

// wbdevAllowProgram asks for the camera and the microphone, waits for a camera frame, draws the live image scaled,
// reads its pixels back and records half a second of sound. It prints five lines.
const wbdevAllowProgram = `Screen 640, 480
Print CamRequest(320, 240)
Dim n As Integer
Do While CamFrame() = 0 And n < 300
    Flip
    n = n + 1
Loop
DrawImage CamImage(), 0, 0, 640, 480
Flip
Dim px(,) As Integer = ImagePixels(CamImage())
Dim h As Integer = UBound(px, 1) + 1
Dim w As Integer = UBound(px, 2) + 1
Print h & " " & w
Dim lit As Integer
Dim x, y As Integer
For y = 0 To h - 1
    For x = 0 To w - 1
        If px(y, x) > 0 Then lit = lit + 1
    Next
Next
Print lit > 0
Print MicRequest()
Dim clip As Integer = MicRecord(0.5)
Dim d As Double = 0
If clip <> 0 Then d = SoundDuration(clip)
Print clip <> 0 And d >= 0.4 And d <= 0.6
`

// wbdevDenyProgram asks twice: after Deny the second request answers False without a consent bar.
const wbdevDenyProgram = `Print CamRequest(320, 240)
Print CamRequest(320, 240)
`

// wbdevFakeDevices turns on Chrome's fake camera and microphone and answers the browser's own permission prompt.
func wbdevFakeDevices(l *launcher.Launcher) {
	l.Set("use-fake-device-for-media-stream")
	l.Set("use-fake-ui-for-media-stream")
}

// wbdevRun writes the project, runs it and returns the page; the caller answers the consent bars.
func wbdevRun(t *testing.T, s *Server, name, program string) *rod.Page {
	t.Helper()
	dir := filepath.Join(s.Cfg.VirtualDesktop.WorkspaceDir, "WasBas", name)
	for file, data := range map[string]string{"wasbas.json": wbnbManifest, "src/main.bas": program} {
		path := filepath.Join(dir, filepath.FromSlash(file))
		if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(path, []byte(data), 0o644); err != nil {
			t.Fatal(err)
		}
	}
	page := wbnbPageWith(t, s, wbdevFakeDevices)
	page.MustEval(`()=>auditTest.openApp('wasbas',{path:'WasBas/`+name+`'})`)
	wbnbWait(t, page, "the project opens", `()=>document.querySelector(`+wbnbJS(wbnbRoot)+`)?.dataset.project==='WasBas/`+name+`'`)
	wbnbClick(t, page, "the run button is ready", wbnbWin+` [data-wb="run"]`)
	return page
}

// wbdevBar clicks a button of the consent bar of one device with a real mouse click: the bar ignores synthetic clicks.
func wbdevBar(t *testing.T, page *rod.Page, kind, act string) {
	t.Helper()
	sel := wbnbWin + ` .wb-consent[data-kind="` + kind + `"] [data-act="` + act + `"]`
	wbnbWait(t, page, "the "+kind+" consent bar appears", `()=>!!document.querySelector(`+wbnbJS(sel)+`)`)
	if err := rod.Try(func() { page.Timeout(20 * time.Second).MustElement(sel).MustClick() }); err != nil {
		t.Fatalf("click %s: %v\nstate: %s", sel, err, wbnbDump(page))
	}
}

func wbdevOutput(t *testing.T, page *rod.Page) string {
	t.Helper()
	wbnbWait(t, page, "the program finishes", `()=>{const r=document.querySelector(`+wbnbJS(wbnbRoot)+`);return r?.dataset.runState==='idle'&&Number(r.dataset.exitSeq)>=1;}`)
	return page.MustEval(`(sel)=>document.querySelector(sel)?.innerText||''`, wbnbWin+` [data-wb="console-out"]`).String()
}

// TestWasBasDevicesBrowser runs the real IDE and runner in Chrome with fake camera and microphone devices. The consent
// bar answers the programs, the live camera image is drawn and read back, and a half second clip is recorded. Gated by
// AURAGO_RUN_BROWSER_SMOKE=1:
//
//	AURAGO_RUN_BROWSER_SMOKE=1 go test ./internal/server -run TestWasBasDevicesBrowser -count=1 -timeout 30m
func TestWasBasDevicesBrowser(t *testing.T) {
	if os.Getenv("AURAGO_RUN_BROWSER_SMOKE") != "1" {
		t.Skip("set AURAGO_RUN_BROWSER_SMOKE=1 to run the WasBas devices browser test")
	}
	s, _, _ := testDesktopPermissionServer(t)
	configureDesktopAppsHandlerTest(t, s)
	s.Logger = slog.Default()
	s.Cfg.Auth.Enabled = false

	t.Run("allow", func(t *testing.T) {
		page := wbdevRun(t, s, "devallow", wbdevAllowProgram)
		wbdevBar(t, page, "cam", "allow")
		wbdevBar(t, page, "mic", "allow")
		out := strings.Join(strings.Fields(strings.ReplaceAll(wbdevOutput(t, page), "\n", " / ")), " ")
		if want := "True / 240 320 / True / True / True"; !strings.Contains(out, want) {
			t.Fatalf("console output = %q, want it to contain %q\nstate: %s", out, want, wbnbDump(page))
		}
		if got := page.MustEval(`()=>JSON.stringify(window.fixtureErrors)`).String(); got != "[]" {
			t.Fatalf("script errors in the page: %s\nstate: %s", got, wbnbDump(page))
		}
	})

	t.Run("deny", func(t *testing.T) {
		page := wbdevRun(t, s, "devdeny", wbdevDenyProgram)
		wbdevBar(t, page, "cam", "deny")
		out := strings.Join(strings.Fields(strings.ReplaceAll(wbdevOutput(t, page), "\n", " / ")), " ")
		if want := "False / False"; !strings.Contains(out, want) {
			t.Fatalf("console output = %q, want it to contain %q\nstate: %s", out, want, wbnbDump(page))
		}
		if n := page.MustEval(`()=>document.querySelectorAll('.wb-consent').length`).Int(); n != 0 {
			t.Fatalf("%d consent bars are open after the second request, want none\nstate: %s", n, wbnbDump(page))
		}
	})
}
