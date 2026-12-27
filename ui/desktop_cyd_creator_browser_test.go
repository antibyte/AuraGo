package ui

import (
	"encoding/json"
	"fmt"
	"io/fs"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"regexp"
	"strings"
	"testing"
	"time"

	"aurago/internal/desktop"
	"github.com/go-rod/rod"
	"github.com/go-rod/rod/lib/input"
	"github.com/go-rod/rod/lib/proto"
)

// TestDesktopCYDCreatorShellBrowser drives the CYD Creator shell (plan 4a) inside the real desktop
// shell against the in-memory backend of testdata/cyd-creator-fixture.js: start screen, new project,
// toolbar, Design/Code switch, code edit + autosave + reload + conflict, the publication-review fence
// and the restart that clears it, build with streamed log and problems, a cancelled change job that
// leaves a draft, the agent job with plan confirmation over the fake SSE stream, read-only from the
// desktop policy, the locked state, revisions and the event stream's give-up (401, deleted project).
// Design mode holds the designer (plan 4b): a palette add goes through the layout store into the
// autosave (PUT with If-Match); TestDesktopCYDCreatorDesignerBrowser covers the designer itself.
func TestDesktopCYDCreatorShellBrowser(t *testing.T) {
	requirePrecisionBrowserSmoke(t)
	s := startCYDCreatorSmoke(t)
	page := s.page

	// Start screen: describe / designer entry points, Import (plan 5's transfer module), the seeded project.
	s.wait(`()=>!!document.querySelector('.cydc-home') && document.querySelectorAll('.cydc-project-row').length===1`)
	s.wait(`()=>!!document.querySelector('[data-cc-action="new-agent"]') && !!document.querySelector('[data-cc-action="new-designer"]') && !document.querySelector('[data-cc-action="import"]').hidden`)
	const homeLogoFits = `()=>{
		const image=document.querySelector('.cydc-home-logo');
		if (!image?.naturalWidth || new URL(image.currentSrc).searchParams.get('v')!==window.BUILD_VERSION) return false;
		const logo=image.getBoundingClientRect();
		const recent=document.querySelector('.cydc-home-recent').getBoundingClientRect();
		const scroller=image.closest('.cydc-home-scroll').getBoundingClientRect();
		return logo.top>=recent.bottom && logo.bottom<=scroller.bottom && logo.width>0 && logo.width<=recent.width &&
			Math.abs(logo.left+logo.right-recent.left-recent.right)<=2;
	}`
	s.wait(homeLogoFits)
	s.noRawKeys("home")
	s.shot("home")
	page.MustSetViewport(620, 900, 1, false)
	page.MustEval(`()=>fixtureTheme('fruity-light')`)
	s.wait(`()=>document.body.dataset.scheme==='light' && document.querySelector('.cydc-app').clientWidth<=620`)
	s.wait(homeLogoFits)
	s.shot("home-light-narrow")
	page.MustSetViewport(1440, 900, 1, false)
	page.MustEval(`()=>fixtureTheme('standard')`)

	// New project in the designer: two boards with their badge, all theme swatches, portrait.
	page.MustElement(`[data-cc-action="new-designer"]`).MustClick()
	s.wait(`()=>document.querySelectorAll('.cydc-dialog [data-cc-board]').length===2 && document.querySelectorAll('.cydc-dialog [data-cc-theme]').length===9`)
	// Board states and theme names are plan-4b strings: without them the shell shows its fallbacks.
	s.wait(`()=>{const tag=r=>document.querySelector('.cydc-dialog [data-cc-board="'+r+'"]').closest('label').querySelector('.cydc-tag');return tag('esp32-2432s028r').dataset.tone==='ok' && tag('esp32-2432s028r').textContent.trim()!=='' && tag('esp32-3248s035c').dataset.tone!=='ok'}`)
	s.wait(`()=>document.querySelector('.cydc-dialog [data-cc-theme="dark_sun"]').closest('label').textContent.trim()===(I18N['cyd_creator.theme.dark_sun']||'Dark sun')`)
	s.noRawKeys("new project dialog")
	s.shot("new-project-dialog")
	page.MustElement(`.cydc-dialog [data-cc-theme="aurora"]`).MustClick()
	page.MustElement(`.cydc-dialog [data-cc-field="name"]`).MustInput("Thermometer")
	page.MustEval(`()=>{document.querySelector('.cydc-dialog [data-cc-field="orientation"]').value='portrait';}`)
	page.MustElement(`.cydc-dialog [data-cc-dialog-action="create"]`).MustClick()
	// Design mode shows the designer (plan 4b), not the placeholder of a shell without it.
	s.wait(`()=>document.querySelector('[data-cc-project-title]')?.textContent==='Thermometer' && !!document.querySelector('.cydc-canvas') && !document.querySelector('[data-cc-designer-placeholder]')`)
	// The orientation is not part of POST /projects: the layout is saved once with If-Match 1.
	s.wait(`()=>cydFixture.state.layoutPuts.some(p=>p.version===2 && p.project.orientation==='portrait' && p.project.theme==='aurora')`)
	// Plan 5 modules are loaded: Flash, OTA and Export are shown; Build is ready; Design is active.
	s.wait(`()=>{const q=a=>document.querySelector('[data-cc-action="'+a+'"]');return !q('flash').hidden && !q('ota').hidden && !q('export').hidden && !q('build').disabled && q('mode-design').getAttribute('aria-pressed')==='true'}`)
	// The layout warning of the save answer reaches Problems through layout:issues.
	s.wait(`()=>document.querySelector('[data-cc-dock-tab="problems"] .cydc-dock-badge')?.textContent==='1'`)
	s.noRawKeys("project")
	s.shot("project-design")
	s.failOnPageErrors("new project")

	// Store → autosave: a palette entry pressed without moving adds a label in the middle of the
	// screen; the save chip goes dirty, the layout is saved once with If-Match of the version it
	// replaces, and the chip shows saved.
	page.MustEval(`()=>{const chip=document.querySelector('[data-cc-save-state]');window.__ccChip=[];new MutationObserver(()=>window.__ccChip.push(chip.dataset.state)).observe(chip,{attributes:true,attributeFilter:['data-state']});window.__ccPuts=cydFixture.state.layoutPuts.length;window.__ccVersion=cydFixture.inst().layout().version;}`)
	page.MustElement(`[data-cc-palette="label"]`).MustClick()
	s.wait(`()=>{const p=cydFixture.state.layoutPuts,last=p.at(-1);return p.length===window.__ccPuts+1 && last.ifMatch===String(window.__ccVersion) && last.version===window.__ccVersion+1 && last.project.screens[0].widgets.some(w=>w.type==='label') && cydFixture.inst().layout().version===last.version}`)
	s.wait(`()=>window.__ccChip.includes('dirty') && document.querySelector('[data-cc-save-state]').dataset.state==='saved' && window.__ccChip.at(-1)==='saved'`)
	s.failOnPageErrors("designer autosave")

	// Code mode: your files and the generated group; edit app_main.cpp, autosave with If-Match.
	page.MustElement(`[data-cc-action="mode-code"]`).MustClick()
	s.wait(`()=>!!document.querySelector('[data-cc-file="src/app/app_main.cpp"]') && !!document.querySelector('.cydc-tree-group[data-group="generated"]')`)
	page.MustElement(`[data-cc-file="src/app/app_main.cpp"]`).MustClick()
	s.wait(`()=>!!document.querySelector('.cydc-code-editor .cm-editor') && !!document.querySelector('.cydc-code-editor .cm-content')?.textContent.includes('app_setup')`)
	page.MustEval(`()=>{window.__ccSha=cydFixture.sha(cydFixture.state.files.get(cydFixture.inst().projectId).get('src/app/app_main.cpp').text);window.__ccPuts=cydFixture.state.filePuts.length;}`)
	page.MustElement(`.cydc-code-editor .cm-content`).MustClick()
	page.MustInsertText("// Temperatur")
	s.wait(`()=>{const p=cydFixture.state.filePuts.at(-1);return cydFixture.state.filePuts.length===window.__ccPuts+1 && p.path==='src/app/app_main.cpp' && p.text.includes('// Temperatur') && p.ifMatch===window.__ccSha}`)
	s.wait(`()=>document.querySelector('[data-cc-code-state]')?.dataset.state==='saved'`)
	s.shot("code-saved")

	// Generated files are read-only and say where to change them.
	page.MustElement(`.cydc-tree-group[data-group="generated"] summary`).MustClick()
	page.MustElement(`[data-cc-file="src/generated/ui.h"]`).MustClick()
	s.wait(`()=>{const h=document.querySelector('[data-cc-code-hint]');return !h.hidden && h.textContent===t('cyd_creator.code.generated_hint') && document.querySelector('.cydc-code-editor .cm-content').getAttribute('contenteditable')==='false'}`)
	s.shot("code-generated")

	// A change made elsewhere reaches the clean editor through project_changed: it reloads silently.
	page.MustElement(`[data-cc-file="src/app/app_main.cpp"]`).MustClick()
	s.wait(`()=>document.querySelector('.cydc-code-editor .cm-content').textContent.includes('// Temperatur')`)
	page.MustEval(`()=>{const i=cydFixture.inst();window.__ccElsewhere='// changed elsewhere\n'+cydFixture.state.files.get(i.projectId).get('src/app/app_main.cpp').text;cydFixture.touchFile(i.projectId,'src/app/app_main.cpp',window.__ccElsewhere)}`)
	s.wait(`()=>document.querySelector('.cydc-code-editor .cm-content').textContent.startsWith('// changed elsewhere') && !document.querySelector('.cydc-dialog') && document.querySelector('[data-cc-code-state]').dataset.state==='saved'`)
	// The same file changed elsewhere while it has unsaved edits: the save conflicts, Overwrite saves
	// with the server's sha.
	page.MustElement(`.cydc-code-editor .cm-content`).MustClick()
	page.MustInsertText(" mine")
	page.MustEval(`()=>{const i=cydFixture.inst();window.__ccAgain='// changed again\n'+window.__ccElsewhere;cydFixture.touchFile(i.projectId,'src/app/app_main.cpp',window.__ccAgain)}`)
	s.wait(`()=>!!document.querySelector('.cydc-dialog [data-cc-dialog-action="overwrite"]')`)
	s.noRawKeys("conflict")
	s.shot("code-conflict")
	page.MustElement(`.cydc-dialog [data-cc-dialog-action="overwrite"]`).MustClick()
	s.wait(`()=>{const p=cydFixture.state.filePuts.at(-1);return p.text.includes(' mine') && !p.text.includes('// changed again') && p.ifMatch===cydFixture.sha(window.__ccAgain) && document.querySelector('[data-cc-code-state]').dataset.state==='saved'}`)
	s.failOnPageErrors("code")

	// A project fenced after an interrupted publication refuses saves with CYD_BUSY publication_review:
	// the save fails (no offline retry), the chip names the reason, the window shows its banner and
	// Build is blocked with the reason. The fence lives in the server's memory: a restart clears it
	// without an event, and the window re-reads the summary when its stream comes back.
	page.MustEval(`()=>cydFixture.fence(cydFixture.inst().projectId)`)
	page.MustElement(`.cydc-code-editor .cm-content`).MustClick()
	page.MustInsertText(" fenced")
	s.wait(`()=>{const c=document.querySelector('[data-cc-code-state]');return c.dataset.state==='failed' && c.title===t('cyd_creator.error.publication_review') && document.querySelector('[data-cc-save-state]').dataset.state==='failed'}`)
	s.wait(`()=>{const b=document.querySelector('[data-cc-publish-review]'),build=document.querySelector('[data-cc-action="build"]');return !b.hidden && b.textContent===t('cyd_creator.error.publication_review') && build.disabled && build.title===t('cyd_creator.error.publication_review')}`)
	s.noRawKeys("publication review")
	s.shot("publication-review")
	page.MustEval(`()=>cydFixture.restart()`)
	s.waitFor(`()=>document.querySelector('[data-cc-publish-review]').hidden && !document.querySelector('[data-cc-action="build"]').disabled && cydFixture.state.streams.at(-1).ready`, 10*time.Second)
	page.MustElement(`[data-cc-code-action="save"]`).MustClick()
	s.wait(`()=>{const p=cydFixture.state.filePuts.at(-1);return p.text.includes(' fenced') && document.querySelector('[data-cc-code-state]').dataset.state==='saved'}`)
	s.failOnPageErrors("publication review")

	// Build: streamed log lines, failed status, the diagnostic in Problems opens the file at the line.
	page.MustElement(`[data-cc-action="build"]`).MustClick()
	s.wait(`()=>document.querySelectorAll('[data-cc-log] .cydc-log-line').length>=4 && document.querySelector('[data-cc-build-status]')?.dataset.status==='failed'`)
	s.wait(`()=>document.querySelector('[data-cc-build-status]').textContent.includes(t('cyd_creator.build.status_failed'))`)
	s.noRawKeys("build")
	s.shot("build-failed")
	page.MustElement(`[data-cc-dock-tab="problems"]`).MustClick()
	s.wait(`()=>document.querySelectorAll('[data-cc-problems] .cydc-problem[data-source="build"]').length===1 && document.querySelectorAll('[data-cc-problems] .cydc-problem[data-source="layout"]').length===1`)
	page.MustElement(`[data-cc-problems] .cydc-problem[data-source="build"]`).MustClick()
	s.wait(`()=>cydFixture.inst().code.openPath()==='src/app/app_main.cpp' && document.querySelectorAll('.cydc-code-marker').length===1`)
	s.shot("problem-marker")
	s.failOnPageErrors("build")

	// A change job from the composer saves the unsaved code edit first (PUT before POST /jobs). Its
	// cancel answers 202 while the job still runs; the job then ends cancelled with a system line,
	// and the work it already wrote stays as the draft (resume / discard).
	page.MustElement(`.cydc-code-editor .cm-content`).MustClick()
	page.MustInsertText(" // vor dem Job")
	page.MustElement(`[data-cc-panel="agent"]`).MustClick()
	page.MustElement(`[data-cc-agent-input]`).MustInput("Zeige zusätzlich die Uhrzeit.")
	page.MustElement(`[data-cc-agent-action="send"]`).MustClick()
	s.wait(`()=>{const r=cydFixture.state.requests,id=cydFixture.inst().projectId,put=r.lastIndexOf('PUT /api/desktop/cyd-creator/projects/'+id+'/files/src/app/app_main.cpp'),post=r.lastIndexOf('POST /api/desktop/cyd-creator/projects/'+id+'/jobs');return put>=0 && post>put && cydFixture.state.filePuts.at(-1).text.includes('// vor dem Job') && cydFixture.state.jobBodies.at(-1).mode==='change'}`)
	s.wait(`()=>cydFixture.state.heldJob!==null && !document.querySelector('[data-cc-lock]').hidden && !!document.querySelector('.cydc-job [data-cc-agent-action="cancel"]')`)
	page.MustElement(`.cydc-job [data-cc-agent-action="cancel"]`).MustClick()
	page.MustElement(`.cydc-dialog [data-cc-dialog-action="ok"]`).MustClick()
	// The system line comes with its code (job_cancelled_draft) and shows in the UI language.
	s.wait(`()=>{const sys=[...document.querySelectorAll('[data-cc-message][data-role="system"]')].map(m=>m.textContent).join(' ');return document.querySelector('[data-cc-lock]').hidden && !document.querySelector('[data-cc-draft]').hidden && sys.includes(t('cyd_creator.msg.job_cancelled_draft')) && !sys.includes('cancelled') && !document.querySelector('[data-cc-agent-input]').disabled}`)
	s.noRawKeys("cancelled")
	s.shot("agent-cancelled-draft")
	s.failOnPageErrors("cancel")

	// Agent: a new app from a description plans first; the plan waits for a confirmation.
	page.MustElement(`[data-cc-action="home"]`).MustClick()
	s.wait(`()=>document.querySelectorAll('.cydc-project-row').length===2`)
	page.MustElement(`[data-cc-action="new-agent"]`).MustClick()
	page.MustElement(`.cydc-dialog [data-cc-field="name"]`).MustInput("Wetteruhr")
	page.MustElement(`.cydc-dialog [data-cc-field="description"]`).MustInput("Zeige die Temperatur groß und den Verlauf der letzten Stunden.")
	page.MustElement(`.cydc-dialog [data-cc-dialog-action="create"]`).MustClick()
	s.wait(`()=>document.querySelector('[data-cc-panel="agent"]')?.getAttribute('aria-selected')==='true' && !!document.querySelector('[data-cc-plan]')`)
	s.wait(`()=>{const b=cydFixture.state.jobBodies.at(-1);return b.mode==='new' && b.prompt.startsWith('Zeige')}`)
	s.wait(`()=>{const p=document.querySelector('[data-cc-plan]')?.textContent||'';return p.includes('verlauf') && p.includes('ArduinoJson')}`)
	// The planning step arrives with its code and vars: the German UI shows the translated line,
	// never the server's English text.
	s.wait(`()=>{const steps=[...document.querySelectorAll('[data-cc-step] .cydc-step-text')].map(n=>n.textContent);return steps.includes(t('cyd_creator.step.plan_submitted',{screens:2,widgets:2,data_sources:1})) && !document.querySelector('[data-cc-agent-log]').textContent.includes('Plan submitted')}`)
	s.noRawKeys("plan")
	s.shot("agent-plan")
	// The desktop policy switches read-only on while the plan waits: Confirm and Change plan lock at
	// once, Cancel stays usable (plan 2 allows the cancel routes), and lifting it enables them again.
	const policy = `document.dispatchEvent(new CustomEvent('aurago:desktop-policy',{detail:{readonly:%t}}))`
	page.MustEval(`()=>` + fmt.Sprintf(policy, true))
	s.wait(`()=>{const q=a=>document.querySelector('[data-cc-plan] [data-cc-agent-action="'+a+'"]');return q('confirm').disabled && q('replan').disabled && !q('cancel').disabled && document.querySelector('[data-cc-agent-input]').disabled}`)
	page.MustEval(`()=>` + fmt.Sprintf(policy, false))
	s.wait(`()=>{const q=a=>document.querySelector('[data-cc-plan] [data-cc-agent-action="'+a+'"]');return !q('confirm').disabled && !q('replan').disabled && !document.querySelector('[data-cc-agent-input]').disabled}`)

	// Confirm, then look at Properties: the job locks the project, shows its dot, never switches tabs.
	page.MustElement(`[data-cc-agent-action="confirm"]`).MustClick()
	page.MustElement(`[data-cc-panel="properties"]`).MustClick()
	s.wait(`()=>cydFixture.state.heldJob!==null && !document.querySelector('[data-cc-lock]').hidden && document.querySelector('[data-cc-action="build"]').disabled && !document.querySelector('[data-cc-agent-dot]').hidden`)
	s.wait(`()=>document.querySelector('[data-cc-panel="properties"]').getAttribute('aria-selected')==='true'`)
	page.MustElement(`[data-cc-action="mode-code"]`).MustClick()
	page.MustElement(`[data-cc-file="src/app/app_main.cpp"]`).MustClick()
	s.wait(`()=>document.querySelector('.cydc-code-editor .cm-content')?.getAttribute('contenteditable')==='false' && document.querySelector('[data-cc-code-action="new"]').disabled`)
	s.noRawKeys("locked")
	s.shot("locked")
	// A read-only viewer can still cancel the running job (plan 2 allows the cancel routes in read-only mode).
	page.MustEval(`()=>` + fmt.Sprintf(policy, true))
	s.wait(`()=>{const c=document.querySelector('.cydc-job [data-cc-agent-action="cancel"]');return !!c && !c.disabled && document.querySelector('[data-cc-agent-input]').disabled}`)
	page.MustEval(`()=>` + fmt.Sprintf(policy, false))
	s.wait(`()=>!document.querySelector('[data-cc-agent-input]').disabled`)
	page.MustEval(`()=>cydFixture.finishJob()`)
	// The job builds before it publishes: its build (origin agent) is the job's build_id and shows in the dock.
	s.wait(`()=>{const j=[...cydFixture.state.jobs.values()].at(-1);return j.status==='succeeded' && !!j.build_id && cydFixture.inst().dock.builds.list().some(b=>b.id===j.build_id && b.job_id===j.id && b.status==='succeeded')}`)
	s.wait(`()=>document.querySelector('[data-cc-lock]').hidden && document.querySelector('[data-cc-agent-dot]').hidden && document.querySelector('.cydc-code-editor .cm-content').getAttribute('contenteditable')==='true'`)
	s.wait(`()=>document.querySelector('[data-cc-panel="properties"]').getAttribute('aria-selected')==='true'`)
	// The job's layout change reached the window (project_changed with origin job:<id>).
	s.wait(`()=>{const i=cydFixture.inst();return i.layout().version===cydFixture.state.layouts.get(i.projectId).version && i.layout().project.screens[0].title==='Thermometer'}`)
	page.MustElement(`[data-cc-panel="agent"]`).MustClick()
	s.wait(`()=>[...document.querySelectorAll('[data-cc-message][data-role="agent"]')].some(m=>m.textContent.includes('Fertig')) && document.querySelectorAll('[data-cc-message][data-role="user"]').length===1`)
	s.wait(`()=>{const steps=[...document.querySelectorAll('[data-cc-step] .cydc-step-text')].map(n=>n.textContent);return steps.includes(t('cyd_creator.step.file_written',{path:'src/app/app_main.cpp',lines:12})) && steps.includes(t('cyd_creator.step.build_succeeded_flash',{n:1,percent:63}))}`)
	s.shot("agent-done")
	s.failOnPageErrors("agent")

	// The server protocol is covered separately against Docker. Exercise the
	// actual renderer, pointer mapping, side-by-side editor and project cleanup.
	page.MustEval(`() => {
   const api=cydFixture.inst().api;
   window.__simMessages=[];
   api.simulate=id=>{
     const ws={readyState:1,send(s){const m=JSON.parse(s);window.__simMessages.push(m);if(m.stop)this.close()},close(){this.readyState=3;setTimeout(()=>this.onclose?.(),0)}};
     window.__simSocket=ws;
     setTimeout(()=>{
       ws.onopen();
       ws.onmessage({data:JSON.stringify({type:'frame',width:320,height:240,pixels:btoa(String.fromCharCode(0,248).repeat(320*240))})});
       ws.onmessage({data:JSON.stringify({type:'serial',text:'<b>UART</b>'})});
     },10);
     return ws;
   };
 }`)
	page.MustElement(`[data-cc-action="mode-simulator"]`).MustClick()
	// A trusted pre-simulator image can still build. The next capabilities
	// poll after the explicit pull reports the updated image for the same build.
	page.MustEval(`() => {
		const inst = cydFixture.inst();
		window.__simBuild = document.querySelector('[data-cc-sim-build]').value;
		inst.caps.toolchain.simulator_update_required = true;
		inst.renderToolchain(inst.view.toolchainSlot);
		inst.bus.emit('toolchain:changed', inst.caps.toolchain);
	}`)
	s.wait(`()=>document.querySelector('[data-cc-toolchain-state="update"]')?.textContent.includes(t('cyd_creator.app.toolchain_simulator')) &&
		document.querySelector('[data-cc-sim="start"]').disabled && document.querySelector('[data-cc-sim="retest"]').disabled &&
		!document.querySelector('[data-cc-action="build"]').disabled`)
	page.MustEval(`()=>` + fmt.Sprintf(policy, true))
	s.wait(`()=>document.querySelector('[data-cc-action="pull-toolchain"]').disabled`)
	page.MustEval(`()=>` + fmt.Sprintf(policy, false))
	s.noRawKeys("simulator update")
	s.shot("simulator-update")
	page.MustSetViewport(390, 844, 1, false)
	s.wait(`()=>{const b=document.querySelector('[data-cc-action="pull-toolchain"]').getBoundingClientRect();return b.width>0 && b.left>=0 && b.right<=innerWidth}`)
	s.shot("simulator-update-narrow")
	page.MustElement(`[data-cc-action="pull-toolchain"]`).MustClick()
	s.wait(`()=>!!document.querySelector('[data-cc-toolchain-state="pulling"]') && document.querySelector('[data-cc-action="build"]').disabled`)
	s.wait(`()=>!document.querySelector('[data-cc-toolchain-state]') && !document.querySelector('[data-cc-action="build"]').disabled &&
		!document.querySelector('[data-cc-sim="start"]').disabled &&
		!document.querySelector('[data-cc-sim="retest"]').disabled && document.querySelector('[data-cc-sim-build]').value===window.__simBuild &&
		cydFixture.state.requests.filter(r=>r==='POST /api/desktop/cyd-creator/toolchain/pull').length===1`)
	page.MustSetViewport(1440, 900, 1, false)
	page.MustElement(`[data-cc-sim="start"]`).MustClick()
	s.wait(`()=>{const c=document.querySelector('[data-cc-simulator] canvas');return !c.hidden&&c.getContext('2d').getImageData(0,0,1,1).data[0]===255&&document.querySelector('.cydc-sim-log').textContent.includes('<b>UART</b>')}`)
	page.MustElement(`[data-cc-simulator] canvas`).MustClick()
	s.wait(`()=>window.__simMessages[0].target===''&&!window.__simMessages[0].setup&&window.__simMessages.some(p=>p.down&&Math.abs(p.x-160)<2&&Math.abs(p.y-120)<2)&&window.__simMessages.some(p=>p.down===false)`)
	page.MustElement(`.cydc-sim-code input`).MustClick()
	s.wait(`()=>!document.querySelector('.cydc-center-code').hidden`)
	s.noRawKeys("simulator")
	s.shot("simulator-code")
	page.MustSetViewport(590, 900, 1, false)
	s.wait(`()=>document.querySelector('[data-cc-simulator]').clientWidth>0&&document.querySelector('.cydc-center-code').offsetWidth===0`)
	// The large RGB boards send logical portrait frames after the server
	// rotates their native scanout. Check both axes at a noncentral point.
	point := page.MustEval(`() => {
   const canvas = document.querySelector('[data-cc-simulator] canvas');
   const pixels = btoa(String.fromCharCode(31,0).repeat(480*400) + String.fromCharCode(224,255).repeat(480*400));
   window.__simSocket.onmessage({data:JSON.stringify({type:'frame', width:480, height:800, pixels})});
   window.__simMessages.length=0;
   const box=canvas.getBoundingClientRect();
   return [box.left+box.width/4,box.top+box.height*3/4];
 }`).Arr()
	s.wait(`() => {
   const c=document.querySelector('[data-cc-simulator] canvas'), ctx=c.getContext('2d'), r=c.getBoundingClientRect();
   return c.width===480 && c.height===800 && Math.abs(r.width-r.height*0.6)<1 &&
     ctx.getImageData(0,0,1,1).data[2]===255 && ctx.getImageData(479,799,1,1).data[0]===255;
 }`)
	page.Mouse.MustMoveTo(point[0].Num(), point[1].Num()).MustClick(proto.InputMouseButtonLeft)
	s.wait(`()=>[true,false].every(down=>window.__simMessages.some(p=>p.down===down&&Math.abs(p.x-120)<3&&Math.abs(p.y-600)<3))`)
	s.shot("simulator-narrow")
	page.MustSetViewport(1440, 900, 1, false)
	page.MustElement(`[data-cc-action="mode-design"]`).MustClick()
	page.MustElement(`[data-cc-action="mode-simulator"]`).MustClick()
	s.wait(`()=>window.__simSocket.readyState===1`)
	page.MustElement(`[data-cc-sim="stop"]`).MustClick()
	s.wait(`()=>window.__simSocket.readyState===3`)
	page.MustElement(`[data-cc-action="mode-code"]`).MustClick()
	s.failOnPageErrors("simulator")

	// Revisions: list, diff and an enabled Restore once a version is chosen.
	page.MustElement(`[data-cc-action="revisions"]`).MustClick()
	s.wait(`()=>document.querySelectorAll('[data-cc-revision]').length===2`)
	page.MustElement(`[data-cc-revision]`).MustClick()
	s.wait(`()=>!!document.querySelector('[data-cc-revision-diff]')?.textContent.includes('cyd::log::info') && document.querySelector('.cydc-dialog [data-cc-dialog-action="restore"]')?.disabled===false`)
	s.noRawKeys("revisions")
	s.shot("revisions")
	page.Keyboard.MustType(input.Escape)
	s.wait(`()=>!document.querySelector('.cydc-dialog')`)

	// The stream gives up: after three failed connects in a row GET /projects/{id} answers 401, the
	// window stops reconnecting and shows why; Retry resumes after the last applied event.
	// The reconnects back off 1 s and 2 s (±20 %), so the probe comes 2.4–3.6 s after the first failure.
	page.MustEval(`()=>cydFixture.breakStream('unauthorized')`)
	s.wait(`()=>cydFixture.state.streamErrors>=1 && !document.querySelector('[data-cc-stream-state]').hidden`)
	s.waitFor(`()=>{const b=document.querySelector('[data-cc-stream-stopped]');return !b.hidden && b.textContent.includes(t('cyd_creator.error.unauthorized')) && !!b.querySelector('[data-cc-action="reconnect"]') && cydFixture.state.streams.every(es=>es.closed)}`, 10*time.Second)
	s.noRawKeys("stream stopped")
	s.shot("stream-stopped")
	page.MustEval(`()=>{cydFixture.state.streamDown='';document.querySelector('[data-cc-stream-stopped] [data-cc-action="reconnect"]').click()}`)
	s.wait(`()=>{const es=cydFixture.state.streams.at(-1),last=cydFixture.state.events.get(cydFixture.inst().projectId).at(-1).seq;return es.ready && !es.closed && Number(new URL(es.url,location.origin).searchParams.get('after'))===last && document.querySelector('[data-cc-stream-stopped]').hidden && document.querySelector('[data-cc-stream-state]').hidden}`)
	s.failOnPageErrors("stream")

	// Both desktop themes keep the chrome readable; the editor sits on the theme's own well colour (never
	// One Dark's grey) and is dark exactly in dark themes.
	const oneDark = `getComputedStyle(document.querySelector('.cydc-code-editor .cm-editor')).backgroundColor==='rgb(40, 44, 52)'`
	editorDark := `(()=>{const c=getComputedStyle(document.querySelector('.cydc-code-editor .cm-editor')).backgroundColor,n=c.match(/[\d.]+/g).slice(0,3).map(Number);return Math.max(...(c.startsWith('color')?n:n.map(v=>v/255)))<0.35})()`
	page.MustEval(`()=>fixtureTheme('fruity-light')`)
	s.wait(`()=>!(` + oneDark + `) && !` + editorDark)
	s.shot("project-fruity-light")
	page.MustEval(`()=>fixtureTheme('fruity-dark')`)
	s.wait(`()=>!(` + oneDark + `) && ` + editorDark)
	s.shot("project-fruity-dark")
	page.MustEval(`()=>fixtureTheme('standard')`)

	// A narrow window stacks the side panel under the editor without horizontal scrolling.
	page.MustSetViewport(820, 900, 1, false)
	s.wait(`()=>{const a=document.querySelector('.cydc-app');return a.scrollWidth<=a.clientWidth+1 && getComputedStyle(document.querySelector('.cydc-workbench')).gridTemplateRows.split(' ').length===2}`)
	s.shot("project-narrow")
	page.MustSetViewport(1440, 900, 1, false)

	// A project deleted in another window: its stream ends, the reconnects fail, the probe answers 404
	// and the window returns to the start screen with a notice.
	page.MustEval(`()=>cydFixture.deleteElsewhere(cydFixture.inst().projectId)`)
	s.waitFor(`()=>!!document.querySelector('.cydc-home') && document.querySelectorAll('.cydc-project-row').length===2 && [...document.querySelectorAll('.vd-toast')].some(x=>x.textContent.includes(t('cyd_creator.error.CYD_NOT_FOUND')))`, 10*time.Second)
	s.noRawKeys("deleted elsewhere")
	s.shot("deleted-elsewhere")
	s.failOnPageErrors("deleted elsewhere")

	// Closing the window disposes the instance and its event stream.
	page.MustEval(`()=>fixtureCloseAll()`)
	s.wait(`()=>window.CYDCreatorApp.instances.size===0 && cydFixture.state.streams.every(es=>es.closed)`)
	s.failOnPageErrors("final")
}

