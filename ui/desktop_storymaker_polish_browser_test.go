package ui

import (
	"encoding/json"
	"strings"
	"testing"
	"time"

	"github.com/go-rod/rod"
	"github.com/go-rod/rod/lib/input"
)

// The polish of the editor in the real desktop shell, against the fixture backend: undo and redo by button and by key, the two
// tab rows with their ARIA wiring and their keyboard, the space bar, a scene moved by Alt with an arrow and by dragging, and
// the places that keep their nodes (code file list, export panel) or show a hint (scrubber tooltip, music volume).
// Gated by AURAGO_RUN_BROWSER_SMOKE=1:
//
//	AURAGO_RUN_BROWSER_SMOKE=1 go test ./ui -run TestStorymakerPolishBrowser -count=1 -timeout 10m
func TestStorymakerPolishBrowser(t *testing.T) {
	t.Run("undo and redo", storymakerPolishUndo)
	t.Run("tabs, keys and the space bar", storymakerPolishTabs)
	t.Run("scenes move by key and by drag", storymakerPolishScenes)
	t.Run("nodes stay and hints appear", storymakerPolishNodes)
}

// storymakerPolishOpen creates a project in a fresh window and waits for the editor with its one scene.
func storymakerPolishOpen(t *testing.T, title string) (*rod.Page, *storymakerFixture, string) {
	t.Helper()
	fixture := newStorymakerFixture(t)
	page := storymakerBrowserPage(t, fixture)
	storymakerWait(t, page, `()=>!!document.querySelector('.stm-projects')`)
	page.MustElement(`[data-stm="new-title"]`).MustInput(title)
	page.MustElement(`[data-stm="create-project"]`).MustClick()
	storymakerWait(t, page, `()=>!!document.querySelector('[data-stm="narration"]') && document.querySelectorAll('[data-stm="scene"]').length===1`)
	return page, fixture, fixture.projectIDs()[0]
}

// storymakerChord presses a key while the given modifiers are held.
func storymakerChord(t *testing.T, page *rod.Page, modifiers []input.Key, key input.Key) {
	t.Helper()
	for _, modifier := range modifiers {
		if err := page.Keyboard.Press(modifier); err != nil {
			t.Fatal(err)
		}
	}
	if err := page.Keyboard.Press(key); err != nil {
		t.Fatal(err)
	}
	if err := page.Keyboard.Release(key); err != nil {
		t.Fatal(err)
	}
	for i := len(modifiers) - 1; i >= 0; i-- {
		if err := page.Keyboard.Release(modifiers[i]); err != nil {
			t.Fatal(err)
		}
	}
}

func storymakerSceneIDs(t *testing.T, page *rod.Page) []string {
	t.Helper()
	raw := page.MustEval(`()=>JSON.stringify([...document.querySelectorAll('[data-stm="scene-list"] .stm-scene')].map(e=>e.dataset.scene))`).String()
	var ids []string
	if err := json.Unmarshal([]byte(raw), &ids); err != nil {
		t.Fatalf("scene ids: %v (%s)", err, raw)
	}
	return ids
}

