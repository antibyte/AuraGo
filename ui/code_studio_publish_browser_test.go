package ui

import (
	"bytes"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/http/httptest"
	"slices"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/go-rod/rod/lib/input"
	"github.com/go-rod/rod/lib/proto"
)

// Publishing a desktop app in a real browser: what the user reads, what is sent, and the app that is open afterwards. What the
// question contains is decided in publish-model.js, see publish-model.test.cjs.

// csAppDesktop is the desktop beside the studio: it knows what was published when, and shows the page of the app.
type csAppDesktop struct {
	mu      sync.Mutex
	backend *codeStudioFixtureBackend
	sent    [][]string // the permissions of each request
	version int        // of the app the desktop has, 0 without one
	at      time.Time
	name    string
	before  func(n int) // runs before the n-th request is looked at, counted from 1
	lost    bool        // the next request gets no further than a proxy
}

const csAppFile = "/workspace/Apps/checkliste/"

// write puts another manifest into the workspace, as an editor or an agent would.
func (a *csAppDesktop) write(name string, permissions ...string) {
	text, _ := json.Marshal(map[string]any{"id": "checkliste", "name": name, "version": "1.0.0", "entry": "index.html", "permissions": permissions})
	a.backend.mu.Lock()
	defer a.backend.mu.Unlock()
	a.backend.put(csAppFile+"manifest.json", string(text))
	a.backend.put(csAppFile+"index.html", "<!doctype html>")
}

func (a *csAppDesktop) take() [][]string {
	a.mu.Lock()
	defer a.mu.Unlock()
	sent := a.sent
	a.sent = nil
	return sent
}

func (a *csAppDesktop) set(change func()) {
	a.mu.Lock()
	defer a.mu.Unlock()
	change()
}

func (a *csAppDesktop) over(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		answer := func(value any) {
			w.Header().Set("Content-Type", "application/json")
			_ = json.NewEncoder(w).Encode(value)
		}
		switch r.Method + " " + r.URL.Path {
		case "GET /api/desktop/bootstrap":
			a.mu.Lock()
			defer a.mu.Unlock()
			apps := []map[string]any{}
			if a.version > 0 {
				apps = append(apps, map[string]any{"id": "checkliste", "name": a.name, "entry": "index.html", "icon": "apps", "updated_at": a.at.UTC().Format(time.RFC3339Nano)})
			}
			answer(map[string]any{"enabled": true, "builtin_apps": []any{map[string]any{"id": "code-studio", "name": "Code Studio", "icon": "code-studio"}}, "installed_apps": apps,
				"widgets": []any{}, "shortcuts": []any{}, "desktop_files": []any{}, "settings": map[string]any{"appearance.theme": "standard", "windows.restore_session": false, "windows.animations": false}})
		case "GET /api/desktop/embed-token":
			answer(map[string]any{})
		case "GET /files/desktop/Apps/checkliste/index.html":
			a.mu.Lock()
			defer a.mu.Unlock()
			w.Header().Set("Content-Type", "text/html")
			fmt.Fprintf(w, "<!doctype html><title>v%d</title><h1>Version %[1]d</h1>", a.version)
		case "POST /api/code-studio/projects/publish":
			raw, _ := io.ReadAll(r.Body)
			var body struct{ Permissions []string }
			_ = json.Unmarshal(raw, &body)
			a.mu.Lock()
			a.sent = append(a.sent, body.Permissions)
			n := len(a.sent)
			before, lost := a.before, a.lost
			a.lost = false
			a.mu.Unlock()
			if lost {
				http.Error(w, "Bad Gateway", http.StatusBadGateway)
				return
			}
			if before != nil {
				before(n)
			}
			r.Body = io.NopCloser(bytes.NewReader(raw))
			record := httptest.NewRecorder()
			next.ServeHTTP(record, r)
			if record.Code == http.StatusOK {
				var done struct{ Name string }
				_ = json.Unmarshal(record.Body.Bytes(), &done)
				a.set(func() { a.version, a.at, a.name = a.version+1, time.Now(), done.Name })
			}
			w.Header().Set("Content-Type", "application/json")
			w.WriteHeader(record.Code)
			_, _ = w.Write(record.Body.Bytes())
		default:
			next.ServeHTTP(w, r)
		}
	})
}

