package ui

import (
	"encoding/json"
	"math"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"regexp"
	"strings"
	"testing"
	"time"

	"github.com/go-rod/rod"
	"github.com/go-rod/rod/lib/input"
)

const (
	pixelText3DLibScript = "js/desktop/apps/pixel-lib-text3d.js"
	pixelText3DGLScript  = "js/desktop/apps/pixel-text3d-gl.js"
	pixelText3DScript    = "js/desktop/apps/pixel-text3d.js"
	pixelText3DUIScript  = "js/desktop/apps/pixel-text3d-ui.js"
	pixelText3DStyles    = "css/pixel-text3d.css"
)

func TestPixelText3DModulesWiringAndLineBudget(t *testing.T) {
	t.Parallel()

	lib := normalizePixelAsset(readDesktopAssetText(t, pixelText3DLibScript))
	for _, want := range []string{
		"Lib.registerOp('text3d.render'",
		"function computeSDF(",
		"function generateTexture(",
		"function rotationMatrix(",
		"function inverseWarp(",
		"function projectBox(",
		"function renderCPU(",
		"Lib.text3d = {",
	} {
		if !strings.Contains(lib, want) {
			t.Fatalf("%s missing %q", pixelText3DLibScript, want)
		}
	}
	for _, forbidden := range []string{"document.", "window.", "localStorage", "createElement", "Math.random"} {
		if strings.Contains(lib, forbidden) {
			t.Fatalf("%s must stay DOM-free and deterministic, found %q", pixelText3DLibScript, forbidden)
		}
	}

	gl := normalizePixelAsset(readDesktopAssetText(t, pixelText3DGLScript))
	for _, want := range []string{"Pixel.text3dGL = { createRenderer }", "webgl2", "webglcontextlost", "inverseWarp", "shadeRay"} {
		if !strings.Contains(gl, want) {
			t.Fatalf("%s missing %q", pixelText3DGLScript, want)
		}
	}

	mod := normalizePixelAsset(readDesktopAssetText(t, pixelText3DScript))
	for _, want := range []string{
		"Pixel.registerModule('text3d'",
		"id: 'text-3d'",
		"group: 'type'",
		"shortcut: 'Shift+T'",
		"Pixel.registerMenuItems('generate'",
		"Pixel.registerCommand({",
		"commitLayerPixels(layer, out",
		"pushHistory('text-3d')",
		"stripTransientFromHistory",
		"objectKind: 'text3d'",
		"r.hasObjectPreview =",
		"r.deleteObjectPreview =",
		"r.disposeCore =",
	} {
		if !strings.Contains(mod, want) {
			t.Fatalf("%s missing %q", pixelText3DScript, want)
		}
	}

	panel := normalizePixelAsset(readDesktopAssetText(t, pixelText3DUIScript))
	for _, want := range []string{
		"Pixel.registerPanel({",
		"id: 'text3d'",
		"dock: 'inspector'",
		"data-t3d-trackball",
		"data-t3d-warp",
		"data-t3d-tex",
		"data-t3d-font",
		"data-t3d-apply",
	} {
		if !strings.Contains(panel, want) {
			t.Fatalf("%s missing %q", pixelText3DUIScript, want)
		}
	}

	for _, script := range []string{pixelText3DLibScript, pixelText3DGLScript, pixelText3DScript, pixelText3DUIScript} {
		src := normalizePixelAsset(readDesktopAssetText(t, script))
		if lines := strings.Count(src, "\n"); lines >= 1100 {
			t.Fatalf("%s has %d lines, want < 1100", script, lines)
		}
		for _, forbidden := range []string{"http://", "https://", "eval(", "new Function("} {
			if strings.Contains(src, forbidden) {
				t.Fatalf("%s must not contain %q", script, forbidden)
			}
		}
		if !slicesContains(pixelAppScriptPaths, script) {
			t.Fatalf("%s is missing from pixelAppScriptPaths", script)
		}
	}

	requirePixelBundleKeys(t, pixelText3DScript, mod, 8)
	requirePixelBundleKeys(t, pixelText3DUIScript, panel, 20)

	worker := normalizePixelAsset(readDesktopAssetText(t, "js/desktop/apps/pixel-worker.js"))
	if !strings.Contains(worker, "'pixel-lib-text3d.js'") {
		t.Fatal("pixel-worker.js must import pixel-lib-text3d.js")
	}
}

func TestPixelText3DCSSIsPrefixedAndFontsExist(t *testing.T) {
	t.Parallel()

	css := normalizePixelAsset(readDesktopAssetText(t, pixelText3DStyles))
	if !slicesContains(pixelAppStylePaths, pixelText3DStyles) {
		t.Fatalf("%s is missing from pixelAppStylePaths", pixelText3DStyles)
	}
	if !strings.Contains(css, "--vd-mat-") {
		t.Fatalf("%s must adopt --vd-mat-* desktop material tokens", pixelText3DStyles)
	}
	if !pixelCSSRuleContains(css, ".pixel-t3d-panel [hidden]", "display: none") {
		t.Fatalf("%s must define explicit [hidden] display:none override", pixelText3DStyles)
	}
	for _, selector := range []string{".pixel-t3d-panel", ".pixel-t3d-trackball", ".pixel-t3d-warp-grid", ".pixel-t3d-tex-grid", ".pixel-t3d-bar"} {
		if !strings.Contains(css, selector) {
			t.Fatalf("%s missing style for %q", pixelText3DStyles, selector)
		}
	}
	stripped := regexp.MustCompile(`(?s)/\*.*?\*/`).ReplaceAllString(css, "")
	stripped = regexp.MustCompile(`(?s)@font-face\s*\{[^}]*\}`).ReplaceAllString(stripped, "")
	stripped = regexp.MustCompile(`(?s)\{[^}]*\}`).ReplaceAllString(stripped, "{}")
	classRe := regexp.MustCompile(`\.([A-Za-z_][\w-]*)`)
	for _, m := range classRe.FindAllStringSubmatch(stripped, -1) {
		name := m[1]
		if strings.HasPrefix(name, "cc-") || strings.HasPrefix(name, "ad-") {
			t.Fatalf("%s uses blocked class prefix %q", pixelText3DStyles, name)
		}
		if !strings.HasPrefix(name, "pixel-") {
			t.Fatalf("%s class %q must carry the pixel- prefix", pixelText3DStyles, name)
		}
	}
	urlRe := regexp.MustCompile(`url\(['"]?(/fonts/[^'")]+)['"]?\)`)
	fontMatches := urlRe.FindAllStringSubmatch(css, -1)
	if len(fontMatches) < 5 {
		t.Fatalf("%s should declare local @font-face entries for bundled fonts", pixelText3DStyles)
	}
	for _, m := range fontMatches {
		asset := strings.TrimPrefix(m[1], "/")
		if _, err := Content.ReadFile(asset); err != nil {
			t.Fatalf("%s references missing local font asset %q: %v", pixelText3DStyles, asset, err)
		}
	}
}

