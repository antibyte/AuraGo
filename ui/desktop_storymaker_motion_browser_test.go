package ui

import "testing"

func TestStorymakerMotionLibraryBrowser(t *testing.T) {
	fixture := newStorymakerFixture(t)
	page := storymakerBrowserPage(t, fixture)
	page.MustElement(`[data-stm="new-title"]`).MustInput("Motion")
	page.MustElement(`[data-stm="create-project"]`).MustClick()
	storymakerWait(t, page, `()=>document.querySelectorAll('[data-stm="scene"]').length===1 && document.querySelector('[data-stm="clock-total"]').textContent!=='0:00.0'`)
	id := fixture.projectIDs()[0]
	click := func(selector string) { t.Helper(); storymakerClick(t, page, selector) }
	storymakerWait(t, page, `()=>document.querySelector('canvas[data-scene="s1"]')?.dataset.drawn==='true'`)
	page.MustEval(`()=>{window.initialThumb=document.querySelector('canvas[data-scene="s1"]').toDataURL()}`)
	click(`[data-stm="side-tab"][data-tab="library"]`)
	click(`[data-stm="library-tab"][data-kind="prop"]`)
	click(`[data-stm="animated-only"]`)
	storymakerWait(t, page, `()=>document.querySelectorAll('[data-stm="library-card"][data-kind="prop"]').length===100 && document.querySelector('[data-id="prop.rain"] img')?.naturalWidth>0`)
	storymakerShot(t, page, "motion-props")
	click(`[data-stm="library-card"][data-id="prop.rain"]`)
	storymakerWait(t, page, `()=>{const c=document.querySelector('canvas[data-scene="s1"]');return c?.dataset.drawn==='true' && c.toDataURL()!==window.initialThumb}`)
	click(`[data-stm="library-tab"][data-kind="sfx"]`)
	storymakerWait(t, page, `()=>document.querySelectorAll('[data-stm="listen"]').length===111`)
	click(`[data-stm="loops-only"]`)
	storymakerWait(t, page, `()=>document.querySelectorAll('[data-stm="listen"]').length===20`)
	// Observe real playback, including teardown when leaving a looping audition.
	page.MustEval(`()=>{window.Audio=class extends Audio{constructor(...args){super(...args);window.lastAudition=this}}}`)
	page.MustElement(`[data-stm="listen"][data-id="sfx.rain-light"]`).MustClick()
	storymakerWait(t, page, `()=>window.lastAudition?.loop && lastAudition.currentTime>0 && !lastAudition.paused`)
	storymakerShot(t, page, "motion-sounds")
	click(`[data-stm="side-tab"][data-tab="scene"]`)
	storymakerWait(t, page, `()=>lastAudition.paused && !lastAudition.hasAttribute('src')`)
	click(`[data-stm="side-tab"][data-tab="library"]`)
	click(`[data-stm="library-card"][data-id="sfx.rain-light"]`)
	storymakerWait(t, page, `()=>document.querySelector('[data-stm="remove-sfx"]') && document.querySelector('[data-stm="save-state"]')?.dataset.state==='saved'`)
	scene := func() map[string]any {
		story, _ := fixture.storedStory(id)
		return story["scenes"].([]any)[0].(map[string]any)
	}
	if !page.MustElement(`[data-stm="library-card"][data-id="sfx.rain-light"]`).MustProperty("disabled").Bool() {
		t.Fatal("the same loop could be added twice")
	}
	saved := scene()
	if saved["props"].([]any)[0].(map[string]any)["item"] != "prop.rain" || saved["beats"].([]any)[0].(map[string]any)["sound"] != "sfx.rain-light" {
		t.Fatalf("stored scene: %+v", saved)
	}
	click(`[data-stm="side-tab"][data-tab="scene"]`)
	click(`[data-stm="remove-sfx"]`)
	storymakerWait(t, page, `()=>!document.querySelector('[data-stm="remove-sfx"]') && document.querySelector('[data-stm="save-state"]')?.dataset.state==='saved'`)
	if beats, _ := scene()["beats"].([]any); len(beats) != 0 {
		t.Fatalf("beats after removal: %+v", beats)
	}
	storymakerNoErrors(t, page)
}
