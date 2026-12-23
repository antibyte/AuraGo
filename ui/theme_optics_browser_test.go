package ui

import (
	"bytes"
	"encoding/json"
	"fmt"
	"image/png"
	"net/http"
	"net/http/httptest"
	"regexp"
	"strconv"
	"strings"
	"testing"
	"time"

	"github.com/go-rod/rod/lib/proto"
)

// TestChatThemeOpticsRenderInTheBrowser opens the real chat page in a headless
// browser and checks that every themed chat actually paints its optical
// backdrop: the canvas exists, the WebGL context is live, the shader compiled
// and the layer ends up behind the messages.
//
// The Standard theme is the one exception on purpose: it promises a plain,
// noise-free look, so it must not get a backdrop.
func TestChatThemeOpticsRenderInTheBrowser(t *testing.T) {
	requirePrecisionBrowserSmoke(t)

	page := readDesktopAssetText(t, "index.html")
	var themes []string
	for _, m := range regexp.MustCompile(`class="chat-theme-option" data-theme="([^"]+)"`).FindAllStringSubmatch(page, -1) {
		themes = append(themes, m[1])
	}
	if len(themes) < 10 {
		t.Fatalf("expected the chat theme picker options in index.html, got %v", themes)
	}

	html := regexp.MustCompile(`(?s)<script\b[^>]*>.*?</script>`).ReplaceAllString(page, "")
	html = regexp.MustCompile(`\{\{[^}]*\}\}`).ReplaceAllString(html, "")
	// The optics controller needs the theme effect loader, the shared engine
	// and the recipes, exactly as the page loads them.
	fixture := `<script src="/js/shared/lazy-assets.js"></script>` +
		`<script src="/js/shared/shared-core.js"></script>` +
		`<script src="/js/chat/theme-effects.js"></script>` +
		`<script src="/js/shared/theme-optics-core.js"></script>` +
		`<script src="/js/chat/theme-optics-recipes.js"></script>` +
		`<script src="/js/chat/theme-optics.js"></script>`
	html = strings.Replace(html, "</body>", fixture+"</body>", 1)

	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch {
		case r.URL.Path == "/":
			w.Header().Set("Content-Type", "text/html; charset=utf-8")
			_, _ = w.Write([]byte(html))
		case strings.HasPrefix(r.URL.Path, "/api/"):
			w.Header().Set("Content-Type", "application/json")
			_, _ = w.Write([]byte(`{"enabled":false}`))
		default:
			http.FileServer(http.FS(Content)).ServeHTTP(w, r)
		}
	}))
	defer srv.Close()

	browser := newSmokeBrowser(t)
	p := browser.MustPage().Timeout(60 * time.Second)
	p.MustSetViewport(1440, 900, 1, false)
	// This probe reads a live frame. Reduced motion paints only a single
	// static frame, whose WebGL drawing buffer can already be discarded.
	if err := (proto.EmulationSetEmulatedMedia{Features: []*proto.EmulationMediaFeature{{Name: "prefers-reduced-motion", Value: "no-preference"}}}).Call(p); err != nil {
		t.Fatal(err)
	}
	p.MustNavigate(srv.URL).MustWaitLoad()
	p.MustWait(`() => !!window.AuraChatThemeEffects && !!window.AuraChatThemeOptics && !!window.AuraThemeOptics`)

	for _, theme := range themes {
		report := p.MustEval(`(theme) => {
			document.documentElement.dataset.theme = theme;
			window.dispatchEvent(new CustomEvent('aurago:themechange', { detail: { theme } }));
			return new Promise(resolve => setTimeout(() => {
				const canvas = document.getElementById('aurago-chat-optics');
				if (!canvas) {
					const probe = document.createElement('canvas');
					const probeGl = probe.getContext('webgl') || probe.getContext('experimental-webgl');
					resolve('no canvas | webgl=' + (probeGl ? 'yes' : 'no') +
						' core=' + (window.AuraThemeOptics ? 'yes' : 'no') +
						' recipes=' + (window.AuraChatThemeOptics ? 'yes' : 'no') +
						' runtime=' + (window.AuraChatThemeOpticsRuntime ? window.AuraChatThemeOpticsRuntime.getTheme() : 'no') +
						' chatbox=' + (document.getElementById('chat-box') ? 'yes' : 'no'));
				}
				const rect = canvas.getBoundingClientRect();
				if (!rect.width || !rect.height) return resolve('canvas has no size | err=' + (window.AuraThemeOptics ? window.AuraThemeOptics.lastError : ''));
				const gl = canvas.getContext('webgl') || canvas.getContext('experimental-webgl');
				if (!gl) return resolve('no webgl context');
				if (gl.isContextLost()) return resolve('webgl context lost');
				// The drawing buffer is dropped after the compositor took it, so the
				// pixels have to be read inside the frame the engine painted.
				requestAnimationFrame(() => {
					const w = canvas.width;
					const h = canvas.height;
					const buf = new Uint8Array(w * h * 4);
					gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, buf);
					// A faint theme paints into the colour channels long before
					// the alpha channel survives the 8 bit rounding, so every
					// channel counts as a painted pixel.
					let maxAlpha = 0;
					let maxColour = 0;
					let lit = 0;
					for (let i = 0; i < buf.length; i += 4) {
						if (buf[i + 3] > maxAlpha) maxAlpha = buf[i + 3];
						const colour = Math.max(buf[i], buf[i + 1], buf[i + 2]);
						if (colour > maxColour) maxColour = colour;
						if (colour > 0 || buf[i + 3] > 0) lit++;
					}
					const style = getComputedStyle(canvas);
					const content = document.getElementById('chat-content');
					const contentStyle = content ? getComputedStyle(content) : null;
					resolve(JSON.stringify({
						painted: maxAlpha > 0 || maxColour > 0,
						alpha: maxAlpha,
						colour: maxColour,
						lit: lit,
						ready: canvas.classList.contains('is-ready'),
						opacity: style.opacity,
						display: style.display,
						pointerEvents: style.pointerEvents,
						contentZ: contentStyle ? contentStyle.zIndex : 'none',
						canvasZ: style.zIndex,
						err: window.AuraThemeOptics ? window.AuraThemeOptics.lastError : ''
					}));
				});
			}, 700));
		}`, theme).Str()

		if theme == "dark" || theme == "threedee" || theme == "galaxy" {
			// The Standard theme must stay plain; the ThreeDee duel brings its own scene and still picture.
			if !strings.Contains(report, "no canvas") {
				t.Errorf("%s: this chat theme must not mount an optics canvas, got %s", theme, report)
			}
			continue
		}

		if strings.HasPrefix(report, "no canvas") {
			t.Errorf("%s: theme optics canvas is missing (%s)", theme, report)
			continue
		}
		if strings.HasPrefix(report, "no webgl") {
			t.Errorf("%s: theme optics has no WebGL context (%s)", theme, report)
			continue
		}
		if strings.HasPrefix(report, "webgl context lost") {
			t.Errorf("%s: theme optics lost its WebGL context (%s)", theme, report)
			continue
		}
		if strings.HasPrefix(report, "canvas has no size") {
			t.Errorf("%s: theme optics canvas has no size (%s)", theme, report)
			continue
		}
		if !strings.Contains(report, `"painted":true`) {
			t.Errorf("%s: theme optics never painted a pixel (%s)", theme, report)
			continue
		}
		if !strings.Contains(report, `"ready":true`) {
			t.Errorf("%s: theme optics layer never revealed itself (%s)", theme, report)
		}
		if strings.Contains(report, `"pointerEvents":"auto"`) {
			t.Errorf("%s: theme optics layer must not take pointer events (%s)", theme, report)
		}
		// The layer belongs behind the conversation, never on top of it.
		if !strings.Contains(report, `"contentZ":"`) {
			t.Errorf("%s: chat content has no stacking order to compare against (%s)", theme, report)
			continue
		}
		contentZ, canvasZ := opticsZIndexes(report, "contentZ")
		if contentZ <= canvasZ {
			t.Errorf("%s: theme optics layer must sit behind the chat content (content z=%d, canvas z=%d)", theme, contentZ, canvasZ)
		}
	}
	p.MustClose()
}

