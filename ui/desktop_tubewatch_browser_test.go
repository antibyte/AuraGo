package ui

import (
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync"
	"testing"
	"time"
)

const tubeWatchFixtureHTML = `<!doctype html><html lang="en"><meta charset="utf-8"><link rel="stylesheet" href="/css/desktop-app-tubewatch.css"><style>html,body{margin:0;height:100%}#host{height:100%}</style><body class="desktop-body" data-theme="standard"><div id="host"></div><script>window.errors=[];window.opened=[];addEventListener('error',e=>{if(e.error)errors.push(String(e.error.stack||e.message))});addEventListener('unhandledrejection',e=>errors.push(String(e.reason&&e.reason.stack||e.reason)));window.open=(url,target,features)=>{opened.push([url,target,features].join(' '));return null};document.addEventListener('click',e=>{if(!e.target.closest('.vd-context-menu'))window.menu=null});</script><script src="/js/desktop/apps/tubewatch.js"></script><script>(async()=>{const labels=await(await fetch('/lang/desktop/en.json')).json();const api=async(path,opts)=>{const r=await fetch(path,opts);const body=(r.headers.get('content-type')||'').includes('application/json')?await r.json():{};if(!r.ok){const err=new Error('HTTP '+r.status);err.body=body;err.status=r.status;throw err}return body};TubeWatchApp.render(document.getElementById('host'),'test',{t:k=>labels[k]||k,api,confirmDialog:async()=>true,showContextMenu:(x,y,items)=>{window.menu=items.map(i=>i.separator?'-':i.label)},readonly:false})})();</script></html>`

func writeTubeWatchJSON(w http.ResponseWriter, v any) {
	w.Header().Set("Content-Type", "application/json")
	_ = json.NewEncoder(w).Encode(v)
}

