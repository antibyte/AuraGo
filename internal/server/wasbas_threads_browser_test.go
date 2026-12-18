package server

import (
	"encoding/json"
	"log/slog"
	"net/url"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/go-rod/rod/lib/proto"
)

const wbThreadsPrimes = `' Threads smoke
Function CountPrimes(lo As Long, hi As Long) As Long
    Dim n As Long = 0
    Dim i As Long
    Dim d As Long
    Dim p As Boolean
    For i = lo To hi
        If i >= 2 Then
            p = True
            d = 2
            Do While d * d <= i
                If i Mod d = 0 Then
                    p = False
                    Exit Do
                End If
                d += 1
            Loop
            If p Then n += 1
        End If
    Next
    Return n
End Function
Dim a = Thread CountPrimes(1, 2500000)
Dim b = Thread CountPrimes(2500001, 5000000)
Print "primes " & (a.Result + b.Result)
`

const wbThreadsSpin = `' Threads stop
Function Spin() As Long
    Dim n As Long = 0
    Do
        n += 1
    Loop
    Return n
End Function
Dim t = Thread Spin()
Print "end"
`

const wbThreadsChannel = `' Threads channel
Sub Producer(ch As Channel(Of String), n As Integer)
    Dim i As Integer
    For i = 1 To n
        ch.Send "item " & i
    Next
End Sub
Dim ch As New Channel(Of String)
Thread Producer(ch, 3)
Dim k As Integer
For k = 1 To 3
    Print ch.Receive()
Next
`

const wbThreadsParallel = `' Parallel For smoke: one loop per frame, 64 rows each, a sum reduction and a filled array
Dim row(63) As Long
Dim total As Long
Dim y As Integer
Dim frame As Integer
For frame = 1 To 40
    Parallel For y = 0 To 63
        Dim acc As Long = 0
        Dim k As Long
        For k = 1 To 100000
            acc += 1
        Next
        row(y) = acc + y
        total += acc + y
    Next
Next
Print "total " & total & " last " & row(63)
`

