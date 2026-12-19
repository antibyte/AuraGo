package server

import (
	"archive/zip"
	"bytes"
	"context"
	"crypto/ecdsa"
	"crypto/elliptic"
	"crypto/rand"
	"crypto/sha256"
	"crypto/tls"
	"crypto/x509"
	"crypto/x509/pkix"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"io"
	"math/big"
	"net/http"
	"net/http/httptest"
	"net/url"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"sort"
	"strings"
	"sync"
	"testing"
	"time"

	"aurago/internal/wasbas/models"
	"aurago/internal/wbapp"
	"aurago/internal/wbserver"

	"github.com/go-rod/rod"
	"github.com/go-rod/rod/lib/launcher"
	"github.com/go-rod/rod/lib/proto"
)

// wbxTrio is the program of the export test that needs all three models: one text job (needle3), one Transcribe of a
// short microphone recording (whistle) and one Describe of a picture the program draws itself (mirage). It prints one
// line per finished job.
const wbxTrio = `Print AiWait()
Sleep 1500
Dim v() As Single = Embed("hello world")
Print "TEXT|" & (UBound(v) + 1)
Print "MIC|" & MicRequest()
Dim clip As Integer = MicRecord(3)
Print "CLIP|" & (clip <> 0)
Dim tr As Transcript = Transcribe(clip)
Print "SPEECH|" & tr.Text
Dim img As Integer = CreateImage(256, 256)
Dim px(255, 255) As Integer
Dim x, y As Integer
For y = 0 To 255
    For x = 0 To 255
        If x >= 64 And x < 192 And y >= 96 And y < 160 Then
            px(y, x) = &HFF0000
        Else
            px(y, x) = x * 65536 + y * 256 + ((x + y) \ 2)
        End If
    Next
Next
SetImagePixels img, px
Dim sc As Scene = Describe(img)
Print "VISION|" & sc.Objects.Count
Print "DONE"
Sleep 8000
`

// wbxRecorder is installed on every new document of an exported page. It records the stdout, the exit, the
// wb:ai-status messages, every consent bar of the models and the states of the model line.
const wbxRecorder = `(()=>{
	const S=window.wbSeen={out:'',exit:'',status:[],bars:0,chips:[],chipText:'',barNow:false,barText:''};
	const bars=new WeakSet();
	addEventListener('message',e=>{
		const m=e.data||{};
		if(m.type==='wb:stdout')S.out+=m.text;
		else if(m.type==='wb:exit')S.exit=String(m.status);
		else if(m.type==='wb:ai-status')S.status.push([String(m.state),!!m.busy,m.name===undefined?'':String(m.name)]);
	},true);
	const scan=()=>{
		const b=document.querySelector('.wb-consent[data-kind="models"]');
		S.barNow=!!b;
		if(b){S.barText=b.innerText.replace(/\s+/g,' ');if(!bars.has(b)){bars.add(b);S.bars++;}}
		const c=document.querySelector('.wb-model-status');
		if(c){
			const st=c.hidden?'':(c.dataset.state||'');
			S.chipText=c.hidden?'':c.textContent;
			if(S.chips[S.chips.length-1]!==st)S.chips.push(st);
		}
	};
	new MutationObserver(scan).observe(document,{subtree:true,childList:true,attributes:true,characterData:true});
})()`

// wbxDownloadHook sends every blob download of the IDE to the sink server and records it in window.__dl.
const wbxDownloadHook = `(sink)=>{
	window.__dl=[];
	const click=HTMLAnchorElement.prototype.click;
	HTMLAnchorElement.prototype.click=function(){
		if(!this.download||!this.href.startsWith('blob:'))return click.call(this);
		const item={name:this.download,done:false,error:'',bytes:0};
		__dl.push(item);
		fetch(this.href).then(r=>r.blob()).then(b=>{
			item.bytes=b.size;
			return fetch(sink+'/'+encodeURIComponent(item.name),{method:'POST',body:b.slice(0,b.size,'text/plain')});
		}).then(r=>{if(!r.ok)throw new Error('sink '+r.status);item.done=true;}).catch(e=>{item.error=String(e);});
	};
}`

var wbxModelFiles = []string{"needle3.cact", "whistle.cact", "mirage.cact"}

// wbxFolder returns WASBAS_AI_MODELS or skips the subtest.
func wbxFolder(t *testing.T) string {
	t.Helper()
	folder := os.Getenv("WASBAS_AI_MODELS")
	if folder == "" {
		t.Skip("set WASBAS_AI_MODELS to a folder with needle3.cact, whistle.cact, mirage.cact and en5.wav")
	}
	for _, f := range append([]string{"en5.wav"}, wbxModelFiles...) {
		if _, err := os.Stat(filepath.Join(folder, f)); err != nil {
			t.Skipf("missing %s: %v", f, err)
		}
	}
	return folder
}

// wbxServer is a desktop server whose model store holds the three models (hard links, else copies) and whose
// download seam fails the test: nothing may be fetched.
func wbxServer(t *testing.T, folder string) *Server {
	t.Helper()
	s := wbaiServer(t, func(ctx context.Context, address string) (io.ReadCloser, error) {
		t.Errorf("the model store was asked to download %s", address)
		return nil, io.ErrUnexpectedEOF
	})
	dir := filepath.Join(s.Cfg.Directories.DataDir, "wasbas-models")
	if err := os.MkdirAll(dir, 0o755); err != nil {
		t.Fatal(err)
	}
	for _, f := range wbxModelFiles {
		src, dst := filepath.Join(folder, f), filepath.Join(dir, f)
		if err := os.Link(src, dst); err == nil {
			continue
		}
		data, err := os.ReadFile(src)
		if err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(dst, data, 0o644); err != nil {
			t.Fatal(err)
		}
	}
	return s
}

// wbxSink receives the downloads of the IDE page (the page POSTs the blob) and writes them below dir.
type wbxSink struct {
	dir string
	srv *httptest.Server
}

func wbxNewSink(t *testing.T) *wbxSink {
	t.Helper()
	k := &wbxSink{dir: t.TempDir()}
	k.srv = httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Access-Control-Allow-Origin", "*")
		w.Header().Set("Access-Control-Allow-Headers", "*")
		if r.Method == http.MethodOptions {
			w.WriteHeader(http.StatusNoContent)
			return
		}
		name := filepath.Base(strings.TrimPrefix(r.URL.Path, "/"))
		f, err := os.Create(filepath.Join(k.dir, name))
		if err != nil {
			http.Error(w, err.Error(), 500)
			return
		}
		_, err = io.Copy(f, r.Body)
		if cerr := f.Close(); err == nil {
			err = cerr
		}
		if err != nil {
			http.Error(w, err.Error(), 500)
			return
		}
		w.WriteHeader(http.StatusNoContent)
	}))
	t.Cleanup(k.srv.Close)
	return k
}

// wbxTune sets the Chrome flags: fake camera and microphone with en5.wav as the microphone input. It records the
// profile folder of the launch in udd.
func wbxTune(folder string, udd *string, hf *wbxHF) func(*launcher.Launcher) {
	return func(l *launcher.Launcher) {
		wbdevFakeDevices(l)
		if hf != nil {
			hf.flags(l)
		}
		l.Set("use-file-for-fake-audio-capture", filepath.Join(folder, "en5.wav"))
		if udd != nil {
			*udd = l.Get("user-data-dir")
		}
	}
}

type wbxIDE struct {
	page *rod.Page
	udd  string
}

// wbxWriteProject writes a project into the workspace of the server.
func wbxWriteProject(t *testing.T, s *Server, name, program string) {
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
}

// wbxOpenIDE opens the IDE with the fake devices and the download hook. With a project name the project opens.
func wbxOpenIDE(t *testing.T, s *Server, folder string, sink *wbxSink, project string, hf ...*wbxHF) *wbxIDE {
	t.Helper()
	ide := &wbxIDE{}
	var emulation *wbxHF
	if len(hf) > 0 {
		emulation = hf[0]
	}
	ide.page = wbnbPageWith(t, s, wbxTune(folder, &ide.udd, emulation))
	ide.page.MustSetViewport(1280, 900, 1, false)
	ide.page.MustEval(wbxDownloadHook, sink.srv.URL)
	if project == "" {
		ide.page.MustEval(`()=>auditTest.openApp('wasbas')`)
		wbxWait(t, ide.page, "the gallery is ready", `()=>!!document.querySelector('.wb-app [data-id=pulse]')`, 90*time.Second)
	} else {
		ide.page.MustEval(`()=>auditTest.openApp('wasbas',{path:'WasBas/` + project + `'})`)
		wbxWait(t, ide.page, "the project opens", `()=>document.querySelector(`+wbnbJS(wbnbRoot)+`)?.dataset.project==='WasBas/`+project+`'`, 90*time.Second)
	}
	return ide
}

func (ide *wbxIDE) openExample(t *testing.T, id string) {
	t.Helper()
	wbnbClick(t, ide.page, "open the example "+id, wbnbRoot+` [data-id="`+id+`"]`)
	wbxWait(t, ide.page, "the example "+id+" opens", `()=>document.querySelector('.wb-app')?.dataset.example===`+wbnbJS(id), 90*time.Second)
}

