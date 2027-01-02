package ui

import (
	"fmt"
	"testing"
	"time"

	"github.com/go-rod/rod/lib/proto"
)

const iconLayoutFillJS = `(count, positions) => {
	localStorage.setItem('aurago.desktop.iconPositions.v1', JSON.stringify(positions || {}));
	localStorage.removeItem('aurago.desktop.iconGrid.v1');
	const b = auditTest.state.bootstrap;
	b.shortcuts = b.builtin_apps.slice(0, count).map(app => ({ id: 's-' + app.id, target_type: 'app', target_id: app.id, name: app.name }));
	auditTest.renderIcons();
}`

type iconLayoutReport struct {
	Icons, Overlaps, Columns int
	Covered                  []string
	Bar                      float64
	Lowest                   float64
}

// iconLayoutReportJS compares every icon with what the bar really draws: the whole bar, or the dock at its widest.
const iconLayoutReportJS = `() => {
	const body = document.body, bar = document.querySelector('.vd-taskbar'), apps = document.getElementById('vd-taskbar-apps');
	const workspace = document.getElementById('vd-workspace').getBoundingClientRect();
	const dock = body.dataset.shell === 'dock';
	const box = (dock ? apps : bar).getBoundingClientRect();
	const widest = dock ? Math.min(innerWidth, parseFloat(getComputedStyle(apps).maxWidth)) : innerWidth;
	const left = (innerWidth - widest) / 2, right = left + widest;
	const overhang = dock ? 0 : parseFloat(getComputedStyle(body).getPropertyValue('--vd-icon-overhang')) || 0;
	const top = box.top - overhang;
	const icons = [...document.querySelectorAll('.vd-icon')].map(el => ({ id: el.dataset.id, r: el.getBoundingClientRect() }));
	let overlaps = 0;
	icons.forEach((a, i) => icons.slice(i + 1).forEach(b => {
		if (a.r.left < b.r.right - 1 && b.r.left < a.r.right - 1 && a.r.top < b.r.bottom - 1 && b.r.top < a.r.bottom - 1) overlaps++;
	}));
	return { icons: icons.length, overlaps, columns: new Set(icons.map(i => i.r.left)).size, bar: top, lowest: Math.max(...icons.map(i => i.r.bottom)),
		covered: icons.filter(i => i.r.bottom > workspace.bottom || (i.r.bottom > top && i.r.right > left && i.r.left < right)).map(i => i.id + '@' + Math.round(i.r.bottom)) };
}`

func (s *themeSweepSession) setIconViewport(t *testing.T, width, height int) {
	t.Helper()
	if err := s.page.SetViewport(&proto.EmulationSetDeviceMetricsOverride{Width: width, Height: height, DeviceScaleFactor: 1}); err != nil {
		t.Fatalf("set the %dx%d viewport: %v", width, height, err)
	}
}

// The lowest row of the icon grid once stood behind the taskbar in nearly every theme.
func TestDesktopIconLayoutClearsBarBrowser(t *testing.T) {
	s := newThemeSweepSession(t, "reduce")
	for _, combo := range themeSweepCombinations(t, parseDesktopThemeRegistry(t)) {
		theme := combo.theme
		updates := map[string]string{"appearance.theme": theme.ID, "appearance.icon_theme": theme.IconTheme, "windows.animations": "false"}
		if theme.SchemeSetting != "" {
			updates[theme.SchemeSetting] = combo.mode
		}
		s.store.set(updates)
		s.setIconViewport(t, 1920, 1080)
		s.pushSettings(t)
		s.eval(t, iconLayoutFillJS, 30, nil)
		for _, size := range [][2]int{{1920, 1080}, {2560, 1440}, {1366, 768}, {1280, 950}, {420, 900}} {
			t.Run(fmt.Sprintf("%s-%dx%d", combo.label(), size[0], size[1]), func(t *testing.T) {
				// No render call here: the layout has to follow the new size on its own.
				s.setIconViewport(t, size[0], size[1])
				s.settle(t)
				s.settle(t)
				var got iconLayoutReport
				s.evalInto(t, &got, iconLayoutReportJS)
				if got.Icons < 30 && size[0] > 820 {
					t.Errorf("only %d of 30 icons are shown", got.Icons)
				}
				if len(got.Covered) > 0 || got.Overlaps > 0 {
					t.Errorf("bar starts at %.0f, covered icons %v, overlapping pairs %d", got.Bar, got.Covered, got.Overlaps)
				}
				// The rule must not waste a row either.
				if room := got.Bar - got.Lowest; theme.Shell == "taskbar" && size[0] > 820 && room >= 104+8 {
					t.Errorf("%.0f px stay empty above the bar, a whole row fits there", room)
				}
			})
		}
	}
}

