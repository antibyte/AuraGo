package ui

import (
	"strings"
	"testing"
	"time"

	"github.com/go-rod/rod/lib/input"
)

// New projects and clones in a real browser: the way from the start page to a program that runs, errors at the field they
// belong to, and a clone that goes on without its dialog and through a reload. The rules behind it: project-dialog-model.test.cjs
// and clone-model.test.cjs.

const codeStudioProjectLab = `()=>{
	const one=s=>document.querySelector(s);
	const said=e=>e?e.innerText.replace(/\s*\n+\s*/g,' | ').trim():'';
	Object.assign(lab,{
		one,said,tr:(...words)=>csInner('tr')(...words),
		form:()=>one('.cs-project'),field:name=>one('.cs-project [name="'+name+'"]'),at:name=>said(one('[data-project-field="'+name+'"] .cs-project-say')),
		error:(area,code)=>csInner('codeText')(area,code),
		press:key=>one('.cs-project-buttons [data-key="'+key+'"]').click(),act:id=>one('.cs-project [data-project-action="'+id+'"]').click(),
		choice:()=>one('.cs-project-option[aria-selected="true"]').dataset.key,
		trouble:()=>said(one('[data-project-trouble]:not([hidden])')),
		card:()=>one('.cs-next'),tabs:()=>csState().openTabs.map(t=>t.path),
		gone:()=>lab.wait('the end of the dialog',()=>!lab.form()),
		open:async what=>{csInner('openProjectDialog')(what);return lab.wait('the dialog',lab.form);},
		clones:()=>csInner('studioRuns')().filter(r=>r.kind==='clone').map(r=>r.name+' '+r.state),
		bar:()=>one('.cs-status-clone'),share:()=>said(one('.cs-clone-run')).match(/(\d+)\s?%/)?.[1],
		paste:(name,text)=>{const e=lab.field(name);e.focus();e.value=text;e.dispatchEvent(new InputEvent('input',{bubbles:true,inputType:'insertFromPaste'}));}
	});
	return true;
}`

func newCodeStudioProjects(t *testing.T) codeStudioDockTest {
	t.Helper()
	d := newCodeStudioDock(t)
	d.projectLab()
	return d
}

func (d codeStudioDockTest) projectLab() {
	d.page.MustEval(codeStudioProjectLab)
	d.step("the studio is ready", `async()=>{
		await csWait(()=>csState()?.booted&&csInner('projectsAreRead')(),20000);
		return {ok:true};
	}`)
}

// has puts files into the workspace that nobody has told the page about.
func (d codeStudioDockTest) has(files map[string]string) {
	d.backend.mu.Lock()
	defer d.backend.mu.Unlock()
	for path, text := range files {
		d.backend.put(path, text)
	}
}

func (d codeStudioDockTest) asked(t *testing.T, name, prefix string, want int) {
	t.Helper()
	if got := d.runs.seen(prefix); got != want {
		t.Fatalf("%s: %d times %q, want %d", name, got, prefix, want)
	}
}

func (d codeStudioDockTest) started(t *testing.T, name string, want ...string) {
	t.Helper()
	if got := d.runs.commands(); strings.Join(got, "|") != strings.Join(want, "|") {
		t.Fatalf("%s: started %q, want %q", name, got, want)
	}
}