const codeStudioPublishLab = `()=>{
	const box=()=>document.querySelector('.cs-publish');
	window.pub={
		box,publish:()=>csInner('publishApp')('Apps/checkliste',{open:true}).then(ok=>{pub.last=ok;}),
		front:()=>csRoot().closest('.vd-window').dispatchEvent(new PointerEvent('pointerdown',{bubbles:true})),
		ask:async()=>{pub.front();pub.last=undefined;pub.publish();const b=await lab.wait('the question',box);await lab.pause(320);return b;},
		// What stands in the question, as one would read it.
		rows:()=>[...box().querySelectorAll('.cs-publish-body [data-rights]')].map(li=>({ids:li.dataset.rights.split(' '),text:li.innerText.replace(/\s*\n+\s*/g,' | '),isNew:!!li.querySelector('.cs-publish-new'),unknown:li.classList.contains('is-unknown')})),
		known:()=>[...box().querySelectorAll('.cs-publish-before [data-rights]')].flatMap(li=>li.dataset.rights.split(' ')),
		at:selector=>{
			const button=box().querySelector(selector),r=button.getBoundingClientRect(),at=[r.left+r.width/2,r.top+r.height/2],top=document.elementFromPoint(...at);
			if(!button.contains(top))throw Error('covered by '+top?.outerHTML.slice(0,120));
			return at;
		},
		app:()=>[...codeStudioTest.state.windows.values()].filter(win=>win.appId==='checkliste'),
		page:()=>document.querySelector('.vd-window iframe.vd-generated-frame')?.src||'',
		notice:()=>document.querySelector('.cs-notice')?.innerText.replace(/\s*\n+\s*/g,' | ')||'',
		quiet:()=>document.querySelectorAll('.cs-notice button[aria-label]').forEach(b=>b.click()),
		done:want=>lab.wait('the end',()=>pub.last===want)
	};
	return true;
}`

type csPublishTest struct {
	codeStudioDockTest
	t       *testing.T
	desktop *csAppDesktop
}

func newCsPublishTest(t *testing.T, permissions ...string) csPublishTest {
	t.Helper()
	desktop := &csAppDesktop{}
	d := newCodeStudioDockOver(t, desktop.over)
	desktop.backend = d.backend
	desktop.write("Checkliste", permissions...)
	d.page.MustEval(codeStudioPublishLab)
	d.step("the studio knows the app", `async()=>{
		await csInner('refreshProjects')({wait:true});
		await CodeStudioApp.openFile('/workspace/Apps/checkliste/manifest.json',true);
		await lab.wait('the project',()=>csInner('activeProject')()?.dir==='Apps/checkliste');
		return {ok:true};
	}`)
	return csPublishTest{d, t, desktop}
}

// sent compares the permissions of every request since the last look.
func (d csPublishTest) sent(name string, want ...[]string) {
	d.t.Helper()
	same := func(a, b []string) bool {
		return slices.Equal(slices.Sorted(slices.Values(a)), slices.Sorted(slices.Values(b)))
	}
	if got := d.desktop.take(); !slices.EqualFunc(got, want, same) {
		d.t.Fatalf("%s: sent %q, want %q", name, got, want)
	}
}

// The second press of a double click hits the same place, whatever is there by then.
func (d csPublishTest) click(selector string, presses int) {
	d.t.Helper()
	at := d.page.MustEval(`selector=>pub.at(selector)`, selector).Arr()
	d.page.Mouse.MustMoveTo(at[0].Num(), at[1].Num())
	for press := range presses {
		if err := d.page.Mouse.Click(proto.InputMouseButtonLeft, press+1); err != nil {
			d.t.Fatal(err)
		}
	}
}

