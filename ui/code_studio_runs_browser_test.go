package ui

import (
	"fmt"
	"net/http"
	"testing"
	"time"

	"github.com/go-rod/rod/lib/input"
)

// Programs that AuraGo runs, the sources of the preview and an app that is shown anew, in a real browser. What a run says in
// each of its states: run-model.test.cjs. How its stream continues: run-stream-model.test.cjs.

const codeStudioRunLab = `()=>{
	const button=action=>csDeck().querySelector('[data-action="'+action+'"]');
	Object.assign(lab,{
		run:()=>csRunScreen(),text:()=>csRunScreen()?.text||'',below:()=>csRunScreen()?.note||'',
		start:()=>button('run'),halt:()=>button('stop'),
		choose:async name=>{const entry=await lab.wait('the entry '+name,()=>csInner('runEntries')().find(e=>e.command===name));csInner('selectRunEntry')(entry);}
	});
	return true;
}`

func TestCodeStudioRunsBrowser(t *testing.T) {
	d := newCodeStudioDock(t)
	d.page.MustEval(codeStudioRunLab)
	d.runs.program("go run", csProgram{Echo: true, Steps: []csStep{{Out: "ready\r\n"}}})
	count := func(name, prefix string, want int) {
		t.Helper()
		if got := d.runs.seen(prefix); got != want {
			t.Fatalf("%s: %d times %q, want %d", name, got, prefix, want)
		}
	}

	d.step("the button starts the program and shows it at once", `async()=>{
		await CodeStudioApp.openFile('/workspace/main.go',true);
		await lab.wait('the file',()=>csState().openTabs[0]?.view);
		csState().openTabs[0].view.focus();
		const idle=lab.halt().hidden;
		lab.start().click();
		const at=performance.now();
		await lab.wait('a sign',()=>csShown(csDeck().querySelector('.cs-run .cs-loader')));
		const took=performance.now()-at;
		await lab.wait('its screen',lab.run);
		await lab.wait('the output',()=>lab.text()==='ready'&&csShown(lab.halt()));
		return {ok:idle&&took<100&&!lab.below()&&!!document.activeElement.closest('.cm-editor'),idle,took,focus:document.activeElement.className};
	}`)
	d.step("what is typed reaches the program", `async()=>{
		lab.run().screen.term.focus();lab.run().screen.term.input('hallo');
		await lab.wait('the echo',()=>lab.text().includes('hallo'));
		return {ok:!dockShells[0].line};
	}`)
	if run, typed := d.runs.newest(); typed != "hallo" || run.Name != "main.go" || run.Cwd != "/workspace" || run.Kind != "run" {
		t.Fatalf("the run is %+v, and got %q", run, typed)
	}
	d.key(input.F5)
	d.step("F5 ends it and starts it once more, in the same row", `async()=>{
		await lab.wait('the new one',()=>lab.text()==='ready'&&lab.names().length===2&&csInner('activeRuns')().length===1);
		return {ok:true};
	}`)
	count("the restart", "POST /runs/", 1)
	if got := d.runs.commands(); len(got) != 2 {
		t.Fatalf("started %q", got)
	}
	d.runs.closeStreams(0, "")
	run, _ := d.runs.newest()
	d.runs.write(run.ID, "after the cut\r\n")
	d.step("a cut connection goes on where it was", `async()=>{
		await lab.wait('the rest',()=>lab.text()==='ready\nafter the cut'&&!lab.below());
		return {ok:true};
	}`)

	policy := func(readonly bool) string {
		return fmt.Sprintf(`async()=>{document.dispatchEvent(new CustomEvent('aurago:desktop-policy',{detail:{readonly:%t}}));return {ok:csState().readOnly===%[1]t};}`, readonly)
	}
	d.runs.setReadOnly(true)
	d.step("the desktop becomes read-only", policy(true))
	d.runs.write(run.ID, "meanwhile\r\n")
	d.step("which ends no run and loses nothing", `async()=>{
		await lab.wait('the reason',lab.below);
		await lab.pause(1500);
		return {ok:lab.text()==='ready\nafter the cut'&&csInner('activeRuns')().length===1&&lab.start().disabled&&!lab.halt().disabled,text:lab.text(),below:lab.below()};
	}`)
	d.runs.setReadOnly(false)
	d.step("the desktop may be changed again", policy(false))
	d.step("the output is complete", `async()=>{await lab.wait('the rest',()=>lab.text()==='ready\nafter the cut\nmeanwhile'&&!lab.below());return {ok:true};}`)

	streams := d.runs.seen("STREAM")
	d.runs.closeStreams(4401, "The login has ended.")
	d.step("a login that has ended is said, and nothing is tried again", `async()=>{
		await lab.wait('the reason',lab.below);
		await lab.pause(1500);
		return {ok:/abgemeldet|signed out/i.test(lab.below())&&lab.run().screen.pane.querySelectorAll('[data-run-action]').length===2,below:lab.below()};
	}`)
	count("signed out", "STREAM", streams)

	d.page.MustReload().MustWaitLoad()
	d.page.MustEval(`async()=>{await fixtureReady;}`)
	d.page.MustEval(codeStudioDockLab)
	d.page.MustEval(codeStudioRunLab)
	d.step("after a reload the program is in front again with all its output", `async()=>{
		await lab.wait('the output',()=>lab.text()==='ready\nafter the cut\nmeanwhile');
		return {ok:csShown(lab.halt())&&lab.names()[0]==='main.go'&&!csRoot().contains(document.activeElement),names:lab.names()};
	}`)
	d.step("the focus", `()=>{csState().openTabs[0].view.focus();return {ok:true};}`)
	d.key(input.ShiftLeft, input.F5)
	d.step("Shift+F5 stops it, and the row says how it ended", `async()=>{
		await lab.wait('the end',()=>lab.below()&&lab.halt().hidden);
		return {ok:/Gestoppt|Stopped/.test(lab.below())&&lab.text().includes('meanwhile')&&!!lab.run().screen.pane.querySelector('[data-run-action="again"]'),below:lab.below()};
	}`)

	d.runs.fail("POST /runs", http.StatusTooManyRequests, "run_limit")
	d.step("a refusal is said, and the row of the last run stays", `async()=>{
		lab.start().click();
		const notice=await lab.wait('the notice',()=>document.querySelector('.cs-notice')?.innerText);
		return {ok:/main\.go/.test(notice)&&notice.length>60&&lab.names()[0]==='main.go'&&!csDeck().querySelector('.cs-run .cs-loader'),notice,names:lab.names()};
	}`)
	d.step("no browser errors", `()=>({ok:window.fixtureErrors.length===0,errors:window.fixtureErrors})`)
}