func TestCodeStudioNewProjectBrowser(t *testing.T) {
	d := newCodeStudioProjects(t)
	d.has(map[string]string{"/workspace/taken/notes.txt": "mine\n"})

	d.step("a card of the start page opens the form with a name and the picture", `async()=>{
		const card=await lab.wait('the card',()=>csShown(lab.one('.cs-start-card[data-key="web-app"]'))&&lab.one('.cs-start-card[data-key="web-app"]'));
		const cards=[...card.parentElement.children].map(c=>c.dataset.key).join();
		card.click();
		const image=await lab.wait('the picture',()=>{const i=lab.one('.cs-project-picture img');return i?.naturalWidth>0&&i;});
		const name=lab.field('name');
		const got={cards,choice:lab.choice(),name:name.value,folder:lab.field('folder').value,focus:document.activeElement===name,chosen:name.selectionEnd-name.selectionStart===name.value.length,wide:image.naturalWidth};
		return {ok:cards==='go-service,web-app,python,desktop-app,wasbas,clone'&&got.choice==='web-app'&&!!got.name&&got.folder===got.name&&got.focus&&got.chosen,...got};
	}`)
	d.step("the arrows go through the templates", `async()=>{lab.one('.cs-project-option[aria-selected="true"]').focus();return {ok:true};}`)
	d.key(input.ArrowUp)
	d.key(input.Enter)
	d.step("Enter goes to the name", `async()=>{
		await lab.wait('the sample',()=>lab.one('.cs-project-picture pre'));
		const field=lab.field('name');
		return {ok:lab.choice()==='go-service'&&document.activeElement===field,choice:lab.choice(),focus:document.activeElement.className};
	}`)
	d.key(input.ControlLeft, input.KeyA)
	d.page.MustInsertText("Vendor")
	d.key(input.Enter)
	d.step("a name that Go keeps for itself is refused at the name, before anything is sent", `async()=>{
		const field=lab.field('name');
		const got={name:field.value,say:lab.at('name'),wrong:field.getAttribute('aria-invalid'),focus:document.activeElement===field};
		return {ok:got.name==='vendor'&&!!got.say&&got.wrong==='true'&&got.focus,...got};
	}`)
	d.asked(t, "a wrong name", "POST /projects", 0)
	d.key(input.ControlLeft, input.KeyA)
	d.page.MustInsertText("Mein Dienst")
	d.key(input.Tab)
	d.step("while typing it becomes a name, and Tab goes to the folder, which has followed", `async()=>{
		await lab.pause(50);
		const folder=lab.field('folder');
		return {ok:lab.field('name').value==='mein-dienst'&&folder.value==='mein-dienst'&&document.activeElement===folder,name:lab.field('name').value,folder:folder.value,focus:document.activeElement.name};
	}`)
	d.page.MustInsertText("taken")
	d.key(input.Enter)
	d.step("the server's no stands at the folder, and nothing typed is lost", `async()=>{
		await lab.wait('the refusal',()=>lab.at('folder'));
		const got={say:lab.at('folder'),name:lab.field('name').value,folder:lab.field('folder').value,focus:document.activeElement===lab.field('folder'),above:lab.trouble()};
		return {ok:got.say===lab.error('project','target_not_empty')&&got.name==='mein-dienst'&&got.folder==='taken'&&got.focus&&!got.above,...got};
	}`)
	d.key(input.Escape)
	d.step("another template and a closed dialog lose nothing", `async()=>{
		await lab.gone();
		await lab.open({template:'python'});
		const got={name:lab.field('name').value,folder:lab.field('folder').value};
		lab.one('.cs-project-option[data-key="desktop-app"]').click();
		const app={folder:lab.field('folder').value,fixed:lab.field('folder').readOnly,asks:csShown(lab.one('[data-project-permissions]'))};
		lab.one('.cs-project-option[data-key="go-service"]').click();
		const back=lab.field('folder').value;
		lab.type(lab.field('folder'),'mein-dienst');lab.field('name').focus();
		return {ok:got.name==='mein-dienst'&&got.folder==='taken'&&app.folder==='Apps/mein-dienst'&&app.fixed&&app.asks&&back==='taken',got,app,back};
	}`)
	d.asked(t, "so far", "POST /projects", 1)
	d.key(input.Enter)
	d.key(input.Enter)
	d.key(input.Enter)
	d.step("Enter creates it once, opens its file and says what comes next", `async()=>{
		await lab.gone();
		await lab.wait('the card',()=>lab.said(lab.card()).includes('go run ./cmd/mein-dienst'));
		await lab.wait('its headline, which comes a frame later',()=>lab.card().querySelector('[role="status"]').textContent);
		const got={tabs:lab.tabs().join(),entry:csInner('selectedRunEntry')().command,buttons:[...lab.card().querySelectorAll('.cs-next-actions button')].map(b=>b.dataset.key).join(),status:lab.card().querySelector('[role="status"]').textContent};
		return {ok:got.tabs==='/workspace/mein-dienst/cmd/mein-dienst/main.go'&&got.entry==='go run ./cmd/mein-dienst'&&got.buttons==='start,test'&&got.status.includes('mein-dienst'),...got};
	}`)
	d.asked(t, "three times Enter", "POST /projects", 2)
	d.started(t, "nothing starts by itself")
	d.runs.program("go run", csProgram{Steps: []csStep{{Out: "listening\r\n"}}})
	d.step("Start on the card starts it, and the card has done its work", `async()=>{
		lab.card().querySelector('[data-key="start"]').click();
		await lab.wait('the output',()=>csRunScreen()?.text==='listening');
		await lab.wait('the end of the card',()=>!lab.card());
		return {ok:true};
	}`)
	d.started(t, "the card", "go run ./cmd/mein-dienst")

	d.runs.fail("POST /projects", 504, "workspace_timeout")
	d.step("when the server gave up waiting, the dialog looks for the folder itself", `async()=>{
		await lab.open({template:'python'});
		lab.type(lab.field('name'),'bericht');
		lab.press('create');
		await lab.wait('what is true',()=>lab.one('[data-project-action="look-again"]'));
		return {ok:lab.field('name').value==='bericht'&&!lab.at('name')&&!lab.at('folder'),trouble:lab.trouble()};
	}`)
	d.has(map[string]string{"/workspace/bericht/README.md": "# Bericht\n", "/workspace/bericht/pyproject.toml": "[project]\nname = \"bericht\"\n", "/workspace/bericht/app/main.py": "print('bericht')\n"})
	d.step("it was created all the same, and one click opens it", `async()=>{
		lab.act('look-again');
		await lab.wait('the good news',()=>lab.one('[data-project-action="open-project"]'));
		lab.act('open-project');
		await lab.gone();
		await lab.wait('its file',()=>lab.tabs().includes('/workspace/bericht/README.md')&&lab.said(lab.card()).includes('bericht'));
		return {ok:true};
	}`)
	d.asked(t, "looking", "POST /projects", 3)
	d.step("no errors in the browser", `()=>({ok:!fixtureErrors.length})`)
}

