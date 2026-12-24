package server

import (
	"context"
	"log/slog"
	"os"
	"strings"
	"sync/atomic"
	"testing"
	"time"

	openai "github.com/sashabaranov/go-openai"
)

func TestWasBasGenerateBrowser(t *testing.T) {
	if os.Getenv("AURAGO_RUN_BROWSER_SMOKE") != "1" {
		t.Skip("requires Chrome")
	}
	var calls atomic.Int32
	early := make(chan string, 1)
	early <- "private planning marker"
	finish := make(chan struct{})
	cancelled := make(chan struct{})
	s := wasbasGeneratorServer(t, nil)
	s.LLMClient = wasbasLiveClient{stream: func(ctx context.Context, req openai.ChatCompletionRequest) *wasbasTestStream {
		n := calls.Add(1)
		for _, m := range req.Messages {
			if strings.Contains(m.Content, "LocalMarker") {
				t.Error("workspace source sent to model")
			}
		}
		stream := &wasbasTestStream{ctx: ctx, finish: openai.FinishReasonStop, chunks: []string{"Print \"From the agent\"\n' </textarea><img id=unsafe>\n"}}
		switch n {
		case 1:
			stream.prelude = early
			stream.wait = finish
		case 2:
			stream.chunks = []string{"SaveData \"result\", \"42\"\n"}
		case 3:
			stream.wait = make(chan struct{})
			context.AfterFunc(ctx, func() { close(cancelled) })
		}
		return stream
	}}
	s.Logger = slog.Default()
	page := wbnbPage(t, s)
	click := func(sel string) { t.Helper(); wbnbClick(t, page, sel, sel) }
	describe := func(text string) {
		t.Helper()
		wbnbWait(t, page, "generator available", `()=>!!document.querySelector('.wb-agent[open] [data-agent=prompt]:enabled') && !document.querySelector('[data-agent=cost]') && !!document.querySelector('[data-agent=submit]:disabled')`)
		page.MustEval(`text=>{const el=document.querySelector('[data-agent=prompt]');el.value=text;el.dispatchEvent(new Event('input'))}`, text)
		wbnbWait(t, page, "description enables generation", `()=>!!document.querySelector('[data-agent=submit]:enabled')`)
		click("[data-agent=submit]")
	}
	page.MustEval(`()=>auditTest.openApp('wasbas')`)
	click("[data-wb=generate-start]")
	describe("Make a greeting")
	// No source exists yet. The user can distinguish live model output
	// from waiting for the first packet without seeing private content.
	wbnbWait(t, page, "model activity before BASIC", `()=>{
		const pane=document.querySelector('.wb-agent-file');
		return pane?.querySelector('[data-agent=phase]')?.textContent===fixtureWords['wasbas.agent.active'] &&
			pane.querySelector('[data-agent=elapsed]').textContent!=='0:00' &&
			!pane.textContent.includes('private planning marker') &&
			!pane.querySelector('[data-agent=source] .cm-content').textContent.trim();
	}`)
	close(early)
	// The provider cannot send its finish marker until the editor displays
	// real source. Buffered responses or a simulated typing effect fail here.
	wbnbWait(t, page, "live source", `()=>document.querySelector('[data-agent=source] .cm-content')?.textContent.includes('From the agent')`)
	if calls.Load() != 1 || !page.MustEval(`()=>{
		const activity=document.querySelector('[data-agent=activity]');
		return !document.querySelector('dialog.wb-agent[open], #unsafe, .wb-project-row, .wb-tab[data-dirty=true]') &&
			activity.offsetWidth>0 && activity.textContent.includes(fixtureWords['wasbas.agent.working']) && !!activity.querySelector('i') &&
			activity.textContent.includes(fixtureWords['wasbas.agent.writing']) &&
			document.querySelector('.wb-agent-file .wb-tab').textContent==='src/main.bas' &&
			document.querySelector('[data-agent=source] .cm-content').getAttribute('contenteditable')==='false' &&
			document.querySelector('.wb-app').dataset.exitSeq==='0';
	}`).Bool() {
		t.Fatal("expected a read-only live program with progress outside the modal")
	}
	close(finish)
	wbnbWait(t, page, "unsaved program in editor", `()=>!!document.querySelector('.wb-tab[data-dirty=true]') && document.querySelector('.wb-app .cm-content')?.textContent.includes('From the agent') && !document.querySelector('.wb-project-row')`)
	if run := wbnbState(t, page); run.Seq != 0 || run.Run != "idle" {
		t.Fatalf("generated code ran before explicit Run: %+v", run)
	}
	click(".wb-toolbar [data-wb=run]")
	wbnbWait(t, page, "generated program runs", `()=>document.querySelector('.wb-app').dataset.lastExit==='done' && document.querySelector('[data-wb=console-out]').textContent.includes('From the agent')`)
	wbnbSetText(t, page, "protect local changes", "Print \"LocalMarker\"\n")
	click("[data-wb=generate]")
	page.MustSetViewport(390, 844, 1, false)
	describe("Write to storage")
	wbnbWait(t, page, "checked source", `()=>document.querySelector('[data-agent=result]')?.hidden===false`)
	if !page.MustEval(`()=>{const dialog=document.querySelector('.wb-agent-file');return dialog.scrollWidth<=dialog.clientWidth+1 &&
		dialog.getBoundingClientRect().right<=innerWidth && dialog.querySelector('[data-agent=imports]').textContent.includes('SaveData') &&
		!dialog.querySelector('[data-agent=risk]').hidden && dialog.querySelector('[data-agent=submit]').disabled}`).Bool() {
		t.Fatal("missing risk acknowledgement or overflowing editor")
	}
	click("[data-agent=review]")
	click("[data-agent=submit]")
	click(".vd-modal [data-cancel]")
	wbnbWait(t, page, "declining discard preserves both sources", `()=>!!document.querySelector('.wb-agent-file') &&
		document.querySelector('.wb-app .cm-content').textContent.includes('LocalMarker') &&
		document.querySelector('[data-agent=source] .cm-content').textContent.includes('SaveData')`)
	click("[data-agent=cancel]")
	click("[data-wb=generate]")
	describe("Cancel me")
	wbnbWait(t, page, "live source on small display", `()=>{
		const pane=document.querySelector('.wb-agent-file');
		return pane?.querySelector('.cm-content')?.textContent.includes('From the agent') &&
			pane.scrollWidth <= pane.clientWidth+1 && pane.querySelector('[data-agent=cancel]').getBoundingClientRect().right<=innerWidth &&
			pane.querySelector('[data-agent=activity]').offsetHeight > 0;
	}`)
	click("[data-agent=cancel]")
	select {
	case <-cancelled:
	case <-time.After(5 * time.Second):
		t.Fatal("cancellation did not reach provider")
	}
	wbnbWait(t, page, "previous editor restored", `()=>!document.querySelector('.wb-agent-file,.wb-agent[open]') &&
		document.querySelector('.wb-app .cm-content').textContent.includes('LocalMarker')`)
	page.MustSetViewport(1280, 900, 1, false)
	click(".wb-toolbar [data-wb=keep]")
	wbnbWait(t, page, "name program", `()=>!!document.querySelector('.vd-modal-input')`)
	page.MustEval(`()=>{document.querySelector('.vd-modal-input').value='AgentDemo';document.querySelector('.vd-modal [type=submit]').click()}`)
	wbnbWait(t, page, "only named save persists", `()=>document.querySelector('.wb-app').dataset.project==='WasBas/AgentDemo' &&
		document.querySelectorAll('.wb-project-row').length===1 && !document.querySelector('.wb-tab[data-dirty=true]')`)
	if calls.Load() != 3 {
		t.Fatalf("unexpected model calls: %d", calls.Load())
	}
}

