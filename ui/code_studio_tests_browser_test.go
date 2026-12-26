package ui

import (
	"encoding/json"
	"fmt"
	"net/http"
	"os"
	"path"
	"regexp"
	"slices"
	"sort"
	"strconv"
	"strings"
	"testing"
	"time"

	"github.com/go-rod/rod/lib/input"
	"github.com/go-rod/rod/lib/proto"
)

// The tests of a project in a real browser. What the tools print comes from testdata/code-studio-tests, see its README. How it
// is read: test-*.test.cjs beside the parts of the studio.

// csTestSearch answers /search as AuraGo does: whole lines, sorted, the names after include, and cut off at limit. The one of
// the fixture is made for the search view.
type csTestSearch struct{ backend *codeStudioFixtureBackend }

func (s *csTestSearch) over(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		q := r.URL.Query()
		if s.backend == nil || r.URL.Path != "/api/code-studio/search" || q.Get("include") == "" {
			next.ServeHTTP(w, r)
			return
		}
		pattern, err := regexp.Compile(q.Get("q"))
		if err != nil {
			w.WriteHeader(http.StatusBadRequest)
			_ = json.NewEncoder(w).Encode(map[string]string{"error": err.Error()})
			return
		}
		limit, _ := strconv.Atoi(q.Get("limit"))
		s.backend.mu.Lock()
		defer s.backend.mu.Unlock()
		files := make([]string, 0, len(s.backend.files))
		for file := range s.backend.files {
			if fits, _ := path.Match(q.Get("include"), path.Base(file)); fits {
				files = append(files, file)
			}
		}
		sort.Strings(files)
		results, truncated := []map[string]any{}, false
		for _, file := range files {
			for at, line := range strings.Split(s.backend.files[file], "\n") {
				if !pattern.MatchString(line) {
					continue
				}
				if truncated = len(results) == limit; truncated {
					break
				}
				results = append(results, map[string]any{"path": file, "line": at + 1, "preview": line})
			}
		}
		w.Header().Set("Content-Type", "application/json")
		_ = json.NewEncoder(w).Encode(map[string]any{"status": "ok", "results": results, "truncated": truncated})
	})
}

const codeStudioTestsLab = `()=>{
	const get=s=>csRoot().querySelector(s),all=s=>[...csRoot().querySelectorAll(s)];
	const flat=e=>e?e.innerText.replace(/\s*\n+\s*/g,' | ').trim():'';
	const book=()=>csInner('testBook')();
	const each=run=>{const go=node=>{run(node);node.children.forEach(go);};book().model.roots().forEach(go);};
	Object.assign(lab,{
		flat,book,word:(key,english)=>csInner('tr')(key,english),
		// The first test or file with this name.
		node(name){let found=null;each(n=>{if(!found&&(n.name===name||n.name.endsWith('/'+name)))found=n;});return found;},
		stands:name=>book().model.stateOf(lab.node(name)),
		states(){const out={};each(n=>{if(n.kind==='test')out[n.key.split('\n').pop()]=book().model.stateOf(n);});return out;},
		counts:()=>book().model.counts(),
		// A second click on the same button right behind the first one is taken for a double click.
		press:async id=>{if(lab.pressed===id)await lab.pause(600);lab.pressed=id;return lab.wait('the button '+id,()=>{const button=get('.cs-tests [data-tests-run="'+id+'"]');return button.getAttribute('aria-disabled')!=='true'&&(button.click(),true);});},
		over:()=>lab.wait('the end of the tests',()=>!csInner('testsAreRunning')()&&!book().drawing).catch(err=>{throw Error(err.message+': '+JSON.stringify([lab.counts(),csInner('studioRuns')().map(r=>[r.id,r.state,r.stopping]),!!book().wish,!!book().drawing]));}),
		row:name=>all('.cs-test').find(row=>row.querySelector('.cs-test-name').textContent===name),
		rows:()=>all('.cs-test').map(row=>row.querySelector('.cs-test-name').textContent),
		result:()=>get('.cs-result'),side:id=>get('.cs-result-side[data-side="'+id+'"]'),
		tab:()=>csInner('activeTab')(),view:()=>csInner('focusedEditorView')(lab.tab()),
		line(){const s=lab.view().state;return s.doc.lineAt(s.selection.main.head).number;},
		// The words behind the lines that failed, with the line they stand at.
		words:()=>all('.cs-test-line').map(e=>[lab.view().state.doc.lineAt(lab.view().posAtDOM(e)).number,e.textContent,e.classList.contains('is-old')]),
		lensAt:name=>all('.cs-lens-item').find(e=>e.textContent.includes(name)),
		status:()=>flat(document.querySelector('[data-status-item="tests"]')),
		problems:()=>csState().problems,
		front:()=>csInner('viewIsVisible')('test-results')
	});
	return true;
}`