func storymakerPolishUndo(t *testing.T) {
	page, fixture, id := storymakerPolishOpen(t, "Undo")
	const first = "First sentence."
	const both = "First sentence. Second sentence."

	// Nothing was edited: both buttons are off. An input event that leaves the text as it was is no edit either.
	if !page.MustEval(`()=>document.querySelector('[data-stm="undo"]').disabled && document.querySelector('[data-stm="redo"]').disabled`).Bool() {
		t.Fatal("undo and redo must be off before the first edit")
	}
	page.MustEval(`()=>document.querySelector('[data-stm="narration"]').dispatchEvent(new Event('input',{bubbles:true}))`)
	time.Sleep(400 * time.Millisecond)
	if !page.MustEval(`()=>document.querySelector('[data-stm="undo"]').disabled && document.querySelector('[data-stm="save-state"]')?.dataset.state==='saved'`).Bool() {
		t.Fatal("an input event that changes nothing must not dirty the story")
	}
	if strings.Contains(fixture.joined(), "PUT /projects/"+id+"/story") {
		t.Fatalf("an edit that changes nothing must not be saved: %s", fixture.joined())
	}

	// Two bursts of typing: each one step.
	page.MustElement(`[data-stm="narration"]`).MustInput(first)
	storymakerWait(t, page, `()=>!document.querySelector('[data-stm="undo"]').disabled && document.querySelector('[data-stm="save-state"]')?.dataset.state==='saved'`)
	time.Sleep(1200 * time.Millisecond) // the history merges a burst only for 900 ms
	page.MustElement(`[data-stm="narration"]`).MustInput(" Second sentence.")
	storymakerWait(t, page, `()=>document.querySelector('[data-stm="narration"]').value===`+jsString(both)+` && document.querySelector('[data-stm="save-state"]')?.dataset.state==='saved'`)
	storymakerShot(t, page, "08-undo")

	// Undo by button: the second burst goes away, on the screen and on the server.
	storymakerClick(t, page, `[data-stm="undo"]`)
	storymakerWait(t, page, `()=>document.querySelector('[data-stm="narration"]').value===`+jsString(first)+` && document.querySelector('[data-stm="save-state"]')?.dataset.state==='saved'`)
	stored, _ := fixture.storedStory(id)
	if narration, _ := stored["scenes"].([]any)[0].(map[string]any)["narration"].(string); narration != first {
		t.Fatalf("stored narration after undo = %q", narration)
	}
	// Undo again: the text is gone, undo has nothing left and redo has a step.
	storymakerClick(t, page, `[data-stm="undo"]`)
	storymakerWait(t, page, `()=>document.querySelector('[data-stm="narration"]').value==='' && document.querySelector('[data-stm="undo"]').disabled && !document.querySelector('[data-stm="redo"]').disabled`)
	// Redo by button, then by key.
	storymakerClick(t, page, `[data-stm="redo"]`)
	storymakerWait(t, page, `()=>document.querySelector('[data-stm="narration"]').value===`+jsString(first))
	storymakerChord(t, page, []input.Key{input.ControlLeft}, input.KeyY)
	storymakerWait(t, page, `()=>document.querySelector('[data-stm="narration"]').value===`+jsString(both)+` && document.querySelector('[data-stm="save-state"]')?.dataset.state==='saved'`)
	// Ctrl+Z with the focus in the narration field takes the story back one step, and the focus stays in the field.
	storymakerChord(t, page, []input.Key{input.ControlLeft}, input.KeyZ)
	storymakerWait(t, page, `()=>document.querySelector('[data-stm="narration"]').value===`+jsString(first))
	if !page.MustEval(`()=>document.activeElement===document.querySelector('[data-stm="narration"]')`).Bool() {
		t.Fatal("undo must keep the focus in the narration field")
	}
	// Shift with Ctrl+Z is redo as well.
	storymakerChord(t, page, []input.Key{input.ControlLeft, input.ShiftLeft}, input.KeyZ)
	storymakerWait(t, page, `()=>document.querySelector('[data-stm="narration"]').value===`+jsString(both))
	// Two more undo steps end at the start.
	storymakerChord(t, page, []input.Key{input.ControlLeft}, input.KeyZ)
	storymakerWait(t, page, `()=>document.querySelector('[data-stm="narration"]').value===`+jsString(first))
	storymakerChord(t, page, []input.Key{input.ControlLeft}, input.KeyZ)
	storymakerWait(t, page, `()=>document.querySelector('[data-stm="narration"]').value==='' && document.querySelector('[data-stm="undo"]').disabled && document.querySelector('[data-stm="save-state"]')?.dataset.state==='saved'`)
	storymakerNoErrors(t, page)
}