// A slow server takes seconds to find the start entry of a new project. F5 must not start the former one in the meantime.
func TestCodeStudioNewProjectStartWaitsBrowser(t *testing.T) {
	d := newCodeStudioProjects(t)
	d.has(map[string]string{"/workspace/alt/package.json": `{"name":"alt","scripts":{"dev":"node server.js"}}`})
	d.runs.program("go run", csProgram{Steps: []csStep{{Out: "listening\r\n"}}})
	d.step("another project is chosen", `async()=>{
		const former=window.fetch;
		window.gate={shut:false,waiting:[]};
		window.fetch=async(url,...rest)=>{if(gate.shut&&String(url?.url||url).includes('/files/list'))await new Promise(go=>gate.waiting.push(go));return former(url,...rest);};
		gate.open=()=>{gate.shut=false;gate.waiting.splice(0).forEach(go=>go());};
		lab.deck=()=>({name:said('.cs-run-label'),title:one('[data-action="run"]').title,off:one('[data-action="run"]').disabled,waits:!!one('.cs-run-badge .cs-loader')});
		const one=s=>document.querySelector(s),said=s=>one(s).textContent;
		await csInner('refreshProjects')({wait:true});
		lab.old=()=>csInner('projectRunEntries')().find(e=>e.dir==='alt');
		csInner('selectRunEntry')(lab.old());
		return {ok:lab.deck().name.includes('dev'),...lab.deck()};
	}`)
	create := func(name string) {
		t.Helper()
		d.step("the new project is there, its start entry is not", `async()=>{
			gate.shut=true;
			await lab.open({template:'go-service'});
			lab.type(lab.field('name'),'`+name+`');
			lab.press('create');
			await lab.gone();
			await lab.wait('its name in the deck',()=>lab.deck().name==='`+name+`');
			await lab.wait('its file',()=>lab.tabs().some(p=>p.startsWith('/workspace/`+name+`/')));
			const got=lab.deck();
			return {ok:got.waits&&!got.off&&got.title.includes('`+name+`'),...got};
		}`)
	}
	create("neu")
	d.key(input.F5)
	d.key(input.F5)
	d.step("F5 is remembered", `async()=>{
		await lab.pause(300);
		const got=lab.deck();
		return {ok:got.name==='neu'&&got.waits&&got.off&&got.title.includes(lab.tr('codeStudio.runChoosing','Still looking for what starts {{name}}.',{name:'neu'})),...got};
	}`)
	d.started(t, "nothing starts before it is known what")
	d.step("and starts the new project, once", `async()=>{
		gate.open();
		await lab.wait('its output',()=>csRunScreen()?.text==='listening');
		const got=lab.deck();
		return {ok:csInner('selectedRunEntry')().command==='go run ./cmd/neu'&&!csState().runChoosing,...got};
	}`)
	d.started(t, "one start", "go run ./cmd/neu")

	create("zweites")
	d.step("whoever chooses something else meanwhile has the last word", `async()=>{
		csInner('selectRunEntry')(lab.old());
		const got=lab.deck();
		gate.open();
		await lab.wait('the card',()=>lab.said(lab.card()).includes('go run ./cmd/zweites'));
		return {ok:got.name.includes('dev')&&!got.waits&&csInner('selectedRunEntry')().dir==='alt',before:got,after:lab.deck()};
	}`)
	d.started(t, "a choice starts nothing", "go run ./cmd/neu")
	d.step("no errors in the browser", `()=>({ok:!fixtureErrors.length,errors:fixtureErrors})`)
}

