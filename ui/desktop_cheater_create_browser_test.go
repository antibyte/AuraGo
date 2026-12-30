package ui

import (
	"fmt"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	"github.com/go-rod/rod/lib/input"
)

func TestDesktopCheaterCreateEnterBrowser(t *testing.T) {
	requirePrecisionBrowserSmoke(t)
	mux := http.NewServeMux()
	mux.Handle("/", http.FileServer(http.FS(Content)))
	mux.HandleFunc("/fixture", func(w http.ResponseWriter, _ *http.Request) {
		w.Header().Set("Content-Type", "text/html; charset=utf-8")
		fmt.Fprint(w, `<!doctype html><html><body><div id="host"></div>
<script>window.pageErrors=[];window.onerror=message=>{window.pageErrors.push(String(message))};</script>
<script src="/js/desktop/apps/cheater-templates.js"></script><script src="/js/desktop/apps/cheater.js"></script><script>
window.posts=[];
const api=(url,options={})=>{
 if(options.method!=='POST')return Promise.resolve([]);
 const body=JSON.parse(options.body);window.posts.push(body.name);
 return Promise.resolve({...body,id:'sheet-'+window.posts.length});
};
CheaterApp.render(document.getElementById('host'),'audit',{api,t:key=>key});
</script></body></html>`)
	})
	srv := httptest.NewServer(mux)
	defer srv.Close()
	page := newSmokeBrowser(t).MustPage(srv.URL + "/fixture").Timeout(60 * time.Second)
	defer page.MustClose()
	page.MustWaitLoad()
	page.MustWait(`()=>!!document.querySelector('[data-state="empty"]')`)

	open := func(prefill string) {
		page.MustEval(`prefill=>{
 document.querySelectorAll('.cheater-modal').forEach(modal=>modal.remove());
 window.posts=[];
 CheaterApp.openCreateModal('audit',prefill);
}`, prefill)
	}
	fill := func(field, value string) {
		page.MustElement(".cheater-modal " + field).MustInput(value)
	}
	press := func(selector string, key input.Key) {
		if selector != "" {
			page.MustElement(".cheater-modal " + selector).MustFocus()
		}
		page.Keyboard.MustType(key)
	}
	expect := func(step, want string) {
		t.Helper()
		got := page.MustEval(`()=>JSON.stringify({
 posts:window.posts,
 open:!!document.querySelector('.cheater-modal'),
 chips:Array.from(document.querySelectorAll('.cheater-modal .cheater-pill'),pill=>pill.firstChild.textContent.trim())
})`).String()
		if got != want {
			t.Errorf("%s: got %s want %s", step, got, want)
		}
	}

	open("")
	fill("[data-title]", "Alpha")
	press("", input.Enter)
	expect("Enter in the title", `{"posts":["Alpha"],"open":false,"chips":[]}`)

	open("")
	fill("[data-title]", "Beta")
	fill("[data-abstract]", "About beta")
	press("[data-abstract]", input.Enter)
	expect("Enter in the description", `{"posts":["Beta"],"open":false,"chips":[]}`)

	open("")
	fill("[data-title]", "Gamma")
	fill("[data-tag-input]", "ops")
	press("", input.Enter)
	expect("Enter in the tag field", `{"posts":[],"open":true,"chips":["ops"]}`)
	press(`[data-template-id="empty"]`, input.Enter)
	expect("Enter on a template card", `{"posts":[],"open":true,"chips":["ops"]}`)
	press("[data-remove]", input.Enter)
	expect("Enter on a tag remove button", `{"posts":[],"open":true,"chips":[]}`)
	press(`[data-action="cancel"]`, input.Enter)
	expect("Enter on Cancel", `{"posts":[],"open":false,"chips":[]}`)

	open("")
	press("", input.Enter)
	expect("Enter with an empty title", `{"posts":[],"open":true,"chips":[]}`)
	press("", input.Escape)
	expect("Escape", `{"posts":[],"open":false,"chips":[]}`)

	open("Delta")
	if message := page.MustElement(".cheater-modal [data-title-error]").MustText(); message != "" {
		t.Errorf("prefilled dialog opened with a title message: %q", message)
	}
	press("", input.Enter)
	expect("Enter with a prefilled title", `{"posts":["Delta"],"open":false,"chips":[]}`)

	if errors := page.MustEval(`()=>window.pageErrors.join('\n')`).String(); errors != "" {
		t.Errorf("page errors:\n%s", errors)
	}
}