func TestDesktopCYDCreatorLeaveDuringSaveBrowser(t *testing.T) {
	requirePrecisionBrowserSmoke(t)
	s := startCYDCreatorSmoke(t)
	page := s.page
	s.wait(`()=>!!document.querySelector('.cydc-project-open')`)
	page.MustElement(`.cydc-project-open`).MustClick()
	s.wait(`()=>!!document.querySelector('[data-cc-palette="label"]')`)
	page.MustElement(`[data-cc-action="mode-code"]`).MustClick()
	s.wait(`()=>!!document.querySelector('[data-cc-file="src/app/app_main.cpp"]')`)
	page.MustElement(`[data-cc-file="src/app/app_main.cpp"]`).MustClick()
	s.wait(`()=>!!document.querySelector('.cydc-code-editor .cm-content')?.textContent.includes('app_setup')`)
	page.MustEval(`()=> {
		const api=CYDCreatorParts.api, put=api.putLayout;
		api.putLayout=async(...args)=>{await new Promise(r=>window.finishSave=r);return put(...args)};
		cydFixture.inst().layoutStore.change("orientation",p=>{p.orientation="portrait"});
		document.querySelector('[data-cc-action="home"]').click();
	}`)
	s.wait(`()=>typeof window.finishSave==='function'`)
	page.MustElement(`.cydc-code-editor .cm-content`).MustClick()
	page.MustInsertText("// changed during save")
	s.wait(`()=>cydFixture.inst().code.isDirty() && cydFixture.inst().code.text().includes('changed during save')`)
	page.MustEval(`()=>window.finishSave()`)
	s.wait(`()=>!!document.querySelector('.cydc-home')`)
	s.wait(`()=>cydFixture.state.layoutPuts.length===1 && cydFixture.state.filePuts.at(-1)?.text.includes('changed during save')`)
	s.failOnPageErrors("leaving during save")
}

