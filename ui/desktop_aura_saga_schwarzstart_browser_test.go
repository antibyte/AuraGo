package ui

import (
	"fmt"
	"strings"
	"testing"
	"time"

	"github.com/go-rod/rod/lib/input"
	"github.com/go-rod/rod/lib/proto"
)

// Exercise the German story in an English shell with the model unavailable.
func TestDesktopAuraSagaBrowserSchwarzstart(t *testing.T) {
	requirePrecisionBrowserSmoke(t)
	b := newAuraSagaBrowser(t, 1280, 800)
	b.fx.setAIAvailable(false)
	page := b.page
	song := func(id string) {
		t.Helper()
		b.wait(20*time.Second, "song "+id, fmt.Sprintf(`()=>{const m=window.AuraSagaApp.debug.snapshot().music;return m?.kind==='song'&&m.id===%s&&m.status==='playing'}`, auraSagaJSString(id)))
	}
	finish := func() {
		t.Helper()
		b.key(input.ControlLeft)
		b.idle()
		b.mode("explore")
	}
	move := func(dir, place string) {
		t.Helper()
		page.MustElement(fmt.Sprintf(`button.sg-exit[data-sg-dir="%s"]`, dir)).MustClick()
		b.wait(15*time.Second, place, fmt.Sprintf(`()=>window.AuraSagaApp.debug.snapshot().placeId===%s`, auraSagaJSString(place)))
	}
	switchCircuit := func(remove, put string) {
		t.Helper()
		for _, id := range []string{remove, put} {
			before := page.MustEval(`()=>window.AuraSagaApp.debug.snapshot().turns`).Int()
			page.Timeout(10 * time.Second).MustElement(fmt.Sprintf(`button.sg-slot-cell[data-sg-id="%s"]`, id)).MustClick()
			b.wait(10*time.Second, "switch "+id, fmt.Sprintf(`()=>window.AuraSagaApp.debug.snapshot().turns>%d`, before))
			finish()
		}
	}
	resume := func() {
		t.Helper()
		b.fantasyReopen()
		b.wait(10*time.Second, "Schwarzstart resume", `()=>!!document.querySelector('.sg-cover[data-sg-story="schwarzstart"] button[data-sg-act="resume"]')`)
		page.MustElement(`.sg-cover[data-sg-story="schwarzstart"] button[data-sg-act="resume"]`).MustClick()
		b.wait(40*time.Second, "Schwarzstart resumed", `()=>{const d=window.AuraSagaApp.debug.snapshot();return d?.storyId==='schwarzstart'&&!d.queueBusy}`)
	}

	b.fantasyOpenShelf()
	b.wait(20*time.Second, "Schwarzstart cover", `()=>document.querySelector('.sg-cover[data-sg-story="schwarzstart"]')?.dataset.sgCover==='art'`)
	b.wait(10*time.Second, "first cover", `()=>document.activeElement?.dataset.sgStory==='fantasy'`)
	b.key(input.ArrowRight)
	b.wait(5*time.Second, "second cover", `()=>document.activeElement?.dataset.sgStory==='schwarzstart'`)
	b.shot(30, "schwarzstart-shelf")
	b.key(input.Enter)
	b.wait(40*time.Second, "Schwarzstart started", `()=>document.querySelector('.sg-app')?.dataset.sgScreen==='play'`)
	b.mode("beat")
	b.key(input.ControlLeft)
	b.wait(30*time.Second, "the first call", `()=>!!document.querySelector('.sg-page[data-sg-page="beat"] .sg-page-line')`)
	song("calm")
	b.shot(31, "schwarzstart-call")
	b.key(input.Digit2)
	finish()
	b.say("untersuche MARA")
	finish()
	if drawn := b.fantasyArt("control room", "warte"); !drawnHas(drawn, "mara") {
		t.Fatalf("MARA missing in the control room: %v", drawn)
	}
	b.shot(32, "schwarzstart-mara")
	move("s", "kai")
	finish()
	b.say("benutze Lot")
	finish()
	b.wait(15*time.Second, "pier revealed", `()=>!!document.querySelector('button.sg-exit[data-sg-dir="s"]:not(:disabled)')`)
	move("s", "steg")
	b.key(input.ControlLeft)
	b.wait(35*time.Second, "offline choice", `()=>document.querySelectorAll('.sg-page[data-sg-page="window"] .sg-page-line').length===2`)
	song("see")
	b.key(input.Digit1)
	finish()
	b.closeApp()
	resume()
	song("see")
	b.fantasyArt("the discovered pier", "steg")
	switchCircuit("glas", "schacht")
	move("s", "treppe")
	finish()
	b.fantasyArt("lit stairs", "treppe_an")
	b.shot(35, "schwarzstart-stairs")
	switchCircuit("schacht", "glas")
	b.fantasyArt("unlit stairs", "treppe")
	move("up", "sechs")
	finish()
	if drawn := b.fantasyArt("sixth floor", "sechs"); !drawnHas(drawn, "jule") {
		t.Fatalf("Jule missing on the sixth floor: %v", drawn)
	}
	if err := (proto.EmulationSetDeviceMetricsOverride{Width: 760, Height: 560, DeviceScaleFactor: 1}).Call(page); err != nil {
		t.Fatal(err)
	}
	b.wait(10*time.Second, "narrow", `()=>document.querySelector('.sg-app')?.dataset.sgLayout==='narrow'`)
	b.wait(5*time.Second, "command bar inside narrow window", `()=>{const a=document.querySelector('.sg-app').getBoundingClientRect(),c=document.querySelector('input.sg-cmd-input').getBoundingClientRect();return c.width>0&&c.left>=a.left-1&&c.right<=a.right+1&&c.bottom<=a.bottom+1}`)
	b.shot(33, "schwarzstart-jule-narrow")
	b.check("Schwarzstart exploration and resume")
	if err := (proto.EmulationSetDeviceMetricsOverride{Width: 1280, Height: 800, DeviceScaleFactor: 1}).Call(page); err != nil {
		t.Fatal(err)
	}
	b.wait(10*time.Second, "wide", `()=>document.querySelector('.sg-app')?.dataset.sgLayout==='wide'`)
	b.say("sprich mit Jule")
	b.key(input.ControlLeft)
	b.mode("talk")
	b.idle()
	before := page.MustEval(`()=>window.AuraSagaApp.debug.snapshot().turns`).Int()
	page.Timeout(10*time.Second).MustElementR(`button.sg-chip[data-sg-kind="topic"]`, "Warum fehlt deine Straße").MustClick()
	b.wait(10*time.Second, "street testimony", fmt.Sprintf(`()=>window.AuraSagaApp.debug.snapshot().turns>%d`, before))
	b.key(input.ControlLeft)
	b.idle()
	b.key(input.Escape)
	finish()
	for _, step := range [][2]string{{"down", "treppe"}, {"n", "steg"}, {"n", "kai"}, {"n", "warte"}, {"down", "archiv"}} {
		move(step[0], step[1])
		finish()
	}
	b.say("benutze Lochrolle")
	finish()
	move("up", "warte")
	finish()
	move("n", "bahn")
	b.key(input.ControlLeft)
	b.wait(20*time.Second, "Ruth's interlude", `()=>!!document.querySelector('.sg-page[data-sg-page="window"] .sg-page-line')`)
	b.key(input.Digit2)
	finish()
	move("n", "werk")
	finish()
	b.say("benutze Fahrzelle")
	b.key(input.ControlLeft)
	b.wait(20*time.Second, "three recipients", `()=>document.querySelectorAll('.sg-page[data-sg-page="beat"] .sg-page-line').length===3`)
	b.key(input.Digit3)
	finish()
	song("tense")
	move("s", "bahn")
	finish()
	move("s", "warte")
	finish()
	b.say("benutze Startpult")
	b.key(input.ControlLeft)
	b.wait(20*time.Second, "one pair or back", `()=>document.querySelectorAll('.sg-page[data-sg-page="beat"] .sg-page-line').length===2`)
	b.key(input.Digit1)
	b.key(input.ControlLeft)
	b.wait(35*time.Second, "ending", `()=>!!document.querySelector('.sg-page[data-sg-page="ending"]')`)
	b.fantasyArt("lake epilogue", "ending_karte")
	song("end")
	got := b.str(`()=>document.querySelector('.sg-page[data-sg-page="ending"]').textContent`)
	for _, fragment := range []string{"Die saubere Karte", "als Störung", "Lastenaufzug"} {
		if !strings.Contains(got, fragment) {
			t.Fatalf("ending missing %q in %q", fragment, got)
		}
	}
	b.shot(34, "schwarzstart-lake")
	b.check("Schwarzstart ending")
}
