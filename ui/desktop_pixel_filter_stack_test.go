package ui

import (
	"os"
	"path/filepath"
	"testing"
	"time"
)

func TestDesktopPixelFilterStackBrowser(t *testing.T) {
	page := newPixelSmokePage(t).Timeout(45 * time.Second)
	snapshot := func(name string) {
		t.Helper()
		if dir := os.Getenv("AURAGO_BROWSER_ARTIFACT_DIR"); dir != "" {
			if err := os.MkdirAll(dir, 0o755); err != nil {
				t.Fatal(err)
			}
			data, err := page.Screenshot(false, nil)
			if err != nil {
				t.Fatal(err)
			}
			if err := os.WriteFile(filepath.Join(dir, "pixel-stack-"+name+".png"), data, 0o644); err != nil {
				t.Fatal(err)
			}
		}
	}
	page.MustEval(`async () => {
		await document.fonts.ready;
		const r = window.__rt;
		r.showPanel('filters');
		window.pixelTest = {
			source: r.activeLayer().canvas.toDataURL(), length: r.history.length,
			pick: selector => document.querySelector(selector),
			click: selector => document.querySelector(selector).click(),
			ready: () => r.filterPreview?.shownFull && r.filterPreview.rawP === r.filterPreview.pseq
		};
	}`)
	page.MustWait(`() => document.querySelectorAll('[data-stack-look][data-thumb-stamp]').length === 3`)
	snapshot("gallery")
	page.MustElement("[data-stack-look='0']").MustClick()
	page.MustWait(`() => pixelTest.ready()`)
	snapshot("cinema")
	result := page.MustEval(`() => {
		const r = __rt, {pick, click, source, length} = pixelTest;
		if (r.history.length !== length || r.activeLayer().canvas.toDataURL() !== source) return 'destructive preview';
		if (!r.jobInfo().proven || r.filterPreview.steps.length !== 3) return 'missing worker or preset';
		click('[data-stack-index="0"] [data-stack="down"]');
		click('[data-stack-index="0"] [data-stack="toggle"]');
		click('[data-stack-index="2"] [data-stack="remove"]');
		click('[data-stack="add"]');
		click('[data-filter-id="graduated"]');
		const slider = pick('[data-filter-strength]');
		slider.value = 67;
		slider.dispatchEvent(new Event('input'));
		click('[data-stack="replace"]');
		click('[data-filter-id="halation"]');
		click('[data-stack="add"]');
		click('[data-filter-id="halation"]');
		slider.value = 42;
		slider.dispatchEvent(new Event('input'));
		const blend = pick('[data-filter-blend]');
		blend.value = 'screen';
		blend.dispatchEvent(new Event('change'));
		const steps = r.filterPreview.steps;
		if (steps.map(s => s.id).join() !== 'high-contrast,split-tone,halation,halation' ||
			steps[0].enabled || steps[2].strength !== 100 || steps[3].strength !== 42 ||
			steps[2].params === steps[3].params || steps[3].blend !== 'screen') return JSON.stringify(steps);
		click('[data-stack="save"]');
		pick('[data-stack-name]').value = '<b>Abend & Licht</b>';
		click('[data-stack="store"]');
		click('[data-action="cancel-filter"]');
		const choices = pick('[data-stack-saved]');
		if (choices.options.length !== 2 || choices.options[1].textContent !== '<b>Abend & Licht</b>' || choices.querySelector('b')) return 'recipe name';
		if (r.activeLayer().preview || r.history.length !== length) return 'cancel failed';
		choices.value = '0';
		choices.dispatchEvent(new Event('change'));
		click('[data-stack="open"]');
		if (JSON.stringify(r.filterPreview.steps) !== JSON.stringify(steps)) return 'recipe round trip';
		return 'ok';
	}`).Str()
	if result != "ok" {
		t.Fatalf("editing a recipe failed: %s", result)
	}
	page.MustWait(`() => pixelTest.ready()`)
	page.MustEval(`() => {
		pixelTest.preview = __rt.activeLayer().preview.toDataURL();
		pixelTest.click('[data-action="filter-compare"]');
	}`)
	snapshot("compare")
	page.MustSetViewport(640, 740, 1, false)
	page.MustEval(`async () => {
		document.body.dataset.fruityMode = 'light';
		document.body.dataset.theme = 'fruity';
		await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
		await Promise.allSettled(document.getAnimations().filter(a => a instanceof CSSTransition).map(a => a.finished));
	}`)
	snapshot("narrow")
	result = page.MustEval(`async () => {
		const r = __rt, {pick, click, length, preview, source} = pixelTest;
		const panel = pick('[data-section="filters"]');
		if (!r.compareMode || preview === source) return 'missing before/after';
		if (panel.scrollWidth > panel.clientWidth + 2) return 'overflow ' + panel.scrollWidth + '/' + panel.clientWidth;
		click('[data-action="apply-filter"]');
		if (r.compareMode || r.history.length !== length + 1 || r.activeLayer().canvas.toDataURL() !== preview) return 'commit differs from preview';
		r.undo();
		if (r.activeLayer().canvas.toDataURL() !== source) return 'undo';
		await r.repeatLastFilter(false);
		if (r.activeLayer().canvas.toDataURL() !== preview) return 'repeat';
		r.repeatLastFilter(true);
		if (r.filterPreview.steps.length !== 4) return 'repeat dialog';
		r.showPanel('adjust');
		if (r.activeLayer().preview || r.filterPreview) return 'leaked preview';
		r.showPanel('filters');
		const choices = pick('[data-stack-saved]');
		choices.value = '0';
		choices.dispatchEvent(new Event('change'));
		click('[data-stack="drop"]');
		click('[data-stack="confirm"]');
		if (choices.options.length !== 1 || !choices.hidden) return 'delete recipe';
		return __errors.length ? __errors.join(' / ') : 'ok';
	}`).Str()
	if result != "ok" {
		t.Fatalf("applying a recipe failed: %s", result)
	}

	// Force the proxy path, then check the exact full-size result and a
	// partially selected pixel. Canvas alpha compositing rounds to bytes.
	page.MustSetViewport(390, 844, 1, false)
	page.MustEval(`() => {
		const r = __rt, {pick, click} = pixelTest;
		r.newBlankCanvas(2048, 1024);
		const ctx = r.getActiveCtx();
		ctx.fillStyle = '#404040';
		ctx.fillRect(0, 0, 2048, 1024);
		r.compositeLayers();
		r.pushHistory('large');
		const alpha = new Uint8ClampedArray(2048 * 1024);
		for (let y = 0; y < 1024; y++) {
			alpha.fill(128, y * 2048 + 600, y * 2048 + 1400);
			alpha.fill(255, y * 2048 + 1400, (y + 1) * 2048);
		}
		r.setSelectionMask(alpha, {mode: 'replace'});
		r.openFilter('invert');
		click('[data-stack="add"]');
		r.openFilter('graduated');
		const slider = pick('[data-filter-params] [data-param="exposure"] [data-param-input]');
		slider.value = 0.5;
		slider.dispatchEvent(new Event('input'));
		r.zoomFit();
	}`)
	page.MustWait(`() => pixelTest.ready() && __rt.filterPreview.big`)
	snapshot("mobile")
	result = page.MustEval(`async () => {
		const r = __rt, panel = pixelTest.pick('[data-section="filters"]');
		if (panel.scrollWidth > panel.clientWidth + 2) return 'overflow ' + panel.scrollWidth + '/' + panel.clientWidth;
		const sample = canvas => [1, 900, 2000].map(x => canvas.getContext('2d').getImageData(x, 20, 1, 1).data[0]);
		const before = sample(r.activeLayer().preview);
		if (r.filterPreview.steps.length !== 2 || r.filterPreview.params.exposure !== 0.5 ||
			before[0] !== 64 || before[2] <= 191 || Math.abs(before[1] - (64 + before[2]) / 2) > 1) return 'mask ' + before;
		await r.applyFilter();
		const after = sample(r.activeLayer().canvas);
		if (after.some((v, i) => Math.abs(v - before[i]) > 1)) return 'full result ' + after;
		return __errors.length ? __errors.join(' / ') : 'ok';
	}`).Str()
	if result != "ok" {
		t.Fatalf("full resolution filter stack failed: %s", result)
	}
}