// newCodeStudioTests opens the studio on a workspace with only these files.
func newCodeStudioTests(t *testing.T, files map[string]string) codeStudioDockTest {
	t.Helper()
	search := &csTestSearch{}
	d := newCodeStudioDockOver(t, search.over)
	d.backend.mu.Lock()
	clear(d.backend.files)
	clear(d.backend.dirs)
	d.backend.dirs["/workspace"] = true
	for file, text := range files {
		d.backend.put("/workspace/"+file, text)
	}
	search.backend = d.backend
	d.backend.mu.Unlock()
	d.page.MustEval(`()=>{localStorage.clear();sessionStorage.clear();}`)
	d.testsAgain()
	return d
}

// testsAgain loads the page anew.
func (d codeStudioDockTest) testsAgain() {
	d.page.MustReload().MustWaitLoad()
	d.page.MustEval(`async()=>{await fixtureReady;}`)
	d.page.MustEval(codeStudioDockLab)
	d.page.MustEval(codeStudioTestsLab)
	d.step("the tests are found", `async()=>{
		Object.assign(document.querySelector('.vd-window').style,{left:'0',top:'0',width:'100vw',height:'100vh'});
		dispatchEvent(new Event('resize'));
		await csWait(()=>csState()?.booted&&lab.book().isKnown&&lab.book().owners.length&&!lab.book().loading,20000);
		if(!csInner('viewIsVisible')('tests'))lab.command('tests-show');
		await lab.wait('the view',()=>lab.rows().length&&!lab.book().drawing);
		return {ok:true};
	}`)
}

func (d codeStudioDockTest) fileText(name string) string {
	d.backend.mu.Lock()
	defer d.backend.mu.Unlock()
	return d.backend.files["/workspace/"+name]
}

// csOrbit is the project behind the recording go-all.
func csOrbit(t *testing.T) map[string]string {
	t.Helper()
	data, err := os.ReadFile("testdata/code-studio-tests/sources.json")
	if err != nil {
		t.Fatal(err)
	}
	var sources map[string]struct{ Files map[string][]string }
	if err := json.Unmarshal(data, &sources); err != nil {
		t.Fatal(err)
	}
	files := map[string]string{"go.mod": "module example.com/orbit\n\ngo 1.27\n"}
	for name, lines := range sources["go-all"].Files {
		files[name] = strings.Join(lines, "\n")
	}
	return files
}

// csPrints is a program that prints text in so many parts and ends with exit.
func csPrints(text string, parts int, pause time.Duration, exit int) csProgram {
	lines := strings.SplitAfter(text, "\n")
	program := csProgram{}
	for part := range slices.Chunk(lines, max(1, (len(lines)+parts-1)/parts)) {
		program.Steps = append(program.Steps, csStep{After: pause, Out: strings.Join(part, "")})
	}
	program.Steps = append(program.Steps, csStep{After: pause, End: true, Exit: exit})
	return program
}

// csGoLines are the lines of go test -json for tests of one package: "ok TestA", "no TestB 12 what it says".
func csGoLines(pkg string, tests ...string) string {
	var out strings.Builder
	say := func(action, test, more string) {
		fmt.Fprintf(&out, `{"Time":"2026-12-25T10:00:00Z","Action":%q,"Package":%q`, action, pkg)
		if test != "" {
			fmt.Fprintf(&out, `,"Test":%q`, test)
		}
		out.WriteString(more + "}\n")
	}
	end := "pass"
	for _, line := range tests {
		words := strings.SplitN(line, " ", 4)
		name, result := words[1], map[string]string{"ok": "pass", "no": "fail"}[words[0]]
		say("run", name, "")
		if result == "fail" {
			end = "fail"
			text, _ := json.Marshal(fmt.Sprintf("    many_test.go:%s: %s\n", words[2], words[3]))
			say("output", name, `,"Output":`+string(text))
		}
		say(result, name, `,"Elapsed":0.01`)
	}
	say(end, "", `,"Elapsed":0.2`)
	return out.String()
}