// cydCreatorSmoke holds the page and the screenshot folder of TestDesktopCYDCreatorShellBrowser.
type cydCreatorSmoke struct {
	t    *testing.T
	page *rod.Page
	dir  string
}

// startCYDCreatorSmoke serves the desktop shell with the aurora and CYD Creator fixtures (plus the
// extra fixture scripts, loaded after cyd-creator-fixture.js) and opens CYD Creator in a 1440×900 page.
func startCYDCreatorSmoke(t *testing.T, extraScripts ...string) *cydCreatorSmoke {
	t.Helper()
	html := regexp.MustCompile(`(?s)<script\b[^>]*>.*?</script>`).ReplaceAllString(readDesktopAssetText(t, "desktop.html"), "")
	html = regexp.MustCompile(`\{\{[^}]*\}\}`).ReplaceAllString(html, "")
	extra := ""
	for _, src := range extraScripts {
		extra += `<script src="` + src + `"></script>`
	}
	html = strings.Replace(html, "</body>", `<script src="/js/shared/lazy-assets.js"></script><script src="/js/desktop/core/module-loader.js"></script><script src="/cyd-creator-shell.js"></script><script src="/testdata/aurora-fixture.js"></script><script src="/testdata/cyd-creator-fixture.js"></script>`+extra+`</body>`, 1)
	shell := readDesktopAssetText(t, "js/desktop/bundles/main.bundle.js")
	cut := strings.LastIndex(shell, "    ensureDesktopRadialMenuAnchor();")
	if cut < 0 {
		t.Fatal("desktop startup seam missing")
	}
	shell = shell[:cut] + `window.aurora={state,openApp,loadIconManifest,applyDesktopSettings,renderIcons,renderStartApps,renderStartButtonIcon,closeWindow,focusWindow,showContextMenu,closeContextMenu,wireShellChromeControls,bindViewportMetrics,handleDesktopKeydown,handleDesktopEvent,disposeWebampMusic,launchStandaloneWebamp};})();`

	apps, err := json.Marshal(desktop.BuiltinApps())
	if err != nil {
		t.Fatal(err)
	}
	words := map[string]string{}
	err = fs.WalkDir(Content, "lang", func(path string, d fs.DirEntry, err error) error {
		if err != nil || d.IsDir() || !strings.HasSuffix(path, "/de.json") {
			return err
		}
		data, err := fs.ReadFile(Content, path)
		if err != nil {
			return err
		}
		part := map[string]string{}
		if json.Unmarshal(data, &part) == nil {
			for key, value := range part {
				words[key] = value
			}
		}
		return nil
	})
	if err != nil {
		t.Fatal(err)
	}

	mux := http.NewServeMux()
	mux.Handle("/", http.FileServer(http.FS(Content)))
	mux.HandleFunc("/fixture", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "text/html; charset=utf-8")
		fmt.Fprint(w, html)
	})
	mux.HandleFunc("/cyd-creator-shell.js", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "text/javascript")
		fmt.Fprint(w, shell)
	})
	mux.HandleFunc("/fixture-words", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		_ = json.NewEncoder(w).Encode(words)
	})
	mux.HandleFunc("/fixture-apps", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write(apps)
	})
	srv := httptest.NewServer(mux)
	t.Cleanup(srv.Close)

	dir := os.Getenv("AURAGO_BROWSER_ARTIFACT_DIR")
	if dir == "" {
		dir = filepath.Join("..", "reports", "cyd-creator")
	}
	if err := os.MkdirAll(dir, 0o755); err != nil {
		t.Fatal(err)
	}

	page := newSmokeBrowser(t).MustPage().Timeout(150 * time.Second)
	t.Cleanup(func() { _ = page.Close() })
	page.MustSetViewport(1440, 900, 1, false)
	page.MustNavigate(srv.URL + "/fixture").MustWaitLoad()
	page.MustEval(`async()=>{await fixtureReady;await fixtureOpen('cyd-creator');}`)
	return &cydCreatorSmoke{t: t, page: page, dir: dir}
}

