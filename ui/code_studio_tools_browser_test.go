package ui

import (
	"encoding/json"
	"maps"
	"net/http"
	"slices"
	"strings"
	"sync"
	"testing"

	"github.com/go-rod/rod/lib/input"
)

// What helps when a tool is missing, the tab with the tools, and renewing the container, in a real browser. What is said and
// which command runs is decided in tools-model.js, tools-list-model.js and container-update-model.js, see their tests.

// csWorkspaceBox is the container of the local workspace. It answers like internal/server/code_studio_container_update.go.
type csWorkspaceBox struct {
	mu        sync.Mutex
	backend   *codeStudioFixtureBackend
	available bool
	job       map[string]any
	jobs      int
	refuse    int // the status of the next refusal of an update
	starts    int
	asked     int // how often the tools were looked at anew
	need      string
	start     map[string]any // the job that replaces the container
	replaced  int
}

func (c *csWorkspaceBox) set(change func()) {
	c.mu.Lock()
	defer c.mu.Unlock()
	change()
}

// tools changes what the workspace has.
func (c *csWorkspaceBox) tools(change func(projects *csProjects)) {
	c.backend.runs.mu.Lock()
	defer c.backend.runs.mu.Unlock()
	change(c.backend.projects)
}

func (c *csWorkspaceBox) count() (starts, jobs, asked int) {
	c.mu.Lock()
	defer c.mu.Unlock()
	return c.starts, c.jobs, c.asked
}

func (c *csWorkspaceBox) over(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		answer := func(status int, value map[string]any) {
			w.Header().Set("Content-Type", "application/json")
			w.WriteHeader(status)
			_ = json.NewEncoder(w).Encode(value)
		}
		known := false
		c.set(func() { known = c.backend != nil && c.answer(r, answer) })
		if !known {
			next.ServeHTTP(w, r)
		}
	})
}

// waits says whether the settings allow a network that the container does not have yet.
func (c *csWorkspaceBox) waits() (waits bool) {
	c.tools(func(projects *csProjects) { waits = projects.networkWaits })
	return waits
}

func (c *csWorkspaceBox) needed(sleeps bool) string {
	if sleeps {
		return "stopped"
	}
	if c.waits() {
		return "network"
	}
	return c.need
}

// answer is called with mu held. It says false for everything that is the business of the fixture.
func (c *csWorkspaceBox) answer(r *http.Request, answer func(status int, value map[string]any)) bool {
	switch r.Method + " " + r.URL.Path {
	case "GET /api/code-studio/status":
		sleeps, network := false, "bridge"
		c.tools(func(projects *csProjects) {
			sleeps = projects.noContainer
			if projects.noNetwork {
				network = "none"
			}
		})
		answer(200, map[string]any{"status": "ok", "code_studio": map[string]any{"enabled": true, "running": !sleeps, "start_needed": c.needed(sleeps), "network": network, "image": "ghcr.io/antibyte/aurago-code-studio:latest"},
			"start": c.start, "update": c.job, "update_available": c.available})
	case "POST /api/code-studio/start":
		var ask struct{ Replace bool }
		_ = json.NewDecoder(r.Body).Decode(&ask)
		waits := c.waits()
		switch {
		case waits && !ask.Replace:
			answer(409, map[string]any{"code": "container_replace_needed", "reason": "network", "error": "The container does not fit the settings."})
			return true
		case waits && c.refuse != 0:
			answer(c.refuse, map[string]any{"code": "desktop_scope_required", "error": "Admin scope required"})
			c.refuse = 0
			return true
		case waits:
			c.replaced++
			c.tools(func(projects *csProjects) { projects.noNetwork, projects.networkWaits = false, false })
			c.start = map[string]any{"kind": "start", "state": "starting", "started_at": "2026-12-26T10:00:00Z"}
			answer(202, map[string]any{"status": "ok", "running": false, "start": maps.Clone(c.start)})
			c.start["state"], c.start["ended_at"], c.start["message_code"] = "done", "2026-12-26T10:00:02Z", "workspace_started"
			return true
		}
		c.starts++
		c.tools(func(projects *csProjects) { projects.noContainer = false })
		answer(200, map[string]any{"status": "ok", "running": true, "start": nil})
	case "POST /api/code-studio/container/update":
		if c.refuse != 0 {
			answer(c.refuse, map[string]any{"error": "Admin scope required"})
			c.refuse = 0
			return true
		}
		c.jobs++
		c.job = map[string]any{"kind": "update", "state": "loading", "started_at": "2026-12-25T10:00:00Z", "ended_at": nil}
		answer(202, map[string]any{"update": c.job})
	case "GET /api/code-studio/tools":
		if r.URL.Query().Get("refresh") != "" {
			c.asked++
		}
		return false
	default:
		return false
	}
	return true
}