func TestCodeStudioTestRunBrowser(t *testing.T) {
	recorded, err := os.ReadFile("testdata/code-studio-tests/go-all.txt")
	if err != nil {
		t.Fatal(err)
	}
	d := newCodeStudioTests(t, csOrbit(t))
	started := func(name string, want ...string) {
		t.Helper()
		if got := d.runs.commands(); !slices.Equal(got, want) {
			t.Fatalf("%s: started %q, want %q", name, got, want)
		}
	}
	const all = "go test -json ./..."
	d.runs.program("go test", csPrints(string(recorded), 5, 40*time.Millisecond, 1))

	d.step("before the first run nothing is green", `async()=>{
		await lab.wait('the tests in the status bar',()=>/39/.test(lab.status()));
		const c=lab.counts();
		return {ok:c.unknown===c.total&&c.total===39&&lab.rows().includes('TestCount')&&!lab.problems().length&&/39/.test(lab.status()),c,rows:lab.rows()};
	}`)
	d.step("two clicks start one run, and its results come in front without the keyboard", `async()=>{
		const button=lab.get('[data-tests-run="all"]');
		button.focus();button.click();button.click();
		await lab.wait('the view below',lab.front);
		await lab.over();
		const c=lab.counts();
		return {ok:c.passed===16&&c.failed===17&&c.errors===4&&c.skipped===2&&c.none===7&&document.activeElement===button,c,focus:document.activeElement.outerHTML.slice(0,120)};
	}`)
	started("all", all)
	d.step("what does not compile is an error with its place, and what failed is none", `()=>{
		const rows=lab.rows(),problems=lab.problems();
		return {ok:rows[0].startsWith('cannot use "three"')&&lab.stands('TestBroken')==='none'&&problems.length===3&&problems.every(p=>/broken|vet/.test(p.file)),rows:rows.slice(0,5),problems};
	}`)

	d.step("a test that failed leads to the line", `async()=>{
		const row=lab.row('TestAssertEqual');
		row.click();
		await lab.wait('the file',()=>lab.tab()?.view&&lab.words().length);
		await lab.wait('the line',()=>lab.line()===18);
		const shown=lab.result();
		const value=id=>lab.side(id).querySelector('pre').textContent;
		const at=e=>e.getBoundingClientRect().left;
		return {ok:/TestAssertEqual/.test(shown.querySelector('h3').textContent)&&value('expected')==='3'&&value('actual')==='2'&&at(lab.side('expected'))<at(lab.side('actual'))
			&&lab.words()[0][0]===18&&/2.*3/.test(lab.words()[0][1])&&lab.words()[0][1].length<=80,words:lab.words(),values:[value('expected'),value('actual')],at:[at(lab.side('expected')),at(lab.side('actual')),shown.offsetWidth],title:shown.querySelector('h3').textContent};
	}`)
	d.step("the words behind the line are not a part of the file", `()=>{
		const text=lab.view().state.doc.toString(),place=lab.get('.cs-test-line');
		return {ok:!lab.tab().modified&&!text.includes(place.textContent)&&place.getAttribute('aria-hidden')==='true'&&!place.closest('[aria-label]')?.getAttribute('aria-label')?.includes(place.textContent)};
	}`)
	d.step("a click on them shows the result", `async()=>{
		lab.command('panel-problems');
		await lab.wait('another view',()=>!lab.front());
		lab.get('.cs-test-line > span').click();
		await lab.wait('the result',()=>lab.front()&&/TestAssertEqual/.test(lab.result().querySelector('h3').textContent));
		return {ok:true};
	}`)
	d.step("a long value opens as a comparison of its own", `async()=>{
		csInner('showTestResult')(lab.node('TestDiff').key);
		const open=await lab.wait('the button',()=>[...lab.result().querySelectorAll('.cs-result-foot button')][0]);
		open.click();
		await lab.wait('the comparison',()=>/TestDiff/.test(lab.tab().title||lab.tab().name||'')||lab.get('.cs-diff'));
		await CodeStudioApp.openFile('/workspace/internal/compare/compare_test.go',true);
		await lab.wait('the file',()=>lab.words().length);
		return {ok:true};
	}`)

	d.step("an edit above moves the marks and makes them old", `async()=>{
		const view=lab.view(),before=lab.words();
		view.focus();
		view.dispatch({changes:{from:0,insert:'// one\n'},userEvent:'input.type'});
		const after=lab.words();
		await lab.wait('the row above the test',()=>lab.lensAt('TestAssertTrue'));
		return {ok:before[0][0]===18&&after[0][0]===19&&after.every(w=>w[2])&&before.every(w=>!w[2]),before,after};
	}`)
	one := strings.Replace(csGoLines("example.com/orbit/internal/compare", "ok TestAssertTrue"), "many_test", "compare_test", 1)
	d.runs.program("^TestAssertTrue$", csPrints(one, 1, 20*time.Millisecond, 0))
	d.step("the row above a test runs just this one, with what was typed", `async()=>{
		const before=lab.states();
		lab.lensAt('TestAssertTrue').click();
		await lab.wait('its result',()=>lab.stands('TestAssertTrue')==='passed');
		await lab.over();
		const after=lab.states(),changed=Object.keys(after).filter(id=>after[id]!==before[id]);
		await lab.wait('its line to be clean',()=>!lab.words().some(w=>w[0]===27));
		return {ok:changed.length===1&&/TestAssertTrue/.test(changed[0])&&!lab.tab().modified&&!!document.activeElement.closest('.cm-editor'),changed,words:lab.words()};
	}`)
	const alone = "go test -json -count=1 -run '^TestAssertTrue$' './internal/compare'"
	started("one", all, alone)
	if !strings.HasPrefix(d.fileText("internal/compare/compare_test.go"), "// one\n") {
		t.Fatal("the file was not saved before its test ran")
	}

	d.runs.program("^TestAssertEqual$", csProgram{}) // It says something when the test says so.
	d.key(input.ShiftLeft, input.F4)
	d.step("Shift+F4 runs what has failed", `async()=>{
		await lab.wait('the start',()=>csInner('activeRuns')().length===1);
		const waiting=Object.values(lab.states()).filter(s=>s==='waiting').length,rest=lab.stands('TestAssertTrue')+lab.stands('TestCount');
		return {ok:waiting>=15&&rest==='passedpassed',waiting,rest};
	}`)
	run, _ := d.runs.newest()
	d.runs.write(run.ID, csGoLines("example.com/orbit/internal/compare", "ok TestAssertEqual"))
	d.runs.change(func(run *csRun) { d.runs.finish(run, "exited", 1, "") })
	d.step("and what it does not name has no result", `async()=>{
		await lab.over();
		return {ok:lab.stands('TestAssertEqual')==='passed'&&lab.stands('TestRequireStruct')==='none'&&lab.stands('TestCount')==='passed',states:lab.states()};
	}`)
	if got := d.runs.commands(); len(got) != 3 || !strings.Contains(got[2], "^TestAssertEqual$") || strings.Contains(got[2], "TestAssertTrue") || strings.Contains(got[2], "TestCount$") {
		t.Fatalf("failed again: %q", got[2:])
	}

	d.step("no browser errors", `()=>({ok:window.fixtureErrors.length===0,errors:window.fixtureErrors})`)
}