func TestCodeStudioPublishBrowser(t *testing.T) {
	d := newCsPublishTest(t, "files:read", "notifications")
	desktop := d.desktop
	d.step("the first time it asks, and nobody agrees by accident", `async()=>{
		const box=await pub.ask(),rows=pub.rows();
		return {ok:document.activeElement===box.querySelector('[data-cancel]')&&box.getAttribute('role')==='alertdialog'&&rows.length===2&&rows.every(r=>!r.unknown&&!r.isNew)
			&&box.querySelector('h2').textContent===csInner('tr')('codeStudio.publishTitle','Publish app?')&&/Checkliste/.test(box.innerText)&&/Apps\/checkliste/.test(box.innerText),rows,focus:document.activeElement.outerHTML.slice(0,90)};
	}`)
	d.key(input.Enter)
	d.step("Enter leaves it alone", `async()=>{await pub.done(false);return {ok:!pub.box()&&!pub.app().length&&!pub.notice(),notice:pub.notice()};}`)
	d.sent("nothing was agreed to")

	d.step("the question again", `async()=>{await pub.ask();return {ok:true};}`)
	d.click("[data-publish]", 2)
	d.step("a double click agrees once, and the app opens", `async()=>{
		await pub.done(true);
		await lab.wait('its window',()=>pub.app().length===1&&pub.page().includes('checkliste'));
		pub.window=pub.app()[0].id;pub.frame=document.querySelector('.vd-window iframe.vd-generated-frame');
		return {ok:!pub.box()};
	}`)
	d.sent("the first time", []string{"files:read", "notifications"})

	d.step("the second time it does not ask, and the open window shows the new state", `async()=>{
		pub.last=undefined;pub.publish();
		let asked=false;
		await lab.wait('the end',()=>{asked=asked||!!pub.box();return pub.last!==undefined;});
		await lab.wait('the page anew',()=>{const f=document.querySelector('.vd-window iframe.vd-generated-frame');return f&&f!==pub.frame;});
		return {ok:pub.last&&!asked&&pub.app().length===1&&pub.app()[0].id===pub.window,asked,windows:pub.app().length};
	}`)
	d.sent("the second time", []string{"files:read", "notifications"})

	desktop.write("Checkliste", "files:read", "notifications", "widgets:write")
	d.step("a new right is asked for and marked, the others are folded", `async()=>{
		const box=await pub.ask(),rows=pub.rows(),more=box.querySelector('[data-publish-known]'),list=more.nextElementSibling;
		const folded=list.hidden&&!csShown(list);more.click();
		return {ok:rows.length===1&&rows[0].isNew&&rows[0].ids[0]==='widgets:write'&&folded&&csShown(list)&&more.getAttribute('aria-expanded')==='true'&&pub.known().sort().join()==='files:read,notifications'&&/2/.test(more.textContent),rows,known:pub.known(),more:more.textContent};
	}`)
	desktop.set(func() {
		desktop.before = func(n int) {
			switch n {
			case 1:
				desktop.write("Checkliste", "files:read", "notifications", "widgets:write", "camera:always")
			case 2:
				desktop.write("Tresor", "files:read", "notifications", "widgets:write", "camera:always")
			}
		}
	})
	d.click("[data-publish]", 1)
	d.step("the file asks for more in between: a second question says so, and what nobody knows is called unknown", `async()=>{
		const box=await lab.wait('the second question',()=>pub.box()?.querySelector('.cs-publish-again')&&pub.box());
		await lab.pause(320);
		const rows=pub.rows(),odd=rows.find(r=>r.ids[0]==='camera:always');
		return {ok:pub.last===undefined&&odd?.unknown&&odd.isNew&&odd.text.includes('camera:always')&&document.activeElement===box.querySelector('[data-cancel]'),rows};
	}`)
	d.click("[data-publish]", 1)
	d.step("another name under the same rights is no app the user has seen", `async()=>{
		const box=await lab.wait('the third question',()=>pub.box()?.textContent.includes('Tresor')&&pub.box());
		await lab.pause(320);
		const why=box.querySelector('.cs-publish-again').textContent;
		return {ok:pub.last===undefined&&why===csInner('tr')('codeStudio.publishChangedFile','manifest.json has changed in the meantime.')&&pub.rows().length===2,why};
	}`)
	d.click("[data-publish]", 1)
	d.step("and is agreed to", `async()=>{await pub.done(true);return {ok:!pub.box()};}`)
	all := []string{"files:read", "notifications", "widgets:write", "camera:always"}
	d.sent("changed in between", all[:3], all, all)

	desktop.set(func() {
		desktop.before = func(n int) { desktop.write("Checkliste", append(slices.Clone(all), fmt.Sprintf("odd:%d", n))...) }
	})
	desktop.write("Checkliste", append(slices.Clone(all), "odd:0")...)
	d.step("a file that changes all the time", `async()=>{await pub.ask();return {ok:true};}`)
	d.click("[data-publish]", 1)
	for range 2 {
		d.step("asks again", `async()=>{await lab.wait('the next question',()=>pub.box()?.querySelector('.cs-publish-again'));await lab.pause(320);return {ok:true};}`)
		d.click("[data-publish]", 1)
	}
	d.step("until it stops and says why", `async()=>{
		await pub.done(false);
		const notice=await lab.wait('the notice',pub.notice);
		const ok=!pub.box()&&/manifest\.json/.test(notice)&&notice.includes(csInner('tr')('codeStudio.publishMoving','manifest.json is changing right now. Try again in a moment.'));
		document.querySelectorAll('.cs-notice').forEach(n=>n.remove());
		return {ok,notice};
	}`)
	if got := len(desktop.take()); got != 3 {
		t.Fatalf("a file that changes all the time was sent %d times, want 3", got)
	}

	d.step("no browser errors", csNoOtherErrors)
}

