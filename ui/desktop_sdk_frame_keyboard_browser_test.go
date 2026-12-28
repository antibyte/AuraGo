package ui

import (
	"testing"

	"github.com/go-rod/rod/lib/input"
)

func TestDesktopSDKWindowControlKeyboardBrowser(t *testing.T) {
	page := openSDKContextMenuDesktop(t)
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