// opticsZIndexes pulls the content and canvas stacking order out of the browser
// report. Auto counts as 0, because an unlayered element paints below any
// stacked sibling.
func opticsZIndexes(report string, contentKey string) (content int, canvas int) {
	content, canvas = -1, -1
	for _, field := range []struct {
		key string
		dst *int
	}{
		{contentKey, &content},
		{"canvasZ", &canvas},
	} {
		marker := `"` + field.key + `":"`
		idx := strings.Index(report, marker)
		if idx < 0 {
			continue
		}
		rest := report[idx+len(marker):]
		end := strings.IndexAny(rest, `",}`)
		if end < 0 {
			continue
		}
		value := rest[:end]
		if value == "auto" {
			*field.dst = 0
			continue
		}
		if n, err := strconv.Atoi(value); err == nil {
			*field.dst = n
		}
	}
	return content, canvas
}

// TestChatLatticeOpticsKeepsTheLowerHalfCalm measures the real WebGL output of
// the shared lattice backdrop used by the 8bit and retro-crt chat themes. A
// receding grid must stay above the horizon; when the shader divides by a
// clamped near-zero depth in the sky half, fract() turns into per-pixel noise
// that changes on every frame. Neighbouring frames therefore differ strongly
// in the lower half of the screen, which is exactly the reported flicker.
func TestChatLatticeOpticsKeepsTheLowerHalfCalm(t *testing.T) {
	requirePrecisionBrowserSmoke(t)

	const fixture = `<!doctype html><html><head><meta charset="utf-8">
<style>html,body{margin:0;background:#101820}#host{position:relative;width:1200px;height:700px;overflow:auto}</style>
</head><body><div id="host"></div><script src="/js/shared/theme-optics-core.js"></script></body></html>`

	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path == "/" {
			w.Header().Set("Content-Type", "text/html; charset=utf-8")
			_, _ = w.Write([]byte(fixture))
			return
		}
		http.FileServer(http.FS(Content)).ServeHTTP(w, r)
	}))
	defer srv.Close()

	browser := newSmokeBrowser(t)
	p := browser.MustPage().Timeout(60 * time.Second)
	p.MustSetViewport(1280, 800, 1, false)
	p.MustNavigate(srv.URL).MustWaitLoad()
	p.MustWait(`() => !!window.AuraThemeOptics`)

	report := p.MustEval(`() => {
		const host = document.getElementById('host');
		const renderer = window.AuraThemeOptics.createRenderer({ container: host, maxDpr: 1 });
		if (!renderer) return JSON.stringify({ error: 'WebGL renderer unavailable' });
		const canvas = renderer.canvas;
		const gl = canvas.getContext('webgl') || canvas.getContext('experimental-webgl');

		// Drive u_time deterministically: intercept the location lookup and the
		// time uniform, so frames are reproducible instead of depending on the
		// headless browser's frame cadence.
		const getUniformLocation = gl.getUniformLocation.bind(gl);
		const uniform1f = gl.uniform1f.bind(gl);
		let timeLoc = null, forcedTime = null;
		gl.getUniformLocation = (program, name) => {
			const loc = getUniformLocation(program, name);
			if (name === 'u_time') timeLoc = loc;
			return loc;
		};
		gl.uniform1f = (loc, value) => uniform1f(loc, forcedTime !== null && loc === timeLoc ? forcedTime : value);

		renderer.applyRecipe({
			optics: 'lattice',
			palette: { primary: '#1b1030', secondary: '#7b4dff', accent: '#ffd23f' },
			intensity: 0.46, speed: 0.6, blend: 'screen'
		});
		// Draw synchronously and read before the compositor drops the buffer
		// (preserveDrawingBuffer is false).
		const capture = (t) => {
			forcedTime = t;
			renderer.renderStatic();
			gl.finish();
			const w = canvas.width, h = canvas.height;
			const buf = new Uint8Array(w * h * 4);
			gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, buf);
			return { w, h, buf };
		};
		// Several neighbouring moments, plus a longer step. The clamped depth
		// in the broken shader makes fract() essentially random per frame, so
		// sampling a handful of moments catches it without depending on luck.
		const frames = [0, 1, 2, 3, 4, 5, 6, 7].map(k => capture(2 + k * 0.000037));
		const later = capture(3.0);
		const lost = gl.isContextLost();
		const lastError = window.AuraThemeOptics.lastError || '';
		renderer.dispose();

		const w = frames[0].w, h = frames[0].h, half = Math.floor(h / 2);
		const alpha = (frame, x, y) => frame.buf[(y * w + x) * 4 + 3];
		const meanDelta = (left, right, from, to) => {
			let sum = 0, count = 0;
			for (let y = 2; y < h - 2; y += 3) {
				if (y < from || y >= to) continue;
				for (let x = 2; x < w - 3; x += 3) {
					sum += Math.abs(alpha(left, x, y) - alpha(right, x, y));
					count++;
				}
			}
			return sum / count;
		};
		let lowerRoughness = 0, lowerFlicker = 0;
		for (let k = 0; k < frames.length; k++) {
			let rough = 0, count = 0;
			for (let y = 2; y < half - 2; y += 3) {
				for (let x = 2; x < w - 3; x += 3) {
					rough += Math.abs(alpha(frames[k], x + 1, y) - alpha(frames[k], x, y));
					count++;
				}
			}
			lowerRoughness = Math.max(lowerRoughness, rough / count);
			if (k > 0) lowerFlicker = Math.max(lowerFlicker, meanDelta(frames[k - 1], frames[k], 0, half));
		}
		const upperMotion = meanDelta(frames[0], later, half, h);
		let maxAlpha = 0, maxColour = 0, lit = 0;
		for (let i = 0; i < frames[0].buf.length; i += 4) {
			if (frames[0].buf[i + 3] > maxAlpha) maxAlpha = frames[0].buf[i + 3];
			if (Math.max(frames[0].buf[i], frames[0].buf[i + 1], frames[0].buf[i + 2]) > maxColour) maxColour = Math.max(frames[0].buf[i], frames[0].buf[i + 1], frames[0].buf[i + 2]);
			if (frames[0].buf[i + 3] || frames[0].buf[i] || frames[0].buf[i + 1] || frames[0].buf[i + 2]) lit++;
		}
		return JSON.stringify({
			error: lastError,
			recipe: renderer.getRecipe().optics,
			lost,
			maxAlpha, maxColour, lit,
			size: [w, h],
			lowerRoughness, lowerFlicker, upperMotion
		});
	}`).Str()

	var got struct {
		Error          string  `json:"error"`
		Recipe         string  `json:"recipe"`
		Lost           bool    `json:"lost"`
		MaxAlpha       int     `json:"maxAlpha"`
		MaxColour      int     `json:"maxColour"`
		Lit            int     `json:"lit"`
		Size           [2]int  `json:"size"`
		LowerRoughness float64 `json:"lowerRoughness"`
		LowerFlicker   float64 `json:"lowerFlicker"`
		UpperMotion    float64 `json:"upperMotion"`
	}
	if err := json.Unmarshal([]byte(report), &got); err != nil {
		t.Fatalf("unreadable lattice optics report %q: %v", report, err)
	}
	if got.Error != "" {
		t.Fatalf("lattice optics shader failed: %s", got.Error)
	}
	t.Logf("lattice optics %v: recipe %q lost=%v maxAlpha=%d maxColour=%d lit=%d, lower roughness %.2f / flicker %.2f, upper motion %.2f",
		got.Size, got.Recipe, got.Lost, got.MaxAlpha, got.MaxColour, got.Lit,
		got.LowerRoughness, got.LowerFlicker, got.UpperMotion)
	if got.MaxAlpha == 0 || got.Lit == 0 {
		t.Fatal("lattice optics never painted a pixel")
	}

	// The sky half must be a smooth wash: no per-pixel noise and no change
	// between two consecutive frames. The grid half stays animated.
	if got.LowerRoughness > 6 {
		t.Errorf("lower half is pixel-noisy (roughness %.2f > 6): the sky half must not receive grid lines", got.LowerRoughness)
	}
	if got.LowerFlicker > 8 {
		t.Errorf("lower half flickers between frames (%.2f > 8)", got.LowerFlicker)
	}
	if got.UpperMotion < 0.5 {
		t.Errorf("lattice grid stopped animating (upper half motion %.2f < 0.5)", got.UpperMotion)
	}
	p.MustClose()
}