// A program that writes faster than the screen draws takes neither the keyboard nor the order of its lines away.
func TestCodeStudioRunFloodBrowser(t *testing.T) {
	d := newCodeStudioDock(t)
	d.page.MustEval(codeStudioRunLab)
	d.runs.program("go run", csProgram{Steps: []csStep{{Bytes: 5e6}, {Out: "\r\nthe last line\r\n"}, {End: true}}})
	d.step("typing goes on while 5 MB arrive", `async()=>{
		await CodeStudioApp.openFile('/workspace/main.go',true);
		const view=await lab.wait('the file',()=>csState().openTabs[0]?.view);
		const type=text=>view.dispatch({changes:{from:view.state.doc.length,insert:text},userEvent:'input.type'});
		type('\n// x'); // a remark, so that it stays a program
		lab.start().click(); // which saves first
		let slowest=0;
		for(let i=0;i<60;i++){
			const at=performance.now();
			type('x');view.measure();
			slowest=Math.max(slowest,performance.now()-at);
			await new Promise(requestAnimationFrame);
		}
		// It started with what was there at the click, although the text was changed again before that was saved.
		await csWait(()=>lab.text().endsWith('the last line')&&lab.below(),60000);
		return {ok:slowest<100,slowest};
	}`)
	d.step("no browser errors", `()=>({ok:window.fixtureErrors.length===0,errors:window.fixtureErrors})`)
}