func storymakerPolishTabs(t *testing.T) {
	page, _, _ := storymakerPolishOpen(t, "Tabs")

	// Both rows are tablists: every tab has a role, an id, a title and a panel that points back at it; one tab per row is
	// selected and in the tab order.
	if !page.MustEval(`()=>{
		const rows=[['tab',2],['side-tab',5]];
		return rows.every(([hook,count])=>{
			const tabs=[...document.querySelectorAll('[data-stm="'+hook+'"]')];
			const list=tabs[0] && tabs[0].closest('[role="tablist"]');
			if(tabs.length!==count||!list||!list.getAttribute('aria-label'))return false;
			if(!tabs.every(t=>t.getAttribute('role')==='tab'&&t.id&&t.getAttribute('title')))return false;
			if(!tabs.every(t=>{const p=document.getElementById(t.getAttribute('aria-controls'));return p&&p.getAttribute('role')==='tabpanel'&&p.getAttribute('aria-labelledby')===t.id;}))return false;
			return tabs.filter(t=>t.getAttribute('aria-selected')==='true').length===1&&tabs.filter(t=>t.tabIndex===0).length===1;
		});
	}`).Bool() {
		t.Fatal("the two tab rows are not wired as tablists")
	}
	// The five side tabs sit in one row.
	if !page.MustEval(`()=>new Set([...document.querySelectorAll('[data-stm="side-tab"]')].map(t=>Math.round(t.getBoundingClientRect().top))).size===1`).Bool() {
		t.Fatal("the side tabs must sit in one row")
	}

	// The keyboard walks the side tabs and selects: ArrowRight, End, Home.
	page.MustElement(`[data-stm="side-tab"][data-tab="scene"]`).MustFocus()
	if err := page.Keyboard.Type(input.ArrowRight); err != nil {
		t.Fatal(err)
	}
	storymakerWait(t, page, `()=>document.querySelector('[data-stm="side-tab"][data-tab="library"]').getAttribute('aria-selected')==='true' && document.activeElement===document.querySelector('[data-stm="side-tab"][data-tab="library"]')`)
	if err := page.Keyboard.Type(input.End); err != nil {
		t.Fatal(err)
	}
	storymakerWait(t, page, `()=>document.querySelector('[data-stm="side-tab"][data-tab="agent"]').getAttribute('aria-selected')==='true' && document.querySelector('.stm-editor-app').dataset.sidetab==='agent'`)
	if err := page.Keyboard.Type(input.Home); err != nil {
		t.Fatal(err)
	}
	storymakerWait(t, page, `()=>document.querySelector('[data-stm="side-tab"][data-tab="scene"]').getAttribute('aria-selected')==='true' && document.querySelector('.stm-editor-app').dataset.sidetab==='scene'`)

	// A click on a part of the app that holds no control gives the app the focus, and the space bar plays and pauses there.
	page.MustElement(`[data-stm="clock"]`).MustClick()
	storymakerWait(t, page, `()=>document.activeElement===document.querySelector('.stm-editor-app')`)
	if err := page.Keyboard.Type(input.Space); err != nil {
		t.Fatal(err)
	}
	storymakerWait(t, page, `()=>document.querySelector('[data-stm="play"]').dataset.playing==='true'`)
	if err := page.Keyboard.Type(input.Space); err != nil {
		t.Fatal(err)
	}
	storymakerWait(t, page, `()=>document.querySelector('[data-stm="play"]').dataset.playing==='false'`)
	// On a button the space bar stays the button's own.
	page.MustElement(`[data-stm="play"]`).MustFocus()
	if err := page.Keyboard.Type(input.Space); err != nil {
		t.Fatal(err)
	}
	storymakerWait(t, page, `()=>document.querySelector('[data-stm="play"]').dataset.playing==='true'`)
	page.MustEval(`()=>document.querySelector('[data-stm="play"]').click()`)
	storymakerWait(t, page, `()=>document.querySelector('[data-stm="play"]').dataset.playing==='false'`)
	storymakerNoErrors(t, page)
}