func TestCodeStudioCloneBrowser(t *testing.T) {
	d := newCodeStudioProjects(t)
	d.runs.program("git clone", csProgram{Steps: []csStep{{Out: "Cloning into 'orbit'...\r\nremote: Enumerating objects: 921, done.\r\nReceiving objects:  45% (415/921), 12.30 MiB | 2.10 MiB/s\r"}}})

	d.step("an address with a password is refused before anything is sent", `async()=>{
		await lab.open({clone:true});
		lab.paste('address','git clone https://ada:not-for-anyone@git.example.org/acme/orbit.git');
		const got={address:lab.field('address').value,say:lab.at('address'),folder:lab.field('folder').value};
		lab.press('clone');
		await lab.pause(150);
		const wrong=lab.field('address').getAttribute('aria-invalid');
		return {ok:!got.address.startsWith('git')&&got.say.includes(lab.error('clone','clone_credentials_in_url'))&&wrong==='true',got:got.say,wrong};
	}`)
	d.asked(t, "a password", "POST /clone", 0)
	d.step("and it is not kept anywhere", `async()=>{
		csInner('openProjectDialog')({template:'python'});lab.one('[data-project-close]').click();await lab.gone();
		const kept=JSON.stringify([{...localStorage},{...sessionStorage},csState().projectDraft]).includes('not-for-anyone');
		await lab.open({clone:true});
		return {ok:!kept&&!document.documentElement.outerHTML.includes('not-for-anyone')&&!lab.field('address').value.includes('not-for-anyone')};
	}`)
	d.step("the clone shows how far it is", `async()=>{
		lab.paste('address','https://git.example.org/acme/orbit.git');
		const known=lab.at('address'),folder=lab.field('folder').value;
		lab.press('clone');
		await lab.wait('the progress',()=>lab.share()==='45');
		const text=lab.said(lab.one('.cs-clone-run')),bar=Number(lab.one('.cs-clone-bar').getAttribute('aria-valuenow'));
		return {ok:bar>10&&bar<80&&known.includes('git.example.org')&&folder==='orbit'&&text.includes('Receiving objects:  45%'),known,folder,text,bar};
	}`)
	if run, _ := d.runs.newest(); run.Kind != "clone" || run.Dir != "orbit" || run.Argv[4] != "https://git.example.org/acme/orbit.git" {
		t.Fatalf("the clone is %+v", run)
	}
	d.key(input.Escape)
	d.step("without its dialog it goes on in the status bar and in the list", `async()=>{
		await lab.gone();
		await lab.wait('the status bar',()=>lab.said(lab.bar()).includes('45'));
		return {ok:lab.clones().length===1&&lab.clones()[0].endsWith(' running')&&!lab.clones()[0].includes('sh -c'),clones:lab.clones()};
	}`)
	d.page.MustReload().MustWaitLoad()
	d.page.MustEval(`async()=>{await fixtureReady;}`)
	d.page.MustEval(codeStudioDockLab)
	d.projectLab()
	d.step("a reload finds it again, and the status bar opens it", `async()=>{
		await lab.wait('the status bar',()=>lab.said(lab.bar()).includes('45'));
		(lab.bar().closest('button')||lab.bar()).click();
		await lab.wait('the progress',()=>lab.form()&&lab.share()==='45');
		lab.press('stop');
		await lab.wait('the form',()=>csShown(lab.field('address')));
		return {ok:lab.field('address').value==='https://git.example.org/acme/orbit.git'&&lab.field('folder').value==='orbit'&&!lab.bar(),trouble:lab.trouble(),address:lab.field('address').value};
	}`)
	if run, _ := d.runs.newest(); run.State != "stopped" {
		t.Fatalf("after Stop the clone is %s", run.State)
	}

	d.step("no errors in the browser", `()=>({ok:!fixtureErrors.length})`)
}

