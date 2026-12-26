package ui

import "testing"

// Both the designer and the player must separate the light window from the entire stage.
func TestWasBasLightFormContrastBrowser(t *testing.T) {
	page := newSmokeBrowser(t).MustPage("about:blank")
	page.MustEval("() => {\n" + wasbasRegRead(t, "js/wasbas/runtime/gui.js") + "\n}")
	page.MustEval(`(forms, designer) => {
		const style = document.head.appendChild(document.createElement('style'));
		style.textContent = forms;
		const stage = document.body.appendChild(document.createElement('div'));
		const frame = stage.appendChild(document.createElement('div'));
		frame.className = 'wbf-window';
		const luminance = rgb => {
			const [r,g,b] = rgb.match(/\d+/g).map(n => n / 255)
				.map(v => v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4);
			return .2126*r + .7152*g + .0722*b;
		};
		for (const surface of ['wbf-viewport', 'wb-fd-work']) {
			stage.className = surface;
			if (surface === 'wb-fd-work') style.textContent += designer;
			for (const theme of ['AuraGoLight', 'iOS']) {
				WasBasForms.applyTheme(stage, theme);
				const stops = getComputedStyle(stage).backgroundImage.match(/rgb\([^)]+\)/g);
				if (!stops) throw new Error(theme + ' missing stage gradient in ' + surface);
				const panel = getComputedStyle(frame).backgroundColor;
				const ratio = (luminance(panel) + .05) / (Math.max(...stops.map(luminance)) + .05);
				if (ratio < 3) throw new Error(theme + ' contrast in ' + surface + ' is ' + ratio.toFixed(2) + ':1, want at least 3:1');
			}
		}
	}`, wasbasRegRead(t, "css/wasbas-forms.css"), wasbasRegRead(t, "css/desktop-app-wasbas-designer.css"))
}