const codeStudioToolsLab = `()=>{
	const flat=e=>e?e.innerText.replace(/\s*\n+\s*/g,' | ').trim():'';
	window.kit={
		flat,tr:(key,text,vars)=>csInner('tr')('codeStudio.'+key,text,vars),
		bar:()=>csRunScreen()?.screen.pane.querySelector('.cs-missing'),
		press:(bar,key)=>bar.querySelector('[data-key="'+key+'"]').click(),
		keys:bar=>[...bar.querySelectorAll('.cs-missing-actions > button')].map(b=>b.dataset.key).join(),
		command:bar=>bar.querySelector('.cs-missing-command').textContent,
		phase:(bar,want)=>lab.wait('the bar says '+want,()=>bar.dataset.phase===want),
		tab:()=>lab.get('.cs-tools'),
		row:(id,part)=>lab.all((part||'.cs-tools-groups')+' .cs-tools-row').find(r=>r.dataset.tool===id),
		start:async command=>{await lab.choose(command);await lab.wait('the button',()=>!lab.start().disabled);lab.start().click();},
		notice:()=>flat(document.querySelector('.cs-notice')),quiet:()=>document.querySelectorAll('.cs-notice').forEach(n=>n.remove())
	};
	return true;
}`

type csToolsTest struct {
	codeStudioDockTest
	t   *testing.T
	box *csWorkspaceBox
}

func newCsToolsTest(t *testing.T, files map[string]string) csToolsTest {
	t.Helper()
	box := &csWorkspaceBox{}
	d := csToolsTest{newCodeStudioDockOver(t, box.over), t, box}
	box.set(func() { box.backend = d.backend })
	d.put(files)
	// An installation goes on until the test ends it.
	d.runs.program("install", csProgram{Steps: []csStep{{Out: "installing\r\n"}}})
	d.runs.program("rustup-init", csProgram{Steps: []csStep{{Out: "downloading\r\n"}}})
	d.runs.program("npm run", csProgram{Steps: []csStep{{Out: "ready\r\n"}}})
	d.page.MustEval(codeStudioRunLab)
	d.page.MustEval(codeStudioToolsLab)
	d.step("the studio knows the projects", `async()=>{await csInner('refreshProjects')({wait:true});return {ok:csInner('studioProjects')().length>0};}`)
	return d
}

func (d csToolsTest) put(files map[string]string) {
	d.backend.mu.Lock()
	defer d.backend.mu.Unlock()
	for path, text := range files {
		d.backend.put("/workspace/"+path, text)
	}
}

// ends finishes the run that was started last.
func (d csToolsTest) ends(code int) {
	d.runs.mu.Lock()
	defer d.runs.mu.Unlock()
	d.runs.finish(d.runs.runs[len(d.runs.runs)-1], "exited", code, "")
}

// started compares everything that has been started so far.
func (d csToolsTest) started(name string, want ...string) {
	d.t.Helper()
	got := d.runs.commands()
	if len(got) != len(want) || !slices.EqualFunc(got, want, strings.Contains) {
		d.t.Fatalf("%s: started %q, want %q", name, got, want)
	}
}