func TestWasBasGenerateLimitBrowser(t *testing.T) {
	if os.Getenv("AURAGO_RUN_BROWSER_SMOKE") != "1" {
		t.Skip("requires Chrome")
	}
	const prompt = "amiga boingball demo"
	var calls atomic.Int32
	s := wasbasGeneratorServer(t, nil)
	s.LLMClient = wasbasCutoffClient{func(_ context.Context, req openai.ChatCompletionRequest) (string, error) {
		if !strings.Contains(req.Messages[1].Content, prompt) || strings.Contains(req.Messages[1].Content, "partial-marker") {
			t.Error("description changed or incomplete code leaked into a prompt")
		}
		if calls.Add(1) < 4 {
			return `Print "partial-marker"`, nil
		}
		return "Screen 320, 200\nCircle 100, 100, 36, RGB(240, 40, 50)\nFlip", nil
	}}
	page := wbnbPage(t, s)
	page.MustEval(`()=>auditTest.openApp('wasbas')`)
	wbnbClick(t, page, "open generator", "[data-wb=generate-start]")
	wbnbWait(t, page, "prompt", `()=>!!document.querySelector('.wb-agent[open] [data-agent=prompt]')`)
	page.MustEval(`text=>{const p=document.querySelector('[data-agent=prompt]');p.value=text;p.dispatchEvent(new Event('input'))}`, prompt)
	wbnbClick(t, page, "request program", "[data-agent=submit]")
	wbnbWait(t, page, "output limit", `()=>document.querySelector('[data-agent=status][data-error=true]')?.textContent===fixtureWords['wasbas.agent.outputLimit']`)
	if calls.Load() != 2 || !page.MustEval(`text=>document.querySelector('[data-agent=prompt]').value===text &&
		!document.querySelector('.wb-agent-file') &&
		!document.querySelector('[data-agent=submit]').disabled && !document.querySelector('.wb-tab')`, prompt).Bool() {
		t.Fatal("limit should preserve the prompt for another attempt without opening a draft")
	}
	wbnbClick(t, page, "retry program", "[data-agent=submit]")
	wbnbWait(t, page, "compact program", `()=>!document.querySelector('.wb-agent-file') &&
		document.querySelector('.wb-app .cm-content')?.textContent.includes('Circle 100')`)
	if calls.Load() != 4 || page.MustEval(`()=>document.querySelector('.wb-app .cm-content').textContent.includes('partial-marker')`).Bool() {
		t.Fatal("retry must show only the complete program")
	}
}
