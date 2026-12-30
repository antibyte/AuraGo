package ui

import (
	"testing"

	"github.com/go-rod/rod/lib/input"
)

func TestDesktopSDKWindowControlKeyboardBrowser(t *testing.T) {
	page := openSDKContextMenuDesktop(t)
	page.MustSetViewport(1280, 720, 1.5, false)
	setSDKContextMenuTheme(page, "fruity")
	page.MustEval(`()=>auditTest.openApp('ctxprobe')`)
	waitSDKContextMenuFrame(page, sdkContextMenuWindowFrame)

	// A round trip through the frame's real SDK port drains all earlier key events.
	keys := func(n int) string {
		t.Helper()
		page.MustEval(`(sel,n)=>document.querySelector(sel).contentWindow.postMessage({sync:n},'*')`, sdkContextMenuWindowFrame, n)
		page.MustWait(`n=>probe.sync===n`, n)
		return page.MustEval(`()=>probe.keys.splice(0).map(k=>k.key).join(',')`).Str()
	}
	maximized := func() bool {
		return page.MustEval(`()=>!!auditTest.state.windows.get(auditTest.state.activeWindowId).maximized`).Bool()
	}
	bounds := func() string {
		t.Helper()
		page.MustWait(`()=>{const w=auditTest.state.windows.get(auditTest.state.activeWindowId);
			return !!w && !w.element.matches('.vd-window-bounds-animated,.vd-window-opening')}`)
		return page.MustEval(`()=>{const w=auditTest.state.windows.get(auditTest.state.activeWindowId), e=w.element;
			return JSON.stringify([e.offsetLeft,e.offsetTop,e.offsetWidth,e.offsetHeight]);}`).Str()
	}
	initial := bounds()
	initialTitle := page.MustEval(`()=>auditTest.state.windows.get(auditTest.state.activeWindowId).element.querySelector('[data-action=maximize]').title`).Str()
	for i, key := range []input.Key{input.Enter, input.Space} {
		before := maximized()
		page.MustEval(`()=>auditTest.state.windows.get(auditTest.state.activeWindowId).element.querySelector('[data-action=maximize]').focus()`)
		page.Keyboard.MustType(key)
		if got := keys(i + 1); got != "" {
			t.Errorf("generated app also received window action %q", got)
		}
		if maximized() == before {
			t.Error("window control did not activate")
		}
		title := page.MustEval(`()=>{const b=auditTest.state.windows.get(auditTest.state.activeWindowId).element.querySelector('[data-action=maximize]');
			return b.title === b.getAttribute('aria-label') ? b.title : ''}`).Str()
		if title == "" || (title == initialTitle) != (i == 1) {
			t.Errorf("window control still has wrong name at step %d: %q, original %q", i+1, title, initialTitle)
		}
		if got := bounds(); i == 1 && got != initial {
			t.Errorf("restore bounds %s, expected %s", got, initial)
		}
	}

	// A button can disappear while Enter is held down.
	page.MustEval(`() => {
		const button = auditTest.state.windows.get(auditTest.state.activeWindowId).element.querySelector('[data-action=maximize]');
		button.focus();
		const send = (target, type, repeat) => target.dispatchEvent(new KeyboardEvent(type, {
			key:'Enter', code:'Enter', repeat, bubbles:true, cancelable:true
		}));
		send(button, 'keydown', false);
		button.blur();
		send(document.body, 'keydown', true);
		send(document.body, 'keyup', false);
	}`)
	if got := keys(3); got != "" {
		t.Errorf("generated app also received window key repeat or release %q", got)
	}
	page.Keyboard.MustType(input.Enter, input.ArrowRight)
	if got := keys(4); got != "Enter,Enter release,ArrowRight" {
		t.Fatalf("active app received %q after focus left the controls", got)
	}
}
