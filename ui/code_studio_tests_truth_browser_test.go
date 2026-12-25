package ui

import (
	"fmt"
	"os"
	"strings"
	"testing"
	"time"
)

const codeStudioTruthLab = `()=>{
	lab.run=async()=>{await lab.press('all');await lab.wait('the start',()=>csInner('testsAreRunning')());await lab.over();};
	lab.says=(key,english,params)=>csInner('tr')(key,english,params);
	lab.startRow=()=>csInner('testStartRow')();
	lab.one=name=>csInner('runTestNode')(lab.node(name));
	return true;
}`

// What is said about a run of tests is true: a failure is never covered by a later pass, the end of the tool and the list agree,
// and what nobody has looked at again stays a problem. The rules one by one: test-model.test.cjs.
func TestCodeStudioTestsTellTheTruthBrowser(t *testing.T) {
	recorded, err := os.ReadFile("testdata/code-studio-tests/go-all.txt")
	if err != nil {
		t.Fatal(err)
	}
	d := newCodeStudioTests(t, csOrbit(t))
	d.page.MustEval(codeStudioTruthLab)
	const api = "example.com/orbit/internal/api"
	const all = "go test -json ./..."

	// The same test three times: go test -count=3, a package beside its _test twin, a retry.
	d.runs.program(all, csPrints(csGoLines(api, "ok TestCount", "no TestCount 12 got 2, want 3", "ok TestCount"), 1, 10*time.Millisecond, 1))
	d.step("one of three runs of a test has failed, and no later one covers it", `async()=>{
		await lab.run();
		const node=lab.node('TestCount');
		csInner('showTestResult')(node.key);
		const page=await lab.wait('its page',()=>/got 2, want 3/.test(lab.flat(lab.result()))&&lab.flat(lab.result()));
		return {ok:lab.stands('TestCount')==='failed'&&lab.counts().failed===1&&lab.counts().passed===0&&page.includes(lab.says('codeStudio.testRunsFailed','{{failed}} of {{count}} runs failed.',{failed:1,count:3}))&&/1/.test(lab.status()),
			page,status:lab.status(),c:lab.counts()};
	}`)

	// Everything in the list has passed, and the tool ended with a failure.
	passes := csGoLines(api, "ok TestCount", "ok TestParallel", "ok TestPrints")
	d.runs.program(all, csPrints(passes, 1, 10*time.Millisecond, 1))
	d.step("a tool that ends with a failure is never green, whatever its list says", `async()=>{
		await lab.run();
		const title=lab.says('codeStudio.testRunRed','The run failed, but no test did');
		await lab.wait('the reason',()=>lab.result().querySelector('h3').textContent===title);
		const c=lab.counts(),status=lab.status(),icon=document.querySelector('[data-status-item="tests"] [data-icon]')?.dataset.icon||'';
		return {ok:c.passed===3&&c.failed===0&&c.errors===1&&lab.book().model.stateOf(lab.book().model.roots()[0])==='failed'&&lab.rows()[0]===title
			&&status.includes('3')&&!status.includes(lab.says('codeStudio.testsBroken','Tests did not run'))&&/1/.test(lab.flat(lab.result())),c,status,icon,rows:lab.rows().slice(0,2),page:lab.flat(lab.result())};
	}`)
	d.step("and the start page says the same", `()=>{const row=lab.startRow();return {ok:/3/.test(row.detail)&&row.tone==='danger'&&!/green/.test(row.detail),row:[row.detail,row.tone]};}`)

	// More than the server keeps. What failed stood in the part that is gone.
	var noise strings.Builder
	for line := 0; noise.Len() < csRunRing+200<<10; line++ {
		fmt.Fprintf(&noise, `{"Time":"2026-12-25T10:00:00Z","Action":"output","Package":%q,"Test":"TestPrints","Output":"line %d of a test that has a lot to say\n"}`+"\n", api, line)
	}
	d.runs.program(all, csPrints(csGoLines(api, "no TestCountFails 12 got 2, want 3")+noise.String()+passes, 1, 10*time.Millisecond, 1))
	d.step("a run with a lot of output", `async()=>{await lab.run();return {ok:true};}`)
	d.testsAgain()
	d.page.MustEval(codeStudioTruthLab)
	d.step("a run whose failure is in the lost part of the output says that, and does not send Aura to look for it", `async()=>{
		const title=csInner('tr')('codeStudio.testOutputMissing','Failed, and a part of the output is missing');
		await lab.wait('the reason',()=>{if(!lab.front())lab.command('tests-results');return lab.result()?.querySelector('h3')?.textContent===title;}).catch(()=>{});
		const page=lab.flat(lab.result()),buttons=[...lab.result().querySelectorAll('button')].filter(csShown).map(b=>b.getAttribute('aria-label')||b.textContent);
		return {ok:page.includes(title)&&!buttons.some(b=>/Aura/.test(b))&&buttons.length>0&&lab.counts().passed>0,page:page.slice(0,300),buttons,c:lab.counts(),status:lab.status()};
	}`)

	d.runs.program(all, csPrints(noise.String()+passes, 1, 10*time.Millisecond, 0))
	d.step("another one, that has passed", `async()=>{await lab.run();return {ok:true};}`)
	d.testsAgain()
	d.page.MustEval(codeStudioTruthLab)
	d.step("is incomplete, neither green nor a failure", `async()=>{
		await lab.wait('the word below',()=>lab.status().includes(lab.says('codeStudio.testsIncompleteShort','Tests incomplete')));
		const c=lab.counts();
		return {ok:c.errors===0&&c.failed===0&&c.passed===3&&lab.startRow().tone!=='success',c,row:[lab.startRow().detail,lab.startRow().tone]};
	}`)

	// What does not compile in one package is not answered by a run of another one.
	d.runs.program(all, csPrints(string(recorded), 1, 10*time.Millisecond, 1))
	d.step("all of them, with two packages that do not compile", `async()=>{
		await lab.press('all');await lab.wait('the start',()=>csInner('testsAreRunning')());await lab.over();
		return {ok:lab.problems().length===3,problems:lab.problems()};
	}`)
	one := strings.Replace(csGoLines("example.com/orbit/internal/compare", "ok TestAssertTrue"), "many_test", "compare_test", 1)
	d.runs.program("^TestAssertTrue$", csPrints(one, 1, 10*time.Millisecond, 0))
	d.step("a test of another package that passes takes no problem away", `async()=>{
		await lab.one('TestAssertTrue');
		await lab.over();
		const status=lab.status();
		return {ok:lab.stands('TestAssertTrue')==='passed'&&lab.problems().length===3&&lab.counts().errors===4&&lab.book().model.stateOf(lab.book().model.roots()[0])==='failed',problems:lab.problems(),c:lab.counts(),status};
	}`)
	fixed := csGoLines("example.com/orbit/internal/broken", "ok TestBroken", "ok TestNeverRuns")
	d.runs.program("internal/broken", csPrints(fixed, 1, 10*time.Millisecond, 0))
	d.step("a run of the package itself does", `async()=>{
		await lab.one('TestBroken');
		await lab.over();
		return {ok:lab.stands('TestBroken')==='passed'&&lab.problems().length===1&&/vet/.test(lab.problems()[0].file),problems:lab.problems()};
	}`)
	d.step("no browser errors", `()=>({ok:window.fixtureErrors.length===0,errors:window.fixtureErrors})`)
}