// wbxWait polls an expression (a function source) until it is true.
func wbxWait(t *testing.T, page *rod.Page, step, expr string, limit time.Duration) {
	t.Helper()
	deadline := time.Now().Add(limit)
	for {
		var ok bool
		if err := rod.Try(func() { ok = page.Timeout(30 * time.Second).MustEval(expr).Bool() }); err == nil && ok {
			return
		}
		if time.Now().After(deadline) {
			t.Fatalf("step %q did not happen within %s\nwaited for: %s\nstate: %s", step, limit, expr, wbnbDump(page))
		}
		time.Sleep(250 * time.Millisecond)
	}
}

type wbxPayloadModel struct {
	Name   string `json:"name"`
	Size   int64  `json:"size"`
	SHA256 string `json:"sha256"`
	Mode   string `json:"mode"`
}

type wbxPayload struct {
	Models []wbxPayloadModel `json:"models"`
	Scalar struct {
		Imports []string `json:"imports"`
	} `json:"scalar"`
	Assets   map[string]string `json:"assets"`
	Document string            `json:"document"`
	Labels   map[string]string `json:"labels"`
	Backend  bool              `json:"backend"`
	Native   bool              `json:"native"`
}

// wbxExported is a downloaded export file.
type wbxExported struct {
	Path string
	Size int64
	Hash string // backend exports: the SHA-256 of app.wbpack shown by the dialog
}

func (e wbxExported) mb() string { return fmt.Sprintf("%.1f MB", float64(e.Size)/1048576) }

type wbxExportOpts struct {
	Name      string // base name of the download (no extension)
	Kind      string // html (default), backend, native
	Mode      string // embed or remote; empty leaves the dialog default
	WantModel bool   // the program needs a model: wait for the models fieldset (the early compile)
	Limit     time.Duration
}

// wbxExport opens the export dialog of the open project, applies the options, downloads and waits until the sink holds
// the file.
func wbxExport(t *testing.T, ide *wbxIDE, sink *wbxSink, o wbxExportOpts) wbxExported {
	t.Helper()
	page := ide.page
	if o.Limit == 0 {
		o.Limit = 6 * time.Minute
	}
	var before int
	before = page.MustEval(`()=>__dl.length`).Int()
	wbnbClick(t, page, "click export", wbnbRoot+` [data-wb="export"]`)
	wbxWait(t, page, "the export dialog opens", `()=>!!document.querySelector('.wb-export [data-wb=filename]')`, 60*time.Second)
	if o.WantModel {
		wbxWait(t, page, "the models fieldset appears (the early compile)", `()=>{const b=document.querySelector('.wb-export [data-wb=models]');return !!b&&!b.hidden;}`, 120*time.Second)
	}
	if o.Kind != "" && o.Kind != "html" {
		page.MustEval(`(k)=>{const s=document.querySelector('.wb-export [data-wb=type]');s.value=k;s.dispatchEvent(new Event('change'));}`, o.Kind)
	}
	if o.Mode != "" {
		page.MustEval(`(m)=>{const r=document.querySelector('.wb-export [name=wb-models][value='+m+']');r.checked=true;r.dispatchEvent(new Event('change',{bubbles:true}));}`, o.Mode)
	}
	page.MustEval(`(n)=>{document.querySelector('.wb-export [data-wb=filename]').value=n}`, o.Name)
	wbxWait(t, page, "the download button is enabled", `()=>!document.querySelector('.wb-export [data-wb=download]').disabled`, 60*time.Second)
	page.MustEval(`()=>document.querySelector('.wb-export [data-wb=download]').click()`)
	ext := ".html"
	if o.Kind == "backend" {
		ext = ".zip"
	}
	deadline := time.Now().Add(o.Limit)
	for {
		var raw string
		if err := rod.Try(func() {
			raw = page.Timeout(30 * time.Second).MustEval(`()=>JSON.stringify({dl:__dl,err:document.querySelector('.wb-export [role=status]')?.dataset.error==='true'?document.querySelector('.wb-export [role=status]').textContent:''})`).String()
		}); err == nil {
			var st struct {
				DL []struct {
					Name  string
					Done  bool
					Error string
					Bytes int64
				}
				Err string
			}
			_ = json.Unmarshal([]byte(raw), &st)
			if st.Err != "" {
				t.Fatalf("the export failed: %s", st.Err)
			}
			if len(st.DL) > before {
				d := st.DL[before]
				if d.Error != "" {
					t.Fatalf("the download of %s failed: %s", d.Name, d.Error)
				}
				if d.Done {
					if d.Name != o.Name+ext {
						t.Fatalf("the download is named %q, want %q", d.Name, o.Name+ext)
					}
					out := wbxExported{Path: filepath.Join(sink.dir, d.Name), Size: d.Bytes}
					if o.Kind == "backend" {
						out.Hash = page.MustEval(`()=>document.querySelector('.wb-export .wb-progress').textContent.split(' ').pop()`).String()
						page.MustEval(`()=>document.querySelector('.wb-export [data-wb=cancel-export]').click()`)
					}
					return out
				}
			}
		}
		if time.Now().After(deadline) {
			t.Fatalf("no download within %s\nstate: %s", o.Limit, wbnbDump(page))
		}
		time.Sleep(500 * time.Millisecond)
	}
}

// wbxParse reads the page payload of an exported html file.
func wbxParse(t *testing.T, data []byte) wbxPayload {
	t.Helper()
	const open = `<script type="application/json" id="package">`
	i := bytes.Index(data, []byte(open))
	if i < 0 {
		t.Fatal("the export has no package element")
	}
	rest := data[i+len(open):]
	j := bytes.Index(rest, []byte("</script>"))
	if j < 0 {
		t.Fatal("the package element is not closed")
	}
	var p wbxPayload
	if err := json.Unmarshal(rest[:j], &p); err != nil {
		t.Fatalf("package payload: %v", err)
	}
	return p
}

// wbxElement returns the text of a script element with the given id, and whether it exists.
func wbxElement(data []byte, id string) ([]byte, bool) {
	marker := []byte(`<script type="application/octet-stream" id="` + id + `">`)
	i := bytes.Index(data, marker)
	if i < 0 {
		return nil, false
	}
	rest := data[i+len(marker):]
	j := bytes.Index(rest, []byte("</script>"))
	if j < 0 {
		return nil, false
	}
	return rest[:j], true
}

var wbxCSP = regexp.MustCompile(`Content-Security-Policy" content="([^"]*)"`)

func wbxPolicy(html string) string {
	m := wbxCSP.FindStringSubmatch(html)
	if m == nil {
		return ""
	}
	return m[1]
}

// wbxSeen is what wbxRecorder collected in the exported page.
type wbxSeen struct {
	Out      string
	Exit     string
	Status   [][]any
	Bars     int
	Chips    []string
	ChipText string
	BarNow   bool
	BarText  string
}

func wbxRead(page *rod.Page) (seen wbxSeen, ok bool) {
	var raw string
	if err := rod.Try(func() {
		raw = page.Timeout(30 * time.Second).MustEval(`()=>JSON.stringify(window.wbSeen||null)`).String()
	}); err != nil || raw == "null" {
		return seen, false
	}
	var tmp struct {
		Out      string
		Exit     string
		Status   [][]any
		Bars     int
		Chips    []string
		ChipText string
		BarNow   bool
		BarText  string
	}
	if json.Unmarshal([]byte(raw), &tmp) != nil {
		return seen, false
	}
	return wbxSeen(tmp), true
}

func (s wbxSeen) ready() bool { return s.readyFrom(0) }

// readyFrom, failedFrom and busyCycleFrom only look at the wb:ai-status messages from index n on, so a step can
// ignore what an earlier run of the same page load (a declined question) reported.
func (s wbxSeen) readyFrom(n int) bool {
	for i := n; i < len(s.Status); i++ {
		if s.Status[i][0] == "ready" {
			return true
		}
	}
	return n == 0 && s.hasChip("ready")
}

func (s wbxSeen) failedFrom(n int) bool {
	for i := n; i < len(s.Status); i++ {
		if s.Status[i][0] == "failed" {
			return true
		}
	}
	return false
}

func (s wbxSeen) hasChip(state string) bool {
	for _, c := range s.Chips {
		if c == state {
			return true
		}
	}
	return false
}

func (s wbxSeen) failed() bool { return s.failedFrom(0) || s.hasChip("failed") }

// busyCycle reports one wb:ai-status with busy true followed by one with busy false.
func (s wbxSeen) busyCycle() bool { return s.busyCycleFrom(0) }

func (s wbxSeen) busyCycleFrom(n int) bool {
	up := false
	for i := n; i < len(s.Status); i++ {
		busy, _ := s.Status[i][1].(bool)
		if busy {
			up = true
		} else if up {
			return true
		}
	}
	return false
}

func (s wbxSeen) states() string {
	var out []string
	for _, c := range s.Chips {
		out = append(out, "'"+c+"'")
	}
	return strings.Join(out, ",")
}