// What is missing is set up, and then the program the user wanted starts.
func TestCodeStudioMissingBrowser(t *testing.T) {
	d := newCsToolsTest(t, map[string]string{
		"shop/package.json":   `{"name":"shop","scripts":{"dev":"vite"},"dependencies":{"vite":"^7.0.0"}}`,
		"seed/pyproject.toml": "[project]\nname = \"seed\"\ndependencies = [\"httpx\"]\n", "seed/main.py": "print(1)\n", "seed/requirements.txt": "httpx\n",
		"engine/Cargo.toml": "[package]\nname = \"engine\"\n", "engine/src/main.rs": "fn main() {}\n",
	})
	box := d.box
	d.step("packages are missing: the command is there to be read, and nothing runs yet", `async()=>{
		await kit.start('npm run dev');
		const bar=await lab.wait('the bar',kit.bar);
		return {ok:kit.command(bar)==='npm install'&&kit.keys(bar)==='install,anyway'&&/shop/.test(kit.flat(bar))&&!/sudo/.test(kit.flat(bar))&&!csInner('studioRuns')().length,text:kit.flat(bar),keys:kit.keys(bar)};
	}`)
	d.step("in a low dock the command and the button for it stand there whole", `async()=>{
		const dock=csRoot().querySelector('.cs-dock[data-dock="bottom"]'),before=dock.style.height,bar=kit.bar(),note=bar.closest('.cs-terminal-note');
		const edge=dock.getBoundingClientRect().height-dock.querySelector('.cs-dock-body').getBoundingClientRect().height;
		dock.style.height=dock.style.minHeight=dock.style.maxHeight=edge+170+'px';dock.style.flex='none';
		await csFrame();await csFrame();
		const inside=[...bar.querySelectorAll('.cs-missing-command,[data-key]')].every(part=>{const box=part.getBoundingClientRect(),room=note.getBoundingClientRect();return box.height>10&&box.top>=room.top-1&&box.bottom<=room.bottom+1;});
		const whole=note.scrollHeight<=note.clientHeight,host=getComputedStyle(note.parentElement.querySelector('.cs-terminal-host')).visibility;
		dock.style.minHeight=dock.style.maxHeight=dock.style.flex='';dock.style.height=before;
		await csFrame();
		return {ok:inside&&whole&&host==='hidden',inside,whole,host,room:[note.clientHeight,note.scrollHeight],edge};
	}`)
	d.started("before the click")
	d.step("the click starts a run that can be seen, once", `async()=>{
		const bar=kit.bar(),button=bar.querySelector('[data-key="install"]');button.click();button.click();
		await kit.phase(bar,'running');
		const run=csInner('activeRuns')()[0];
		return {ok:run.kind==='task'&&/shop$/.test(run.cwd)&&lab.names().length>=2&&kit.keys(bar)==='output',run,names:lab.names(),keys:kit.keys(bar)};
	}`)
	d.started("the installation", "npm install")
	d.put(map[string]string{"shop/node_modules/vite/package.json": "{}"})
	d.ends(0)
	d.step("afterwards the program the user wanted starts by itself", `async()=>{
		await lab.wait('its output',()=>lab.text()==='ready'&&csInner('activeRuns')().length===1);
		return {ok:!kit.bar()&&csInner('activeRuns')()[0].command==='npm run dev'};
	}`)
	d.started("the wish", "npm install", "npm run dev")

	d.step("Python goes into a folder of the project", `async()=>{
		await kit.start('python3 main.py');
		const bar=await lab.wait('the bar',kit.bar);
		const command=kit.command(bar);window.pythonBar=bar;
		// However narrow it is, no word of it is cut behind its hyphen.
		const line=bar.querySelector('.cs-missing-command'),words=[...line.querySelectorAll('.cs-word')],width=line.style.width;
		for(let room=90;room<420;room+=15){line.style.width=room+'px';if(words.filter(word=>word.textContent==='-m'||word.textContent==='-r').some(word=>word.offsetHeight>22||word.getClientRects().length!==1))return {ok:false,room};}
		line.style.width=width;
		if(!words.some(word=>word.textContent==='-r')||words.map(word=>word.textContent).join(' ')!==command)return {ok:false,words:words.map(word=>word.textContent)};
		kit.press(bar,'install');await kit.phase(bar,'running');
		return {ok:command.startsWith('python3 -m venv .venv && ')&&/requirements\.txt/.test(command)&&!/sudo/.test(command),command};
	}`)
	d.ends(1)
	d.step("when that fails the bar says so and leads to the output", `async()=>{
		// The output of the installation is in front, and the bar stays in the row of the program.
		const bar=pythonBar;await kit.phase(bar,'failed');
		const text=kit.flat(bar),keys=kit.keys(bar);
		kit.press(bar,'output');await lab.wait('the output',()=>lab.text().includes('installing'));
		return {ok:keys==='install,output,anyway'&&/1/.test(text),text,keys};
	}`)
	d.started("nothing goes on after a failure", "npm install", "npm run dev", "python3 -m venv")
	d.step("closed in the middle", `async()=>{
		await kit.start('python3 main.py');
		const bar=await lab.wait('the bar',kit.bar);
		kit.press(bar,'install');await kit.phase(bar,'running');
		bar.querySelector('.cs-missing-close').click();
		return {ok:!bar.isConnected&&csInner('activeRuns')().length===2};
	}`)
	d.put(map[string]string{"seed/.venv/pyvenv.cfg": "home = /usr/bin\n"})
	d.ends(0)
	d.step("the installation ends, and nobody starts what is not wanted any more", `async()=>{
		await lab.wait('its end',()=>csInner('activeRuns')().length===1);await lab.pause(500);
		return {ok:!kit.bar()&&csInner('activeRuns')()[0].command==='npm run dev'};
	}`)
	d.started("closed", "npm install", "npm run dev", "python3 -m venv", "python3 -m venv")

	d.runs.program("cargo run", csProgram{Steps: []csStep{{Out: "bash: line 1: cargo: command not found\r\n"}, {End: true, Exit: 127, Code: "command_not_found"}}})
	d.step("a command that was not found: What is missing? leads to Rust", `async()=>{
		await kit.start('cargo run');
		await lab.wait('its end',()=>csRunScreen()?.screen.run?.exit_code===127&&lab.below());
		const help=await lab.wait('What is missing?',()=>csRunScreen().screen.pane.querySelector('[data-run-action="tools"]'));
		help.click();
		const bar=await lab.wait('the bar',kit.bar),command=kit.command(bar),text=kit.flat(bar);
		kit.press(bar,'install');await kit.phase(bar,'running');
		return {ok:/sha256sum --check/.test(command)&&/--profile minimal --component rustfmt,clippy/.test(command)&&!/sudo/.test(command)&&/MB/.test(text),text};
	}`)
	box.tools(func(projects *csProjects) { projects.tools["cargo"] = true })
	d.runs.program("cargo run", csProgram{Steps: []csStep{{Out: "engine runs\r\n"}}})
	d.ends(0)
	d.step("with Rust there, the program starts again", `async()=>{await lab.wait('its output',()=>lab.text()==='engine runs');return {ok:!kit.bar()};}`)

	d.step("no browser errors", csNoOtherErrors)
}