func TestPixelText3DLocalesCompleteInAll16Languages(t *testing.T) {
	t.Parallel()

	langs := []string{"cs", "da", "de", "el", "en", "es", "fr", "hi", "it", "ja", "nl", "no", "pl", "pt", "sv", "zh"}
	en := map[string]string{}
	if err := json.Unmarshal([]byte(readDesktopAssetText(t, "lang/desktop/en.json")), &en); err != nil {
		t.Fatalf("parse en.json: %v", err)
	}
	var keys []string
	for k := range en {
		if strings.HasPrefix(k, "pixel.text3d_") {
			keys = append(keys, k)
		}
	}
	if len(keys) < 90 {
		t.Fatalf("expected >= 90 pixel.text3d_* keys in en.json, got %d", len(keys))
	}
	for _, lang := range langs {
		values := map[string]string{}
		if err := json.Unmarshal([]byte(readDesktopAssetText(t, "lang/desktop/"+lang+".json")), &values); err != nil {
			t.Fatalf("parse %s.json: %v", lang, err)
		}
		sameAsEn := 0
		for _, k := range keys {
			v := strings.TrimSpace(values[k])
			if v == "" {
				t.Fatalf("%s.json missing %q", lang, k)
			}
			if lang != "en" && v == strings.TrimSpace(en[k]) {
				sameAsEn++
			}
		}
		// Allow short international terms (Auto, Gold, Chrome, Neon, Position X/Y) while ensuring genuine translation.
		if lang != "en" && sameAsEn > 18 {
			t.Fatalf("%s.json has %d untranslated pixel.text3d_* strings matching English", lang, sameAsEn)
		}
		if lang == "de" {
			if !strings.Contains(values["pixel.text3d_warp_bulge"], "ö") || !strings.Contains(values["pixel.text3d_warp_arch"], "ö") {
				t.Fatalf("German pixel.text3d_* labels must use real umlauts, got %q / %q", values["pixel.text3d_warp_bulge"], values["pixel.text3d_warp_arch"])
			}
			if strings.Contains(values["pixel.text3d_empty"], "Sie ") || strings.Contains(values["pixel.text3d_readonly"], "Sie ") {
				t.Fatalf("German pixel.text3d_* messages must use informal Du, not Sie")
			}
		}
	}
}

func newPixelSmokePage(t *testing.T) *rod.Page {
	t.Helper()
	requirePrecisionBrowserSmoke(t)

	var styleLinks strings.Builder
	styleLinks.WriteString(`<link rel="stylesheet" href="/fonts/fonts.css">`)
	for _, css := range append([]string{"shared-variables.css", "shared-utilities.css", "shared-components.css", "css/desktop-shell.bundle.css", "css/desktop-app-common.css"}, pixelAppStylePaths...) {
		styleLinks.WriteString(`<link rel="stylesheet" href="/` + css + `">`)
	}
	var scriptTags strings.Builder
	for _, js := range pixelAppScriptPaths {
		scriptTags.WriteString(`<script src="/` + js + `"></script>`)
	}
	deStrings := readDesktopAssetText(t, "lang/desktop/de.json")

	html := `<!doctype html><html lang="de"><head><meta charset="utf-8">` + styleLinks.String() + `
	<style>html,body{margin:0;padding:0;width:100%;height:100%;overflow:hidden;}#host{position:absolute;inset:0;}</style>
	</head><body class="desktop-body" data-theme="standard"><div id="host"></div>` + scriptTags.String() + `
	<script>
	window.__errors = [];
	window.addEventListener('error', e => window.__errors.push('err: ' + (e.message || e)));
	window.addEventListener('unhandledrejection', e => window.__errors.push('rej: ' + (e.reason && e.reason.message || e.reason)));
	window.__strings = ` + deStrings + `;
	window.__rt = null;
	AuraPixelApp.registerModule('browser-capture', r => { window.__rt = r; });
	PixelApp.render(document.getElementById('host'), 'p3d', {
		t: (k, v) => {
			let s = window.__strings[k] || k;
			if (v && typeof v === 'object') Object.keys(v).forEach(n => { s = s.split('{{'+n+'}}').join(v[n]).split('{'+n+'}').join(v[n]); });
			return s;
		},
		esc: v => String(v).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])),
		api: async () => ({}),
		iconMarkup: () => '',
		notify: () => {},
		setWindowMenus: () => {},
		readonly: false
	});
	// Exercise the real editor with a deterministic mix of warm and cool tones.
	window.__rt.newBlankCanvas(840, 520);
	const bgCtx = window.__rt.layers[0].canvas.getContext('2d');
	const grad = bgCtx.createLinearGradient(0, 0, 840, 520);
	grad.addColorStop(0, '#0f2044');
	grad.addColorStop(0.52, '#2d4b7a');
	grad.addColorStop(0.82, '#c86b3c');
	grad.addColorStop(1, '#261a2e');
	bgCtx.fillStyle = grad;
	bgCtx.fillRect(0, 0, 840, 520);
	bgCtx.fillStyle = 'rgba(255, 224, 150, 0.25)';
	bgCtx.beginPath();
	bgCtx.arc(640, 150, 82, 0, Math.PI * 2);
	bgCtx.fill();
	window.__rt.markLayerDirty(window.__rt.layers[0]);
	window.__rt.compositeLayers();
	window.__rt.pushHistory('photo');
	window.__rt.zoomFit();
	</script></body></html>`

	mux := http.NewServeMux()
	mux.HandleFunc("/pixel-test.html", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "text/html; charset=utf-8")
		_, _ = w.Write([]byte(html))
	})
	mux.Handle("/", http.FileServer(http.FS(Content)))
	srv := httptest.NewServer(mux)
	t.Cleanup(srv.Close)

	browser := newSmokeBrowser(t)
	page := browser.MustPage(srv.URL + "/pixel-test.html")
	t.Cleanup(func() {
		_, _ = page.Timeout(3 * time.Second).Eval(`() => window.PixelApp?.dispose('p3d')`)
		_ = page.Timeout(3 * time.Second).Close()
	})
	page.MustSetViewport(1360, 860, 1, false)
	page.Timeout(15 * time.Second).MustWait(`() => !!window.__rt && !!document.querySelector('[data-panel="filters"]')`)
	return page
}