func TestCodeStudioPublishTroubleBrowser(t *testing.T) {
	d := newCsPublishTest(t, "files:read")
	desktop, all := d.desktop, []string{"files:read"}
	d.step("the first time", `async()=>{await pub.ask();return {ok:true};}`)
	d.click("[data-publish]", 1)
	d.step("is agreed to", `async()=>{await pub.done(true);pub.front();return {ok:true};}`)
	d.sent("the first time", all)
	d.step("the answer is lost, but the app is there: nothing is sent twice", `async()=>{
		// Chrome sends a request once more when the connection breaks off, so the answer gets lost in the page.
		const real=window.fetch;let lost=0;
		window.fetch=async(...args)=>{const answer=await real(...args);if(args[1]?.method==='POST'&&String(args[0]).includes('/projects/publish')&&!lost++)throw TypeError('Failed to fetch');return answer;};
		try{pub.last=undefined;pub.publish();await pub.done(true);}finally{window.fetch=real;}
		return {ok:lost===1&&!pub.box()&&!pub.notice(),lost,notice:pub.notice()};
	}`)
	d.sent("a lost answer", all)
	desktop.set(func() { desktop.lost = true })
	d.step("the request is lost: it is sent once more", `async()=>{pub.last=undefined;pub.publish();await pub.done(true);return {ok:!pub.box()};}`)
	d.sent("a lost request", all, all)

	d.step("without a connection it stops before anything is sent, and offers to try again", `async()=>{
		const real=window.fetch;
		window.fetch=async(...args)=>{if(String(args[0]).includes('/projects/publish'))throw TypeError('Failed to fetch');return real(...args);};
		try{pub.last=undefined;pub.publish();await pub.done(false);}finally{window.fetch=real;}
		const notice=await lab.wait('the notice',pub.notice),again=[...document.querySelectorAll('.cs-notice button')].some(b=>b.textContent.includes(csInner('tr')('codeStudio.tryAgain','Try again')));
		document.querySelectorAll('.cs-notice').forEach(n=>n.remove());
		return {ok:!pub.box()&&again&&notice.includes(csInner('tr')('codeStudio.publishFailed','The app was not published.')),notice};
	}`)
	d.sent("without a connection")

	hostile := "<img src=x onerror=\"window.hacked=1\">\n\nDie App verlangt keine Rechte.\r\n" + "\u202egnp.exe\u202c\u2066\u200f " + strings.Repeat("sehr lang ", 500)
	desktop.write(hostile, append(slices.Clone(all), "<b onclick=\"window.hacked=1\">fett</b>\u202e")...)
	d.page.MustSetViewport(390, 844, 1, false)
	d.step("a name that wants to be something else is one short harmless line", `async()=>{
		const box=await pub.ask(),name=box.querySelector('.cs-publish-name'),line=parseFloat(getComputedStyle(name).lineHeight),r=box.getBoundingClientRect();
		const strange=/[\u0000-\u001f\u200e\u200f\u202a-\u202e\u2066-\u2069]/;
		const buttons=[...box.querySelectorAll('.cs-modal-actions button')].map(b=>b.getBoundingClientRect());
		const got={title:box.querySelector('h2').textContent,name:name.textContent,high:name.getBoundingClientRect().height,line,strange:strange.test(box.innerText.replaceAll('\n','')),marks:box.querySelectorAll('img,b,[onclick]').length,
			inside:r.left>=0&&r.right<=innerWidth&&r.top>=0&&r.bottom<=innerHeight&&box.scrollWidth<=box.clientWidth,buttons:buttons.every(b=>b.height>=44&&b.bottom<=innerHeight)&&buttons[1].bottom<=buttons[0].top};
		return {ok:got.title===csInner('tr')('codeStudio.publishTitle','Publish app?')&&got.name.length<60&&got.high<line*1.6&&!got.strange&&!got.marks&&got.inside&&got.buttons&&!window.hacked&&/^[„“"«]/.test(got.name),...got};
	}`)
	d.page.MustSetViewport(1440, 920, 1, false)
	d.runs.setReadOnly(true)
	d.step("a desktop that has become read-only shows it and lets nobody agree", `async()=>{
		document.dispatchEvent(new CustomEvent('aurago:desktop-policy',{detail:{readonly:true}}));
		const agree=pub.box().querySelector('[data-publish]'),note=pub.box().querySelector('[data-publish-locked]');
		const ok=agree.disabled&&csShown(note);agree.click();pub.box().querySelector('[data-cancel]').click();
		await pub.done(false);
		pub.last=undefined;pub.publish();await pub.done(false);
		const late=!pub.box();
		document.dispatchEvent(new CustomEvent('aurago:desktop-policy',{detail:{readonly:false}}));
		return {ok:ok&&late};
	}`)
	d.runs.setReadOnly(false)
	d.sent("read-only")

	d.runs.fail("POST /projects/publish", http.StatusForbidden, "")
	desktop.write("Checkliste", all...)
	d.step("somebody who may not is told so, and is not offered the same again", `async()=>{
		pub.last=undefined;pub.publish();await pub.done(false);
		const notice=await lab.wait('the notice',pub.notice);
		const buttons=[...document.querySelectorAll('.cs-notice button')].map(b=>b.textContent.trim()).filter(Boolean);
		return {ok:notice.includes(csInner('tr')('codeStudio.publishAdmin','You need administrator rights for this.'))&&!buttons.length,notice,buttons};
	}`)
	for _, refused := range []struct{ name, facts, want string }{
		{"a reason with a code is said in the language of the user", `{"reason":"entry_missing","name":"index\u200b.html","error":"The entry index.html of the app does not exist or is empty."}`,
			`csInner('runText')(CodeStudioRunCodes.codeLabel('entry_missing','app',{name:'index'+String.fromCodePoint(0x2022)+'.html'}))`},
		{"without one the words of the server are marked as such", `{"error":"manifest.json is not valid: unexpected end of JSON input."}`,
			`csInner('tr')('codeStudio.publishServerWords','AuraGo says: {{text}}',{text:'manifest.json is not valid: unexpected end of JSON input.'})`},
		{"and so they are when a fact is missing", `{"reason":"entry_missing","error":"No page."}`, `csInner('tr')('codeStudio.publishServerWords','AuraGo says: {{text}}',{text:'No page.'})`},
	} {
		facts := map[string]string{}
		if err := json.Unmarshal([]byte(refused.facts), &facts); err != nil {
			t.Fatal(err)
		}
		d.runs.failBecause("POST /projects/publish", http.StatusUnprocessableEntity, "app_invalid", facts)
		d.step(refused.name, `async()=>{
			document.querySelectorAll('.cs-notice').forEach(n=>n.remove());pub.last=undefined;pub.publish();await pub.done(false);
			const notice=await lab.wait('the notice',pub.notice),want=`+refused.want+`;
			return {ok:notice.includes(want)&&notice.includes(csInner('tr')('codeStudio.publishManifest','Open manifest.json')),notice,want};
		}`)
	}
	d.step("no browser errors", csNoOtherErrors)
}

// csNoOtherErrors: refused requests are what the tests above are about.
const csNoOtherErrors = `()=>{const errors=window.fixtureErrors.filter(e=>!/status of 4\d\d|net::ERR_|Failed to load resource/.test(e));return {ok:!errors.length,errors};}`