// The wish belongs to the window and the workspace in which the button was pressed.
func TestCodeStudioMissingWindowsBrowser(t *testing.T) {
	d := newCsToolsTest(t, map[string]string{
		"blog/package.json": `{"name":"blog","scripts":{"preview":"vite preview"},"dependencies":{"vite":"^7.0.0"}}`,
		"docs/package.json": `{"name":"docs","scripts":{"start":"vite"},"dependencies":{"vite":"^7.0.0"}}`,
	})
	d.step("two windows want the same", `async()=>{
		await kit.start('npm run preview');
		window.first=csState();window.firstBar=await lab.wait('the bar',kit.bar);
		codeStudioTest.openApp('code-studio',{path:'/workspace/blog/package.json',forceNew:true});
		await lab.wait('the second window',()=>csState()!==first&&csState()?.booted&&csInner('runEntries')().some(e=>e.command==='npm run preview'));
		await kit.start('npm run preview');
		const bar=await lab.wait('its bar',kit.bar);
		kit.press(bar,'install');await kit.phase(bar,'running');await kit.phase(firstBar,'running');
		return {ok:bar!==firstBar&&kit.keys(firstBar)==='output',keys:kit.keys(firstBar)};
	}`)
	d.put(map[string]string{"blog/node_modules/vite/package.json": "{}"})
	d.ends(0)
	d.step("the program starts where the button was pressed, the other window only says that all is there", `async()=>{
		await kit.phase(firstBar,'there');
		await lab.wait('the program',()=>csInner('activeRuns')().some(run=>run.command==='npm run preview'));await lab.pause(400);
		const count=csInner('activeRuns')().filter(run=>run.command==='npm run preview').length,second=csState().windowId;
		codeStudioTest.closeWindow(second);
		await lab.wait('one window',()=>CodeStudioApp.instances.size===1);
		return {ok:count===1&&kit.keys(firstBar)==='go',count,keys:kit.keys(firstBar)};
	}`)
	all := len(d.runs.commands())
	d.step("a workspace that changes in the middle", `async()=>{
		await kit.start('npm run start');
		const bar=await lab.wait('the bar',()=>kit.bar()!==firstBar&&kit.bar());
		kit.press(bar,'install');await kit.phase(bar,'running');
		await CodeStudioApp.command('switchWorkspace',['ws-1',{connected:true,workspace:{id:'ws-1',kind:'ssh',device_name:'Build box',host:'10.0.0.5',port:22,user:'dev',root:'/home/dev',capabilities:{git:true,grep:true,lsp:{}}}}]);
		await lab.wait('the other workspace',()=>csState().workspaceId==='ws-1');
		return {ok:!document.querySelector('.cs-missing')};
	}`)
	d.ends(0)
	d.step("starts nothing there", `async()=>{await lab.pause(900);return {ok:csState().workspaceId==='ws-1'&&!csInner('activeRuns')().length};}`)
	if got := d.runs.commands()[all:]; len(got) != 1 || got[0] != "npm install" {
		t.Fatalf("after the change of the workspace: %q", got)
	}
	d.step("no browser errors", csNoOtherErrors)
}

