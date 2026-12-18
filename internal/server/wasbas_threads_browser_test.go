package server

import (
	"encoding/json"
	"log/slog"
	"os"
	"strings"
	"testing"
	"time"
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
			const root=document.querySelector(`+wbnbJS(wbnbRoot)+`);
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
}