// How a run of tests can end that says less than it should, and what is left of it after a reload.
func TestCodeStudioTestRunEndsBrowser(t *testing.T) {
	recorded, err := os.ReadFile("testdata/code-studio-tests/go-all.txt")
	if err != nil {
		t.Fatal(err)
	}
	d := newCodeStudioTests(t, csOrbit(t))
	d.runs.program("go test -json ./...", csPrints(string(recorded), 1, 10*time.Millisecond, 1))
	d.step("a run comes to its end", `async()=>{await lab.press('all');await lab.over();return {ok:lab.counts().failed===17&&lab.problems().length===3,c:lab.counts()};}`)

	// Two packages that do not compile, one test that has passed and one that has failed.
	begun := strings.SplitAfterN(string(recorded), "\n", 31)[:30]
	d.runs.program("go test -json ./...", csProgram{Steps: []csStep{{Out: strings.Join(begun, "")}}})
	d.step("a run that is stopped, however early, says so, and nothing it has not reached is green", `async()=>{
		await lab.press('all');
		await lab.wait('the first tests',()=>lab.stands('TestCountFails')==='failed'&&lab.stands('TestAssertTrue')==='waiting');
		await lab.press('stop');
		await lab.over();
		const c=lab.counts();
		return {ok:c.passed===1&&c.failed===1&&c.none>30&&c.passed+c.none+c.failed+c.skipped===c.total&&!!lab.flat(lab.get('.cs-tests-hints'))&&lab.get('.cs-tests [data-tests-run="stop"]').getAttribute('aria-disabled')==='true'&&lab.problems().length===3,
			c,problems:lab.problems(),hints:lab.flat(lab.get('.cs-tests-hints')),status:lab.status()};
	}`)

	d.runs.program("go test -json ./...", csPrints(string(recorded), 1, 10*time.Millisecond, 1))
	d.step("all of them once more", `async()=>{await lab.press('all');await lab.wait('the start',()=>csInner('testsAreRunning')());await lab.over();return {ok:lab.counts().failed===17,c:lab.counts()};}`)
	d.testsAgain()
	d.step("a reload has the results again, and opens nothing", `async()=>{
		await lab.wait('the results',()=>lab.counts().failed===17);
		const c=lab.counts();
		return {ok:c.passed===16&&c.none===7&&c.errors===4&&!csRoot().querySelector('.cs-notice'),c};
	}`)

	// More than the server keeps: 2 MB of one test, and the others before it.
	var noise strings.Builder
	for line := 0; noise.Len() < csRunRing+200<<10; line++ {
		fmt.Fprintf(&noise, `{"Time":"2026-12-25T10:00:00Z","Action":"output","Package":"example.com/orbit/internal/api","Test":"TestPrints","Output":"line %d of a test that has a lot to say\n"}`+"\n", line)
	}
	d.runs.program("go test -json ./...", csPrints(string(recorded)+noise.String()+csGoLines("example.com/orbit/internal/api", "ok TestPrints"), 1, 10*time.Millisecond, 1))
	d.step("a run with a lot of output", `async()=>{await lab.press('all');await lab.wait('the start',()=>csInner('testsAreRunning')());await lab.over();return {ok:true};}`)
	d.testsAgain()
	d.step("of which the beginning is gone, and nobody calls that green", `async()=>{
		await lab.wait('the results',()=>lab.counts().none>30&&lab.stands('TestPrints')==='passed'&&!lab.book().reading);
		await lab.wait('the word below',()=>lab.status().includes(lab.word('codeStudio.testsRestNotRead','output is missing')));
		return {ok:lab.counts().errors===1&&lab.flat(lab.get('.cs-tests-hints')).includes(lab.word('codeStudio.testsPartMissing','A part of the output is missing.')),c:lab.counts(),hints:lab.flat(lab.get('.cs-tests-hints'))};
	}`)

	d.runs.program("go test -json ./...", csPrints("sh: 1: go: not found\r\n", 1, 10*time.Millisecond, 127))
	d.step("a tool that is not there is said, with what helps", `async()=>{
		await lab.press('all');
		await lab.over();
		await lab.wait('the bar',()=>csShown(lab.result().querySelector('.cs-missing')));
		const c=lab.counts();
		return {ok:c.none===39&&!c.passed&&c.errors===1&&lab.result().querySelector('h3').textContent.startsWith('Go '),c,page:lab.flat(lab.result())};
	}`)

	d.backend.mu.Lock()
	d.backend.put("/workspace/beta/go.mod", "module example.com/beta\n\ngo 1.27\n")
	d.backend.put("/workspace/beta/beta_test.go", "package beta\n\nimport \"testing\"\n\nfunc TestBeta(t *testing.T) {}\n")
	d.backend.mu.Unlock()
	d.runs.program("go test -json ./...", csPrints(csGoLines("example.com/beta", "ok TestBeta"), 1, 10*time.Millisecond, 0))
	d.step("a project that was made a moment ago runs its tests at the first click", `async()=>{
		await csInner('refreshProjects')({wait:true});
		const project=csInner('studioProjects')().find(p=>p.dir==='beta');
		const early=[!!project,lab.book().owners.some(o=>o.dir==='beta')];
		await csInner('runTests')({project});
		await lab.over();
		const runs=lab.book().model.stateOf(lab.node('TestBeta'));
		// What was run just now stays in front, not the trouble of another project from before.
		csInner('showTestResult')();await csFrame();
		const shown=csState().testResults.shown, own=csInner('testRunKey')([...lab.book().last.values()].find(record=>record.key.includes('beta')));
		return {ok:early[0]&&!early[1]&&runs==='passed'&&lab.stands('TestCount')==='none'&&shown===own,early,runs,shown,own,c:lab.counts()};
	}`)
	d.step("no browser errors", `()=>({ok:window.fixtureErrors.length===0,errors:window.fixtureErrors})`)
}

