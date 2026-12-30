package ui

import (
	"fmt"
	"net/http"
	"testing"

	"github.com/go-rod/rod/lib/input"
)

func TestDesktopPetPickerAccessibleChoicesBrowser(t *testing.T) {
	page := desktopAuditBrowserWithAPI(t, map[string]http.Handler{
		"/api/desktop/pets": http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			if r.Method != http.MethodGet {
				t.Errorf("preview must not change the active pet: %s", r.Method)
				http.Error(w, "unexpected mutation", http.StatusBadRequest)
				return
			}
			w.Header().Set("Content-Type", "application/json")
			fmt.Fprint(w, `{"active_pet_id":"clippit","pets":[
				{"id":"clippit","display_name":"Clippy","description":"Original","default_description":true},
				{"id":"dobby","display_name":"Dobby","description":"Original","default_description":true},
				{"id":"tux","display_name":"Tux","description":"Custom <b>text</b>"},
				{"id":"alias-1","display_name":"A & \"B\""},
				{"id":"alias-2","display_name":"A & \"B\""},
				{"id":"aurago-chess-king-white-3d","display_name":"König","subcategory":"3d"},
				{"id":"aurago-chess-king-black-3d","display_name":"König","subcategory":"3d"}
			]}`)
		}),
	})
	page.MustEval(`()=>auditTest.openApp('pet-picker')`)
	page.MustWait(`()=>document.querySelectorAll('.vd-pet-picker-select').length===7`)
	verify := func(colour string) {
		t.Helper()
		if !page.MustEval(`colour=>{
			const buttons = [...document.querySelectorAll('.vd-pet-picker-card:not([hidden]) .vd-pet-picker-select')];
			const names = buttons.map(b=>b.getAttribute('aria-label')||'');
			return buttons.length===6 && names.every((n,i)=>n.includes('Auswählen') &&
				n.includes(buttons[i].parentElement.querySelector('.vd-pet-picker-name').textContent)) &&
				new Set(names).size===6 && names[3].includes('A & "B"') && names[5].includes(colour) &&
				buttons.every(b=>b.getAttribute('aria-pressed')===String(b.dataset.id==='clippit'));
		}`, colour).Bool() {
			t.Errorf("expected six distinct visible pet names, selected Clippy and %s", colour)
		}
	}
	verify("Weiß")
	page.MustElement(".vd-pet-picker-select").MustFocus()
	page.Keyboard.MustType(input.Tab)
	if got := page.MustEval(`()=>document.activeElement.dataset.id`).Str(); got != "dobby" {
		t.Errorf("Tab after Clippy focused %q", got)
	}
	if !page.MustEval(`()=>{
		const texts = [...document.querySelectorAll('.vd-pet-picker-desc')].map(e=>e.textContent);
		return texts[0].includes('Büroklammer') && texts[1].includes('Hauself') && texts[2]==='Custom <b>text</b>';
	}`).Bool() {
		t.Error("expected translated defaults and literal custom text")
	}
	page.MustElement(".vd-pet-picker-card:not([hidden]) button[data-variant=black]").MustClick()
	page.MustWait(`()=>document.activeElement.dataset.variant==='black' && document.activeElement.getAttribute('aria-pressed')==='true'`)
	verify("Schwarz")
}