func TestCodeStudioPreviewSourcesBrowser(t *testing.T) {
	d := newCodeStudioDock(t)
	d.step("two pages, one of the workspace and one of another source", `async()=>{
		// The page can be "ready" before its frame has loaded everything, so the loads are counted from the start.
		window.csLoads={page:0,other:0};
		document.addEventListener('load',event=>{if(event.target.matches?.('[data-hp-frame][src]'))csLoads.page++;},true);
		csInner('registerPreviewSource')({
			id:'other',label:()=>'Other page',
			mount(host,bar){const frame=document.createElement('iframe');frame.srcdoc='<h1>Other</h1>';frame.onload=()=>csLoads.other++;host.append(frame);bar.append('address');}
		});
		await csInner('api')('/api/code-studio/file',{method:'PUT',body:JSON.stringify({path:'/workspace/index.html',content:'<!doctype html><h1>Page</h1>'})});
		await CodeStudioApp.openFile('/workspace/index.html',true);
		lab.get('[data-hp-eye]').click();
		const frame=await lab.wait('the page',()=>csState().htmlPreview?.status==='ready'&&csLoads.page&&lab.get('[data-hp-frame]'));
		csInner('showPreviewSource')('other');
		await lab.wait('the other page',()=>csLoads.other);
		return {ok:csShown(lab.get('[data-preview-source="other"] iframe'))&&!csShown(frame)&&csLoads.other===1&&csLoads.page===1,...csLoads};
	}`)
	d.step("no change of source, dock, layout or view loads a page again", `async()=>{
		const frames=lab.all('[data-hp-frame], [data-preview-source] iframe');
		const show=async id=>{csInner('showPreviewSource')(id);await lab.pause(60);};
		await show('page');await show('other');
		for(const id of ['right-dock','right-dock','layout-review','layout-code','zen','zen']){lab.command(id);await lab.pause(60);}
		CodeStudioApp.command('showView',['aura']);await lab.pause(60);
		CodeStudioApp.command('showView',['preview']);await lab.pause(60);
		await show('page');
		return {ok:frames.length===2&&frames.every(frame=>frame.isConnected)&&csLoads.page===1&&csLoads.other===1&&csShown(frames[0]),...csLoads,frames:frames.length};
	}`)
	d.step("the menu of the address row chooses", `async()=>{
		lab.all('.cs-preview-choose').find(csShown).click();
		const items=await lab.wait('the menu',()=>{const list=[...document.querySelectorAll('.cs-menu-item[role="menuitemradio"]')];return list.length===2&&list;});
		items[1].click();
		await lab.wait('the other page',()=>csShown(lab.get('[data-preview-source="other"] iframe')));
		return {ok:csLoads.other===1&&csLoads.page===1,...csLoads};
	}`)
	d.step("no browser errors", `()=>({ok:window.fixtureErrors.length===0,errors:window.fixtureErrors})`)
}

