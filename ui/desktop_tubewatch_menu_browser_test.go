package ui

import (
	"testing"

	"github.com/go-rod/rod/lib/input"
)

// The shared context menu is usable from the keyboard: the first enabled entry takes the focus, arrows, Home/End and
// Tab stay inside the menu, Escape closes it and returns the focus to the opener, and choosing an entry does the same.
func TestDesktopTubeWatchContextMenuKeyboardBrowser(t *testing.T) {
	page := desktopAuditBrowser(t)
	page.MustEval(`()=>{
		const trigger=document.createElement('button');trigger.id='tw-menu-trigger';trigger.textContent='Trigger';
		document.body.appendChild(trigger);trigger.focus();
		window.__menuActions=[];
		auditTest.showContextMenu(40,40,[
			{id:'off',label:'Disabled',disabled:true,action:()=>window.__menuActions.push('off')},
			{id:'first',label:'First',action:()=>window.__menuActions.push('first')},
			{id:'second',label:'Second',action:()=>window.__menuActions.push('second')}
		]);
	}`)
	page.MustWait(`()=>!!document.querySelector('.vd-context-menu')`)
	activeAction := func() string {
		t.Helper()
		return page.MustEval(`()=>{const a=document.activeElement;return a&&a.dataset&&a.dataset.contextAction?a.dataset.contextAction:'';}`).Str()
	}
	expectAction := func(want string) {
		t.Helper()
		if got := activeAction(); got != want {
			t.Fatalf("focused menu entry = %q, want %q", got, want)
		}
	}
	expectAction("first")
	page.Keyboard.MustType(input.ArrowDown)
	expectAction("second")
	page.Keyboard.MustType(input.ArrowUp)
	expectAction("first")
	page.Keyboard.MustType(input.End)
	expectAction("second")
	page.Keyboard.MustType(input.Home)
	expectAction("first")
	page.Keyboard.MustType(input.Tab)
	expectAction("second")
	page.Keyboard.MustType(input.Tab)
	expectAction("first")
	page.KeyActions().Press(input.ShiftLeft).Type(input.Tab).MustDo()
	expectAction("second")
	page.Keyboard.MustType(input.Escape)
	page.MustWait(`()=>!document.querySelector('.vd-context-menu')`)
	if got := page.MustEval(`()=>document.activeElement&&document.activeElement.id`).Str(); got != "tw-menu-trigger" {
		t.Fatalf("Escape returned the focus to %q, want the opener", got)
	}
	// Choosing an entry still runs its action and gives the focus back to the opener.
	page.MustEval(`()=>{document.querySelector('#tw-menu-trigger').focus();auditTest.showContextMenu(40,40,[{id:'run',label:'Run',action:()=>window.__menuActions.push('run')}]);}`)
	page.MustWait(`()=>!!document.querySelector('.vd-context-menu [data-context-action]')`)
	page.Keyboard.MustType(input.Enter)
	page.MustWait(`()=>window.__menuActions.includes('run') && !auditTest.state.contextMenu`)
	if got := page.MustEval(`()=>document.activeElement&&document.activeElement.id`).Str(); got != "tw-menu-trigger" {
		t.Fatalf("choosing an entry returned the focus to %q, want the opener", got)
	}
	if got := page.MustEval(`()=>JSON.stringify(fixtureErrors)`).Str(); got != "[]" {
		t.Fatal(got)
	}
}