// One journey with fake API data: the list renders escaped titles and the error mark, a row click opens the channel
// page, the summary expands inline with a timestamp link and marks the video seen without opening the channel, and a
// read-only policy event disables the add button.
func TestDesktopTubeWatchBrowser(t *testing.T) {
	browser := newSmokeBrowser(t)
	const chA, chB = "UCaaaaaaaaaaaaaaaaaaaaaa", "UCbbbbbbbbbbbbbbbbbbbbbb"
	var mu sync.Mutex
	seen := map[string]int{}
	state := map[string]any{
		"channels": []map[string]any{
			{"id": chA, "title": "Channel A", "mode": "list", "status": "ok", "has_avatar": false, "unseen": 0},
			{"id": chB, "title": "Channel B", "mode": "summarize", "status": "error", "last_error": "not_found", "failures": 3, "has_avatar": false, "unseen": 1},
		},
		"settings":     map[string]any{"poll_minutes": 30, "summary_language": "en", "summary_length": "medium", "model": "main", "delivery_channel": "", "stt_fallback": false, "stt_max_minutes": 60, "daily_cap": 20},
		"capabilities": map[string]any{"ytdlp": false, "yepapi": false, "stt": false, "helper_llm": false, "delivery_channels": []string{}, "email_accounts": []any{}},
		"counts":       map[string]any{"new": 2, "all": 3},
		"read_only":    false,
	}
	page := map[string]any{"videos": []map[string]any{
		{"id": "aaaaaaaaaaa", "channel_id": chA, "channel_title": "Channel A", "title": `<img src=x onerror="window.pwned=1">Launch day`, "published_at": time.Now().Add(-2 * time.Hour).UTC().Format(time.RFC3339), "seen": true},
		{"id": "bbbbbbbbbbb", "channel_id": chB, "channel_title": "Channel B", "title": "Deep dive", "published_at": time.Now().Add(-5 * time.Hour).UTC().Format(time.RFC3339), "seen": false,
			"summary": map[string]any{"tldr": "A short recap.", "points": []map[string]any{{"text": "Intro", "seconds": 75}, {"text": "No time"}}, "language": "en", "source": "captions", "model": "main"},
			"job":     map[string]any{"video_id": "bbbbbbbbbbb", "state": "done", "attempts": 1}},
		{"id": "ccccccccccc", "channel_id": chA, "channel_title": "Channel A", "title": "Fresh upload", "published_at": time.Now().Add(-6 * time.Hour).UTC().Format(time.RFC3339), "seen": false},
	}}
	mux := http.NewServeMux()
	mux.Handle("/", http.FileServer(http.Dir(".")))
	mux.HandleFunc("/api/desktop/tubewatch/", func(w http.ResponseWriter, r *http.Request) {
		path := strings.TrimPrefix(r.URL.Path, "/api/desktop/tubewatch/")
		w.Header().Set("Cache-Control", "no-store")
		switch {
		case r.Method == http.MethodGet && path == "state":
			writeTubeWatchJSON(w, state)
		case r.Method == http.MethodGet && path == "videos":
			writeTubeWatchJSON(w, page)
		case r.Method == http.MethodPost && strings.HasPrefix(path, "videos/") && strings.HasSuffix(path, "/seen"):
			mu.Lock()
			seen[strings.TrimSuffix(strings.TrimPrefix(path, "videos/"), "/seen")]++
			mu.Unlock()
			w.WriteHeader(http.StatusNoContent)
		default:
			http.NotFound(w, r) // thumbnails and avatars fall back to their placeholders
		}
	})
	mux.HandleFunc("/tubewatch-fixture", func(w http.ResponseWriter, _ *http.Request) {
		w.Header().Set("Content-Type", "text/html; charset=utf-8")
		fmt.Fprint(w, tubeWatchFixtureHTML)
	})
	srv := httptest.NewServer(mux)
	defer srv.Close()
	p := browser.MustPage(srv.URL + "/tubewatch-fixture").Timeout(60 * time.Second)
	defer p.Close()
	p.MustSetViewport(1280, 800, 1, false)
	p.MustWait(`()=>document.querySelectorAll('.tw-row').length===3`)
	if got := p.MustEval(`()=>document.querySelector('[data-filter=new] .tw-count').textContent.trim()`).String(); got != "2" {
		t.Fatalf("new count = %q, want 2", got)
	}
	if !p.MustEval(`()=>document.querySelector('.tw-row[data-video=aaaaaaaaaaa] .tw-vtitle').textContent.includes('<img') && window.pwned===undefined`).Bool() {
		t.Fatal("video titles must render as escaped text")
	}
	if !p.MustEval(`id=>!!document.querySelector('.tw-nav-item[data-id="'+id+'"] .tw-err')`, chB).Bool() {
		t.Fatal("a channel in the error state must show the warning mark")
	}
	p.MustElement(`.tw-row[data-video="aaaaaaaaaaa"] .tw-vtitle`).MustClick()
	p.MustWait(`()=>opened.length===1`)
	if got := p.MustEval(`()=>opened[0]`).String(); got != "https://www.youtube.com/channel/"+chA+" _blank noopener,noreferrer" {
		t.Fatalf("row click opened %q", got)
	}
	// Opening the channel from an unseen row also marks that video seen.
	p.MustElement(`.tw-row[data-video="ccccccccccc"] .tw-vtitle`).MustClick()
	p.MustWait(`()=>opened.length===2`)
	p.MustWait(`()=>document.querySelector('[data-filter=new] .tw-count').textContent.trim()==='1'`)
	rowMarked := 0
	for i := 0; i < 50 && rowMarked == 0; i++ {
		mu.Lock()
		rowMarked = seen["ccccccccccc"]
		mu.Unlock()
		if rowMarked == 0 {
			time.Sleep(100 * time.Millisecond)
		}
	}
	if rowMarked != 1 {
		t.Fatalf("a row click sent %d seen requests, want 1", rowMarked)
	}
	p.MustElement(`[data-act=summary][data-id="bbbbbbbbbbb"]`).MustClick()
	p.MustElement(`.tw-sum a[href="https://www.youtube.com/watch?v=bbbbbbbbbbb&t=75s"]`)
	if text := p.MustElement(".tw-sum").MustText(); !strings.Contains(text, "A short recap.") || !strings.Contains(text, "No time") {
		t.Fatalf("summary text = %q", text)
	}
	if n := p.MustEval(`()=>opened.length`).Int(); n != 2 {
		t.Fatalf("expanding a summary must not open a page (opened %d)", n)
	}
	p.MustWait(`()=>document.querySelector('[data-filter=new] .tw-count').textContent.trim()==='0'`)
	marked := 0
	for i := 0; i < 50 && marked == 0; i++ {
		mu.Lock()
		marked = seen["bbbbbbbbbbb"]
		mu.Unlock()
		if marked == 0 {
			time.Sleep(100 * time.Millisecond)
		}
	}
	if marked != 1 {
		t.Fatalf("expanding the summary sent %d seen requests, want 1", marked)
	}
	// Without stopPropagation the shell's document click closes the menu again (window.menu would be null).
	p.MustEval(`()=>document.querySelector('[data-act=channel-menu][data-id=` + chA + `]').click()`)
	if n := p.MustEval(`()=>Array.isArray(window.menu)&&window.menu.length`).Int(); n != 5 {
		t.Fatalf("channel menu items = %d, want 5 (the menu must stay open)", n)
	}
	p.MustElement(`[data-act=add]`).MustClick()
	p.MustWait(`()=>!!document.querySelector('.tw-dlg [type=submit]')`)
	p.MustEval(`()=>document.dispatchEvent(new CustomEvent('aurago:desktop-policy',{detail:{readonly:true}}))`)
	p.MustWait(`()=>{const d=document.querySelector('.tw-dlg');return !d||(d.querySelector('[type=submit]').disabled&&d.querySelector('.tw-dlg-msg').textContent.trim()!=='')}`)
	p.MustWait(`()=>document.querySelector('[data-act=add]').disabled && document.querySelector('[data-act=check]').disabled`)
	if errs := p.MustEval(`()=>errors`).Arr(); len(errs) != 0 {
		t.Fatalf("page errors: %v", errs)
	}
}