// wbxWatch polls the recorder until until is true. With mic the microphone consent bar is answered with a real click.
// A program that exits with an error fails the step at once.
func wbxWatch(t *testing.T, page *rod.Page, step string, limit time.Duration, mic bool, until func(wbxSeen) bool) wbxSeen {
	t.Helper()
	deadline := time.Now().Add(limit)
	var seen wbxSeen
	for {
		var ok bool
		seen, ok = wbxRead(page)
		if ok {
			if until(seen) {
				return seen
			}
			if seen.Exit != "" && seen.Exit != "done" && seen.Exit != "stopped" {
				t.Fatalf("step %q: the program ended with %q\nstdout: %s", step, seen.Exit, wbaiFlat(seen.Out))
			}
		}
		if mic {
			var has bool
			_ = rod.Try(func() {
				has = page.Timeout(10 * time.Second).MustEval(`()=>!!document.querySelector('.wb-consent[data-kind="mic"] [data-act="allow"]')`).Bool()
			})
			if has {
				_ = rod.Try(func() {
					page.Timeout(20 * time.Second).MustElement(`.wb-consent[data-kind="mic"] [data-act="allow"]`).MustClick()
				})
			}
		}
		if time.Now().After(deadline) {
			t.Fatalf("step %q did not happen within %s\nstdout: %s\nchip states: %s %q\nstatus: %v\nbars: %d (open: %v %q)\nexit: %q", step, limit, wbaiFlat(seen.Out), seen.states(), seen.ChipText, seen.Status, seen.Bars, seen.BarNow, seen.BarText, seen.Exit)
		}
		time.Sleep(200 * time.Millisecond)
	}
}

func wbxClickAct(t *testing.T, page *rod.Page, kind, act string) {
	t.Helper()
	sel := `.wb-consent[data-kind="` + kind + `"] [data-act="` + act + `"]`
	if err := rod.Try(func() { page.Timeout(30 * time.Second).MustElement(sel).MustClick() }); err != nil {
		t.Fatalf("click %s: %v", sel, err)
	}
}

func wbxShot(t *testing.T, page *rod.Page, name string) string {
	t.Helper()
	dir := os.Getenv("WASBAS_SHOTS_DIR")
	if dir == "" {
		return ""
	}
	if err := os.MkdirAll(dir, 0o755); err != nil {
		t.Fatal(err)
	}
	data, err := page.Screenshot(false, &proto.PageCaptureScreenshot{Format: proto.PageCaptureScreenshotFormatPng})
	if err != nil {
		t.Fatalf("screenshot %s: %v", name, err)
	}
	path := filepath.Join(dir, "export-"+name+".png")
	if err := os.WriteFile(path, data, 0o644); err != nil {
		t.Fatal(err)
	}
	t.Logf("shot: %s", path)
	return path
}

// wbxLayout checks the geometry of an exported page whose model line shows text: the line is a pill inside the top bar
// (the header, or the summary of a native page) and the stage keeps the rest of the page, so the program is not
// squeezed into a thumbnail. The thresholds are loose: the stage must be at least 60 % of the viewport high (50 % when
// narrow) and as wide as the viewport; the picture inside it is limited by its aspect ratio only.
func wbxLayout(t *testing.T, page *rod.Page, what string) {
	t.Helper()
	raw := page.MustEval(`()=>{
		const box=e=>{if(!e)return null;const r=e.getBoundingClientRect();return {l:r.left,t:r.top,r:r.right,b:r.bottom,w:r.width,h:r.height};};
		const bar=document.querySelector('header')||document.querySelector('summary');
		const chip=document.querySelector('.wb-model-status');
		const stage=document.querySelector('#stage iframe')||document.getElementById('stage');
		const buttons=[...document.querySelectorAll('header button, nav button')].filter(b=>!b.hidden).map(b=>box(b));
		return JSON.stringify({vw:innerWidth,vh:innerHeight,bar:box(bar),chip:box(chip),hidden:chip?chip.hidden:true,text:chip?chip.textContent:'',title:chip?chip.title:'',stage:box(stage),buttons,
			scrollW:document.documentElement.scrollWidth});
	}`).String()
	var g struct {
		VW, VH  float64
		Bar     *struct{ L, T, R, B, W, H float64 }
		Chip    *struct{ L, T, R, B, W, H float64 }
		Hidden  bool
		Text    string
		Title   string
		Stage   *struct{ L, T, R, B, W, H float64 }
		Buttons []struct{ L, T, R, B, W, H float64 }
		ScrollW float64
	}
	if err := json.Unmarshal([]byte(raw), &g); err != nil {
		t.Fatal(err)
	}
	if g.Bar == nil || g.Chip == nil || g.Stage == nil || g.Hidden || g.Text == "" {
		t.Fatalf("%s: no visible model line in the top bar: %s", what, raw)
	}
	const slack = 1.5
	if g.Chip.L < g.Bar.L-slack || g.Chip.R > g.Bar.R+slack || g.Chip.T < g.Bar.T-slack || g.Chip.B > g.Bar.B+slack {
		t.Errorf("%s: the model line %+v lies outside the top bar %+v", what, *g.Chip, *g.Bar)
	}
	if g.Chip.H > 40 {
		t.Errorf("%s: the model line is %.0f px high, want a compact pill", what, g.Chip.H)
	}
	minH := 0.6
	if g.VW < 500 {
		minH = 0.5
	}
	if g.Stage.H < minH*g.VH || g.Stage.W < 0.95*g.VW {
		t.Errorf("%s: the stage is %.0fx%.0f in a %.0fx%.0f page (%+v)", what, g.Stage.W, g.Stage.H, g.VW, g.VH, *g.Stage)
	}
	if g.Stage.T < g.Bar.B-slack {
		t.Errorf("%s: the stage starts at %.0f, inside the top bar (ends at %.0f)", what, g.Stage.T, g.Bar.B)
	}
	for _, b := range g.Buttons {
		if b.R > g.VW+slack || b.L < -slack {
			t.Errorf("%s: a button at %+v is outside the %.0f px page", what, b, g.VW)
		}
	}
	if g.ScrollW > g.VW+slack {
		t.Errorf("%s: the page scrolls sideways (%.0f > %.0f)", what, g.ScrollW, g.VW)
	}
	t.Logf("%s: line %q (%.0fx%.0f) in bar %.0fx%.0f, stage %.0fx%.0f of %.0fx%.0f", what, g.Text, g.Chip.W, g.Chip.H, g.Bar.W, g.Bar.H, g.Stage.W, g.Stage.H, g.VW, g.VH)
}

func wbxFileURL(path string) string {
	return (&url.URL{Scheme: "file", Path: "/" + strings.TrimPrefix(filepath.ToSlash(path), "/")}).String()
}

// wbxExternal records every request of the page whose address is not local (nothing may leave the machine). Pages
// that use wbxHF are checked by the interception instead.
func wbxNetwork(page *rod.Page, allow ...string) func() []string {
	var mu sync.Mutex
	var outside []string
	_ = proto.NetworkEnable{}.Call(page)
	go page.EachEvent(func(e *proto.NetworkRequestWillBeSent) {
		u := e.Request.URL
		for _, local := range append([]string{"data:", "blob:", "about:", "file:", "http://127.0.0.1", "http://localhost", "ws://127.0.0.1"}, allow...) {
			if strings.HasPrefix(u, local) {
				return
			}
		}
		mu.Lock()
		outside = append(outside, u)
		mu.Unlock()
	})()
	return func() []string {
		mu.Lock()
		defer mu.Unlock()
		return append([]string(nil), outside...)
	}
}

// wbxHF emulates huggingface.co the way it answers in reality (S4-T01): the first request answers with one redirect
// to a host under hf.co, which serves the bytes; both answers allow every origin. The emulation is a TLS server on
// 127.0.0.1 (a self-signed certificate for the three names): Chrome maps the names to it with --host-resolver-rules
// and every other host name does not resolve, so no request can leave the machine. The page's policy, its fetch
// options and the redirect are the real ones. Rod's request interception was tried first; Chrome did not follow a
// redirect that was fulfilled by the interception (the second hop never came), so it is not used.
type wbxHF struct {
	mu       sync.Mutex
	folder   string
	srv      *httptest.Server
	clicked  bool
	hits     map[string]int
	early    []string
	external []string
	events   []string
	outside  []func() []string
}

func wbxNewHF(t *testing.T, folder string) *wbxHF {
	t.Helper()
	h := &wbxHF{folder: folder, hits: map[string]int{}}
	key, err := ecdsa.GenerateKey(elliptic.P256(), rand.Reader)
	if err != nil {
		t.Fatal(err)
	}
	tmpl := &x509.Certificate{
		SerialNumber: big.NewInt(1), Subject: pkix.Name{CommonName: "wasbas export test"},
		NotBefore: time.Now().Add(-time.Hour), NotAfter: time.Now().Add(24 * time.Hour),
		KeyUsage: x509.KeyUsageDigitalSignature, ExtKeyUsage: []x509.ExtKeyUsage{x509.ExtKeyUsageServerAuth},
		DNSNames: []string{"huggingface.co", "*.hf.co", "us.aws.cdn.hf.co"},
	}
	der, err := x509.CreateCertificate(rand.Reader, tmpl, tmpl, &key.PublicKey, key)
	if err != nil {
		t.Fatal(err)
	}
	h.srv = httptest.NewUnstartedServer(http.HandlerFunc(h.serve))
	h.srv.TLS = &tls.Config{Certificates: []tls.Certificate{{Certificate: [][]byte{der}, PrivateKey: key}}}
	h.srv.StartTLS()
	t.Cleanup(h.srv.Close)
	t.Cleanup(func() {
		if t.Failed() {
			h.mu.Lock()
			t.Logf("emulated huggingface events: %v; external: %v", h.events, h.external)
			h.mu.Unlock()
		}
	})
	return h
}