func TestCodeStudioCloneEndBrowser(t *testing.T) {
	d := newCodeStudioProjects(t)
	d.runs.program("git clone", csProgram{Steps: []csStep{{Out: "remote: Repository not found.\r\n"}, {After: 50 * time.Millisecond, End: true, Exit: 128, Code: "clone_auth_required"}}})
	d.step("a refused login says so at the address and offers the way through the terminal", `async()=>{
		await lab.open({clone:true});
		lab.paste('address','https://git.example.org/acme/orbit.git');
		lab.press('clone');
		await lab.wait('the way out',()=>lab.one('[data-project-action="sign-in"]'));
		const say=lab.at('address'),focus=document.activeElement===lab.field('address');
		lab.act('sign-in');
		await lab.gone();
		await lab.wait('the command',()=>lab.shell().line.includes('git ls-remote'));
		await lab.pause(100);
		const shell=lab.shell();
		return {ok:say.includes(lab.error('clone','clone_auth_required'))&&focus&&shell.line.includes("'https://git.example.org/acme/orbit.git'")&&!shell.program&&!shell.sent.join('').includes('\r'),say,focus,line:shell.line,program:shell.program};
	}`)
	d.runs.program("git clone", csProgram{Steps: []csStep{{After: 50 * time.Millisecond, End: true, Exit: 128, Code: "clone_host_key_changed"}}})
	d.step("a key that has changed says what to do next: look at it, and only then let go of the old one", `async()=>{
		await lab.open({clone:true});
		lab.paste('address','ssh://git@git.example.org:2222/acme/orbit.git');
		lab.press('clone');
		await lab.wait('the way out',()=>lab.one('[data-project-action="forget-key"]'));
		const say=lab.at('address'),steps=[...document.querySelectorAll('[data-project-action]')].map(b=>b.dataset.projectAction).filter(id=>id.endsWith('-key')).join();
		lab.act('forget-key');
		await lab.gone();
		await lab.wait('the command',()=>lab.shell().line.includes('ssh-keygen'));
		await lab.pause(100);
		const shell=lab.shell(),{at,text}={at:say,text:csInner('runText')(CodeStudioClone.nextStep('clone_host_key_changed','git@a.b:c').note)};
		return {ok:at.includes(lab.error('clone','clone_host_key_changed'))&&at.includes(text)&&steps==='host-key,forget-key'&&shell.line.includes("ssh-keygen -R '[git.example.org]:2222'")&&!shell.sent.join('').includes('\r'),say,steps,line:shell.line};
	}`)
	d.step("the address of before again", `async()=>{await lab.open({clone:true});lab.paste('address','https://git.example.org/acme/orbit.git');document.activeElement.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true,cancelable:true}));await lab.gone();return {ok:true};}`)
	d.runs.program("git clone", csProgram{Steps: []csStep{{Out: "Receiving objects:  80% (736/921)\r"}}})
	d.step("the way back holds everything, and this time it goes on in the background", `async()=>{
		const back=await lab.wait('the way back',()=>[...document.querySelectorAll('.cs-notice button')].find(b=>b.textContent.trim()===lab.tr('codeStudio.cloneGoOn','Back to cloning')));
		back.click();
		await lab.wait('the form',()=>lab.form()&&csShown(lab.field('address')));
		const address=lab.field('address').value,folder=lab.field('folder').value;
		lab.press('clone');
		await lab.wait('the progress',()=>lab.share()==='80');
		lab.press('background');
		await lab.gone();
		return {ok:address==='https://git.example.org/acme/orbit.git'&&folder==='orbit',address,folder};
	}`)
	d.has(map[string]string{"/workspace/orbit/README.md": "# Orbit\n", "/workspace/orbit/go.mod": "module example.com/orbit\n\ngo 1.27\n", "/workspace/orbit/main.go": "package main\n\nfunc main() {}\n"})
	clones := d.runs.commands()
	d.runs.change(func(run *csRun) { d.runs.finish(run, "exited", 0, "clone_has_submodules") })
	d.step("its end leaves the open file alone and offers what one can do", `async()=>{
		await lab.wait('the card',()=>lab.said(lab.card()).includes('go run .'));
		const got={tabs:lab.tabs().length,bar:!!lab.bar(),buttons:[...lab.card().querySelectorAll('.cs-next-actions button')].map(b=>b.dataset.key).join()};
		lab.card().querySelector('[data-key="files"]').click();
		await lab.wait('the README',()=>lab.tabs().includes('/workspace/orbit/README.md'));
		return {ok:!got.tabs&&!got.bar&&got.buttons==='start,submodules,files',...got};
	}`)
	d.started(t, "nothing of the repository starts by itself", clones...)

	d.runs.change(func(*csRun) { d.backend.projects.onlyTexts = true })
	d.runs.program("git clone", csProgram{Steps: []csStep{{Out: "Receiving objects:  80% (736/921)\r"}}})
	d.step("a repository of texts", `async()=>{
		csInner('hideProjectNext')();
		await lab.open({clone:true});
		lab.paste('address','https://git.example.org/acme/texts.git');
		lab.press('clone');
		await lab.wait('the progress',()=>lab.share()==='80');
		return {ok:true};
	}`)
	d.has(map[string]string{"/workspace/texts/README.md": "# Texts\n"})
	d.runs.change(func(run *csRun) { d.runs.finish(run, "exited", 0, "") })
	d.step("where nothing can be started or opened any more, no card stays", `async()=>{
		const words=lab.tr('codeStudio.nextNoEntry','Nothing was found that could be started.');
		const notice=await lab.wait('the notice',()=>[...document.querySelectorAll('.cs-notice')].find(e=>e.textContent.includes(words)));
		const open=lab.tabs().includes('/workspace/texts/README.md');
		return {ok:open&&!lab.card()&&notice.textContent.includes('texts'),open,card:!!lab.card(),notice:notice.textContent};
	}`)
	d.step("no errors in the browser", `()=>({ok:!fixtureErrors.length})`)
}