func TestDesktopPixelText3DBrowser(t *testing.T) {
	page := newPixelSmokePage(t)
	page.Timeout(15 * time.Second).MustWait(`() => !!document.querySelector('[data-panel="text3d"]')`)

	// Open 3D Text tool & panel, render textured warped rotated 3D text with German umlauts.
	res := page.MustEval(`async () => {
		await document.fonts.ready;
		const rt = window.__rt;
		rt.openText3D({
			text: 'AURAGO\n3D ÄÖÜ',
			font: 'oxanium',
			fontSize: 112,
			texture: 'gold',
			warp: 'cylinder',
			warpStrength: 42,
			pitch: -14,
			yaw: 26,
			roll: -4,
			depth: 52,
			bevel: 42,
			bevelStyle: 'chamfer',
			shadow: true
		});
		const st = rt.text3DState();
		AuraPixelApp.text3d.scheduleRender(rt, st, { immediate: true, highQuality: true });
		const pv = st.previewCanvas;
		const d = pv.getContext('2d').getImageData(0, 0, pv.width, pv.height).data;
		let opaque = 0, shadow = 0, clear = 0;
		const colors = new Set();
		for (let i = 0; i < d.length; i += 4) {
			const a = d[i + 3];
			if (a > 240) {
				opaque++;
				colors.add((d[i] >> 4) + ',' + (d[i+1] >> 4) + ',' + (d[i+2] >> 4));
			} else if (a > 8) shadow++;
			else clear++;
		}
		const panel = document.querySelector('[data-section="text3d"]');
		return {
			webgl: !!(st.gl && st.gl.isUsable()),
			webgl2: !!(st.gl && st.gl.isWebGL2),
			fonts: document.querySelectorAll('[data-t3d-font] option').length,
			textures: document.querySelectorAll('[data-t3d-tex]').length,
			warps: document.querySelectorAll('[data-t3d-warp]').length,
			opaque, shadow, clear, colorBuckets: colors.size,
			overflowX: panel ? (panel.scrollWidth - panel.clientWidth) : -1
		};
	}`)

	if res.Get("fonts").Int() < 16 || res.Get("textures").Int() < 16 || res.Get("warps").Int() < 12 {
		t.Fatalf("unexpected catalog counts: %s", res.Raw())
	}
	if res.Get("opaque").Int() < 2000 || res.Get("clear").Int() < 50000 || res.Get("colorBuckets").Int() < 15 {
		t.Fatalf("expected rich shaded 3D text pixels with transparent surroundings, got %s", res.Raw())
	}
	if res.Get("overflowX").Int() > 2 {
		t.Fatalf("3D Text inspector panel overflows horizontally by %dpx", res.Get("overflowX").Int())
	}

	artifactDir := strings.TrimSpace(os.Getenv("AURAGO_BROWSER_ARTIFACT_DIR"))
	if artifactDir != "" {
		_ = os.MkdirAll(artifactDir, 0o755)
		if data, err := page.Screenshot(false, nil); err == nil {
			_ = os.WriteFile(filepath.Join(artifactDir, "pixel-text3d-gold-cylinder.png"), data, 0o644)
		}
	}

	// Regression: wide single-line text ('AURAGO') with angled light & soft blur must cast a complete, unclipped shadow.
	shadowRes := page.MustEval(`() => {
		const rt = window.__rt;
		const st = rt.text3DState();
		AuraPixelApp.text3d.updateParams(rt, st, {
			text: 'AURAGO',
			font: 'oxanium',
			fontSize: 92,
			texture: 'gold',
			warp: 'none',
			pitch: -12,
			yaw: 18,
			roll: -2,
			depth: 34,
			bevel: 30,
			bevelStyle: 'round',
			lightAzimuth: -35,
			lightElevation: 42,
			shadow: true,
			shadowOpacity: 60,
			shadowBlur: 55,
			posX: 0.5,
			posY: 0.42
		}, { immediate: true, highQuality: true });
		const proj = st.proj;
		const rect = proj.rect;
		const pv = st.previewCanvas;
		const d = pv.getContext('2d').getImageData(0, 0, pv.width, pv.height).data;
		const alphaAt = (x, y) => d[(y * pv.width + x) * 4 + 3];
		let borderMaxA = 0;
		if (rect.y > 0) {
			for (let x = rect.x; x < rect.x + rect.w; x++) borderMaxA = Math.max(borderMaxA, alphaAt(x, rect.y));
		}
		if (rect.y + rect.h < pv.height) {
			for (let x = rect.x; x < rect.x + rect.w; x++) borderMaxA = Math.max(borderMaxA, alphaAt(x, rect.y + rect.h - 1));
		}
		if (rect.x > 0) {
			for (let y = rect.y; y < rect.y + rect.h; y++) borderMaxA = Math.max(borderMaxA, alphaAt(rect.x, y));
		}
		if (rect.x + rect.w < pv.width) {
			for (let y = rect.y; y < rect.y + rect.h; y++) borderMaxA = Math.max(borderMaxA, alphaAt(rect.x + rect.w - 1, y));
		}
		let leftShadow = 0, rightShadow = 0;
		const midX = Math.round(proj.cx);
		for (let y = rect.y; y < rect.y + rect.h; y++) {
			for (let x = rect.x; x < rect.x + rect.w; x++) {
				const a = alphaAt(x, y);
				if (a > 12 && a < 220) {
					if (x < midX) leftShadow++; else rightShadow++;
				}
			}
		}
		return { borderMaxA, leftShadow, rightShadow, rect };
	}`)
	if shadowRes.Get("borderMaxA").Int() > 3 {
		t.Fatalf("cast shadow clipped against render rect border: %s", shadowRes.Raw())
	}
	if shadowRes.Get("leftShadow").Int() < 300 || shadowRes.Get("rightShadow").Int() < 300 {
		t.Fatalf("cast shadow must span both left and right halves of wide single-line text, got %s", shadowRes.Raw())
	}
	if artifactDir != "" {
		if data, err := page.Screenshot(false, nil); err == nil {
			_ = os.WriteFile(filepath.Join(artifactDir, "pixel-text3d-wide-shadow.png"), data, 0o644)
		}
	}

	// Switch to Molten Lava + 3D Twist + different angle, verify pixels change distinctly, then Place & Undo/Redo.
	res2 := page.MustEval(`() => {
		const rt = window.__rt;
		const st = rt.text3DState();
		const before = new Uint8ClampedArray(st.previewCanvas.getContext('2d').getImageData(0, 0, st.previewCanvas.width, st.previewCanvas.height).data);
		document.querySelector('[data-t3d-tex="lava"]').click();
		document.querySelector('[data-t3d-warp="twist"]').click();
		AuraPixelApp.text3d.updateParams(rt, st, { yaw: -32, pitch: 18, warpStrength: 55 }, { immediate: true, highQuality: true });
		const after = st.previewCanvas.getContext('2d').getImageData(0, 0, st.previewCanvas.width, st.previewCanvas.height).data;
		let diff = 0;
		for (let i = 0; i < before.length; i += 16) diff += Math.abs(before[i] - after[i]) + Math.abs(before[i+1] - after[i+1]) + Math.abs(before[i+2] - after[i+2]);
		return { diff };
	}`)
	if res2.Get("diff").Int() < 50000 {
		t.Fatalf("switching texture/warp/angle should produce major pixel change, got diff=%d", res2.Get("diff").Int())
	}

	if artifactDir != "" {
		if data, err := page.Screenshot(false, nil); err == nil {
			_ = os.WriteFile(filepath.Join(artifactDir, "pixel-text3d-lava-twist.png"), data, 0o644)
		}
		page.MustEval(`() => {
			const dock = document.querySelector('[data-section="text3d"]');
			if (dock && dock.parentElement) dock.parentElement.scrollTop = 760;
		}`)
		if data, err := page.Screenshot(false, nil); err == nil {
			_ = os.WriteFile(filepath.Join(artifactDir, "pixel-text3d-panel-textures.png"), data, 0o644)
		}
	}

	// Place onto the image as a real raster layer, verify undo/redo and Fruity theme layout.
	res3 := page.MustEval(`() => {
		const rt = window.__rt;
		document.querySelector('[data-t3d-apply]').click();
		const layerCountAfterApply = rt.layers.length;
		const layerName = rt.layers[rt.layers.length - 1].name;
		const d = rt.layers[rt.layers.length - 1].canvas.getContext('2d').getImageData(0, 0, rt.imgWidth, rt.imgHeight).data;
		let placedOpaque = 0;
		for (let i = 3; i < d.length; i += 4) if (d[i] > 200) placedOpaque++;
		rt.undo();
		const afterUndo = rt.layers.length;
		rt.redo();
		const afterRedo = rt.layers.length;
		document.body.dataset.theme = 'fruity';
		const panel = document.querySelector('[data-section="text3d"]');
		return {
			layerCountAfterApply, layerName, placedOpaque, afterUndo, afterRedo,
			fruityOverflowX: panel ? (panel.scrollWidth - panel.clientWidth) : -1,
			errors: window.__errors
		};
	}`)
	if res3.Get("layerCountAfterApply").Int() != 2 || res3.Get("afterUndo").Int() != 1 || res3.Get("afterRedo").Int() != 2 {
		t.Fatalf("unexpected apply/undo/redo layer counts: %s", res3.Raw())
	}
	if res3.Get("placedOpaque").Int() < 2000 {
		t.Fatalf("committed 3D text layer has too few opaque pixels: %s", res3.Raw())
	}
	if res3.Get("fruityOverflowX").Int() > 2 {
		t.Fatalf("3D Text panel overflows horizontally in Fruity theme: %dpx", res3.Get("fruityOverflowX").Int())
	}
	if len(res3.Get("errors").Arr()) > 0 {
		t.Fatalf("browser errors during 3D Text flow: %s", res3.Get("errors").Raw())
	}

	if artifactDir != "" {
		if data, err := page.Screenshot(false, nil); err == nil {
			_ = os.WriteFile(filepath.Join(artifactDir, "pixel-text3d-placed-fruity.png"), data, 0o644)
		}
	}

	// Entf removes an object: first the placed 3D text layer, then the live preview of the tool. The key is a real
	// browser key press, not a synthetic event.
	page.MustEval(`() => { window.__rt.markActiveWindow(); }`)
	page.Keyboard.MustType(input.Delete)
	deleteRes := page.MustEval(`() => {
		const rt = window.__rt;
		return { layers: rt.layers.length, names: rt.layers.map(l => l.name), errors: window.__errors };
	}`)
	if deleteRes.Get("layers").Int() != 1 {
		t.Fatalf("Entf must delete the placed 3D text layer, got %s", deleteRes.Raw())
	}
	if len(deleteRes.Get("errors").Arr()) > 0 {
		t.Fatalf("browser errors while Entf deleted the 3D text layer: %s", deleteRes.Get("errors").Raw())
	}

	page.MustEval(`() => {
		const rt = window.__rt;
		rt.openText3D({ text: 'WIEDER', fontSize: 96 });
		AuraPixelApp.text3d.scheduleRender(rt, rt.text3DState(), { immediate: true, highQuality: true });
	}`)
	previewRes := page.MustEval(`() => {
		const st = window.__rt.text3DState();
		return { transient: !!st.transient, active: st.active, layers: window.__rt.layers.length };
	}`)
	if !previewRes.Get("transient").Bool() || !previewRes.Get("active").Bool() {
		t.Fatalf("the 3D text preview must be on the canvas, got %s", previewRes.Raw())
	}
	// With the focus in the panel text field, Entf stays a text edit and the preview must survive it.
	page.MustElement("[data-t3d-text]").MustFocus()
	page.Keyboard.MustType(input.Delete)
	fieldRes := page.MustEval(`() => {
		const st = window.__rt.text3DState();
		return { transient: !!st.transient, active: st.active, layers: window.__rt.layers.length };
	}`)
	if !fieldRes.Get("transient").Bool() || !fieldRes.Get("active").Bool() {
		t.Fatalf("Entf in the 3D Text field must not remove the preview, got %s", fieldRes.Raw())
	}
	// On the canvas the key belongs to the app: the preview goes away, the panel and its text stay.
	page.MustEval(`() => { window.__rt.markActiveWindow(); if (document.activeElement && document.activeElement.blur) document.activeElement.blur(); }`)
	page.Keyboard.MustType(input.Delete)
	afterRes := page.MustEval(`() => {
		const rt = window.__rt;
		const st = rt.text3DState();
		return {
			layers: rt.layers.length, transient: !!st.transient, active: st.active,
			text: st.params.text, panel: !!document.querySelector('[data-panel="text3d"]'), errors: window.__errors
		};
	}`)
	if afterRes.Get("transient").Bool() || afterRes.Get("active").Bool() {
		t.Fatalf("Entf must take the 3D text preview off the canvas, got %s", afterRes.Raw())
	}
	if afterRes.Get("layers").Int() != 1 {
		t.Fatalf("the preview layer must leave the layer stack, got %s", afterRes.Raw())
	}
	if afterRes.Get("text").Str() != "WIEDER" {
		t.Fatalf("Entf must keep the text in the panel, got %s", afterRes.Raw())
	}
	if !afterRes.Get("panel").Bool() {
		t.Fatalf("the 3D Text panel must stay open, got %s", afterRes.Raw())
	}
	if len(afterRes.Get("errors").Arr()) > 0 {
		t.Fatalf("browser errors while Entf removed the 3D text preview: %s", afterRes.Get("errors").Raw())
	}
}

