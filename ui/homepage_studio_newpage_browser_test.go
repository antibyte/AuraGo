package ui

import (
	"strings"
	"testing"
)

// homepageStudioNewPageMount is the smoke mount with a provider list, a design
// catalog and a translator that marks keys, so suggestion prompts are visible.
func homepageStudioNewPageMount(t *testing.T) string {
	t.Helper()
	const anchor = "\t\treturn {};\n\t};"
	if !strings.Contains(homepageStudioSmokeMount, anchor) {
		t.Fatal("smoke mount changed: the API fallback anchor is gone")
	}
	extra := `		if (url.indexOf('/api/desktop/integrations/providers') === 0) {
			return { providers: [
				{ id: 'p1', name: 'Main', model: 'm-main' },
				{ id: 'p2', name: 'Second', model: 'm-a', models: ['m-a', 'm-b'] },
				{ id: 'dec', name: 'Decisions', usage: 'decisions' }
			] };
		}
		if (url.indexOf('/api/homepage/designs') === 0) {
			return { designs: [{ id: 'aurora', name: 'Aurora' }, { id: 'paper', name: 'Paper' }] };
		}
`
	mount := strings.Replace(homepageStudioSmokeMount, anchor, extra+anchor, 1)
	return strings.Replace(mount, "t: key => key,", "t: key => '[' + key + ']',", 1)
}