// TestThemeOpticsRedrawsUnderReducedMotionBrowser holds the renderer to its
// still-frame contract: without a running loop every theme change and every
// resize paints a new frame, and the loop follows the system motion setting.
func TestThemeOpticsRedrawsUnderReducedMotionBrowser(t *testing.T) {
	requirePrecisionBrowserSmoke(t)

	const fixture = `<!doctype html><html><head><meta charset="utf-8">
<style>html,body{margin:0;background:#101820}#host{position:relative;width:320px;height:200px;overflow:auto}</style>
</head><body><div id="host"></div><script src="/js/shared/theme-optics-core.js"></script></body></html>`

	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path == "/" {
			w.Header().Set("Content-Type", "text/html; charset=utf-8")
			_, _ = w.Write([]byte(fixture))
			return
		}
		http.FileServer(http.FS(Content)).ServeHTTP(w, r)
	}))
	defer srv.Close()

	browser := newSmokeBrowser(t)
	p := browser.MustPage().Timeout(120 * time.Second)
	p.MustSetViewport(800, 600, 1, false)
	motion := func(value string) {
		t.Helper()
		if err := (proto.EmulationSetEmulatedMedia{Features: []*proto.EmulationMediaFeature{{Name: "prefers-reduced-motion", Value: value}}}).Call(p); err != nil {
			t.Fatal(err)
		}
	}
	motion("reduce")
	p.MustNavigate(srv.URL).MustWaitLoad()
	p.MustWait(`() => !!window.AuraThemeOptics`)

	draws := func() int { return p.MustEval(`() => window.draws`).Int() }
	// settled waits until the draw count holds still for one observation window.
	settled := func(what string) int {
		t.Helper()
		deadline := time.Now().Add(20 * time.Second)
		last := draws()
		for time.Now().Before(deadline) {
			time.Sleep(400 * time.Millisecond)
			now := draws()
			if now == last {
				return now
			}
			last = now
		}
		t.Fatalf("%s: the renderer keeps drawing (%d draws)", what, last)
		return 0
	}
	moreThan := func(count int, what string) {
		t.Helper()
		deadline := time.Now().Add(20 * time.Second)
		for time.Now().Before(deadline) {
			if draws() > count {
				return
			}
			time.Sleep(50 * time.Millisecond)
		}
		t.Fatalf("%s: %d draws, want more than %d", what, draws(), count)
	}

	first := p.MustEval(`() => {
		const renderer = window.AuraThemeOptics.createRenderer({ container: document.getElementById('host'), maxDpr: 1 });
		if (!renderer) return { error: 'WebGL renderer unavailable' };
		const gl = renderer.canvas.getContext('webgl') || renderer.canvas.getContext('experimental-webgl');
		const drawArrays = gl.drawArrays.bind(gl);
		window.draws = 0;
		gl.drawArrays = (...args) => { window.draws++; drawArrays(...args); };
		window.show = index => {
			renderer.applyRecipe({
				optics: window.AuraThemeOptics.optics[index],
				palette: { primary: '#1b1030', secondary: '#7b4dff', accent: '#ffd23f' },
				intensity: 0.46, speed: 0.6, blend: 'screen'
			});
			renderer.start();
			return { draws: window.draws, ready: renderer.canvas.classList.contains('is-ready'), error: window.AuraThemeOptics.lastError };
		};
		return window.show(0);
	}`)
	if first.Get("draws").Int() != 1 || !first.Get("ready").Bool() {
		t.Fatalf("a) reduced motion must paint one still frame and reveal it: %s", first.String())
	}
	// the ResizeObserver reports once on its own; the baseline comes after that
	baseline := settled("a) reduced motion")

	second := p.MustEval(`() => window.show(1)`)
	if second.Get("draws").Int() <= baseline || !second.Get("ready").Bool() {
		t.Fatalf("b) a new optics under reduced motion must paint and reveal again (%d draws before): %s", baseline, second.String())
	}

	baseline = settled("b) reduced motion")
	p.MustEval(`() => { document.getElementById('host').style.width = '480px'; }`)
	moreThan(baseline, "c) a resize under reduced motion must paint again")

	baseline = settled("c) reduced motion")
	motion("no-preference")
	moreThan(baseline+5, "d) normal motion must start the loop")

	motion("reduce")
	baseline = settled("e) reduced motion must stop the loop")
	time.Sleep(400 * time.Millisecond) // the observation window itself, nothing to poll for
	if after := draws(); after != baseline {
		t.Fatalf("e) reduced motion must stop the loop: %d -> %d draws", baseline, after)
	}
	p.MustClose()
}