func TestDesktopPixelResizeSettlesBrowser(t *testing.T) {
	page := newPixelSmokePage(t).Timeout(20 * time.Second)
	result := page.MustEval(`async () => {
		const r = window.__rt, host = document.getElementById('host');
		const frame = () => new Promise(resolve => requestAnimationFrame(resolve));
		await document.fonts.ready;
		r.zoomFit();
		const resizeThen = (width, action) => new Promise(resolve => {
			const seen = new ResizeObserver(() => { seen.disconnect(); action(); resolve(); });
			seen.observe(r.canvasArea);
			host.style.width = width + 'px';
		});
		await resizeThen(640, () => r.zoomTo(0.625));
		await frame(); await frame();
		if (r.zoom !== 0.625) return 'manual zoom was overridden';
		r.zoomFit();
		host.style.width = '780px';
		const sizes = [];
		for (let i = 0; i < 10; i++) {
			await frame();
			sizes.push([r.canvasArea.clientWidth, r.canvasArea.clientHeight, r.zoom].join('/'));
		}
		if (new Set(sizes.slice(-5)).size !== 1) return 'resize did not settle: ' + sizes;
		await resizeThen(540, () => PixelApp.dispose('p3d'));
		await frame(); await frame();
		if (!r.state.disposed) return 'instance not disposed';
		return window.__errors.join(' / ');
	}`).Str()
	if result != "" {
		t.Fatalf("Pixel resize: %s", result)
	}
}