// TestWasBasThreadsBrowser runs thread programs in the real IDE: two worker threads count primes and the status bar
// shows them, and a program that ends while a thread still spins prints the stopped hint. Gated by
// AURAGO_RUN_BROWSER_SMOKE=1:
//
//	AURAGO_RUN_BROWSER_SMOKE=1 go test ./internal/server -run '(?i)(TestWasBasThreadsBrowser)' -count=1 -timeout 30m
func TestWasBasThreadsBrowser(t *testing.T) {
	if os.Getenv("AURAGO_RUN_BROWSER_SMOKE") != "1" {
		t.Skip("set AURAGO_RUN_BROWSER_SMOKE=1 to run the WasBas browser smoke test")
	}
	s, _, _ := testDesktopPermissionServer(t)
	configureDesktopAppsHandlerTest(t, s)
	s.Logger = slog.Default()
	s.Cfg.Auth.Enabled = false
	page := wbnbPage(t, s)
	page.MustEval(`()=>auditTest.openApp('wasbas')`)
	wbnbClick(t, page, "the new-project button is ready", wbnbWin+` [data-wb="new-project"]`)
	wbnbWait(t, page, "the project name dialog opens", `()=>!!document.querySelector('.vd-modal .vd-modal-input')`)
	page.MustEval(`()=>{const input=document.querySelector('.vd-modal .vd-modal-input');input.value='Threads';document.querySelector('.vd-modal [type="submit"]').click();}`)
	wbnbWait(t, page, "the project opens", `()=>document.querySelector(`+wbnbJS(wbnbRoot)+`)?.dataset.project==='WasBas/Threads'`)
	wbnbWait(t, page, "the editor shows the template", `()=>(document.querySelector(`+wbnbJS(wbnbWin+` .cm-content`)+`)?.textContent||'').includes('Hello, WasBas!')`)

	// Console and error events of the page and its frames explain a runner that does not start workers.
	page.MustEval(`()=>{
		window.wbLog=[];
		for(const name of ['error','warn']){const real=console[name].bind(console);console[name]=(...a)=>{wbLog.push(name+': '+a.map(String).join(' '));real(...a);};}
	}`)

	run := func(step, source string) {
		t.Helper()
		page.MustEval(`()=>{
			const root=document.querySelector(` + wbnbJS(wbnbRoot) + `);
			window.wbTexts=[];
			window.wbObserver?.disconnect();
			const status=root.querySelector('[data-wb="status"]');
			window.wbObserver=new MutationObserver(()=>{const text=status.textContent;if(wbTexts[wbTexts.length-1]!==text)wbTexts.push(text);});
			window.wbObserver.observe(status,{childList:true,characterData:true,subtree:true});
			window.wbModes=[];
			new MutationObserver(()=>{const m=root.dataset.threadsMode;if(m&&!wbModes.includes(m))wbModes.push(m);}).observe(root,{attributes:true});
			window.wbSeq=Number(root.dataset.exitSeq||0);
		}`)
		wbnbSetText(t, page, step, source)
		wbnbClick(t, page, step+": run", wbnbWin+` [data-wb="run"]`)
	}
	info := func() string {
		return page.MustEval(`()=>JSON.stringify({texts:wbTexts,modes:wbModes,log:wbLog,errors:fixtureErrors})`).String()
	}

	t.Run("ide", func(t *testing.T) {
		start := time.Now()
		run("primes program", wbThreadsPrimes)
		wbnbWait(t, page, "the program ends", `()=>Number(document.querySelector(`+wbnbJS(wbnbRoot)+`).dataset.exitSeq)>window.wbSeq`)
		elapsed := time.Since(start)
		t.Logf("ide subtest wall time %s; observer: %s", elapsed.Round(time.Millisecond), info())
		out := page.MustEval(`(sel)=>document.querySelector(sel)?.textContent||''`, wbnbWin+` [data-wb="console-out"]`).String()
		if !strings.Contains(out, "primes 348513") {
			t.Fatalf("console output = %q, want primes 348513\ninfo: %s\nstate: %s", out, info(), wbnbDump(page))
		}
		var seen struct {
			Texts []string `json:"texts"`
			Modes []string `json:"modes"`
		}
		if err := json.Unmarshal([]byte(info()), &seen); err != nil {
			t.Fatal(err)
		}
		found := false
		for _, text := range seen.Texts {
			if text == "Threads: 1/2" || text == "Threads: 2/2" {
				found = true
			}
		}
		if !found {
			t.Fatalf("no status text matched ^Threads: [12]/2$: %v\ninfo: %s", seen.Texts, info())
		}
		if len(seen.Modes) != 1 || seen.Modes[0] != "workers" {
			t.Fatalf("data-threads-mode = %v, want workers\ninfo: %s", seen.Modes, info())
		}
	})

	// One Parallel For per frame: the workers of each loop show as running threads, and the status text must not
	// flicker back to "Running" between two loops. 40 frames of 64 rows of 100,000 additions: the total is
	// 40 * (64 * 100000 + 2016) = 256080640 and the last row is 100000 + 63.
	t.Run("parallel", func(t *testing.T) {
		start := time.Now()
		run("parallel program", wbThreadsParallel)
		wbnbWait(t, page, "the program ends", `()=>Number(document.querySelector(`+wbnbJS(wbnbRoot)+`).dataset.exitSeq)>window.wbSeq`)
		t.Logf("parallel subtest wall time %s; observer: %s", time.Since(start).Round(time.Millisecond), info())
		out := page.MustEval(`(sel)=>document.querySelector(sel)?.textContent||''`, wbnbWin+` [data-wb="console-out"]`).String()
		if !strings.Contains(out, "total 256080640 last 100063") {
			t.Fatalf("console output = %q, want total 256080640 last 100063\ninfo: %s\nstate: %s", out, info(), wbnbDump(page))
		}
		var seen struct {
			Texts []string `json:"texts"`
			Modes []string `json:"modes"`
		}
		if err := json.Unmarshal([]byte(info()), &seen); err != nil {
			t.Fatal(err)
		}
		threads, plain := 0, 0
		for _, text := range seen.Texts {
			switch {
			case strings.HasPrefix(text, "Threads: "):
				threads++
			case text == "Running" && threads > 0:
				plain++
			}
		}
		if threads == 0 {
			t.Fatalf("the status bar never showed a Threads text: %v", seen.Texts)
		}
		// Only the fallback after the last loop may show "Running" once the first Threads text was there.
		if plain > 1 {
			t.Fatalf("the status text flickered back to Running %d times: %v", plain, seen.Texts)
		}
		if len(seen.Modes) != 1 || seen.Modes[0] != "workers" {
			t.Fatalf("data-threads-mode = %v, want workers\ninfo: %s", seen.Modes, info())
		}
	})

	t.Run("channel", func(t *testing.T) {
		run("channel program", wbThreadsChannel)
		wbnbWait(t, page, "the program ends", `()=>Number(document.querySelector(`+wbnbJS(wbnbRoot)+`).dataset.exitSeq)>window.wbSeq`)
		out := page.MustEval(`(sel)=>document.querySelector(sel)?.textContent||''`, wbnbWin+` [data-wb="console-out"]`).String()
		first, second, third := strings.Index(out, "item 1"), strings.Index(out, "item 2"), strings.Index(out, "item 3")
		if first < 0 || second < first || third < second {
			t.Fatalf("console output = %q, want item 1, item 2, item 3 in order\ninfo: %s\nstate: %s", out, info(), wbnbDump(page))
		}
	})

	t.Run("stopped", func(t *testing.T) {
		run("spin program", wbThreadsSpin)
		wbnbWait(t, page, "the program ends", `()=>Number(document.querySelector(`+wbnbJS(wbnbRoot)+`).dataset.exitSeq)>window.wbSeq`)
		want := "The program ended while 1 threads were running; they were stopped"
		got := page.MustEval(`(sel)=>document.querySelector(sel)?.textContent||''`, wbnbWin+` [data-wb="console-exit"]`).String()
		if !strings.Contains(got, want) {
			t.Fatalf("exit line = %q, want it to contain %q\ninfo: %s\nstate: %s", got, want, info(), wbnbDump(page))
		}

		// Stop ends the workers too: a spinning thread does not end the run, so the stop button must.
		run("spin program with a waiting main", strings.Replace(wbThreadsSpin, `Print "end"`, "Print \"waiting\"\nDo: Loop", 1))
		wbnbWait(t, page, "the program runs", `()=>document.querySelector(`+wbnbJS(wbnbRoot)+`)?.dataset.runState==='running'`)
		wbnbClick(t, page, "stop", wbnbWin+` [data-wb="stop"]`)
		wbnbWait(t, page, "Stop ends the run", `()=>Number(document.querySelector(`+wbnbJS(wbnbRoot)+`).dataset.exitSeq)>window.wbSeq`)
		if st := wbnbState(t, page); st.Exit != "stopped" {
			t.Fatalf("after Stop: %+v\ninfo: %s", st, info())
		}
	})

	// The exported page has an opaque origin and a narrow policy: only worker-src blob: lets its runner start the
	// worker instances. The runner lives in a sandboxed iframe, so its messages to the export page are the evidence.
	t.Run("export", func(t *testing.T) {
		source, err := os.ReadFile(filepath.Join("..", "wasbas", "testdata", "conformance", "thread_basic.bas"))
		if err != nil {
			t.Fatal(err)
		}
		want, err := os.ReadFile(filepath.Join("..", "wasbas", "testdata", "conformance", "thread_basic.out"))
		if err != nil {
			t.Fatal(err)
		}
		page.MustEval(`()=>{
			window.downloads=[];
			const click=HTMLAnchorElement.prototype.click;
			HTMLAnchorElement.prototype.click=function(){
				if(!this.download||!this.href.startsWith("blob:"))return click.call(this);
				const item={name:this.download};
				downloads.push(item);
				fetch(this.href).then(res=>res.text()).then(html=>{item.html=html;});
			};
		}`)
		wbnbSetText(t, page, "thread_basic program", string(source))
		wbnbClick(t, page, "open export", wbnbWin+` [data-wb="export"]`)
		wbnbClick(t, page, "download", `.wb-export [data-wb="download"]`)
		wbnbWait(t, page, "the exported page is captured", `()=>!!downloads[0]?.html`)
		html := page.MustEval(`()=>downloads[0].html`).String()
		path := filepath.Join(t.TempDir(), "threads.html")
		if err := os.WriteFile(path, []byte(html), 0o600); err != nil {
			t.Fatal(err)
		}

		exported := page.Browser().MustPage()
		defer exported.Close()
		var mu sync.Mutex
		var violations []string
		if err := (proto.LogEnable{}).Call(exported); err != nil {
			t.Fatal(err)
		}
		go exported.EachEvent(func(e *proto.LogEntryAdded) {
			text := e.Entry.Text
			if e.Entry.Source == proto.LogLogEntrySourceSecurity || strings.Contains(text, "Content Security Policy") || strings.Contains(text, "Refused to") {
				mu.Lock()
				violations = append(violations, text)
				mu.Unlock()
			}
		})()
		exported.MustEvalOnNewDocument(`(()=>{
			window.wbSeen={out:'',modes:[],exit:'',violations:[]};
			document.addEventListener('securitypolicyviolation',e=>wbSeen.violations.push(e.violatedDirective+' '+e.blockedURI));
			window.addEventListener('message',e=>{
				const m=e.data||{};
				if(m.type==='wb:stdout')wbSeen.out+=m.text;
				else if(m.type==='wb:threads'&&!wbSeen.modes.includes(m.mode))wbSeen.modes.push(m.mode);
				else if(m.type==='wb:exit')wbSeen.exit=m.status;
			},true);
		})()`)
		fileURL := (&url.URL{Scheme: "file", Path: "/" + strings.TrimPrefix(filepath.ToSlash(path), "/")}).String()
		exported.MustNavigate(fileURL).MustWaitLoad()
		wbnbWait(t, exported, "the exported program ends", `()=>!!window.wbSeen&&!!window.wbSeen.exit`)
		seen := exported.MustEval(`()=>JSON.stringify(wbSeen)`).String()
		var got struct {
			Out        string   `json:"out"`
			Modes      []string `json:"modes"`
			Exit       string   `json:"exit"`
			Violations []string `json:"violations"`
		}
		if err := json.Unmarshal([]byte(seen), &got); err != nil {
			t.Fatal(err)
		}
		mu.Lock()
		got.Violations = append(got.Violations, violations...)
		mu.Unlock()
		if len(got.Violations) > 0 {
			t.Fatalf("the export page reported policy violations: %v\nseen: %s", got.Violations, seen)
		}
		if len(got.Modes) != 1 || got.Modes[0] != "workers" {
			t.Fatalf("threads mode = %v, want workers\nseen: %s", got.Modes, seen)
		}
		if got.Exit != "done" || strings.ReplaceAll(got.Out, "\r\n", "\n") != strings.ReplaceAll(string(want), "\r\n", "\n") {
			t.Fatalf("exit %q, output = %q, want %q", got.Exit, got.Out, string(want))
		}
	})
}