// flags maps the huggingface names to the emulation and makes every other non-local name unresolvable.
func (h *wbxHF) flags(l *launcher.Launcher) {
	addr := h.srv.Listener.Addr().String()
	l.Set("ignore-certificate-errors")
	l.Set("host-resolver-rules", "MAP huggingface.co "+addr+", MAP *.hf.co "+addr+", MAP *.huggingface.co "+addr+", MAP * ~NOTFOUND, EXCLUDE 127.0.0.1, EXCLUDE localhost")
}

func (h *wbxHF) serve(w http.ResponseWriter, r *http.Request) {
	host := r.Host
	if i := strings.LastIndex(host, ":"); i > 0 {
		host = host[:i]
	}
	file := filepath.Base(r.URL.Path)
	w.Header().Set("Access-Control-Allow-Origin", "*")
	w.Header().Set("Access-Control-Expose-Headers", "*")
	var pin models.Model
	for _, f := range wbxModelFiles {
		if m, ok := models.Lookup(strings.TrimSuffix(f, ".cact")); ok && f == file {
			pin = m
		}
	}
	if pin.Name == "" {
		h.mu.Lock()
		h.external = append(h.external, "unknown file "+r.Host+r.URL.Path)
		h.mu.Unlock()
		http.NotFound(w, r)
		return
	}
	if r.Method == http.MethodOptions {
		w.Header().Set("Access-Control-Allow-Headers", "*")
		w.WriteHeader(http.StatusNoContent)
		return
	}
	if host == "huggingface.co" {
		h.record("hop1", file, "https://"+r.Host+r.URL.RequestURI())
		if want := "/" + pin.Repo + "/resolve/" + pin.Revision + "/" + pin.File; r.URL.Path != want {
			h.mu.Lock()
			h.external = append(h.external, "hop1 path "+r.URL.Path+" is not the pinned "+want)
			h.mu.Unlock()
		}
		w.Header().Set("Location", "https://us.aws.cdn.hf.co/xet-bridge-us/"+file+"?X-Amz-Signature=emulated")
		w.WriteHeader(http.StatusFound)
		return
	}
	if !strings.HasSuffix(host, ".hf.co") {
		h.mu.Lock()
		h.external = append(h.external, "unexpected host "+r.Host)
		h.mu.Unlock()
		http.NotFound(w, r)
		return
	}
	h.record("hop2", file, "https://"+r.Host+r.URL.RequestURI())
	f, err := os.Open(filepath.Join(h.folder, file))
	if err != nil {
		http.Error(w, err.Error(), 500)
		return
	}
	defer f.Close()
	w.Header().Set("Content-Type", "application/octet-stream")
	http.ServeContent(w, r, "", time.Time{}, f)
}

// network lets the page's requests be checked: a request to any host but the local server and the emulated names is
// an error.
func (h *wbxHF) network(page *rod.Page) {
	h.outside = append(h.outside, wbxNetwork(page, "https://huggingface.co/", "https://us.aws.cdn.hf.co/"))
}

func (h *wbxHF) setClicked(v bool) {
	h.mu.Lock()
	h.clicked = v
	h.mu.Unlock()
}

func (h *wbxHF) total(file string) (hop1, hop2 int) {
	h.mu.Lock()
	defer h.mu.Unlock()
	return h.hits["hop1 "+file], h.hits["hop2 "+file]
}

func (h *wbxHF) summary() string {
	h.mu.Lock()
	defer h.mu.Unlock()
	var out []string
	for _, f := range wbxModelFiles {
		out = append(out, fmt.Sprintf("%s hop1=%d hop2=%d", f, h.hits["hop1 "+f], h.hits["hop2 "+f]))
	}
	return strings.Join(out, "; ")
}

func (h *wbxHF) record(kind, file, address string) {
	h.mu.Lock()
	defer h.mu.Unlock()
	h.hits[kind+" "+file]++
	h.events = append(h.events, kind+" "+address)
	if !h.clicked {
		h.early = append(h.early, kind+" "+address)
	}
}

func (h *wbxHF) check(t *testing.T) {
	t.Helper()
	h.mu.Lock()
	defer h.mu.Unlock()
	for _, e := range h.external {
		t.Errorf("unexpected request: %s", e)
	}
	for _, e := range h.early {
		t.Errorf("a request went to a huggingface host before the question was answered: %s", e)
	}
	for _, get := range h.outside {
		for _, u := range get() {
			t.Errorf("a request left the page for %s", u)
		}
	}
}

// wbxMemory sums the working set of the Chrome processes of one profile (Windows only; "n/a" elsewhere).
func wbxMemory(udd string) string {
	if udd == "" || os.PathSeparator != '\\' {
		return "n/a"
	}
	script := `$d=$env:WBX_UDD;$p=Get-CimInstance Win32_Process -Filter "Name='chrome.exe'" | Where-Object { $_.CommandLine -and $_.CommandLine.Contains($d) };` +
		`$n=($p|Measure-Object).Count;$s=($p|Measure-Object -Property WorkingSetSize -Sum).Sum;"$n processes, $([math]::Round($s/1MB)) MB working set"`
	cmd := exec.Command("powershell", "-NoProfile", "-Command", script)
	cmd.Env = append(os.Environ(), "WBX_UDD="+udd)
	out, err := cmd.Output()
	if err != nil {
		return "n/a (" + err.Error() + ")"
	}
	return strings.TrimSpace(string(out))
}

// wbxHeap reads the JS heap of the page.
func wbxHeap(page *rod.Page) string {
	var out string
	_ = rod.Try(func() {
		out = page.Timeout(30 * time.Second).MustEval(`()=>{const m=performance.memory;return m?('JS heap used '+Math.round(m.usedJSHeapSize/1048576)+' MB, total '+Math.round(m.totalJSHeapSize/1048576)+' MB'):'n/a'}`).String()
	})
	if out == "" {
		return "n/a"
	}
	return out
}

func wbxNoHTTPResources(t *testing.T, page *rod.Page) {
	t.Helper()
	raw := page.MustEval(`()=>JSON.stringify(performance.getEntriesByType('resource').map(e=>e.name).filter(n=>/^https?:/.test(n)))`).String()
	if raw != "[]" {
		t.Errorf("the page loaded http(s) resources: %s", raw)
	}
}

func wbxNoPageErrors(t *testing.T, page *rod.Page) {
	t.Helper()
	var raw string
	_ = rod.Try(func() {
		raw = page.Timeout(20 * time.Second).MustEval(`()=>JSON.stringify(window.fixtureErrors||[])`).String()
	})
	if raw != "" && raw != "[]" {
		t.Errorf("script errors in the page: %s", raw)
	}
}

// wbxOpenExported opens an exported page in a new tab of the same browser with the recorder installed.
func wbxOpenExported(t *testing.T, ide *wbxIDE, address string) *rod.Page {
	t.Helper()
	p := ide.page.Browser().MustPage()
	t.Cleanup(func() { _ = p.Close() })
	p.MustSetViewport(1280, 900, 1, false)
	p.MustEvalOnNewDocument(wbxRecorder)
	if err := rod.Try(func() { p.Timeout(5 * time.Minute).MustNavigate(address).MustWaitLoad() }); err != nil {
		t.Fatalf("the page did not load: %v", err)
	}
	return p
}

// wbxRequiredIn asks the IDE page which models the imports need.
func wbxRequired(page *rod.Page, imports []string) []string {
	var names []string
	_ = json.Unmarshal([]byte(page.MustEval(`(imps)=>JSON.stringify(WasBasIDE.modelsUtil.requiredModels(imps))`, imports).String()), &names)
	return names
}

func wbxSHA(data []byte) string {
	sum := sha256.Sum256(data)
	return hex.EncodeToString(sum[:])
}

// wbxReport is the line of the close-out report.
func wbxReport(t *testing.T, sub string, f string, args ...any) {
	t.Logf("S4REPORT %s: %s", sub, fmt.Sprintf(f, args...))
}