func TestDesktopPixelMobileControlsBrowser(t *testing.T) {
	page := newPixelSmokePage(t)
	page.MustSetViewport(390, 844, 1, false)
	result := page.Timeout(15 * time.Second).MustEval(`async () => {
		const host = document.getElementById('host');
		const app = document.querySelector('.pixel-app');
		const shell = document.createElement('section');
		shell.className = 'vd-window';
		shell.dataset.appId = 'pixel';
		shell.style.cssText = 'left:0;top:0;width:390px;height:844px;min-width:0;min-height:0;grid-template-rows:42px minmax(0,1fr);';
		const titlebar = document.createElement('header');
		titlebar.className = 'vd-window-titlebar';
		titlebar.innerHTML = '<div class="vd-window-title-group"><span class="vd-window-title">Pixel</span></div><div class="vd-window-actions"><button class="vd-window-button" aria-label="Minimize"></button><button class="vd-window-button" aria-label="Maximize"></button><button class="vd-window-button" aria-label="Close"></button></div>';
		const content = document.createElement('div');
		content.className = 'vd-window-content';
		content.appendChild(app);
		shell.append(titlebar, content);
		host.appendChild(shell);
		window.__pixelShell = shell;
		window.__pixelWindowContent = content;
		window.__rt.newBlankCanvas(1024, 1024);
		await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
		const workspace = document.querySelector('.pixel-workspace');
		const rail = document.querySelector('.pixel-tool-rail');
		const canvas = document.querySelector('.pixel-canvas-area');
		const tools = document.querySelector('[data-action="toggle-tools"]');
		const panels = document.querySelector('[data-action="toggle-panels"]');
		const panel = document.querySelector('.pixel-panel');
		const fit = document.querySelector('[data-action="zoom-fit"]');
		const unloadEvent = new Event('beforeunload', { cancelable: true });
		const tabClosePrevented = !window.dispatchEvent(unloadEvent) && unloadEvent.defaultPrevented;
		const initial = {
			appWidth: app.clientWidth,
			documentWidth: window.__rt.canvas.width,
			documentHeight: window.__rt.canvas.height,
			windowWidth: window.innerWidth,
			tabClosePrevented,
			toolbarToggleVisible: getComputedStyle(tools).display !== 'none' && tools.getBoundingClientRect().width > 0,
			panelHiddenByDefault: getComputedStyle(panel).display === 'none',
			railVisible: getComputedStyle(rail).display !== 'none',
			toolHasLabel: !!rail.querySelector('.pixel-tool-btn')?.getAttribute('aria-label'),
			controlsPointToElements: tools.getAttribute('aria-controls') === rail.id && panels.getAttribute('aria-controls') === panel.id
		};
		const zooms = [];
		for (let i = 0; i < 3; i++) { fit.click(); zooms.push(window.__rt.zoom); }
		const fitState = {
			zoom: window.__rt.zoom,
			expected: Math.max(.05, Math.min((window.__rt.canvasArea.clientWidth - 20) / window.__rt.imgWidth, (window.__rt.canvasArea.clientHeight - 20) / window.__rt.imgHeight, 1)),
			contentWidth: content.clientWidth,
			appWidth: app.clientWidth,
			toolbarWidth: app.querySelector('.pixel-toolbar').clientWidth,
			toolbarScrollWidth: app.querySelector('.pixel-toolbar').scrollWidth
		};
		panels.click();
		const opened = {
			visible: getComputedStyle(panel).display !== 'none',
			expanded: panels.getAttribute('aria-expanded'),
			insideViewport: panel.getBoundingClientRect().right <= window.innerWidth + 1
		};
		tools.click();
		const toolsCollapsed = getComputedStyle(rail).display === 'none' && tools.getAttribute('aria-expanded') === 'false';
		tools.click();
		return {
			initial, zooms, fitState, fitStable: zooms.every(value => Math.abs(value - zooms[0]) < 0.000001), opened, toolsCollapsed,
			toolsReopened: getComputedStyle(rail).display !== 'none' && tools.getAttribute('aria-expanded') === 'true',
			appOverflow: app.scrollWidth - app.clientWidth,
			workspaceOverflow: workspace.scrollWidth - workspace.clientWidth,
			canvasClientWidth: canvas.clientWidth,
			canvasOverflow: canvas.scrollWidth - canvas.clientWidth
		};
	}`)
	if result.Get("initial").Get("windowWidth").Int() != 390 || !result.Get("initial").Get("tabClosePrevented").Bool() || !result.Get("initial").Get("toolbarToggleVisible").Bool() || !result.Get("initial").Get("panelHiddenByDefault").Bool() || !result.Get("initial").Get("railVisible").Bool() || !result.Get("initial").Get("toolHasLabel").Bool() || !result.Get("initial").Get("controlsPointToElements").Bool() {
		t.Fatalf("mobile controls are not initially reachable at 390px: %s", result.Raw())
	}
	if !result.Get("fitStable").Bool() {
		t.Fatalf("repeated zoom-fit changes the target at 390px: %s", result.Raw())
	}
	if result.Get("initial").Get("appWidth").Int() > result.Get("fitState").Get("contentWidth").Int()+1 || result.Get("initial").Get("documentWidth").Int() != 1024 || result.Get("initial").Get("documentHeight").Int() != 1024 {
		t.Fatalf("a large Pixel document widened the mobile app: %s", result.Raw())
	}
	if math.Abs(result.Get("fitState").Get("zoom").Num()-result.Get("fitState").Get("expected").Num()) > 0.001 || result.Get("fitState").Get("toolbarScrollWidth").Int() > result.Get("fitState").Get("toolbarWidth").Int()+2 {
		t.Fatalf("the real desktop window content or toolbar overflowed at 390×844: %s", result.Raw())
	}
	if !result.Get("opened").Get("visible").Bool() || result.Get("opened").Get("expanded").String() != "true" || !result.Get("opened").Get("insideViewport").Bool() || !result.Get("toolsCollapsed").Bool() || !result.Get("toolsReopened").Bool() {
		t.Fatalf("mobile tools or panels cannot be toggled in bounds: %s", result.Raw())
	}
	page.MustElement(".pixel-palette-btn").MustClick()
	page.MustWait(`()=>!!document.querySelector('.pixel-palette-input')`)
	page.MustEval(`()=>document.querySelector('.pixel-palette-input').dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true,cancelable:true}))`)
	page.MustWait(`()=>!document.querySelector('.pixel-palette')`)
	if !page.MustEval(`()=>document.activeElement?.classList.contains('pixel-palette-btn')`).Bool() {
		t.Fatal("Escape from the command palette did not restore focus to its toolbar trigger")
	}
	// A touch-only viewport forces every window to fill the desktop. Exercise
	// the restored window dimensions on a desktop that permits free placement.
	page.MustSetViewport(1280, 900, 1, false)
	page.MustEval(`()=>{window.__pixelShell.style.left='16px';window.__pixelShell.style.top='26px';window.__pixelShell.style.width='360px';window.__pixelShell.style.height='750px'}`)
	page.Timeout(5 * time.Second).MustEval(`async ()=>{await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))); return true}`)
	fitRestore := page.MustEval(`()=>{
		const rt=window.__rt, area=rt.canvasArea, shell=window.__pixelShell, content=window.__pixelWindowContent;
		const expected=Math.max(.05,Math.min((area.clientWidth-20)/rt.imgWidth,(area.clientHeight-20)/rt.imgHeight,1));
		const titlebar=shell.querySelector('.vd-window-titlebar').getBoundingClientRect();
		const actions=[...shell.querySelectorAll('.vd-window-actions .vd-window-button')].map(button=>{const box=button.getBoundingClientRect();return box.width>0&&box.height>0&&box.top>=titlebar.top&&box.bottom<=titlebar.bottom&&box.left>=16&&box.right<=shell.getBoundingClientRect().right});
		const shellBounds=shell.getBoundingClientRect();
		return {zoom:rt.zoom,expected,appWidth:document.querySelector('.pixel-app').clientWidth,contentWidth:content.clientWidth,appHeight:document.querySelector('.pixel-app').clientHeight,contentHeight:content.clientHeight,windowWidth:innerWidth,shellLeft:shellBounds.left,shellTop:shellBounds.top,shellWidth:shellBounds.width,shellHeight:shellBounds.height,titlebarTop:titlebar.top,titlebarBottom:titlebar.bottom,actionsVisible:actions.every(Boolean),contentScrollTop:content.scrollTop};
	}`)
	if fitRestore.Get("appWidth").Int() > fitRestore.Get("contentWidth").Int()+1 || fitRestore.Get("appHeight").Int() > fitRestore.Get("contentHeight").Int()+1 || fitRestore.Get("zoom").Num()-fitRestore.Get("expected").Num() > 0.001 || fitRestore.Get("expected").Num()-fitRestore.Get("zoom").Num() > 0.001 || fitRestore.Get("shellLeft").Int() != 16 || fitRestore.Get("shellTop").Int() != 26 || fitRestore.Get("shellWidth").Int() != 360 || fitRestore.Get("shellHeight").Int() != 750 || fitRestore.Get("titlebarTop").Int() < 0 || fitRestore.Get("titlebarBottom").Int() > 844 || !fitRestore.Get("actionsVisible").Bool() || fitRestore.Get("contentScrollTop").Int() != 0 {
		t.Fatalf("fit zoom was not recomputed after restoring the 360×750 mobile window: %s", fitRestore.JSON("", ""))
	}
	page.MustEval(`()=>window.__rt.zoomTo(.5)`)
	page.MustEval(`()=>{window.__pixelShell.style.left='0px';window.__pixelShell.style.top='0px';window.__pixelShell.style.width='390px';window.__pixelShell.style.height='844px'}`)
	page.Timeout(5 * time.Second).MustEval(`async ()=>{await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))); return true}`)
	if got := page.MustEval(`()=>window.__rt.zoom`).Num(); got != .5 {
		t.Fatalf("a user-selected zoom should persist through resize, got %.4f", got)
	}
	if result.Get("appOverflow").Int() > 2 || result.Get("workspaceOverflow").Int() > 2 || result.Get("canvasOverflow").Int() > 2 || result.Get("canvasClientWidth").Int() <= 0 {
		t.Fatalf("mobile editor overflows or has no canvas area: %s", result.Raw())
	}
}