func storymakerPolishScenes(t *testing.T) {
	page, fixture, id := storymakerPolishOpen(t, "Scenes")
	storymakerClick(t, page, `[data-stm="add-code-scene"]`)
	storymakerWait(t, page, `()=>document.querySelectorAll('[data-stm="scene"]').length===2 && document.querySelector('[data-stm="save-state"]')?.dataset.state==='saved'`)
	storymakerClick(t, page, `[data-stm="tab"][data-tab="stage"]`)
	ids := storymakerSceneIDs(t, page)
	if len(ids) != 2 {
		t.Fatalf("scenes in the strip = %v", ids)
	}

	// Alt with an arrow moves the focused scene; the focus follows it.
	// Found and focused in one step: a save that finishes in between repaints the items (the strip keeps the focus itself).
	page.MustEval(`()=>document.querySelector('[data-stm="scene"][data-index="0"]').focus()`)
	storymakerChord(t, page, []input.Key{input.AltLeft}, input.ArrowDown)
	storymakerWait(t, page, `()=>document.querySelector('[data-stm="scene"][data-index="1"]')?.dataset.scene===`+jsString(ids[0])+` && document.activeElement===document.querySelector('[data-stm="scene"][data-index="1"]')`)
	storymakerWait(t, page, `()=>document.querySelector('[data-stm="save-state"]')?.dataset.state==='saved'`)
	if after := storymakerSceneIDs(t, page); after[0] != ids[1] || after[1] != ids[0] {
		t.Fatalf("scene order after Alt+ArrowDown = %v, was %v", after, ids)
	}
	stored, _ := fixture.storedStory(id)
	if first, _ := stored["scenes"].([]any)[0].(map[string]any)["id"].(string); first != ids[1] {
		t.Fatalf("stored first scene after Alt+ArrowDown = %q", first)
	}

	// Dragging the second scene onto the first half of the first one puts it in front; the drag shows its marks.
	page.MustEval(`()=>{
		const items=[...document.querySelectorAll('[data-stm="scene-list"] .stm-scene')];
		const from=items[1], to=items[0], box=to.getBoundingClientRect();
		const d=window.stmDrag={scene:to.dataset.scene,dt:new DataTransfer(),at:{bubbles:true,cancelable:true,clientX:box.left+2,clientY:box.top+2}};
		from.dispatchEvent(new DragEvent('dragstart',Object.assign({dataTransfer:d.dt},d.at)));
		to.dispatchEvent(new DragEvent('dragover',Object.assign({dataTransfer:d.dt},d.at)));
		d.marks={dragging:from.classList.contains('stm-dragging'),before:to.classList.contains('stm-drop-before'),after:to.classList.contains('stm-drop-after')};
	}`)
	storymakerShot(t, page, "09-drag")
	if marks := page.MustEval(`()=>JSON.stringify(window.stmDrag.marks)`).String(); marks != `{"dragging":true,"before":true,"after":false}` {
		t.Fatalf("drag marks = %s", marks)
	}
	// The drop goes to the item of that scene in the list of the moment: a save that finishes during the drag repaints the items.
	page.MustEval(`()=>{
		const d=window.stmDrag, to=document.querySelector('[data-stm="scene-list"] .stm-scene[data-scene="'+d.scene+'"]'), box=to.getBoundingClientRect();
		to.dispatchEvent(new DragEvent('drop',{bubbles:true,cancelable:true,dataTransfer:d.dt,clientX:box.left+2,clientY:box.top+2}));
	}`)
	storymakerWait(t, page, `()=>document.querySelector('[data-stm="save-state"]')?.dataset.state==='saved' && !document.querySelector('.stm-dragging') && !document.querySelector('.stm-drop-before') && !document.querySelector('.stm-drop-after')`)
	if after := storymakerSceneIDs(t, page); after[0] != ids[0] || after[1] != ids[1] {
		t.Fatalf("scene order after the drag = %v, want %v", after, ids)
	}
	stored, _ = fixture.storedStory(id)
	if first, _ := stored["scenes"].([]any)[0].(map[string]any)["id"].(string); first != ids[0] {
		t.Fatalf("stored first scene after the drag = %q", first)
	}
	storymakerNoErrors(t, page)
}

