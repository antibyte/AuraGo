package ui

import (
	"net/http"
	"net/http/httptest"
	"os"
	"slices"
	"strings"
	"sync"
	"testing"

	"github.com/go-rod/rod"
)

// outsideRequests is a server that no preview may ask by itself. It remembers who did.
type outsideRequests struct {
	mu    sync.Mutex
	paths []string
}

func (o *outsideRequests) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	o.mu.Lock()
	o.paths = append(o.paths, r.URL.Path+" "+r.Header.Get("Referer"))
	o.mu.Unlock()
	w.Header().Set("Content-Type", "image/svg+xml")
	_, _ = w.Write([]byte(`<svg xmlns="http://www.w3.org/2000/svg" width="20" height="10"/>`))
}

// taken returns the paths asked for since the last call, sorted.
func (o *outsideRequests) taken() []string {
	o.mu.Lock()
	defer o.mu.Unlock()
	paths := o.paths
	o.paths = nil
	slices.Sort(paths)
	return paths
}

// newCodeStudioViewers opens the studio with the files of testdata/code-studio-viewers-lab.js. step runs one script that
// answers { ok, ... }.
func newCodeStudioViewers(t *testing.T) (*rod.Page, *outsideRequests, func(name, js string)) {
	t.Helper()
	page, _ := newCodeStudioBrowser(t)
	outside := &outsideRequests{}
	server := httptest.NewServer(outside)
	t.Cleanup(server.Close)
	step := func(name, js string) {
		t.Helper()
		result, err := page.Eval(js)
		if err != nil {
			t.Fatalf("%s: %v; browser errors: %s", name, err, page.MustEval(`()=>JSON.stringify(window.fixtureErrors)`).Str())
		}
		if !result.Value.Get("ok").Bool() {
			t.Fatalf("%s: %s; browser errors: %s", name, result.Value.JSON("", ""), page.MustEval(`()=>JSON.stringify(window.fixtureErrors)`).Str())
		}
	}
	page.MustEval(`async()=>{await csWait(()=>csState()?.phase==='ready'&&csState().terminalSessions.length,20000);}`)
	for _, name := range []string{"code-studio-files-lab.js", "code-studio-viewers-lab.js"} {
		lab, err := os.ReadFile("testdata/" + name)
		if err != nil {
			t.Fatal(err)
		}
		page.MustEval(`source=>{(0,eval)(source);}`, string(lab))
	}
	// Room for a text and its page side by side.
	page.MustEval(`async outside=>{await makeViewersLab(outside);if(lab.get('[data-editor]').clientWidth<700)lab.command('right-dock');await csFrame();}`, server.URL)
	return page, outside, step
}