// TestHomepageStudioNewPageBrowser drives the "New page" dialog in a real
// browser: open, Escape, validation, suggestions, choices and the chat turn.
func TestHomepageStudioNewPageBrowser(t *testing.T) {
	requirePrecisionBrowserSmoke(t)
	page := newSmokeBrowser(t).MustPage(newPrecisionSmokeOrigin(t))
	defer page.MustClose()

	page.MustSetViewport(1440, 900, 1, false)
	page.MustSetDocumentContent(`<!doctype html><html><head><meta charset="utf-8"></head><body><div id="hp-host"></div></body></html>`)
	for _, asset := range []string{
		"js/desktop/apps/homepage-studio-preview.js",
		"js/desktop/apps/homepage-studio-sites.js",
		"js/desktop/apps/homepage-studio-history.js",
		"js/desktop/apps/homepage-studio-designs.js",
		"js/desktop/apps/homepage-studio-annotate.js",
		"js/desktop/apps/homepage-studio-newpage.js",
		"js/desktop/apps/homepage-studio.js",
	} {
		if err := page.AddScriptTag("", readDesktopAssetText(t, asset)); err != nil {
			t.Fatalf("load %s: %v", asset, err)
		}
	}
	for _, name := range []string{"css/desktop-app-homepage-studio.css", "css/desktop-app-homepage-studio-newpage.css"} {
		if err := page.AddStyleTag("", normalizeAssetText(mustReadUIFile(t, name))); err != nil {
			t.Fatalf("load %s: %v", name, err)
		}
	}
	if err := page.AddStyleTag("", `:root { --vd-accent: rgb(255, 0, 170); --vd-text: #111; }
#hp-host { width: 1200px; height: 700px; }`); err != nil {
		t.Fatalf("load the fixture style: %v", err)
	}
	if mounted := page.MustEval(homepageStudioNewPageMount(t), homepageStudioSmokeSites).Str(); mounted != "mounted" {
		t.Fatalf("homepage studio workbench did not mount: %q", mounted)
	}

	result := page.MustEval(`async () => {
		const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
		const root = document.getElementById('hp-root-test-window');
		const out = {};

		/* A site is selected before: the new page must let go of it. */
		const card = root.querySelector('[data-site-id="1"], .vd-hp-site');
		if (card) card.click();
		await wait(300);
		out.siteSelectedBefore = !!root.querySelector('.vd-hp-site.is-selected');

		const open = root.querySelector('#hp-new-page-test-window');
		if (!open) return { error: 'no New page button' };
		open.focus();
		open.click();
		await wait(150);
		let overlay = root.querySelector('.vd-hp-np-overlay');
		if (!overlay) return { error: 'dialog did not open' };
		const box = overlay.getBoundingClientRect();
		out.coversWindow = box.width > 1000 && box.height > 600;
		out.promptFocused = document.activeElement === overlay.querySelector('[data-hp-np-prompt]');
		out.targets = overlay.querySelectorAll('[data-hp-np-target] option').length;
		out.designs = overlay.querySelectorAll('[data-hp-np-design]').length;
		out.providers = overlay.querySelectorAll('[data-hp-np-provider] option').length;
		out.modelDisabled = overlay.querySelector('[data-hp-np-model]').disabled;
		out.chips = overlay.querySelectorAll('[data-hp-np-suggest]').length;

		/* Escape closes the dialog and does not collapse the inspector. */
		overlay.querySelector('[data-hp-np-prompt]').dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
		out.closedByEscape = !root.querySelector('.vd-hp-np-overlay');
		out.inspectorOpen = !root.querySelector('#hp-toggle-inspector-test-window') || root.querySelector('#hp-toggle-inspector-test-window').getAttribute('aria-expanded') === 'true';
		out.focusBack = document.activeElement === open;

		open.click();
		await wait(150);
		overlay = root.querySelector('.vd-hp-np-overlay');
		const form = overlay.querySelector('form');
		form.dispatchEvent(new Event('submit', { cancelable: true }));
		out.emptyError = !overlay.querySelector('[data-hp-np-error]').hidden && !!root.querySelector('.vd-hp-np-overlay');

		overlay.querySelector('[data-hp-np-design="paper"]').click();
		out.designChecked = overlay.querySelector('[data-hp-np-design="paper"]').getAttribute('aria-checked');
		const target = overlay.querySelector('[data-hp-np-target]');
		target.value = 'netlify';
		target.dispatchEvent(new Event('change', { bubbles: true }));
		const provider = overlay.querySelector('[data-hp-np-provider]');
		provider.value = 'p2';
		provider.dispatchEvent(new Event('change', { bubbles: true }));
		const model = overlay.querySelector('[data-hp-np-model]');
		out.models = Array.from(model.options).map(o => o.value);
		model.value = 'm-b';
		model.dispatchEvent(new Event('change', { bubbles: true }));
		overlay.querySelector('[data-hp-np-suggest="cafe"]').click();
		out.prompt = overlay.querySelector('[data-hp-np-prompt]').value;

		const bodies = [];
		const realFetch = window.fetch;
		window.fetch = async (url, options) => {
			if (String(url).indexOf('/api/desktop/chat/stream') === 0) {
				bodies.push(JSON.parse(options.body));
				return new Response('data: {"event":"done"}\n\n', { status: 200, headers: { 'Content-Type': 'text/event-stream' } });
			}
			return realFetch(url, options);
		};
		form.dispatchEvent(new Event('submit', { cancelable: true }));
		await wait(400);
		out.closedAfterSubmit = !root.querySelector('.vd-hp-np-overlay');
		out.headerTarget = root.querySelector('#hp-target-test-window').value;
		const pill = root.querySelector('.vd-hp-np-model-pill');
		out.pill = pill ? pill.textContent.trim() : '';

		/* A follow-up turn keeps the model but is no new page any more. */
		root.querySelector('#hp-input-test-window').value = 'Make the menu bigger';
		root.querySelector('#hp-form-test-window').dispatchEvent(new Event('submit', { cancelable: true }));
		await wait(400);
		if (pill) pill.querySelector('[data-hp-np-model-reset]').click();
		out.pillGone = !root.querySelector('.vd-hp-np-model-pill');
		root.querySelector('#hp-input-test-window').value = 'And the footer';
		root.querySelector('#hp-form-test-window').dispatchEvent(new Event('submit', { cancelable: true }));
		await wait(400);
		window.fetch = realFetch;
		out.bodies = bodies.map(b => ({ message: b.message, context: b.context }));
		return out;
	}`)
	if result.Has("error") {
		t.Fatal(result.Get("error").Str())
	}
	t.Logf("result: %s", result.JSON("", ""))

	for _, flag := range []string{"siteSelectedBefore", "coversWindow", "promptFocused", "modelDisabled", "closedByEscape", "inspectorOpen", "focusBack", "emptyError", "closedAfterSubmit", "pillGone"} {
		if !result.Get(flag).Bool() {
			t.Errorf("%s = false", flag)
		}
	}
	if result.Get("targets").Int() != 5 || result.Get("designs").Int() != 3 || result.Get("providers").Int() != 3 || result.Get("chips").Int() != 6 {
		t.Errorf("dialog choices: targets %d (5), designs %d (3), providers %d (3: default + 2 chat providers), chips %d (6)",
			result.Get("targets").Int(), result.Get("designs").Int(), result.Get("providers").Int(), result.Get("chips").Int())
	}
	if got := result.Get("designChecked").Str(); got != "true" {
		t.Errorf("design card aria-checked = %q", got)
	}
	if got := result.Get("models").JSON("", ""); got != `["","m-a","m-b"]` {
		t.Errorf("models = %s", got)
	}
	const cafePrompt = "[homepage_studio.newpage_s_cafe_prompt]"
	if got := result.Get("prompt").Str(); got != cafePrompt {
		t.Errorf("suggestion prompt = %q", got)
	}
	if got := result.Get("headerTarget").Str(); got != "netlify" {
		t.Errorf("header target = %q, want netlify", got)
	}
	if got := result.Get("pill").Str(); !strings.Contains(got, "m-b") {
		t.Errorf("model pill = %q", got)
	}

	bodies := result.Get("bodies").Arr()
	if len(bodies) != 3 {
		t.Fatalf("chat turns = %d, want 3", len(bodies))
	}
	first := bodies[0].Get("context")
	if bodies[0].Get("message").Str() != cafePrompt || !first.Get("new_site").Bool() || first.Get("provider_id").Str() != "p2" ||
		first.Get("model").Str() != "m-b" || first.Get("design_id").Str() != "paper" || first.Get("target").Str() != "netlify" || first.Has("managed_site_id") {
		t.Errorf("new-page turn = %s", bodies[0].JSON("", ""))
	}
	second := bodies[1].Get("context")
	if second.Has("new_site") || second.Get("provider_id").Str() != "p2" || second.Get("model").Str() != "m-b" {
		t.Errorf("follow-up turn = %s", bodies[1].JSON("", ""))
	}
	if third := bodies[2].Get("context"); third.Has("provider_id") || third.Has("model") {
		t.Errorf("turn after the reset still pins a model: %s", bodies[2].JSON("", ""))
	}
}