func (s *cydCreatorSmoke) wait(expr string) {
	s.t.Helper()
	waitForJSBool(s.t, s.page, expr)
}

// waitFor is wait with its own deadline, for steps bound to the event stream's reconnect backoff.
func (s *cydCreatorSmoke) waitFor(expr string, timeout time.Duration) {
	s.t.Helper()
	for deadline := time.Now().Add(timeout); time.Now().Before(deadline); time.Sleep(25 * time.Millisecond) {
		if s.page.MustEval(expr).Bool() {
			return
		}
	}
	s.t.Fatalf("condition did not become true within %s: %s", timeout, expr)
}

// shot saves a screenshot once two frames and a short pause let the layout settle.
func (s *cydCreatorSmoke) shot(name string) {
	s.t.Helper()
	s.page.MustEval(`()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>setTimeout(r,160))))`)
	dest := filepath.Join(s.dir, name+".png")
	s.page.MustScreenshot(dest)
	info, err := os.Stat(dest)
	if err != nil || info.Size() == 0 {
		s.t.Fatalf("screenshot %s missing or empty (%v)", dest, err)
	}
	s.t.Logf("wrote %s (%d bytes)", dest, info.Size())
}

func (s *cydCreatorSmoke) failOnPageErrors(step string) {
	s.t.Helper()
	if errs := s.page.MustEval(`()=>JSON.stringify(fixtureErrors)`).Str(); errs != "[]" {
		s.t.Fatalf("%s: page errors %s", step, errs)
	}
}

// noRawKeys fails when the CYD Creator window or a desktop notification shows an untranslated
// cyd_creator.* key in its text or in a title, label or placeholder.
func (s *cydCreatorSmoke) noRawKeys(step string) {
	s.t.Helper()
	found := s.page.MustEval(`()=>{
		const out=new Set();
		const texts=[];
		const scan=node=>{
			texts.push(node.innerText);
			node.querySelectorAll('[title],[aria-label],[placeholder]').forEach(n=>['title','aria-label','placeholder'].forEach(a=>texts.push(n.getAttribute(a)||'')));
		};
		document.querySelectorAll('.cydc-app').forEach(app=>scan(app.closest('.vd-window')||app));
		document.querySelectorAll('.vd-toast').forEach(scan);
		texts.forEach(text=>(String(text).match(/cyd_creator\.[A-Za-z0-9_.]+/g)||[]).forEach(k=>out.add(k)));
		return JSON.stringify([...out]);
	}`).Str()
	if found != "[]" {
		s.t.Fatalf("%s: untranslated keys %s", step, found)
	}
}