// TestWasBasAIExportBrowser proves in Chrome, with the real model files, that exported WasBas programs that use the
// on-device AI models work in every export form (models packed into the page, models loaded from huggingface.co
// after a question, models served by the exported app's own server) and that the privacy and integrity rules hold.
// Nothing is downloaded: a request to any host outside 127.0.0.1 that the interception does not serve from the local
// model folder fails the test. Gated by AURAGO_RUN_BROWSER_SMOKE=1; the model subtests need WASBAS_AI_MODELS with
// needle3.cact, whistle.cact, mirage.cact and en5.wav. With WASBAS_SHOTS_DIR set each subtest that runs a page saves
// export-<name>.png:
//
//	AURAGO_RUN_BROWSER_SMOKE=1 WASBAS_AI_MODELS=C:/disposable/wasbas/cactus/dl/models WASBAS_SHOTS_DIR=C:/disposable/wasbas/cactus/shots/s4 go test ./internal/server/... -count=1 -run '(?i)TestWasBasAIExportBrowser' -timeout 45m -v -p 1
func TestWasBasAIExportBrowser(t *testing.T) {
	if os.Getenv("AURAGO_RUN_BROWSER_SMOKE") != "1" {
		t.Skip("set AURAGO_RUN_BROWSER_SMOKE=1 to run the WasBas AI export browser test")
	}
	sink := wbxNewSink(t)
	shared := map[string]wbxExported{} // exports that a later subtest may reuse

	t.Run("payloads", func(t *testing.T) {
		folder := wbxFolder(t)
		s := wbxServer(t, folder)
		wbxWriteProject(t, s, "trio", wbxTrio)
		ide := wbxOpenIDE(t, s, folder, sink, "trio")
		page := ide.page
		exp := wbxExport(t, ide, sink, wbxExportOpts{Name: "payload-trio", Mode: "embed", WantModel: true})
		wbxCheckPayload(t, page, exp, true, "embed")
		shared["trio|embed"] = exp
		wbxReport(t, "payloads trio", "html %s", exp.mb())

		// The type decides the modes: three models as a native app.
		wbnbClick(t, page, "click export", wbnbRoot+` [data-wb="export"]`)
		wbxWait(t, page, "the models fieldset appears", `()=>{const b=document.querySelector('.wb-export [data-wb=models]');return !!b&&!b.hidden;}`, 120*time.Second)
		page.MustEval(`()=>{const s=document.querySelector('.wb-export [data-wb=type]');s.value='native';s.dispatchEvent(new Event('change'));}`)
		var native struct {
			Estimate float64
			Max      float64
			Blocked  bool
			Error    string
			Note     string
			Disabled bool
			Embed    bool
			Remote   bool
		}
		raw := page.MustEval(`()=>{
			const u=WasBasIDE.modelsUtil;
			const est=u.embedEstimate(['needle3','whistle','mirage'],0);
			const note=document.querySelector('.wb-export [data-wb=models-note]');
			const radio=v=>document.querySelector('.wb-export [name=wb-models][value='+v+']');
			return JSON.stringify({estimate:est,max:u.NATIVE_MAX,blocked:est>u.NATIVE_MAX,error:note.dataset.error,note:note.textContent,
				disabled:document.querySelector('.wb-export [data-wb=download]').disabled,embed:radio('embed').checked&&!radio('embed').disabled,remote:radio('remote').disabled});
		}`).String()
		if err := json.Unmarshal([]byte(raw), &native); err != nil {
			t.Fatal(err)
		}
		t.Logf("native, three models: estimate %.1f MiB, limit %.0f MiB, blocked=%v; note %q; download disabled=%v", native.Estimate/1048576, native.Max/1048576, native.Blocked, native.Note, native.Disabled)
		if native.Error != fmt.Sprint(native.Blocked) || native.Disabled != native.Blocked || !native.Embed || !native.Remote {
			t.Errorf("the native note and button disagree with embedEstimate against NATIVE_MAX: %+v", native)
		}
		if native.Blocked != strings.Contains(native.Note, "at most 128 MiB") {
			t.Errorf("the note %q does not match blocked=%v", native.Note, native.Blocked)
		}
		side := "below"
		if native.Blocked {
			side = "above"
		}
		wbxReport(t, "payloads native", "three models fall %s the native limit: estimate %.1f MiB against %.0f MiB", side, native.Estimate/1048576, native.Max/1048576)
		page.MustEval(`()=>document.querySelector('.wb-export [data-wb=cancel-export]').click()`)
		// The gallery demos.
		for _, id := range []string{"notegalaxy", "aiadventure", "mirrors"} {
			ide.openExample(t, id)
			ai := id != "mirrors"
			exp := wbxExport(t, ide, sink, wbxExportOpts{Name: "payload-" + id, Mode: map[bool]string{true: "embed"}[ai], WantModel: ai})
			wbxCheckPayload(t, page, exp, ai, "embed")
			if ai {
				shared[id+"|embed"] = exp
			}
			wbxReport(t, "payloads "+id, "html %s, ai=%v", exp.mb(), ai)
		}
		// The stage 3 demos: the page carries exactly the models the demo needs, and its assets.
		for _, d := range []struct {
			id     string
			models []string
			assets int
			exts   []string
		}{
			{"subtitles", []string{"whistle"}, 7, []string{".wav"}},
			{"lens", []string{"mirage"}, 8, []string{".png", ".jpg", ".jpeg"}},
			{"cmdbridge", []string{"needle3", "whistle"}, 0, nil},
		} {
			ide.openExample(t, d.id)
			exp := wbxExport(t, ide, sink, wbxExportOpts{Name: "payload-" + d.id, Mode: "embed", WantModel: true})
			wbxCheckPayload(t, page, exp, true, "embed")
			shared[d.id+"|embed"] = exp
			data, err := os.ReadFile(exp.Path)
			if err != nil {
				t.Fatal(err)
			}
			p := wbxParse(t, data)
			var got, floor []string
			var minSize int64
			for _, m := range p.Models {
				got = append(got, m.Name)
				minSize += m.Size
			}
			floor = append(floor, d.models...)
			sort.Strings(got)
			sort.Strings(floor)
			if strings.Join(got, ",") != strings.Join(floor, ",") {
				t.Errorf("%s carries the models %v, want exactly %v", d.id, got, floor)
			}
			if exp.Size <= minSize {
				t.Errorf("%s: the page is %d bytes, not above its models (%d bytes)", d.id, exp.Size, minSize)
			}
			if len(p.Assets) != d.assets {
				t.Errorf("%s carries %d assets, want %d", d.id, len(p.Assets), d.assets)
			}
			for name := range p.Assets {
				ok := false
				for _, e := range d.exts {
					ok = ok || strings.HasSuffix(strings.ToLower(name), e)
				}
				if !ok {
					t.Errorf("%s: unexpected asset %q (want one of %v)", d.id, name, d.exts)
				}
			}
			wbxReport(t, "payloads "+d.id, "html %s (%d bytes), models %v, %d assets", exp.mb(), exp.Size, got, len(p.Assets))
		}
		wbxNoPageErrors(t, page)
	})

	t.Run("embed-file", func(t *testing.T) {
		folder := wbxFolder(t)
		s := wbxServer(t, folder)
		ide := wbxOpenIDE(t, s, folder, sink, "")
		exp, ok := shared["notegalaxy|embed"]
		if _, err := os.Stat(exp.Path); !ok || err != nil {
			ide.openExample(t, "notegalaxy")
			exp = wbxExport(t, ide, sink, wbxExportOpts{Name: "embedfile-notegalaxy", Mode: "embed", WantModel: true})
		}
		page := wbxOpenExported(t, ide, "about:blank")
		outside := wbxNetwork(page)
		start := time.Now()
		if err := rod.Try(func() { page.Timeout(5 * time.Minute).MustNavigate(wbxFileURL(exp.Path)).MustWaitLoad() }); err != nil {
			t.Fatalf("the page did not load: %v", err)
		}
		seen := wbxWatch(t, page, "ready and one job", 5*time.Minute, false, func(s wbxSeen) bool { return s.ready() && s.busyCycle() })
		ready := time.Since(start)
		wbxShot(t, page, "embed-file")
		wbxLayout(t, page, "embed-file ready")
		// A phone: the pill may take its own row in the top bar, the buttons stay reachable, the stage keeps the page.
		page.MustSetViewport(375, 700, 1, false)
		time.Sleep(400 * time.Millisecond)
		wbxLayout(t, page, "embed-file ready at 375 px")
		wbxShot(t, page, "embed-file-375")
		page.MustSetViewport(1280, 900, 1, false)
		if seen.failed() {
			t.Errorf("a failed status: %v chips %s", seen.Status, seen.states())
		}
		if seen.Bars != 0 {
			t.Errorf("a models question appeared (%d times): %q", seen.Bars, seen.BarText)
		}
		wbxNoHTTPResources(t, page)
		for _, u := range outside() {
			t.Errorf("a request left the page: %s", u)
		}
		wbxReport(t, "embed-file", "time to ready+one job %.1fs, hits 0 (embedded), file %s, chips %s", ready.Seconds(), exp.mb(), seen.states())
	})

	t.Run("embed-all", func(t *testing.T) {
		folder := wbxFolder(t)
		s := wbxServer(t, folder)
		wbxWriteProject(t, s, "trio", wbxTrio)
		ide := wbxOpenIDE(t, s, folder, sink, "trio")
		exp, ok := shared["trio|embed"]
		if _, err := os.Stat(exp.Path); !ok || err != nil {
			exp = wbxExport(t, ide, sink, wbxExportOpts{Name: "embedall-trio", Mode: "embed", WantModel: true})
		}
		run := func(address, how string) (seen wbxSeen, took time.Duration, mem, heap string, micOK bool) {
			page := wbxOpenExported(t, ide, "about:blank")
			outside := wbxNetwork(page)
			start := time.Now()
			if err := rod.Try(func() { page.Timeout(5 * time.Minute).MustNavigate(address).MustWaitLoad() }); err != nil {
				t.Fatalf("the page (%s) did not load: %v", how, err)
			}
			loaded := time.Since(start)
			micOK = true
			seen = wbxWatch(t, page, "the three jobs of "+how, 8*time.Minute, true, func(s wbxSeen) bool {
				if strings.Contains(s.Out, "MIC|False") {
					micOK = false
					return true
				}
				return strings.Contains(s.Out, "VISION|") && strings.Contains(s.Out, "DONE")
			})
			took = time.Since(start)
			if micOK {
				wbxShot(t, page, "embed-all")
				heap, mem = wbxHeap(page), wbxMemory(ide.udd)
				wbxNoHTTPResources(t, page)
				for _, u := range outside() {
					t.Errorf("a request left the page: %s", u)
				}
				t.Logf("%s: loaded in %.1fs, ready+jobs in %.1fs", how, loaded.Seconds(), took.Seconds())
			}
			return
		}
		how := "file://"
		seen, took, mem, heap, micOK := run(wbxFileURL(exp.Path), how)
		if !micOK {
			t.Logf("the microphone is not usable from a page opened from disk (output %q): serving the page from 127.0.0.1", wbaiFlat(seen.Out))
			srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
				w.Header().Set("Content-Type", "text/html; charset=utf-8")
				http.ServeFile(w, r, exp.Path)
			}))
			defer srv.Close()
			how = "http://127.0.0.1"
			seen, took, mem, heap, micOK = run(srv.URL+"/", how)
			if !micOK {
				t.Fatalf("the microphone answered False from %s as well: %q", how, wbaiFlat(seen.Out))
			}
		}
		if seen.failed() {
			t.Errorf("a failed status: %v chips %s", seen.Status, seen.states())
		}
		if seen.Bars != 0 {
			t.Errorf("a models question appeared (%d times): %q", seen.Bars, seen.BarText)
		}
		if !seen.ready() || !seen.busyCycle() {
			t.Errorf("ready=%v busyCycle=%v, status %v", seen.ready(), seen.busyCycle(), seen.Status)
		}
		for _, k := range []string{"TEXT|", "SPEECH|", "VISION|"} {
			if !strings.Contains(seen.Out, k) {
				t.Errorf("no %s line in the output %q", k, wbaiFlat(seen.Out))
			}
		}
		wbxReport(t, "embed-all", "opened from %s; file %s (%d bytes); time to ready+three jobs %.1fs; hits 0; %s; browser: %s; output %s", how, exp.mb(), exp.Size, took.Seconds(), heap, mem, wbaiFlat(seen.Out))
	})

	t.Run("remote-cache", func(t *testing.T) {
		folder := wbxFolder(t)
		s := wbxServer(t, folder)
		hf := wbxNewHF(t, folder)
		ide := wbxOpenIDE(t, s, folder, sink, "", hf)
		ide.openExample(t, "notegalaxy")
		exp := wbxExport(t, ide, sink, wbxExportOpts{Name: "remotecache-notegalaxy", Mode: "remote", WantModel: true})
		html, err := os.ReadFile(exp.Path)
		if err != nil {
			t.Fatal(err)
		}
		p := wbxParse(t, html)
		if len(p.Models) != 1 || p.Models[0].Mode != "remote" {
			t.Fatalf("the remote export has the models %+v", p.Models)
		}
		srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			w.Header().Set("Content-Type", "text/html; charset=utf-8")
			_, _ = w.Write(html)
		}))
		defer srv.Close()
		needle, _ := models.Lookup("needle3")
		page := wbxOpenExported(t, ide, "about:blank")
		hf.network(page)
		navigate := func(reload bool) {
			hf.setClicked(false)
			if err := rod.Try(func() {
				if reload {
					page.Timeout(5 * time.Minute).MustReload().MustWaitLoad()
				} else {
					page.Timeout(5 * time.Minute).MustNavigate(srv.URL + "/").MustWaitLoad()
				}
			}); err != nil {
				t.Fatalf("the page did not load: %v", err)
			}
		}
		question := func(step string) wbxSeen {
			seen := wbxWatch(t, page, step, 3*time.Minute, false, func(s wbxSeen) bool { return s.BarNow })
			if !strings.Contains(seen.BarText, "huggingface.co") || !strings.Contains(seen.BarText, "34 MB") {
				t.Errorf("the question reads %q, want it to name huggingface.co and 34 MB", seen.BarText)
			}
			return seen
		}
		allow := func() time.Time {
			hf.setClicked(true)
			wbxClickAct(t, page, "models", "allow")
			return time.Now()
		}

		// 1. First load: the question, the click, the download through the emulated redirect, one job.
		navigate(false)
		seen := question("the question of the first load")
		if h1, h2 := hf.total("needle3.cact"); h1+h2 != 0 {
			t.Errorf("hits before the click: hop1=%d hop2=%d", h1, h2)
		}
		wbxShot(t, page, "remote-cache-question")
		clicked := allow()
		seen = wbxWatch(t, page, "ready and one job after the download", 5*time.Minute, false, func(s wbxSeen) bool { return s.ready() && s.busyCycle() || s.failed() })
		first := time.Since(clicked)
		if seen.failed() {
			t.Fatalf("the download through the emulated redirect failed: chips %s %q\nevents: %v", seen.states(), seen.ChipText, hf.events)
		}
		wbxShot(t, page, "remote-cache")
		h1, h2 := hf.total("needle3.cact")
		t.Logf("first load: ready after %.1fs, hits hop1=%d hop2=%d (redirect followed: %v)", first.Seconds(), h1, h2, h1 == 1 && h2 == 1)
		if h1 != 1 || h2 != 1 {
			t.Errorf("hits for needle3.cact hop1=%d hop2=%d, want 1 and 1", h1, h2)
		}
		keys := page.MustEval(`async()=>JSON.stringify(await caches.keys())`).String()
		if !strings.Contains(keys, "wasbas-models-v1") {
			t.Errorf("caches.keys() = %s, want wasbas-models-v1", keys)
		}

		// 2. Reload: ready again, no question, no new hit.
		navigate(true)
		seen = wbxWatch(t, page, "ready again after the reload", 3*time.Minute, false, func(s wbxSeen) bool { return s.ready() || s.BarNow })
		if seen.BarNow || seen.Bars != 0 {
			t.Errorf("the reload asked again: %q", seen.BarText)
		}
		wbxWatch(t, page, "one job after the reload", 3*time.Minute, false, func(s wbxSeen) bool { return s.busyCycle() })
		if a, b := hf.total("needle3.cact"); a != 1 || b != 1 {
			t.Errorf("hits after the cache hit hop1=%d hop2=%d, want still 1 and 1", a, b)
		}

		// 3. A wrong entry of the same length replaces the cached one: it must never reach the engine, and nothing is
		// requested from a huggingface host before the person clicks the question of that page load.
		poisoned := page.MustEval(`async(key,size)=>{
			const c=await caches.open('wasbas-models-v1');
			const before=(await c.keys()).map(r=>r.url);
			await c.put(key,new Response(new Uint8Array(size).fill(7),{headers:{'Content-Type':'application/octet-stream'}}));
			return JSON.stringify(before);
		}`, "https://wasbas-models.invalid/"+needle.SHA256, int(needle.Size)).String()
		t.Logf("cache entries before the poison: %s", poisoned)
		navigate(true)
		seen = question("the question after the poisoned entry")
		if seen.ready() {
			t.Errorf("the page became ready with a poisoned cache entry before any click: status %v", seen.Status)
		}
		time.Sleep(3 * time.Second)
		if a, b := hf.total("needle3.cact"); a != 1 || b != 1 {
			t.Errorf("a request went to a huggingface host before the click: hop1=%d hop2=%d (events %v)", a, b, hf.events)
		}
		wbxShot(t, page, "remote-cache-poisoned")
		clicked = allow()
		seen = wbxWatch(t, page, "ready and one job after the new download", 5*time.Minute, false, func(s wbxSeen) bool { return s.ready() && s.busyCycle() || s.failed() })
		if seen.failed() {
			t.Fatalf("the new download failed: chips %s", seen.states())
		}
		second := time.Since(clicked)
		if a, b := hf.total("needle3.cact"); a != 2 || b != 2 {
			t.Errorf("hits after the new download hop1=%d hop2=%d, want 2 and 2", a, b)
		}
		good := page.MustEval(`async(key,size,sha)=>{
			const c=await caches.open('wasbas-models-v1');
			const r=await c.match(key);
			if(!r)return 'missing';
			const b=await r.arrayBuffer();
			const d=new Uint8Array(await crypto.subtle.digest('SHA-256',b));
			const hex=[...d].map(x=>x.toString(16).padStart(2,'0')).join('');
			return b.byteLength===size&&hex===sha?'good':'bad';
		}`, "https://wasbas-models.invalid/"+needle.SHA256, int(needle.Size), needle.SHA256).String()
		if good != "good" {
			t.Errorf("the cache entry after the new download is %s, want the verified model", good)
		}
		hf.check(t)
		wbxNoPageErrors(t, page)
		wbxReport(t, "remote-cache", "file %s; first ready %.1fs after the click; after the poison: question again, ready %.1fs after the click; hits %s; redirect emulated and followed", exp.mb(), first.Seconds(), second.Seconds(), hf.summary())
	})

	t.Run("remote-file", func(t *testing.T) {
		folder := wbxFolder(t)
		s := wbxServer(t, folder)
		hf := wbxNewHF(t, folder)
		ide := wbxOpenIDE(t, s, folder, sink, "", hf)
		ide.openExample(t, "notegalaxy")
		exp := wbxExport(t, ide, sink, wbxExportOpts{Name: "remotefile-notegalaxy", Mode: "remote", WantModel: true})
		page := wbxOpenExported(t, ide, "about:blank")
		hf.network(page)
		navigate := func(reload bool) {
			hf.setClicked(false)
			if err := rod.Try(func() {
				if reload {
					page.Timeout(5 * time.Minute).MustReload().MustWaitLoad()
				} else {
					page.Timeout(5 * time.Minute).MustNavigate(wbxFileURL(exp.Path)).MustWaitLoad()
				}
			}); err != nil {
				t.Fatalf("the page did not load: %v", err)
			}
		}
		navigate(false)
		seen := wbxWatch(t, page, "the first question", 3*time.Minute, false, func(s wbxSeen) bool { return s.BarNow })
		if !strings.Contains(seen.BarText, "huggingface.co") {
			t.Errorf("the question reads %q", seen.BarText)
		}
		wbxShot(t, page, "remote-file-question")
		wbxClickAct(t, page, "models", "deny")
		seen = wbxWatch(t, page, "the declined state", time.Minute, false, func(s wbxSeen) bool { return s.hasChip("declined") })
		wbxShot(t, page, "remote-file-declined")
		wbxLayout(t, page, "remote-file declined")
		t.Logf("declined line: %q", seen.ChipText)
		// Restart: the decline held for that run only; the question comes again.
		page.MustEval(`()=>document.getElementById('restart').click()`)
		wbxWatch(t, page, "the second question after the restart", 3*time.Minute, false, func(s wbxSeen) bool { return s.BarNow && s.Bars >= 2 })
		if a, b := hf.total("needle3.cact"); a+b != 0 {
			t.Errorf("hits before the allow click: hop1=%d hop2=%d", a, b)
		}
		start := time.Now()
		from := len(seen.Status)
		if cur, ok := wbxRead(page); ok {
			from = len(cur.Status)
		}
		hf.setClicked(true)
		wbxClickAct(t, page, "models", "allow")
		// Catch a loading line with progress if the download is slow enough to be seen (not an error when it is not).
		for end := time.Now().Add(20 * time.Second); time.Now().Before(end); time.Sleep(100 * time.Millisecond) {
			state := ""
			_ = rod.Try(func() {
				state = page.Timeout(5 * time.Second).MustEval(`()=>{const c=document.querySelector('.wb-model-status');return c&&!c.hidden?(c.dataset.state||''):''}`).String()
			})
			if state == "progress" {
				wbxShot(t, page, "remote-file-loading")
				wbxLayout(t, page, "remote-file loading")
				break
			}
			if state == "ready" || state == "failed" {
				break
			}
		}
		seen = wbxWatch(t, page, "ready after allow", 5*time.Minute, false, func(s wbxSeen) bool { return s.readyFrom(from) && s.busyCycleFrom(from) || s.failedFrom(from) })
		if seen.failedFrom(from) {
			t.Fatalf("the download failed: chips %s %q", seen.states(), seen.ChipText)
		}
		firstReady := time.Since(start)
		wbxShot(t, page, "remote-file")
		noCacheText := "cannot keep AI models"
		cacheWorks := page.MustEval(`async()=>{try{const c=await caches.open('wasbas-models-v1');return (await c.keys()).length>0}catch(e){return false}}`).Bool()
		t.Logf("after the first download: cache works=%v, chip %q", cacheWorks, seen.ChipText)
		if cacheWorks == strings.Contains(seen.ChipText, noCacheText) {
			t.Errorf("the page's cache works=%v but the chip text is %q (the no-cache note must show exactly when the cache does not work)", cacheWorks, seen.ChipText)
		}
		if a, b := hf.total("needle3.cact"); a != 1 || b != 1 {
			t.Errorf("hits for needle3.cact hop1=%d hop2=%d, want 1 and 1", a, b)
		}
		navigate(true)
		outcome := ""
		if cacheWorks {
			seen = wbxWatch(t, page, "ready again after the reload", 3*time.Minute, false, func(s wbxSeen) bool { return s.ready() || s.BarNow })
			if seen.BarNow || seen.Bars != 0 || strings.Contains(seen.ChipText, noCacheText) {
				t.Errorf("with a working cache the reload asked again or showed the note: bar %q chip %q", seen.BarText, seen.ChipText)
			}
			time.Sleep(2 * time.Second)
			if a, b := hf.total("needle3.cact"); a != 1 || b != 1 {
				t.Errorf("hits after the reload hop1=%d hop2=%d, want still 1 and 1", a, b)
			}
			outcome = "the cache works: ready again after the reload without a question and without a new hit, no no-cache note"
		} else {
			seen = wbxWatch(t, page, "the question after the reload", 3*time.Minute, false, func(s wbxSeen) bool { return s.BarNow })
			if a, b := hf.total("needle3.cact"); a != 1 || b != 1 {
				t.Errorf("hits before the click after the reload hop1=%d hop2=%d, want still 1 and 1", a, b)
			}
			outcome = "the page has no cache: the note was shown and the question came again after the reload"
		}
		hf.check(t)
		wbxNoPageErrors(t, page)
		wbxReport(t, "remote-file", "file %s; first ready %.1fs after the click; outcome: %s; hits %s", exp.mb(), firstReady.Seconds(), outcome, hf.summary())
	})

	t.Run("host-install", func(t *testing.T) {
		folder := wbxFolder(t)
		s := wbxServer(t, folder)
		ide := wbxOpenIDE(t, s, folder, sink, "")
		page := ide.page
		ide.openExample(t, "aiadventure")
		wbnbClick(t, page, "click install", wbnbWin+` .wb-toolbar [data-wb="install"]`)
		wbxWait(t, page, "the install dialog opens", `()=>!!document.querySelector('.wb-install[open] [type=submit]:enabled')`, 60*time.Second)
		wbxWait(t, page, "the models line names the host", `()=>{const b=document.querySelector('.wb-install [data-wb=models]');return !!b&&!b.hidden;}`, 120*time.Second)
		note := page.MustEval(`()=>document.querySelector('.wb-install [data-wb=models-size]').textContent+' / '+document.querySelector('.wb-install [data-wb=models-note]').textContent`).String()
		t.Logf("install dialog models text: %s", note)
		if !strings.Contains(note, "needle3") || !strings.Contains(note, "models of this AuraGo server") {
			t.Errorf("the install dialog says %q, want needle3 and the host line", note)
		}
		page.MustEval(`()=>{const el=document.querySelector('.wb-install [data-wb=filename]');el.value='AI Adventure';el.dispatchEvent(new Event('input'))}`)
		wbnbClick(t, page, "submit the installation", `.wb-install [type=submit]`)
		// A review of storage access may come first.
		deadline := time.Now().Add(2 * time.Minute)
		for time.Now().Before(deadline) {
			state := page.MustEval(`()=>{
				if(document.querySelector('.vd-icon[data-app-id^=wbapp-]'))return 'done';
				const r=document.querySelector('.wb-install [data-review]');
				if(r&&!r.hidden)return 'review';
				return '';
			}`).String()
			if state == "done" {
				break
			}
			if state == "review" {
				page.MustEval(`()=>document.querySelector('.wb-install [data-review] input').click()`)
				wbnbClick(t, page, "submit after the review", `.wb-install [type=submit]`)
			}
			time.Sleep(500 * time.Millisecond)
		}
		wbxWait(t, page, "the desktop icon appears", `()=>document.querySelector('.vd-icon[data-app-id^=wbapp-] .vd-icon-label')?.textContent==='AI Adventure'`, 120*time.Second)
		page.MustReload().MustWaitLoad()
		wbxWait(t, page, "the shortcut after the reload", `()=>!!window.auditTest?.state.ws&&!!document.querySelector('.vd-icon[data-app-id^=wbapp-]')`, 90*time.Second)
		page.MustEval(`(words)=>Object.assign(fixtureWords,words)`, wbnbWords(t))
		page.MustEval("()=>{" + wbxRecorder + "}")
		start := time.Now()
		page.MustEval(`()=>document.querySelector('.vd-icon[data-app-id^=wbapp-]').dispatchEvent(new MouseEvent('dblclick',{bubbles:true}))`)
		wbxWait(t, page, "the player opens", `()=>!!document.querySelector('.wb-player iframe')`, 90*time.Second)
		seen := wbxWatch(t, page, "ready without a question", 8*time.Minute, false, func(s wbxSeen) bool { return s.ready() || s.BarNow || s.failed() })
		if seen.BarNow || seen.Bars != 0 || seen.failed() {
			t.Fatalf("the installed app asked or failed: bars=%d %q chips %s", seen.Bars, seen.BarText, seen.states())
		}
		ready := time.Since(start)
		// A free sentence goes to the model.
		time.Sleep(2500 * time.Millisecond)
		r := page.MustElement(`.wb-player iframe`).MustShape().Box()
		page.Mouse.MustMoveTo(r.X+r.Width/2, r.Y+r.Height/2).MustClick(proto.InputMouseButtonLeft)
		time.Sleep(1200 * time.Millisecond)
		wbadvType(page, "could you please grab the rusty lantern for me")
		seen = wbxWatch(t, page, "one job done and a transcript line", 4*time.Minute, false, func(s wbxSeen) bool {
			return s.busyCycle() && wbadvLine.MatchString(strings.ReplaceAll(s.Out, "\r", ""))
		})
		line := wbadvLine.FindString(strings.ReplaceAll(seen.Out, "\r", ""))
		wbxShot(t, page, "host-install")
		if seen.failed() || seen.Bars != 0 {
			t.Errorf("failed status or a question: %v chips %s", seen.Status, seen.states())
		}
		wbxNoPageErrors(t, page)
		wbxReport(t, "host-install", "installed app ready without a question %.1fs after opening; transcript %q; hits 0 (store seeded; the install page is an AuraGo page, no export file)", ready.Seconds(), line)
	})

	t.Run("host-zip", func(t *testing.T) {
		folder := wbxFolder(t)
		s := wbxServer(t, folder)
		// The runtime binary is a fixture, as in TestWasBasHostBrowser; the server of the test is in process.
		cache := filepath.Join(s.Cfg.Directories.DataDir, "wasbas-runtimes", "fixture")
		if err := os.MkdirAll(cache, 0o700); err != nil {
			t.Fatal(err)
		}
		binary := []byte("fixture only")
		if err := os.WriteFile(filepath.Join(cache, "wasbas-server_windows_amd64.exe"), binary, 0o600); err != nil {
			t.Fatal(err)
		}
		t.Setenv("WASBAS_RUNTIME_PINS", "fixture,windows_amd64="+wbapp.Digest(binary))
		wbxWriteProject(t, s, "trio", wbxTrio)
		ide := wbxOpenIDE(t, s, folder, sink, "trio")
		exp := wbxExport(t, ide, sink, wbxExportOpts{Name: "hostzip-trio", Kind: "backend", Mode: "embed", WantModel: true})
		zr, err := zip.OpenReader(exp.Path)
		if err != nil {
			t.Fatal(err)
		}
		defer zr.Close()
		var pack []byte
		for _, f := range zr.File {
			if f.Name != "app.wbpack" {
				continue
			}
			rc, err := f.Open()
			if err != nil {
				t.Fatal(err)
			}
			pack, err = io.ReadAll(rc)
			rc.Close()
			if err != nil {
				t.Fatal(err)
			}
		}
		if pack == nil {
			t.Fatal("the archive has no app.wbpack")
		}
		app, err := wbapp.LoadPackage(pack, exp.Hash)
		if err != nil {
			t.Fatalf("LoadPackage: %v", err)
		}
		if len(app.Models) != 3 {
			t.Fatalf("the pack holds %d models, want 3", len(app.Models))
		}
		for _, name := range []string{"needle3", "whistle", "mirage"} {
			m, _ := models.Lookup(name)
			if got := app.Models[name]; int64(len(got)) != m.Size || wbxSHA(got) != m.SHA256 {
				t.Errorf("the pack model %s has the wrong size or digest", name)
			}
		}
		cfg, err := wbserver.Parse(wbserver.Template)
		if err != nil {
			t.Fatal(err)
		}
		svc := httptest.NewUnstartedServer(nil)
		cfg.Server.Listen = svc.Listener.Addr().String()
		cfg.Server.Origin = "http://" + cfg.Server.Listen
		cfg.Setup = true
		cfg.Hash = exp.Hash
		cfg.Server.Guests = true
		cfg.Database.Create = true
		handler, err := wbserver.New(cfg, app, t.TempDir())
		if err != nil {
			t.Fatal(err)
		}
		defer handler.Close()
		svc.Config.Handler = handler
		svc.Start()
		defer svc.Close()

		page := ide.page.Browser().MustPage()
		t.Cleanup(func() { _ = page.Close() })
		page.MustSetViewport(1280, 900, 1, false)
		page.MustEvalOnNewDocument(wbxRecorder)
		start := time.Now()
		if err := rod.Try(func() { page.Timeout(2 * time.Minute).MustNavigate(svc.URL + "/").MustWaitLoad() }); err != nil {
			t.Fatalf("the exported app did not load: %v", err)
		}
		if err := rod.Try(func() { page.Timeout(30 * time.Second).MustElement("button[name=guest]").MustClick() }); err != nil {
			t.Fatalf("no guest button: %v\n%s", err, page.MustEval(`()=>document.body.innerText.slice(0,300)`).String())
		}
		seen := wbxWatch(t, page, "ready and the three jobs", 8*time.Minute, true, func(s wbxSeen) bool {
			return strings.Contains(s.Out, "MIC|False") || (strings.Contains(s.Out, "VISION|") && strings.Contains(s.Out, "DONE"))
		})
		took := time.Since(start)
		if strings.Contains(seen.Out, "MIC|False") {
			t.Fatalf("the microphone answered False: %q", wbaiFlat(seen.Out))
		}
		wbxShot(t, page, "host-zip")
		codes := page.MustEval(`async()=>{
			const out={};
			for(const n of ['needle3','whistle','mirage','nope']){
				const r=await fetch('/wb/models/'+n,{method:'HEAD',credentials:'same-origin'});
				out[n]=r.status;
			}
			return JSON.stringify(out);
		}`).String()
		t.Logf("GET /wb/models/<name> (HEAD): %s", codes)
		var status map[string]int
		_ = json.Unmarshal([]byte(codes), &status)
		for _, n := range []string{"needle3", "whistle", "mirage"} {
			if status[n] != 200 {
				t.Errorf("/wb/models/%s answered %d, want 200", n, status[n])
			}
		}
		if status["nope"] != 404 {
			t.Errorf("/wb/models/nope answered %d, want 404", status["nope"])
		}
		if seen.failed() || seen.Bars != 0 || !seen.ready() {
			t.Errorf("ready=%v failed=%v bars=%d status %v chips %s", seen.ready(), seen.failed(), seen.Bars, seen.Status, seen.states())
		}
		for _, k := range []string{"TEXT|", "SPEECH|", "VISION|"} {
			if !strings.Contains(seen.Out, k) {
				t.Errorf("no %s line in the output %q", k, wbaiFlat(seen.Out))
			}
		}
		wbxReport(t, "host-zip", "zip %s, pack %.1f MB; time to ready+three jobs %.1fs; hits 0 hugging face, GET /wb/models %s; output %s", exp.mb(), float64(len(pack))/1048576, took.Seconds(), codes, wbaiFlat(seen.Out))
	})
}