func TestDesktopPixelRealWindowMobileBrowser(t *testing.T) {
	page := desktopAuditBrowser(t)
	page.MustSetViewport(390, 844, 1, true)
	page.MustElement("#vd-start-button").MustClick()
	page.MustWait(`() => !document.querySelector('#vd-start-menu').hidden`)
	page.MustWait(`() => !!document.querySelector('.vd-start-item[data-app-id="pixel"]')`)
	page.MustElement(`.vd-start-item[data-app-id="pixel"]`).MustClick()
	page.MustWait(`() => !!document.querySelector('.vd-window[data-app-id="pixel"] .pixel-app')`)
	if page.MustEval(`() => document.querySelector('.vd-window[data-app-id="pixel"]')?.classList.contains('maximized')`).Bool() {
		page.MustElement(`.vd-window[data-app-id="pixel"] [data-action="maximize"]`).MustClick()
		page.MustWait(`() => !document.querySelector('.vd-window[data-app-id="pixel"]')?.classList.contains('maximized')`)
	}
	page.MustElement(`.vd-window[data-app-id="pixel"] [data-action="maximize"]`).MustClick()
	page.MustWait(`() => document.querySelector('.vd-window[data-app-id="pixel"]')?.classList.contains('maximized')`)
	page.MustWait(`() => !!document.querySelector('.vd-window[data-app-id="pixel"] [data-template="1024x1024"]')`)
	page.MustElement(`.vd-window[data-app-id="pixel"] [data-template="1024x1024"]`).MustClick()
	page.MustWait(`() => !!document.querySelector('.vd-window[data-app-id="pixel"] .pixel-canvas-wrap:not([hidden])')`)
	measure := `() => {
		const win = document.querySelector('.vd-window[data-app-id="pixel"]');
		const workspace = document.querySelector('#vd-workspace');
		const rail = win.querySelector('.pixel-tool-rail');
		const railBox = rail.getBoundingClientRect();
		const tools = [...rail.querySelectorAll('.pixel-tool-btn')];
		const clippedTools = tools.filter(button => {
			const box = button.getBoundingClientRect();
			return box.left < railBox.left + rail.clientLeft - 1 || box.right > railBox.left + rail.clientLeft + rail.clientWidth + 1 || box.width <= 0 || box.height <= 0;
		}).map(button => button.getAttribute('aria-label'));
		const titlebar = win.querySelector('.vd-window-titlebar').getBoundingClientRect();
		const titleActions = [...win.querySelectorAll('.vd-window-actions .vd-window-button')].map(button => {
			const box = button.getBoundingClientRect();
			return box.width > 0 && box.height > 0 && box.top >= titlebar.top && box.bottom <= titlebar.bottom && box.left >= 0 && box.right <= innerWidth;
		});
		const canvas = win.querySelector('[data-canvas]');
		const canvasArea = win.querySelector('[data-canvas-area]');
		return {
			width: innerWidth, height: innerHeight, shellTop: win.getBoundingClientRect().top,
			shellHeight: win.getBoundingClientRect().height, workspaceScrollTop: workspace.scrollTop,
			workspaceScrollHeight: workspace.scrollHeight, workspaceClientHeight: workspace.clientHeight,
			railWidth: railBox.width, railClientWidth: rail.clientWidth,
			groupWidth: rail.querySelector('.pixel-rail-group').getBoundingClientRect().width,
			toolCount: tools.length, clippedTools: clippedTools.length,
			titleActionsVisible: titleActions.every(Boolean), activeElement: document.activeElement?.outerHTML?.slice(0, 160),
			containerType: getComputedStyle(win.querySelector('.pixel-app')).containerType,
			zoom: win.querySelector('[data-zoom-label]').textContent,
			canvasWidth: canvas.getBoundingClientRect().width, canvasHeight: canvas.getBoundingClientRect().height,
			canvasAreaWidth: canvasArea.clientWidth, canvasAreaHeight: canvasArea.clientHeight
		};
	}`
	templateState := page.Timeout(15 * time.Second).MustEval(measure)
	if templateState.Get("workspaceScrollTop").Int() != 0 || templateState.Get("shellTop").Num() < 0 || !templateState.Get("titleActionsVisible").Bool() {
		t.Fatalf("real Pixel shell scrolls its window out of reach after template creation: %s", templateState.Raw())
	}
	tool := page.MustElement(`.vd-window[data-app-id="pixel"] .pixel-tool-btn`)
	tool.MustClick()
	if pressed := tool.MustAttribute("aria-pressed"); pressed == nil || *pressed != "true" {
		t.Fatalf("the first Pixel tool could not be activated at the real mobile rail edge: %s", templateState.Raw())
	}
	for i := 0; i < 3; i++ {
		page.MustElement(`.vd-window[data-app-id="pixel"] [data-action="zoom-fit"]`).MustClick()
	}
	fitState := page.Timeout(15 * time.Second).MustEval(measure)
	if fitState.Get("toolCount").Int() != 38 || fitState.Get("clippedTools").Int() != 0 ||
		fitState.Get("railClientWidth").Num() < fitState.Get("groupWidth").Num() || fitState.Get("groupWidth").Int() < 68 ||
		!fitState.Get("titleActionsVisible").Bool() || fitState.Get("workspaceScrollTop").Int() != 0 || fitState.Get("shellTop").Num() < 0 {
		t.Fatalf("real Pixel shell clips tools or title actions after repeated fit: template=%s fit=%s", templateState.JSON("", ""), fitState.JSON("", ""))
	}
	if fitState.Get("canvasWidth").Num() > fitState.Get("canvasAreaWidth").Num()+1 || fitState.Get("canvasHeight").Num() > fitState.Get("canvasAreaHeight").Num()+1 {
		t.Fatalf("fit does not keep the full 1024px canvas inside the real mobile window: %s", fitState.Raw())
	}
}

