package ui

import (
	"testing"
	"time"

	"github.com/go-rod/rod/lib/input"
)

func TestDesktopWidgetDrawerFocusBrowser(t *testing.T) {
	page := desktopAuditBrowser(t).Timeout(time.Minute)
	page.MustSetViewport(390, 844, 1, false)
	page.MustEval(`() => {
		window.widgetDrawerForeignEscapeActions = 0;
		const countEscape = event => { if (event.key === 'Escape') window.widgetDrawerForeignEscapeActions++; };
		window.addEventListener('keydown', countEscape, true);
		document.addEventListener('keydown', countEscape);
	}`)
	page.MustEval(`() => {
		const widgets = Array.from({length: 12}, (_, index) => ({
			id: 'drawer-test-' + index,
			name: 'Widget ' + (index + 1),
			builtin: index % 2 === 0,
			visible: index % 3 === 0,
		}));
		auditTest.state.bootstrap.all_widgets = widgets;
	}`)
	if !page.MustEval(`() => {
		const drawer = document.getElementById('vd-widget-drawer');
		return drawer.getAttribute('aria-hidden') === 'true' && drawer.getAttribute('aria-modal') === 'false'
			&& drawer.inert && !drawer.classList.contains('open') && !document.getElementById('main-content').inert;
	}`).Bool() {
		t.Fatal("closed widget drawer was not initially hidden and inert")
	}
	page.MustElement("#vd-taskbar-more").MustClick()
	waitForJSBool(t, page, `() => document.getElementById('vd-taskbar-overflow').dataset.open === 'true'`)
	page.MustElement("#vd-widget-drawer-btn").MustClick()
	waitForJSBool(t, page, `() => {
		const drawer = document.getElementById('vd-widget-drawer');
		return drawer.classList.contains('open') && drawer.getAttribute('aria-hidden') === 'false'
			&& drawer.getAttribute('aria-modal') === 'true' && !drawer.inert
			&& document.getElementById('main-content').inert
			&& document.activeElement === document.getElementById('vd-widget-drawer-close')
			&& drawer.querySelectorAll('.vd-widget-drawer-card-btn').length === 12;
	}`)
	page.Keyboard.MustType(input.Tab).MustType(input.Tab)
	if !page.MustEval(`() => {
		const drawer = document.getElementById('vd-widget-drawer');
		const active = document.activeElement;
		return drawer.contains(active) && active.id !== 'vd-widget-drawer-close'
			&& active.getClientRects().length > 0 && !document.getElementById('main-content').contains(active);
	}`).Bool() {
		t.Fatal("Tab from the opener must move focus into the visible widget drawer")
	}
	page.MustElement("#vd-widget-drawer-close").MustClick()
	waitForJSBool(t, page, `() => {
		const drawer = document.getElementById('vd-widget-drawer');
		return !drawer.classList.contains('open') && drawer.getAttribute('aria-hidden') === 'true'
			&& drawer.getAttribute('aria-modal') === 'false' && drawer.inert
			&& !document.getElementById('main-content').inert
			&& document.activeElement === document.getElementById('vd-widget-drawer-btn');
	}`)
	page.MustElement("#vd-widget-drawer-btn").MustClick()
	page.MustEval(`() => {
		const actions = [...document.querySelectorAll('#vd-widget-drawer button')];
		actions.at(-1).focus();
	}`)
	page.Keyboard.MustType(input.Tab)
	waitForJSBool(t, page, `() => document.activeElement === document.getElementById('vd-widget-drawer-close')`)
	dispatchDesktopEscapeRepeat(t, page)
	waitForJSBool(t, page, `() => {
		const drawer = document.getElementById('vd-widget-drawer');
		return !drawer.classList.contains('open') && drawer.inert
			&& drawer.getAttribute('aria-modal') === 'false'
			&& !document.getElementById('main-content').inert
			&& document.activeElement === document.getElementById('vd-widget-drawer-btn')
			&& window.widgetDrawerForeignEscapeActions === 0;
	}`)
	page.MustElement("#vd-widget-drawer-btn").MustClick()
	page.MustEval(`() => document.getElementById('vd-widget-drawer-backdrop').click()`)
	waitForJSBool(t, page, `() => {
		const drawer = document.getElementById('vd-widget-drawer');
		return !drawer.classList.contains('open') && drawer.inert
			&& !document.getElementById('main-content').inert
			&& document.activeElement === document.getElementById('vd-widget-drawer-btn');
	}`)
	page.MustElement("#vd-taskbar-more").MustClick()
	waitForJSBool(t, page, `() => document.getElementById('vd-taskbar-overflow').dataset.open === 'false'`)
	page.MustEval(`() => document.querySelector('.skip-link').focus()`)
	page.Keyboard.MustType(input.Tab)
	if !page.MustEval(`() => {
		const drawer = document.getElementById('vd-widget-drawer');
		const active = document.activeElement;
		const rect = active.getBoundingClientRect();
		return !drawer.contains(active) && active.getClientRects().length > 0
			&& rect.left >= -1 && rect.right <= innerWidth + 1
			&& rect.top >= -1 && rect.bottom <= innerHeight + 1;
	}`).Bool() {
		t.Fatal("Tab after the skip link entered a hidden drawer or focused an unreachable control")
	}
	if errors := page.MustEval(`() => fixtureErrors.join('\n')`).Str(); errors != "" {
		t.Fatalf("page errors: %s", errors)
	}
}