func storymakerPolishNodes(t *testing.T) {
	page, fixture, _ := storymakerPolishOpen(t, "Nodes")

	// The code file list keeps its button and the focus while a save repaints the list.
	storymakerClick(t, page, `[data-stm="add-code-scene"]`)
	storymakerWait(t, page, `()=>!!document.querySelector('[data-stm="code-file-btn"][data-key="scene:code2"]') && document.querySelector('[data-stm="code-state"]')?.dataset.state==='saved'`)
	storymakerEditorReplace(page, "api.duration(5);", "api.duration(5); // tour")
	storymakerWait(t, page, `()=>document.querySelector('[data-stm="code-state"]')?.dataset.state==='dirty' && !document.querySelector('[data-stm="code-save"]')?.disabled`)
	page.MustEval(`()=>{const b=document.querySelector('[data-stm="code-file-btn"][data-key="scene:code2"]');b.focus();window.stmFileButton=b;}`)
	storymakerClick(t, page, `[data-stm="code-save"]`)
	storymakerWait(t, page, `()=>document.querySelector('[data-stm="code-state"]')?.dataset.state==='saved' && document.querySelector('[data-stm="code-file-btn"][data-key="scene:code2"]')?.dataset.dirty==='false'`)
	if !page.MustEval(`()=>document.querySelector('[data-stm="code-file-btn"][data-key="scene:code2"]')===window.stmFileButton && document.activeElement===window.stmFileButton`).Bool() {
		t.Fatal("the file list must keep its button and the focus across a repaint")
	}

	// The export panel keeps its progress node while the job steps, and the focus stays in the panel.
	storymakerClick(t, page, `[data-stm="tab"][data-tab="stage"]`)
	storymakerClick(t, page, `[data-stm="export"]`)
	storymakerWait(t, page, `()=>!!document.querySelector('[data-stm="export-start"]') && !document.querySelector('[data-stm="export-start"]').disabled`)
	storymakerClick(t, page, `[data-stm="export-start"]`)
	storymakerClick(t, page, `[data-stm="export-confirm"]`)
	storymakerWait(t, page, `()=>!!document.querySelector('[data-stm="export-progress"]')`)
	page.MustEval(`()=>{window.stmProgress=document.querySelector('[data-stm="export-progress"]');}`)
	fixture.advance()
	storymakerWait(t, page, `()=>document.querySelector('progress.stm-progress')?.value>0`)
	if !page.MustEval(`()=>document.querySelector('[data-stm="export-progress"]')===window.stmProgress`).Bool() {
		t.Fatal("the progress view must be updated in place")
	}
	if !page.MustEval(`()=>{const a=document.activeElement;return !!a&&a!==document.body&&!!document.querySelector('.stm-export-panel').contains(a);}`).Bool() {
		t.Fatal("the focus must stay in the export panel while the job runs")
	}
	storymakerClick(t, page, `[data-stm="export-close"]`)

	// The scrubber shows the time under the pointer and hides it again.
	page.MustEval(`()=>{
		const s=document.querySelector('[data-stm="scrubber"]'), r=s.getBoundingClientRect();
		s.dispatchEvent(new PointerEvent('pointermove',{bubbles:true,clientX:r.left+r.width/2,clientY:r.top+r.height/2}));
	}`)
	storymakerWait(t, page, `()=>{const tip=document.querySelector('.stm-scrub-tip');return !tip.hidden&&/^\d+:\d\d\.\d$/.test(tip.textContent);}`)
	storymakerShot(t, page, "10-scrub-tip")
	page.MustEval(`()=>document.querySelector('[data-stm="scrubber"]').dispatchEvent(new PointerEvent('pointerleave',{bubbles:true}))`)
	storymakerWait(t, page, `()=>document.querySelector('.stm-scrub-tip').hidden`)

	// The music panel shows the volume as a number next to the slider.
	storymakerClick(t, page, `[data-stm="side-tab"][data-tab="music"]`)
	storymakerWait(t, page, `()=>/^\d+ %$/.test(document.querySelector('[data-stm="music-volume-value"]')?.textContent||'')`)
	storymakerShot(t, page, "11-music")
	storymakerNoErrors(t, page)
}