// A project can be several things at once. Only the command that needs the packages waits for them, and "Start anyway" is said once.
func TestCodeStudioMissingCommandBrowser(t *testing.T) {
	d := newCsToolsTest(t, map[string]string{
		"both/go.mod": "module example.com/both\n\ngo 1.27\n", "both/main.go": "package main\n\nfunc main() {}\n", "both/Makefile": "seed:\n\techo seed\n",
		"both/package.json": `{"name":"both","scripts":{"dev":"vite"},"dependencies":{"vite":"^7.0.0"}}`,
	})
	d.runs.program("go run", csProgram{Steps: []csStep{{Out: "go runs\r\n"}, {End: true}}})
	d.runs.program("make seed", csProgram{Steps: []csStep{{Out: "seeded\r\n"}, {End: true}}})
	d.runs.program("npm run", csProgram{Steps: []csStep{{Out: "without packages\r\n"}, {End: true, Exit: 1}}})
	d.step("Go and make start at once beside a package.json", `async()=>{
		await kit.start('go run .');await lab.wait('its output',()=>lab.text().includes('go runs'));const first=!!kit.bar();
		await kit.start('make seed');await lab.wait('its output',()=>lab.text().includes('seeded'));
		return {ok:!first&&!kit.bar()};
	}`)
	d.started("no question", "go run .", "make seed")
	d.step("npm asks, and starts without the packages when that is wanted", `async()=>{
		await kit.start('npm run dev');
		kit.press(await lab.wait('the bar',kit.bar),'anyway');
		await lab.wait('its end',()=>csRunScreen().screen.run?.exit_code===1);
		return {ok:!kit.bar()};
	}`)
	d.started("anyway", "go run .", "make seed", "npm run dev")
	d.step("the same entry does not ask again", `async()=>{
		const first=csRunScreen().screen.run.id; // it leaves the list as soon as the next one is there
		await kit.start('npm run dev');
		await lab.wait('a second run',()=>csInner('studioRuns')().some(run=>run.command==='npm run dev'&&run.id!==first)||kit.bar());
		return {ok:!kit.bar(),bar:kit.flat(kit.bar())};
	}`)
	d.started("remembered", "go run .", "make seed", "npm run dev", "npm run dev")
	d.put(map[string]string{"both/package.json": `{"name":"both","scripts":{"dev":"vite --host"},"dependencies":{"vite":"^7.0.0"}}`})
	d.step("until the project file changes", `async()=>{
		await csInner('refreshProjects')({wait:true});await kit.start('npm run dev');
		const bar=await lab.wait('the bar',kit.bar);
		return {ok:kit.keys(bar)==='install,anyway',keys:kit.keys(bar)};
	}`)
	d.started("changed", "go run .", "make seed", "npm run dev", "npm run dev")
	d.step("no browser errors", csNoOtherErrors)
}