// wbxCheckPayload checks one downloaded html export against requiredModels of its own build.
func wbxCheckPayload(t *testing.T, page *rod.Page, exp wbxExported, ai bool, mode string) {
	t.Helper()
	data, err := os.ReadFile(exp.Path)
	if err != nil {
		t.Fatal(err)
	}
	p := wbxParse(t, data)
	html := string(data)
	policy := wbxPolicy(html)
	want := wbxRequired(page, p.Scalar.Imports)
	if !ai {
		if len(p.Models) != 0 || len(want) != 0 {
			t.Errorf("a non-AI program carries the models %+v (required %v)", p.Models, want)
		}
		if _, ok := wbxElement(data, "wb-engine"); ok {
			t.Errorf("a non-AI program carries the engine element")
		}
		return
	}
	var got []string
	for _, m := range p.Models {
		got = append(got, m.Name)
	}
	if strings.Join(got, ",") != strings.Join(want, ",") || len(got) == 0 {
		t.Errorf("payload.models %v, want requiredModels(imports) %v", got, want)
	}
	for _, m := range p.Models {
		pin, ok := models.Lookup(m.Name)
		if !ok || m.Size != pin.Size || m.SHA256 != pin.SHA256 || m.Mode != mode {
			t.Errorf("payload model %+v differs from the pin %+v or the mode %s", m, pin, mode)
		}
		text, found := wbxElement(data, "wb-model-"+m.Name)
		if mode == "embed" {
			if !found || int64(len(text)) != 4*((m.Size+2)/3) {
				t.Errorf("model element %s: found=%v length=%d, want %d", m.Name, found, len(text), 4*((m.Size+2)/3))
				continue
			}
			raw, err := base64.StdEncoding.DecodeString(string(text))
			if err != nil || wbxSHA(raw) != pin.SHA256 {
				t.Errorf("model element %s does not decode to the pinned bytes: %v", m.Name, err)
			}
		} else if found {
			t.Errorf("model element %s exists in a %s export", m.Name, mode)
		}
	}
	for _, name := range []string{"needle3", "whistle", "mirage"} {
		inList := false
		for _, g := range got {
			inList = inList || g == name
		}
		if _, found := wbxElement(data, "wb-model-"+name); found && !inList {
			t.Errorf("model element %s is in the page but not in the payload", name)
		}
	}
	engine, found := wbxElement(data, "wb-engine")
	if !found {
		t.Errorf("no #wb-engine element in an AI build")
	} else if raw, err := base64.StdEncoding.DecodeString(string(engine)); err != nil || wbxSHA(raw) != models.EngineInfo.Files["cactus.wasm"].SHA256 {
		t.Errorf("#wb-engine is not the pinned cactus.wasm: %v", err)
	}
	if !strings.Contains(policy, "worker-src blob:") || strings.Contains(policy, "huggingface") {
		t.Errorf("page policy %q: want worker-src blob: and no huggingface", policy)
	}
	if inner := wbxPolicy(p.Document); !strings.Contains(inner, "worker-src blob:") || strings.Contains(inner, "huggingface") {
		t.Errorf("runner policy %q: want worker-src blob: and no huggingface", inner)
	}
}