// openApp(id, { reload: true }) is for the program that has just published an app.
func TestDesktopOpenAppReloadBrowser(t *testing.T) {
	version := 1
	page, _ := newCodeStudioBrowserOver(t, func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			switch r.URL.Path {
			case "/api/desktop/embed-token":
				w.Header().Set("Content-Type", "application/json")
				fmt.Fprint(w, `{}`)
			case "/files/desktop/Apps/probe/index.html":
				w.Header().Set("Content-Type", "text/html")
				fmt.Fprintf(w, "<!doctype html><title>v%d</title><h1>Version %[1]d</h1>", version)
			default:
				next.ServeHTTP(w, r)
			}
		})
	})
	page = page.Timeout(60 * time.Second)
	frame := func(js string, args ...any) {
		t.Helper()
		result, err := page.Eval(js, args...)
		if err != nil || result.Value.Str() != "" {
			t.Fatalf("%v %v; browser errors: %s", result, err, page.MustEval(`()=>JSON.stringify(fixtureErrors)`).Str())
		}
	}
	frame(`async()=>{
		const {state,openApp}=codeStudioTest;
		state.bootstrap={...state.bootstrap,installed_apps:[{id:'probe',name:'Probe',entry:'index.html',icon:'apps'}]};
		openApp('probe',{});
		window.probe=()=>document.querySelector('.vd-window iframe.vd-generated-frame');
		window.probeWindows=()=>[...state.windows.values()].filter(win=>win.appId==='probe').map(win=>win.id).join();
		await csWait(probe);window.probeId=probeWindows();window.probeFrame=probe();
		return probeId?'':'no window';
	}`)
	version = 2
	frame(`async()=>{
		codeStudioTest.openApp('probe',{});await new Promise(r=>setTimeout(r,300));
		return probe()===probeFrame&&probeWindows()===probeId?'':'without the option the page was loaded again';
	}`)
	frame(`async()=>{
		codeStudioTest.openApp('probe',{reload:true});
		await csWait(()=>probe()&&probe()!==probeFrame);
		return probeWindows()===probeId?'':'another window '+probeWindows();
	}`)
	frame(`async()=>{
		const {state,openApp}=codeStudioTest,root=await csWait(csRoot),windows=state.windows.size; // the window is there before the studio in it
		openApp('code-studio',{reload:true});await new Promise(r=>setTimeout(r,200));
		return csRoot()===root&&state.windows.size===windows?'':'a built-in app was drawn anew, windows '+windows+' '+state.windows.size;
	}`)
}

// What a manifest says: project-model.test.cjs. Here: that all are found, that new ones appear, and that nothing is forgotten.
func TestCodeStudioProjectsBrowser(t *testing.T) {
	page, check, ready, backend := newCodeStudioSurface(t, 1400, 840)
	backend.mu.Lock()
	for path, text := range map[string]string{
		"api/go.mod": "module example.com/api\n", "api/main.go": "package main\n", "web/package.json": `{"name":"web","scripts":{"dev":"vite"}}`, "web/pnpm-lock.yaml": "",
		"tools/seed/pyproject.toml": "[project]\nname = \"seed\"\n", "engine/Cargo.toml": "[package]\nname = \"engine\"\n", "ops/Makefile": "deploy:\n\techo\n",
		"web/node_modules/vite/package.json": `{"name":"vite"}`, "api/vendor/example.com/x/go.mod": "module example.com/x\n",
	} {
		backend.files["/workspace/"+path] = text
	}
	backend.mu.Unlock()
	page.MustReload().MustWaitLoad()
	page.MustEval(`async()=>{await fixtureReady;}`)
	ready()
	const found = `window.dirs=()=>csInner('studioProjects')().map(p=>p.dir).filter(Boolean).sort().join();window.known=want=>csWait(()=>dirs()===want,9000).then(()=>'',()=>'found '+dirs());`
	check("all five are found, and none of what others have written", `async()=>{`+found+`return known('api,engine,ops,tools/seed,web');}`)
	check("a new one appears when it is said that files are there", `async()=>{
		await csInner('api')('/api/code-studio/file',{method:'PUT',body:JSON.stringify({path:'/workspace/shop/package.json',content:'{"name":"shop"}'})});
		csInner('filesChangedOnDisk')(['/workspace/shop']);
		return known('api,engine,ops,shop,tools/seed,web');
	}`)
	check("while nobody answers, what is known stays", `async()=>{
		const real=window.fetch;
		window.fetch=()=>Promise.reject(new TypeError('Failed to fetch'));
		try{await csInner('refreshProjects')({wait:true});}finally{window.fetch=real;}
		return known('api,engine,ops,shop,tools/seed,web');
	}`)
	check("no browser errors", `()=>fixtureErrors.join('\n')`)
}
