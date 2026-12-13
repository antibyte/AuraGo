package server

import (
	"context"
	"log/slog"
	"os"
	"strings"
	"sync/atomic"
	"testing"

	openai "github.com/sashabaranov/go-openai"
)

func TestWasBasGenerateBrowser(t *testing.T) {
	if os.Getenv("AURAGO_RUN_BROWSER_SMOKE") != "1" {
		t.Skip("requires Chrome")
	}
	var calls atomic.Int32
	s := wasbasGeneratorServer(t, func(_ context.Context, req openai.ChatCompletionRequest) (string, error) {
		calls.Add(1)
		for _, m := range req.Messages {
			if strings.Contains(m.Content, "LocalMarker") {
				t.Error("workspace source sent to model")
			}
		}
		if strings.Contains(req.Messages[len(req.Messages)-1].Content, "storage") {
			return "SaveData \"result\", \"42\"", nil
		}
		return "Print \"From the agent\"\n' </textarea><img id=unsafe>", nil
	})
	s.Logger = slog.Default()
	page := wbnbPage(t, s)
	click := func(sel string) { t.Helper(); wbnbClick(t, page, sel, sel) }
	describe := func(text string) {
		t.Helper()
		wbnbWait(t, page, "generator available", `()=>!!document.querySelector('.wb-agent[open] [data-agent=cost]:enabled')`)
		page.MustEval(`text=>{const el=document.querySelector('[data-agent=prompt]');el.value=text;el.dispatchEvent(new Event('input'))}`, text)
		if !page.MustEval(`()=>document.querySelector('[data-agent=submit]').disabled && !document.querySelector('[data-agent=cost]').checked`).Bool() {
			t.Fatal("model call enabled without fresh consent")
		}
		click("[data-agent=cost]")
		click("[data-agent=submit]")
		wbnbWait(t, page, "compiler result", `()=>!document.querySelector('[data-agent=result]').hidden || document.querySelector('[data-agent=status]').dataset.error==='true'`)
		if msg := page.MustEval(`()=>document.querySelector('[data-agent=status][data-error=true]')?.textContent||''`).String(); msg != "" {
			t.Fatal(msg)
		}
	}
	page.MustEval(`()=>auditTest.openApp('wasbas')`)
	click("[data-wb=generate-start]")
	describe("Make a greeting")
	if calls.Load() != 1 || !page.MustEval(`()=>document.querySelector('[data-agent=source]').value.includes('From the agent') &&
		!document.querySelector('#unsafe, .wb-project-row, .wb-tab') && document.querySelector('.wb-app').dataset.exitSeq==='0'`).Bool() {
		t.Fatal("preview was not inert")
	}
	click("[data-agent=submit]")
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
	if !page.MustEval(`()=>{const dialog=document.querySelector('.wb-agent');return dialog.scrollWidth<=dialog.clientWidth+1 &&
		dialog.getBoundingClientRect().right<=innerWidth && dialog.querySelector('[data-agent=imports]').textContent.includes('SaveData') &&
		!dialog.querySelector('[data-agent=risk]').hidden && dialog.querySelector('[data-agent=submit]').disabled}`).Bool() {
		t.Fatal("missing risk acknowledgement or overflowing dialog")
	}
	click("[data-agent=review]")
	click("[data-agent=submit]")
	click(".vd-modal [data-cancel]")
	wbnbWait(t, page, "declining discard preserves both sources", `()=>!!document.querySelector('.wb-agent[open]') &&
		document.querySelector('.wb-app .cm-content').textContent.includes('LocalMarker') &&
		document.querySelector('[data-agent=source]').value.includes('SaveData')`)
	click("[data-agent=cancel]")
	page.MustSetViewport(1280, 900, 1, false)
	click(".wb-toolbar [data-wb=keep]")
	wbnbWait(t, page, "name program", `()=>!!document.querySelector('.vd-modal-input')`)
	page.MustEval(`()=>{document.querySelector('.vd-modal-input').value='AgentDemo';document.querySelector('.vd-modal [type=submit]').click()}`)
	wbnbWait(t, page, "only named save persists", `()=>document.querySelector('.wb-app').dataset.project==='WasBas/AgentDemo' &&
		document.querySelectorAll('.wb-project-row').length===1 && !document.querySelector('.wb-tab[data-dirty=true]')`)
	if calls.Load() != 2 {
		t.Fatalf("unexpected model calls: %d", calls.Load())
	}
}