func TestDesktopIconLayoutKeepsChosenPlacesBrowser(t *testing.T) {
	s := newThemeSweepSession(t, "reduce")
	s.setIconViewport(t, 1920, 1080)
	s.pushSettings(t)
	place := func(index int) (left, top int) {
		t.Helper()
		var got struct{ Left, Top int }
		s.evalInto(t, &got, `(index) => { const el = document.querySelector('.vd-icon[data-id="s-' + auditTest.state.bootstrap.builtin_apps[index].id + '"]');
			return { left: parseInt(el.style.left, 10), top: parseInt(el.style.top, 10) }; }`, index)
		return got.Left, got.Top
	}
	id := func(index int) string {
		return s.eval(t, `(index) => 's-' + auditTest.state.bootstrap.builtin_apps[index].id`, index).Value.Str()
	}
	report := func() iconLayoutReport {
		t.Helper()
		var got iconLayoutReport
		s.evalInto(t, &got, iconLayoutReportJS)
		return got
	}

	// 0 was put where the second column starts, 1 behind the bar, 2 freely in the middle.
	chosen := map[string]map[string]int{id(0): {"x": 110, "y": 18}, id(1): {"x": 700, "y": 984}, id(2): {"x": 633, "y": 347}}
	s.eval(t, iconLayoutFillJS, 14, chosen)
	if left, top := place(0); left != 110 || top != 18 {
		t.Errorf("the icon at the top of column two moved to %d,%d", left, top)
	}
	if left, top := place(2); left != 633 || top != 347 {
		t.Errorf("the freely placed icon moved to %d,%d", left, top)
	}
	if left, top := place(1); top+88 > 1026 || top < 700 || left < 600 || left > 800 {
		t.Errorf("the icon behind the bar is shown at %d,%d, not in a free cell close by", left, top)
	}
	if got := report(); len(got.Covered) > 0 || got.Overlaps > 0 {
		t.Errorf("covered %v, overlapping pairs %d", got.Covered, got.Overlaps)
	}
	if y := s.eval(t, `(id) => JSON.parse(localStorage.getItem('aurago.desktop.iconPositions.v1'))[id].y`, id(1)).Value.Int(); y != 984 {
		t.Errorf("the saved place was rewritten to y=%d", y)
	}
	s.setIconViewport(t, 1920, 1300)
	s.settle(t)
	s.settle(t)
	if left, top := place(1); left != 700 || top != 984 {
		t.Errorf("in a taller window the icon stands at %d,%d, not at its saved place", left, top)
	}
	s.setIconViewport(t, 1920, 1080)
	s.settle(t)
	s.settle(t)

	// A real drag to the lower edge ends above the bar, free and on the grid.
	for _, grid := range []bool{false, true} {
		s.eval(t, iconLayoutFillJS, 14, map[string]interface{}{})
		s.eval(t, `(on) => localStorage.setItem('aurago.desktop.iconGrid.v1', JSON.stringify(on))`, grid)
		left, top := place(3)
		mouse := s.page.Mouse
		mouse.MustMoveTo(float64(left+40), float64(top+30))
		mouse.MustDown(proto.InputMouseButtonLeft)
		for _, y := range []float64{500, 800, 1000, 1076} {
			mouse.MustMoveTo(900, y)
		}
		mouse.MustUp(proto.InputMouseButtonLeft)
		s.waitFor(t, "the dropped icon to be saved", 5*time.Second, `(id) => !!JSON.parse(localStorage.getItem('aurago.desktop.iconPositions.v1') || '{}')[id]`, id(3))
		if left, top = place(3); left < 700 || top < 800 || top+88 > 1026-8 {
			t.Errorf("grid %v: the icon dropped at the lower edge stands at %d,%d", grid, left, top)
		}
	}

	// A dock that folds up keeps the icons where they are.
	s.store.set(map[string]string{"appearance.theme": "fruity"})
	s.setIconViewport(t, 1280, 950)
	s.pushSettings(t)
	s.eval(t, iconLayoutFillJS, 30, nil)
	s.settle(t)
	places := `() => JSON.stringify([...document.querySelectorAll('.vd-icon')].map(el => el.style.left + el.style.top))`
	before := s.eval(t, places).Value.Str()
	s.eval(t, `async () => { document.body.classList.add('fruity-dock-collapsed'); await new Promise(r => setTimeout(r, 700)); auditTest.renderIcons(); }`)
	if after := s.eval(t, places).Value.Str(); after != before {
		t.Errorf("folding the dock moved the icons:\n%s\n%s", before, after)
	}
}