// TestChatLollipopOpticsNeverDarkenThePageBrowser checks the composited picture:
// on the pink Lollipop page the backdrop may only add light, a darker spot reads
// as a grey smudge.
func TestChatLollipopOpticsNeverDarkenThePageBrowser(t *testing.T) {
	requirePrecisionBrowserSmoke(t)

	// the chat page colour of the Lollipop theme, #d8a5c3
	const width, height, pageR, pageG, pageB = 640, 400, 0xd8, 0xa5, 0xc3
	const fixture = `<!doctype html><html><head><meta charset="utf-8">
<style>html,body{margin:0;background:#d8a5c3}#host{position:relative;width:640px;height:400px;overflow:hidden;isolation:isolate;background:#d8a5c3}
#host canvas{position:absolute;left:0;top:0;width:100%;height:100%;transition:none}</style>
</head><body><div id="host"></div><script src="/js/shared/theme-optics-core.js"></script><script src="/js/chat/theme-optics-recipes.js"></script></body></html>`

	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path == "/" {
			w.Header().Set("Content-Type", "text/html; charset=utf-8")
			_, _ = w.Write([]byte(fixture))
			return
		}
		http.FileServer(http.FS(Content)).ServeHTTP(w, r)
	}))
	defer srv.Close()

	browser := newSmokeBrowser(t)
	p := browser.MustPage().Timeout(60 * time.Second)
	p.MustSetViewport(width, height, 1, false)
	// reduced motion draws one still frame, the same one on every run
	if err := (proto.EmulationSetEmulatedMedia{Features: []*proto.EmulationMediaFeature{{Name: "prefers-reduced-motion", Value: "reduce"}}}).Call(p); err != nil {
		t.Fatal(err)
	}
	p.MustNavigate(srv.URL).MustWaitLoad()
	p.MustWait(`() => !!window.AuraThemeOptics && !!window.AuraChatThemeOptics`)

	if problem := p.MustEval(`() => new Promise(resolve => {
		const renderer = window.AuraThemeOptics.createRenderer({ container: document.getElementById('host'), maxDpr: 1 });
		if (!renderer) return resolve('WebGL renderer unavailable');
		renderer.applyRecipe(window.AuraChatThemeOptics.recipeFor('lollipop'));
		renderer.start();
		requestAnimationFrame(() => requestAnimationFrame(() => resolve(window.AuraThemeOptics.lastError ||
			(renderer.canvas.classList.contains('is-ready') ? '' : 'no frame was drawn'))));
	})`).Str(); problem != "" {
		t.Fatalf("lollipop optics: %s", problem)
	}

	shot, err := png.Decode(bytes.NewReader(p.MustScreenshot()))
	if err != nil {
		t.Fatalf("decode screenshot: %v", err)
	}
	if shot.Bounds().Dx() < width || shot.Bounds().Dy() < height {
		t.Fatalf("screenshot is %v, want at least %dx%d", shot.Bounds(), width, height)
	}
	darkest, lightest, lit := 0, 0, 0
	for y := 0; y < height; y++ {
		for x := 0; x < width; x++ {
			r, g, b, _ := shot.At(x, y).RGBA()
			dr, dg, db := int(r>>8)-pageR, int(g>>8)-pageG, int(b>>8)-pageB
			darkest = min(darkest, dr, dg, db)
			lightest = max(lightest, dr, dg, db)
			if dg >= 8 {
				lit++
			}
		}
	}
	measured := fmt.Sprintf("darkest %d, lightest %+d against the page, %d of %d pixels at least 8 lighter in green",
		darkest, lightest, lit, width*height)
	t.Log(measured)
	if darkest < -2 {
		t.Errorf("lollipop backdrop darkens the page: %s", measured)
	}
	if lit < width*height/100 {
		t.Errorf("lollipop backdrop is invisible: %s", measured)
	}
	p.MustClose()
}