func TestDesktopPixelClosedMenusDoNotScrollMaximizedBrowser(t *testing.T) {
	page := desktopAuditBrowser(t)
	page.MustSetViewport(390, 844, 1, true)
	page.MustElement("#vd-start-button").MustClick()
	page.MustWait(`() => !document.querySelector('#vd-start-menu').hidden`)
	page.MustWait(`() => !!document.querySelector('.vd-start-item[data-app-id="pixel"]')`)
	page.MustElement(`.vd-start-item[data-app-id="pixel"]`).MustClick()
	page.MustWait(`() => !!document.querySelector('.vd-window[data-app-id="pixel"] .pixel-app')`)
	page.MustElement(`.vd-window[data-app-id="pixel"] [data-action="maximize"]`).MustClick()
	page.MustWait(`() => document.querySelector('.vd-window[data-app-id="pixel"]')?.classList.contains('maximized')`)
	page.MustWait(`() => !!document.querySelector('.vd-window[data-app-id="pixel"] [data-template="1024x1024"]')`)

	closedMenus := page.MustEval(`() => {
		const win = document.querySelector('.vd-window[data-app-id="pixel"]');
		const groups = [...win.querySelectorAll('.vd-window-menu-compact .vd-window-menu-submenu')];
		const closed = groups.filter(group => group.querySelector(':scope > .vd-window-menu-item')?.getAttribute('aria-expanded') !== 'true');
		const panels = closed.map(group => group.querySelector(':scope > .vd-window-menu-popover')).filter(Boolean);
		return {
			canTransform: win.querySelector('.vd-window-menu-compact [data-menu-action$="/edit/free-transform"]')?.disabled === false,
			groupCount: groups.length,
			closedPanelCount: panels.length,
			closedCommandCount: panels.reduce((count, panel) => count + panel.querySelectorAll('[data-menu-action]').length, 0),
		};
	}`)
	if closedMenus.Get("groupCount").Int() < 8 || closedMenus.Get("closedPanelCount").Int() < 8 || closedMenus.Get("closedCommandCount").Int() < 21 {
		t.Fatalf("the real Pixel window did not expose the expected closed menu groups and commands: %s", closedMenus.JSON("", ""))
	}

	page.MustEval(`() => document.querySelector('.vd-window[data-app-id="pixel"] [data-template="1024x1024"]').scrollIntoView({block:'center',inline:'center'})`)
	page.MustElement(`.vd-window[data-app-id="pixel"] [data-template="1024x1024"]`).MustClick()
	page.MustWait(`() => !!document.querySelector('.vd-window[data-app-id="pixel"] .pixel-canvas-wrap:not([hidden])')`)

	state := page.MustEval(`() => {
		const win = document.querySelector('.vd-window[data-app-id="pixel"]');
		const workspace = document.getElementById('vd-workspace');
		const closedPanels = [...win.querySelectorAll('.vd-window-menu-compact .vd-window-menu-submenu')]
			.filter(group => group.querySelector(':scope > .vd-window-menu-item')?.getAttribute('aria-expanded') !== 'true')
			.map(group => group.querySelector(':scope > .vd-window-menu-popover')).filter(Boolean);
		const titlebar = win.querySelector('.vd-window-titlebar').getBoundingClientRect();
		const buttons = [...win.querySelectorAll('.vd-window-actions .vd-window-button')];
		const visible = buttons.map(button => {
			const box = button.getBoundingClientRect();
			const hit = document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2);
			return box.width > 0 && box.height > 0 && box.top >= titlebar.top && box.bottom <= titlebar.bottom
				&& box.top >= 0 && box.bottom <= innerHeight && box.left >= 0 && box.right <= innerWidth
				&& button.contains(hit);
		});
		return {
			workspaceScrollTop: workspace.scrollTop,
			workspaceScrollHeight: workspace.scrollHeight,
			workspaceClientHeight: workspace.clientHeight,
			windowTop: win.getBoundingClientRect().top,
			laidOutClosedPanels: closedPanels.filter(panel => getComputedStyle(panel).display !== 'none' && panel.getClientRects().length > 0).length,
			buttonCount: buttons.length,
			canTransform: win.querySelector('.vd-window-menu-compact [data-menu-action$="/edit/free-transform"]')?.disabled === false,
			buttonsVisible: visible.length >= 3 && visible.every(Boolean)
		};
	}`)
	if closedMenus.Get("canTransform").Bool() || !state.Get("canTransform").Bool() {
		t.Fatal("Pixel must enable transform when the template opens, before the next menu interaction")
	}
	if state.Get("laidOutClosedPanels").Int() != 0 || state.Get("workspaceScrollTop").Num() > 1 || state.Get("workspaceScrollHeight").Num() > state.Get("workspaceClientHeight").Num()+1 || state.Get("windowTop").Num() < 0 || !state.Get("buttonsVisible").Bool() {
		t.Fatalf("template activation scrolled the real Pixel window or hid its titlebar controls: menus=%s state=%s", closedMenus.JSON("", ""), state.JSON("", ""))
	}

	page.MustElement(`.vd-window[data-app-id="pixel"] .vd-window-menu-compact > .vd-window-menu-button`).MustClick()
	group := page.MustElement(`.vd-window[data-app-id="pixel"] .vd-window-menu-compact > .vd-window-menu-popover > .vd-window-menu-submenu > .vd-window-menu-item`)
	group.MustClick()
	if expanded := group.MustAttribute("aria-expanded"); expanded == nil || *expanded != "true" {
		t.Fatal("the first Pixel menu group did not open")
	}
	group.MustClick()
	if expanded := group.MustAttribute("aria-expanded"); expanded == nil || *expanded != "false" {
		t.Fatal("the first Pixel menu group did not close")
	}
	page.Keyboard.MustType(input.Escape)
	page.MustWait(`() => !document.querySelector('.vd-window[data-app-id="pixel"] .vd-window-menu-compact')?.classList.contains('open')`)
	if !page.MustEval(`() => document.activeElement?.matches('.vd-window[data-app-id="pixel"] .vd-window-menu-compact > .vd-window-menu-button')`).Bool() {
		t.Fatal("closing a Pixel menu did not return focus to its titlebar trigger")
	}
	closedAfterUse := page.MustEval(`() => {
		const win = document.querySelector('.vd-window[data-app-id="pixel"]');
		const workspace = document.getElementById('vd-workspace');
		const panels = [...win.querySelectorAll('.vd-window-menu-compact .vd-window-menu-submenu > .vd-window-menu-popover')];
		return {
			laidOutClosedPanels: panels.filter(panel => getComputedStyle(panel).display !== 'none' && panel.getClientRects().length > 0).length,
			workspaceScrollTop: workspace.scrollTop,
			workspaceScrollHeight: workspace.scrollHeight,
			workspaceClientHeight: workspace.clientHeight
		};
	}`)
	if closedAfterUse.Get("laidOutClosedPanels").Int() != 0 || closedAfterUse.Get("workspaceScrollTop").Num() > 1 || closedAfterUse.Get("workspaceScrollHeight").Num() > closedAfterUse.Get("workspaceClientHeight").Num()+1 {
		t.Fatalf("closed Pixel menus still occupy workspace layout after use: %s", closedAfterUse.JSON("", ""))
	}

	minimize := page.MustElement(`.vd-window[data-app-id="pixel"] .vd-window-actions [data-action="minimize"]`)
	minimize.MustFocus()
	page.Keyboard.MustType(input.Tab)
	focus := page.MustEval(`() => {
		const win = document.querySelector('.vd-window[data-app-id="pixel"]');
		const workspace = document.getElementById('vd-workspace');
		const active = document.activeElement;
		const box = active?.getBoundingClientRect();
		return {
			inTitleActions: !!active && win.querySelector('.vd-window-actions').contains(active),
			activeVisible: !!box && box.width > 0 && box.height > 0 && box.top >= 0 && box.bottom <= innerHeight,
			workspaceScrollTop: workspace.scrollTop,
			windowTop: win.getBoundingClientRect().top
		};
	}`)
	if !focus.Get("inTitleActions").Bool() || !focus.Get("activeVisible").Bool() || focus.Get("workspaceScrollTop").Num() > 1 || focus.Get("windowTop").Num() < 0 {
		t.Fatalf("Tab from a real Pixel title control lost visible focus or scrolled the shell: %s", focus.JSON("", ""))
	}
}