func TestCodeStudioTestTreeBrowser(t *testing.T) {
	const packages, each = 50, 100
	files := map[string]string{"go.mod": "module example.com/many\n\ngo 1.27\n"}
	var printed strings.Builder
	for p := range packages {
		var source strings.Builder
		source.WriteString("package many\n\nimport \"testing\"\n")
		results := make([]string, 0, each)
		for n := range each {
			name := fmt.Sprintf("Test%02dx%02d", p, n)
			fmt.Fprintf(&source, "\nfunc %s(t *testing.T) {\n\tcheck(t, %d)\n}\n", name, n)
			if n%10 == 3 {
				results = append(results, fmt.Sprintf("no %s %d got %d, want 0", name, 6+n*4, n))
			} else {
				results = append(results, "ok "+name)
			}
		}
		files[fmt.Sprintf("pkg%02d/many_test.go", p)] = source.String()
		printed.WriteString(csGoLines(fmt.Sprintf("example.com/many/pkg%02d", p), results...))
	}
	d := newCodeStudioTests(t, files)

	d.step("many tests begin closed", `()=>({ok:lab.counts().total===5000&&lab.rows().length===50,total:lab.counts().total,rows:lab.rows().length})`)
	d.step("the keyboard is in the list", `()=>{lab.all('.cs-test')[0].focus();return {ok:document.activeElement.getAttribute('aria-expanded')==='false'};}`)
	d.key(input.ArrowRight)
	d.key(input.ArrowDown)
	d.key(input.ArrowDown)
	d.step("Right opens a file, and Down goes into it", `()=>({ok:document.activeElement.querySelector('.cs-test-name').textContent==='Test00x01'&&document.activeElement.getAttribute('aria-level')==='2',at:lab.flat(document.activeElement)})`)
	d.key(input.Enter)
	d.step("Enter opens the test", `async()=>{
		await lab.wait('the line',()=>lab.tab()?.path==='/workspace/pkg00/many_test.go'&&lab.view()&&lab.line()===9);
		return {ok:!!document.activeElement.closest('.cm-editor')};
	}`)
	d.step("back in the list", `()=>{lab.row('Test00x01').focus();return {ok:true};}`)
	d.key(input.ArrowLeft)
	d.step("Left goes to the file", `()=>({ok:document.activeElement.getAttribute('aria-expanded')==='true'})`)
	d.key(input.ArrowLeft)
	d.step("and closes it", `()=>({ok:document.activeElement.getAttribute('aria-expanded')==='false'&&lab.rows().length===50})`)

	d.step("the filter finds tests in closed files, and what was open is as before without it", `async()=>{
		const input=lab.get('[data-tests-filter]');
		lab.type(input,'49x3');
		await lab.wait('the hits',()=>lab.rows().length===11);
		const marked=lab.get('.cs-test mark').textContent;
		lab.type(input,'nothing like this');
		await lab.wait('a sentence',()=>csShown(lab.get('[data-tests-empty] button')));
		lab.get('[data-tests-empty] button').click();
		await lab.wait('all files',()=>lab.rows().length===50);
		return {ok:marked==='49x3'&&!input.value&&!!document.activeElement.closest('.cs-tests-list'),marked};
	}`)

	d.runs.program("go test", csPrints(printed.String(), 40, 50*time.Millisecond, 1))
	d.step("while 5,000 results come in, the list stays where it is and typing goes on", `async()=>{
		csInner('foldTest')(lab.node('pkg00/many_test.go'),true);
		const scroller=lab.get('.cs-tests-scroll'),sum=lab.get('.cs-tests-sum');
		await lab.wait('its tests',()=>lab.row('Test00x08'));
		scroller.scrollTop=5*lab.row('Test00x08').offsetHeight;
		await lab.pause(100);
		const edge=scroller.getBoundingClientRect().top;
		const first=()=>{const row=lab.all('.cs-test').find(r=>r.getBoundingClientRect().top>=edge-1);return row.dataset.key+' '+Math.round(row.getBoundingClientRect().top);};
		const at=first(),moved=new Set(),view=lab.view();
		let drawn=0;
		new MutationObserver(()=>{drawn++;}).observe(sum,{subtree:true,childList:true,characterData:true});
		view.focus();
		const begun=performance.now();
		lab.command('tests-all');
		let slowest=0;
		for(let n=0;n<20||csInner('testsAreRunning')();n++){
			const from=performance.now();
			view.dispatch({changes:{from:view.state.selection.main.head,insert:' '},userEvent:'input.type'});
			await new Promise(requestAnimationFrame);
			slowest=Math.max(slowest,performance.now()-from);
			if(first()!==at)moved.add(first());
			await lab.pause(30);
		}
		const took=performance.now()-begun;
		await lab.over();
		const c=lab.counts();
		return {ok:c.passed===4500&&c.failed===500&&!moved.size&&!!document.activeElement.closest('.cm-editor')&&drawn<=took/100+20&&slowest<1000&&lab.rows().length<150,c,at,moved:[...moved],drawn,took,slowest,rows:lab.rows().length};
	}`)
	d.step("only the failed ones", `async()=>{
		lab.get('[data-tests-failed="1"]').click();
		await lab.wait('the failures',()=>lab.row('Test00x03')&&!lab.row('Test00x02'));
		lab.get('[data-tests-failed=""]').click();
		await lab.wait('the others',()=>lab.row('Test00x02'));
		return {ok:true};
	}`)

	d.runs.program("'./pkg00'", csPrints(csGoLines("example.com/many/pkg00", "ok Test00x03"), 1, 20*time.Millisecond, 0))
	d.step("tests with every save open nothing and take nothing", `async()=>{
		lab.command('tests-on-save');
		lab.command('panel-problems');
		await lab.wait('another view',()=>!lab.front());
		const view=lab.view();
		view.focus();
		view.dispatch({changes:{from:0,insert:'// saved\n'},userEvent:'input.type'});
		const before=csInner('studioRuns')().length;
		await lab.command('save');
		await lab.wait('its result',()=>lab.stands('Test00x03')==='passed'&&!csInner('testsAreRunning')());
		return {ok:!lab.front()&&!!document.activeElement.closest('.cm-editor')&&!document.querySelector('.cs-notice')&&csInner('studioRuns')().length>before-1&&lab.stands('Test01x03')==='failed'};
	}`)
	if got := d.runs.commands(); len(got) != 2 || !strings.HasSuffix(got[1], "'./pkg00'") {
		t.Fatalf("with a save: %.300q", got)
	}

	if err := (proto.EmulationSetTouchEmulationEnabled{Enabled: true}).Call(d.page); err != nil {
		t.Fatal(err)
	}
	d.page.MustSetViewport(390, 844, 1, true)
	d.step("a phone shows the list or a result", `async()=>{
		csInner('showTestResult')(lab.node('Test01x03').key);
		await lab.wait('the result',()=>csShown(lab.get('.cs-result'))&&!csShown(lab.get('.cs-results-side')));
		const sides=[lab.side('expected'),lab.side('actual')].map(e=>e.getBoundingClientRect());
		lab.get('.cs-result-back').click();
		await lab.wait('the list',()=>!csShown(lab.get('.cs-result'))&&csShown(lab.get('.cs-results-side')));
		return {ok:sides[1].top>=sides[0].bottom&&!!document.activeElement.closest('.cs-results-list'),sides};
	}`)
	d.step("no browser errors", `()=>({ok:window.fixtureErrors.length===0,errors:window.fixtureErrors})`)
}
