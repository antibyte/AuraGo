package ui

import (
	"testing"
	"time"
)

// An address can name a setting: another part of AuraGo that sends somebody here for one switch does not leave them at the
// top of a long page.
func TestConfigAddressOpensASettingBrowser(t *testing.T) {
	requirePrecisionBrowserSmoke(t)
	origin := configRefreshFixtureOrigin(t, "en", true)
	page := newSmokeBrowser(t).MustPage(origin + "/config#virtual_desktop?virtual_desktop.code_studio.allow_network").Timeout(60 * time.Second)
	defer page.MustClose()
	seen := `path=>{
		const field=document.querySelector('#content .toggle[data-path="'+path+'"]');
		if(!field||location.hash!=='#virtual_desktop')return false;
		const {top,bottom}=field.getBoundingClientRect();
		return top>0&&bottom<innerHeight&&!!field.closest('.pw-field-focus');
	}`
	page.MustWait(seen, "virtual_desktop.code_studio.allow_network")

	// In the same section what was changed and not saved stays as it is.
	const readonly = `#content .toggle[data-path="virtual_desktop.readonly"]`
	was := page.MustEval(`selector=>document.querySelector(selector).classList.contains('on')`, readonly).Bool()
	clickConfigSwitch(page, readonly)
	page.MustEval(`()=>{location.hash='#virtual_desktop?virtual_desktop.allow_agent_control';}`)
	page.MustWait(seen, "virtual_desktop.allow_agent_control")
	if !page.MustEval(`(selector,was)=>document.querySelector(selector).classList.contains('on')!==was&&hasUnsavedConfigChanges()`, readonly, was).Bool() {
		t.Fatal("an address in the same section lost a change")
	}
	page.MustEval(dropConfigUnloadGuard)

	// Another section, and a field to type in: the keyboard stands in it.
	clickConfigSwitch(page, readonly)
	page.MustWait(`()=>!hasUnsavedConfigChanges()`)
	page.MustEval(`()=>{location.hash='#server?server.preview_domain';}`)
	page.MustWait(`()=>location.hash==='#server'&&document.activeElement?.dataset.path==='server.preview_domain'`)
}
