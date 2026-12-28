package ui

import (
	"os"
	"testing"
	"time"

	"github.com/go-rod/rod/lib/input"
)

func TestGalaxaMenuKeyboardBrowser(t *testing.T) {
	if os.Getenv("AURAGO_RUN_BROWSER_SMOKE") != "1" {
		t.Skip("set AURAGO_RUN_BROWSER_SMOKE=1")
	}
	server := galaxaArcadeServer(t)
	page := newGalaxaSmokeBrowser(t).NoDefaultDevice().MustPage().Timeout(120 * time.Second)
	defer page.Close()
	page.MustSetViewport(1000, 850, 1, false)
	page.MustNavigate(server.URL + "/fixture").MustWaitLoad()
	page.MustWait(`()=>!!document.querySelector('[data-title-action="start"]')`)
	page.MustElement("[data-title-action=start]").MustFocus()
	if !page.MustEval(`() => {
		const b = document.activeElement;
		return b.textContent.includes('Enter') && b.getAttribute('aria-keyshortcuts') === 'Enter Space'
			&& document.querySelectorAll('[data-title-action="ship"][aria-pressed=true]').length === 1;
	}`).Bool() {
		t.Fatal("start shortcut or ship selection missing")
	}
	if !page.MustEval(`()=>['start','settings','daily','relics','mode'].every(id =>
		document.querySelector('[data-title-action="'+id+'"]')?.getBoundingClientRect().width > 0)`).Bool() {
		t.Fatal("a title control is missing")
	}
	page.MustElement("[data-ship=interceptor]").MustFocus()
	page.Keyboard.MustType(input.Space)
	page.MustWait(`()=>document.activeElement.getAttribute('aria-pressed')==='true' && game.settings.ship==='interceptor'`)
	page.MustElement("[data-title-action=mode]").MustFocus()
	page.Keyboard.MustType(input.Enter)
	page.MustWait(`()=>game.settings.mode==='endless' && !!document.activeElement.getAttribute('aria-label')`)
	page.Keyboard.MustType(input.KeyS)
	page.MustWait(`()=>document.activeElement.dataset.setting==='sound'`)
	if !page.MustEval(`() => {
		const controls = document.querySelectorAll('[data-setting]');
		return controls.length === 14 && Array.from(controls).every(c =>
			(c.getAttribute('aria-label') || c.textContent).trim() && c.getBoundingClientRect().width > 0);
	}`).Bool() {
		t.Fatal("a setting is missing its control or accessible name")
	}
	page.Keyboard.MustType(input.ArrowDown, input.ArrowRight)
	page.MustWait(`() => document.activeElement.dataset.setting === 'difficulty' &&
		document.activeElement.dataset.value === 'hard' && game.settings.diff === 'hard'`)
	page.Keyboard.MustType(input.ArrowDown, input.Home)
	page.MustWait(`() => document.activeElement.type === 'range' &&
		game.settings.vol === 0 && document.activeElement.getAttribute('aria-valuetext') === '0%'`)
	page.Keyboard.MustType(input.Escape)
	page.MustWait(`()=>document.activeElement.dataset.titleAction==='settings'`)
	page.Keyboard.MustType(input.Enter)
	page.MustWait(`()=>document.activeElement.dataset.setting==='sound'`)
	page.MustEval(`()=>{Object.assign(document.getElementById('host').style,{width:'340px',height:'470px'})}`)
	page.MustElement("[data-setting=quit]").MustFocus()
	page.Keyboard.MustType(input.Space)
	page.MustWait(`()=>document.activeElement.dataset.titleAction==='settings'`)
	page.MustElement("[data-title-action=start]").MustClick()
	page.MustWait(`()=>!document.querySelector('.galaxa-title-controls') && !document.querySelector('.galaxa-settings-controls')`)
	if !page.MustEval(`()=>['STAGE_INTRO','PLAYING'].includes(game.G.st) && errors.length===0`).Bool() {
		t.Fatal("start action left menu controls visible or did not enter the game")
	}
	if err := page.Keyboard.Press(input.ArrowLeft); err != nil {
		t.Fatal(err)
	}
	pressed := page.MustEval(`()=>game.G.kb.l`).Bool()
	if err := page.Keyboard.Release(input.ArrowLeft); err != nil {
		t.Fatal(err)
	}
	if !pressed || page.MustEval(`()=>game.G.kb.l`).Bool() {
		t.Fatal("the native start action did not return movement keys to the game")
	}
}