// TestCodeStudioHostileFilesBrowser opens files that want to run something or tell a server that somebody looks at them. A
// preview shows them and does neither.
func TestCodeStudioHostileFilesBrowser(t *testing.T) {
	page, outside, step := newCodeStudioViewers(t)
	quiet := func(name string) {
		t.Helper()
		if ran := page.MustEval(`async()=>{await new Promise(resolve=>setTimeout(resolve,500));return String(window.evil||'');}`).Str(); ran != "" {
			t.Fatalf("%s: something of the file ran: %s", name, ran)
		}
		if asked := outside.taken(); len(asked) > 0 {
			t.Fatalf("%s: the file was able to load %s", name, strings.Join(asked, ", "))
		}
	}

	step("an SVG with scripts and external references is only a picture", `async()=>{
        await lab.fresh();await lab.open('hostile/evil.svg');await lab.wait('the picture',()=>lab.facts());
        const alone=lab.viewer().querySelectorAll('svg script,iframe,object,embed').length===0&&lab.viewer().querySelector('.cs-picture > img').src.startsWith('data:image/svg+xml');
        lab.tool('source').click();await lab.wait('its text',()=>lab.tab('hostile/evil.svg').view);
        lab.command('html-preview');await lab.wait('the picture beside it',()=>lab.get('.cs-picture > img:not([hidden])'));
        return {ok:alone&&lab.get('.cs-picture > img:not([hidden])').src.startsWith('data:image/svg+xml')&&csState().openTabs.length===2};
    }`)
	quiet("evil.svg")

	// The menu of the browser opens a linked picture in a tab of its own. There its scripts run, but not as AuraGo.
	step("an SVG in a Markdown text has an address that belongs to nobody", `async()=>{
        await lab.fresh();await lab.open('hostile/pictures.md');await lab.wait('the text',()=>lab.tab('hostile/pictures.md').view);
        lab.command('html-preview');await lab.wait('the picture',()=>lab.page()?.querySelector('a img')?.naturalWidth===300);
        const {src}=lab.page().querySelector('a img');
        return {ok:src.startsWith('data:image/svg+xml'),src:src.slice(0,60)};
    }`)
	quiet("pictures.md")

	step("raw HTML in a Markdown text has no scripts, frames, styles, forms and covers", `async()=>{
        await lab.fresh();await lab.open('hostile/raw.md');await lab.wait('the text',()=>lab.tab('hostile/raw.md').view);
        lab.command('html-preview');await lab.wait('the page',()=>lab.page()?.textContent.includes('Still here.'));
        const all=[...lab.page().querySelectorAll('*')];
        const names=all.filter(item=>/^(script|style|iframe|object|embed|video|audio|source|link|base|meta|form|math|picture)$/.test(item.localName)).map(item=>item.localName);
        const marks=all.flatMap(item=>[...item.attributes].filter(mark=>/^on|^(srcset|ping|srcdoc|formaction|action|background)$/i.test(mark.name)||(mark.name==='style'&&/url|position/i.test(mark.value))||(mark.name==='id')).map(mark=>item.localName+' '+mark.name));
        const cover=all.find(item=>item.textContent==='a cover over the studio');
        all.forEach(item=>item.dispatchEvent(new MouseEvent('click',{bubbles:true,cancelable:true})));
        return {ok:!names.length&&!marks.length&&getComputedStyle(cover).position==='static'&&!cover.classList.contains('cs-dialog')&&csShown(csRoot())&&lab.page().querySelector('pre code').textContent.includes('<script>'),names,marks};
    }`)
	quiet("raw.md")

	step("a javascript: or data: address in a Markdown text is no link", `async()=>{
        await lab.fresh();await lab.open('hostile/links.md');await lab.wait('the text',()=>lab.tab('hostile/links.md').view);
        lab.command('html-preview');await lab.wait('the page',()=>lab.page()?.textContent.includes('six'));
        const before=location.href, open=window.open;window.open=()=>{window.evil='window.open';};
        const links=[...lab.page().querySelectorAll('a')], href=links.map(link=>link.getAttribute('href')).filter(Boolean);
        links.forEach(link=>['click','auxclick'].forEach(type=>link.dispatchEvent(new MouseEvent(type,{bubbles:true,cancelable:true,button:type==='click'?0:1}))));
        await new Promise(resolve=>setTimeout(resolve,400));
        window.open=open;const waiting=lab.page().querySelectorAll('[data-markdown-remote]').length;
        return {ok:!href.length&&!waiting&&!lab.page().querySelector('img')&&before===location.href&&csState().openTabs.every(tab=>tab.path.startsWith('/workspace/')),href,waiting,html:lab.page().innerHTML.slice(0,900)};
    }`)
	quiet("links.md")

	step("pictures from the Internet wait for a click", `async()=>{
        await lab.fresh();await lab.open('hostile/remote.md');await lab.wait('the text',()=>lab.tab('hostile/remote.md').view);
        lab.command('html-preview');await lab.wait('the page',()=>lab.page()?.querySelectorAll('[data-markdown-remote]').length===2);
        const says=lab.get('.cs-markdown-remote,.cs-viewer-strip:not([hidden])').textContent;
        return {ok:/127\.0\.0\.1/.test(says)&&!lab.page().querySelector('img'),says};
    }`)
	quiet("remote.md before the click")
	step("one click loads all of them, also those that come later, and says nothing to another file", `async()=>{
        lab.page().querySelector('[data-markdown-remote]').click();
        await lab.wait('both pictures',()=>[...lab.page().querySelectorAll('img')].filter(image=>image.naturalWidth===20).length===2);
        const view=lab.tab('hostile/remote.md').view, url=lab.page().querySelector('img').src.replace('one.png','later.png');
        view.dispatch({changes:{from:view.state.doc.length,insert:'\n![later]('+url+')\n'}});
        await lab.wait('the third one',()=>lab.page().querySelectorAll('img').length===3);
        await lab.wait('its bytes',()=>[...lab.page().querySelectorAll('img')].every(image=>image.naturalWidth===20));
        await lab.fresh();await lab.open('hostile/other.md');await lab.wait('the text',()=>lab.tab('hostile/other.md').view);
        lab.command('html-preview');await lab.wait('the other page',()=>lab.page()?.querySelector('[data-markdown-remote]'));
        return {ok:!lab.page().querySelector('img')&&!window.evil};
    }`)
	if asked := strings.Join(outside.taken(), ","); asked != "/later.png ,/one.png ,/two.png " { // without a word about where the page is
		t.Fatalf("pictures from the Internet: the other server saw %q", asked)
	}

	step("a CSV with formulas and HTML shows them as text", `async()=>{
        await lab.fresh();await lab.open('hostile/formulas.csv');await lab.wait('the text',()=>lab.tab('hostile/formulas.csv').view);
        lab.command('html-preview');await lab.wait('the table',()=>lab.all('.cs-table-row').length===3);
        const cells=[...lab.all('.cs-table-row')[0].children].slice(1).map(cell=>cell.textContent);
        lab.all('.cs-table-row *').forEach(item=>item.dispatchEvent(new MouseEvent('click',{bubbles:true,cancelable:true})));
        return {ok:cells[0]==="=cmd|' /C calc'!A0"&&cells[1].startsWith('=HYPERLINK("')&&cells[2].startsWith('<img src=')&&!lab.get('.cs-table').querySelector('a,img,script'),cells};
    }`)
	quiet("formulas.csv")

	if errors := page.MustEval(`()=>JSON.stringify(window.fixtureErrors)`).Str(); errors != "[]" {
		t.Fatalf("browser errors: %s", errors)
	}
}