func TestCodeStudioToolsBrowser(t *testing.T) {
	d := newCsToolsTest(t, map[string]string{"engine/Cargo.toml": "[package]\nname = \"engine\"\n", "engine/src/main.rs": "fn main() {}\n", "shop/package.json": "{}"})
	box := d.box
	box.tools(func(projects *csProjects) { projects.tools["cargo"] = false; projects.noNetwork = true })
	d.step("the tab says what the project needs first, then what there is", `async()=>{
		await CodeStudioApp.openFile('/workspace/engine/Cargo.toml',true);
		await lab.wait('the project',()=>csInner('activeProject')()?.dir==='engine');
		await csInner('checkTools')();await csInner('readContainerStatus')();
		lab.command('tools-show');
		const need=await lab.wait('the needs',()=>kit.row('cargo','.cs-tools-project'));
		const go=kit.row('go'),words=kit.flat(go);
		const parts=[...kit.tab().querySelectorAll('.cs-tools-project,.cs-tools-groups > section')].map(s=>kit.flat(s.querySelector('h3')));
		go.querySelector('.cs-tools-example').click();
		await lab.wait('the copy',()=>dockClip.text==='go run .');
		return {ok:need.dataset.there==='false'&&go.dataset.there==='true'&&!!go.querySelector('.cs-tools-sign svg')&&words.length>40&&parts.length===6&&lab.get('.cs-tools-for select').value==='engine',words,parts};
	}`)
	d.step("without a network it says that first", `()=>{
		const bar=kit.row('cargo','.cs-tools-project').querySelector('.cs-missing');
		return {ok:kit.keys(bar)==='settings'&&bar.querySelector('.cs-missing-text').textContent===kit.tr('missingOffline','The workspace has no network access.'),text:kit.flat(bar)};
	}`)
	box.tools(func(projects *csProjects) { projects.tools["cargo"] = true; projects.noNetwork = false })
	_, _, before := box.count()
	d.step("looking again finds what has been installed in the meantime", `async()=>{
		const again=lab.get('[data-tools-check]');again.click();again.click();
		await lab.wait('the row',()=>kit.row('cargo','.cs-tools-project')?.dataset.there==='true');
		return {ok:!kit.row('cargo','.cs-tools-project').querySelector('.cs-missing')};
	}`)
	if _, _, asked := box.count(); asked != before+1 {
		t.Fatalf("two clicks looked %d times", asked-before)
	}

	box.tools(func(projects *csProjects) { projects.noContainer = true })
	d.step("a workspace that sleeps is said and not woken", `async()=>{
		lab.get('[data-tools-check]').click();
		const button=await lab.wait('the page',()=>lab.get('.cs-tools-state [data-tools-action="start"]'));
		return {ok:!lab.all('.cs-tools-row').length&&kit.flat(lab.get('.cs-tools-state')).includes(kit.tr('toolsAsleep','The workspace is asleep')),button:kit.flat(button)};
	}`)
	if starts, _, _ := box.count(); starts != 0 {
		t.Fatalf("looking at the tools has started the container %d times", starts)
	}
	d.step("until the user starts it", `async()=>{lab.get('.cs-tools-state [data-tools-action="start"]').click();await lab.wait('the tools',()=>kit.row('go'));return {ok:!lab.get('.cs-tools-state').textContent.trim()};}`)
	if starts, _, _ := box.count(); starts != 1 {
		t.Fatalf("started %d times", starts)
	}

	d.runs.program("sleep", csProgram{Steps: []csStep{{Out: "up\r\n"}}})
	d.step("two programs run", `async()=>{
		for(const name of ['one','two'])await csInner('launchRun')({name,kind:'run',command:'sleep '+name,dir:'',entry:''},{packages:false});
		lab.command('tools-show');
		return {ok:csInner('activeRuns')().length===2};
	}`)
	box.tools(func(projects *csProjects) {
		projects.imageOutdated = true
		projects.tools["dlv"], projects.tools["debugpy"], projects.tools["js_debug"] = false, false, false
	})
	d.step("an older image: it says what is missing, and has no button while there is nothing newer", `async()=>{
		lab.get('[data-tools-check]').click();
		const card=await lab.wait('the card',()=>lab.get('.cs-tools-old')),button=card.querySelector('.cs-btn');
		return {ok:card.innerText.includes(kit.tr('renewOld','This workspace uses an older image. The debuggers are missing.'))&&!csShown(button)};
	}`)
	box.set(func() { box.available = true })
	d.step("the newer image has come", `async()=>{
		await lab.wait('the end of the look',()=>lab.get('[data-tools-check]').getAttribute('aria-disabled')!=='true');
		// The button comes with the news, without another look at the tools.
		await csInner('readContainerStatus')();
		const button=await lab.wait('the button',()=>{const b=lab.get('.cs-tools-old .cs-btn');return csShown(b)&&b;});
		// What the page knows can be old: then it asks the server before it says no.
		csState().containerInfo.update_available=false;
		button.focus();button.click();
		const ask=await lab.wait('the question',()=>document.querySelector('.cs-ask'));
		const count=csInner('activeRuns')().length,text=kit.flat(ask);
		return {ok:document.activeElement.dataset.choice==='cancel'&&/\/workspace/.test(text)&&count===2&&text.includes(kit.tr('renewEnds','{{count}} running programs are ended.',{count})),text,count};
	}`)
	d.key(input.Enter)
	d.step("Enter does not agree", `async()=>{await lab.wait('the end',()=>!document.querySelector('.cs-ask'));return {ok:document.activeElement===lab.get('.cs-tools-old .cs-btn')};}`)
	box.set(func() { box.available = false })
	d.step("a newer image that has gone meanwhile", `async()=>{
		csState().containerInfo.update_available=false;
		lab.get('.cs-tools-old .cs-btn').click();
		const notice=await lab.wait('the notice',kit.notice);kit.quiet();
		return {ok:notice.includes(kit.tr('renewNothing','Docker has no newer image'))&&!document.querySelector('.cs-ask'),notice};
	}`)
	box.set(func() { box.available = true })
	d.step("and back", `async()=>{await csInner('readContainerStatus')();await lab.wait('the button',()=>csShown(lab.get('.cs-tools-old .cs-btn')));return {ok:true};}`)
	if _, jobs, _ := box.count(); jobs != 0 {
		t.Fatal("the container was renewed without a yes")
	}
	box.set(func() { box.refuse = http.StatusForbidden })
	agree := `async()=>{
		lab.get('.cs-tools-old .cs-btn').click();
		(await lab.wait('the question',()=>document.querySelector('.cs-ask'))).querySelector('[data-choice="renew"]').click();`
	d.step("who may not is told so", agree+`
		const notice=await lab.wait('the notice',kit.notice),ok=notice.includes(kit.tr('containerAskAdmin','Only an administrator of AuraGo may do that.'));
		kit.quiet();return {ok,notice};
	}`)
	d.step("the renewal is said in words, here and in the status bar", agree+`
		const card=()=>kit.flat(lab.get('.cs-tools-old'));
		await lab.wait('the words',()=>card().includes(kit.tr('renewRuns','The workspace is being renewed.')));
		const status=()=>[...csRoot().querySelectorAll('.cs-status-item')].map(kit.flat).join('|');
		await lab.wait('the status bar',()=>status().includes(kit.tr('renewShort','Workspace is being renewed')));
		return {ok:!csShown(lab.get('.cs-tools-old .cs-btn')),card:card()};
	}`)
	box.set(func() { box.need = "busy" })
	d.step("a connection that breaks meanwhile hears that the container is away", `async()=>{
		const {need}=await csInner('askContainer')();
		return {ok:need==='busy'&&csInner('containerIsAway')(),need};
	}`)
	box.set(func() {
		box.available, box.need = false, ""
		box.job = map[string]any{"kind": "update", "state": "done", "started_at": "2026-12-25T10:00:00Z", "ended_at": "2026-12-25T10:02:00Z", "message_code": "workspace_renewed"}
	})
	box.tools(func(projects *csProjects) {
		projects.imageOutdated = false
		projects.tools["dlv"], projects.tools["debugpy"], projects.tools["js_debug"], projects.tools["cargo"] = true, true, true, false
	})
	d.step("and its end, with the tools of the new container", `async()=>{
		const notice=await lab.wait('the notice',()=>{const n=kit.notice();return n.includes(kit.tr('renewDone','The workspace has been renewed.'))&&n;});
		await csWait(()=>!lab.get('.cs-tools-old')&&kit.row('dlv').dataset.there==='true'&&kit.row('cargo').dataset.there==='false',12000);
		return {ok:!csRoot().querySelector('.cs-status-item .cs-loader')&&!csInner('containerIsAway')(),notice,away:csInner('containerIsAway')()};
	}`)
	if _, jobs, _ := box.count(); jobs != 1 {
		t.Fatalf("the container was renewed %d times", jobs)
	}
	d.step("no browser errors", csNoOtherErrors)
}
