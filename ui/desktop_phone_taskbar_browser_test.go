package ui

import (
	"testing"
	"time"

	"github.com/go-rod/rod/lib/proto"
)

// A 12-hour clock ("07:17 PM") is twice as wide as a 24-hour one and squeezes the tray buttons of a phone, so AM and PM are left out
// there. The locale is set, because the machine's own one decides which clock a browser shows.
func TestDesktopPhoneTaskbarTwelveHourClockBrowser(t *testing.T) {
	s := newThemeSweepSession(t, "no-preference")
	if err := (proto.EmulationSetLocaleOverride{Locale: "en-US"}).Call(s.page); err != nil {
		t.Fatal(err)
	}
	// The clock is drawn every 15 seconds.
	s.waitFor(t, "12-hour clock with AM or PM", 25*time.Second, `()=>/^\d\d:\d\d\s[AP]M$/.test(document.getElementById('vd-clock').textContent) && [...document.querySelectorAll('.vd-clock-period')].some(e=>e.offsetWidth>0)`)
	wide := s.eval(t, `()=>document.querySelector('#vd-clock > span').offsetWidth`).Value.Int()
	s.page.MustSetViewport(390, 844, 1, true)
	s.page.MustElement("#vd-taskbar-more").MustClick()
	s.waitFor(t, "phone clock without AM or PM", 8*time.Second, `()=>innerWidth===390 && document.getElementById('vd-clock').offsetWidth>0 && [...document.querySelectorAll('.vd-clock-period')].every(e=>!e.offsetWidth)`)
	if phone := s.eval(t, `()=>document.querySelector('#vd-clock > span').offsetWidth`).Value.Int(); phone < 20 || phone > wide-15 {
		t.Fatalf("the phone clock is %d px wide, with AM or PM it is %d px", phone, wide)
	}
}
