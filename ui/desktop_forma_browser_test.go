package ui

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"sync/atomic"
	"testing"
	"time"

	"aurago/internal/forma"
	"github.com/go-rod/rod/lib/launcher"
	"github.com/go-rod/rod/lib/proto"
)

func TestDesktopFormaLocales(t *testing.T) {
	for _, section := range []string{"forma", "config/forma"} {
		en := storymakerLocale(t, section, "en")
		for _, lang := range strings.Fields("cs da de el es fr hi it ja nl no pl pt sv zh") {
			locale := storymakerLocale(t, section, lang)
			if len(locale) != len(en) {
				t.Errorf("%s/%s has %d strings, want %d", section, lang, len(locale), len(en))
			}
			for key := range en {
				if strings.TrimSpace(locale[key]) == "" {
					t.Errorf("%s/%s lacks %s", section, lang, key)
				}
				if storymakerPlaceholders(locale[key]) != storymakerPlaceholders(en[key]) {
					t.Errorf("%s/%s has different placeholders for %s", section, lang, key)
				}
			}
		}
	}
}

func TestDesktopFormaStudioBrowser(t *testing.T) {
	requirePrecisionBrowserSmoke(t)
	engine, err := forma.NewEngine(t.Context())
	if err != nil {
		t.Fatal(err)
	}
	defer engine.Close(context.Background())
	const source = `units("cm")
top = box(64, 46, 3) | move(0, 0, 45) | color(0.66, 0.39, 0.22)
shelf = box(55, 37, 2.5) | move(0, 0, 14) | color(0.52, 0.29, 0.15)
front_left = box(4, 4, 44) | move(-28, -19, 22) | color(0.24, 0.18, 0.14)
front_right = box(4, 4, 44) | move(28, -19, 22) | color(0.24, 0.18, 0.14)
back_left = box(4, 4, 44) | move(-28, 19, 22) | color(0.24, 0.18, 0.14)
back_right = box(4, 4, 44) | move(28, 19, 22) | color(0.24, 0.18, 0.14)`
	build, err := engine.Build(t.Context(), source)
	if err != nil {
		t.Fatalf("build browser fixture: %v: %+v", err, build.Inspection)
	}
	firstStage, _, _ := strings.Cut(source, "\nshelf")
	sketch, err := engine.Build(t.Context(), firstStage)
	if err != nil {
		t.Fatalf("build first stage: %v: %+v", err, sketch.Inspection)
	}
	const invalidPart = "A part has an open edge near <rim>."
	const findingText = "Two parts overlap near <rim>."
	savedInspection := build.Inspection
	savedInspection.Diagnostics = append(slices.Clone(build.Inspection.Diagnostics),
		forma.Diagnostic{Severity: "warning", Code: "PART_INTERSECTION", Message: findingText, Part: "shelf<->leg", Line: 3},
		forma.Diagnostic{Severity: "warning", Code: "PART_INTERSECTION", Message: findingText, Part: "top", Line: 4})
	var jobStarts atomic.Int32
	var sequence atomic.Int32
	var jobCancelled, failWebGL, saved atomic.Bool
	var repairing, finished atomic.Bool
	allowGLB := make(chan struct{})
	sequence.Store(1)
	var formaReadonly, layerlingEnabled, layerlingReadonly atomic.Bool
	layerlingEnabled.Store(true)
	var current atomic.Int32
	current.Store(2)
	var name atomic.Value
	name.Store("Beistelltisch aus Eiche")
	var deleted atomic.Bool
	page := desktopAuditBrowserWith(t, map[string]http.Handler{
		"/api/desktop/layerling/state": http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
			w.Header().Set("Content-Type", "application/json")
			if !layerlingEnabled.Load() {
				w.WriteHeader(http.StatusForbidden)
				fmt.Fprint(w, `{"error":"layerling_disabled"}`)
				return
			}
			fmt.Fprintf(w, `{"enabled":true,"readonly":%t}`, layerlingReadonly.Load())
		}),
		"/api/forma/": http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			w.Header().Set("Content-Type", "application/json")
			send := func(v any) { _ = json.NewEncoder(w).Encode(v) }
			model := func(revision int) map[string]any {
				return map[string]any{"id": "test-table", "revision": revision, "name": name.Load(), "inspection": savedInspection}
			}
			draft := func(sequence int32) forma.BuildResult {
				if sequence == 1 {
					return sketch
				}
				return build
			}
			switch r.Method + " " + r.URL.Path {
			case "GET /api/forma/status":
				fmt.Fprintf(w, `{"enabled":true,"studio_available":true,"read_only":%t}`, formaReadonly.Load())
			case "GET /api/forma/models":
				if deleted.Load() || !strings.Contains(strings.ToLower(name.Load().(string)), strings.ToLower(r.URL.Query().Get("q"))) {
					fmt.Fprint(w, `{"models":[]}`)
				} else {
					send(map[string]any{"models": []any{model(int(current.Load()))}})
				}
			case "GET /api/forma/models/test-table":
				var revision int
				_, _ = fmt.Sscan(r.URL.Query().Get("revision"), &revision)
				if revision == 0 {
					revision = int(current.Load())
				}
				send(model(revision))
			case "GET /api/forma/models/test-table/revisions":
				fmt.Fprint(w, `{"revisions":[{"revision":2,"created_at":"2026-01-02T10:00:00Z"},{"revision":1,"created_at":"2026-01-01T10:00:00Z"}]}`)
			case "GET /api/forma/models/test-table/artifacts/glb":
				select {
				case <-allowGLB:
				case <-r.Context().Done():
					return
				}
				if failWebGL.Load() {
					http.Error(w, "unavailable", http.StatusServiceUnavailable)
					return
				}
				w.Header().Set("Content-Type", "model/gltf-binary")
				_, _ = w.Write(build.GLB)
			case "GET /api/forma/models/test-table/artifacts/png":
				w.Header().Set("Content-Type", "image/png")
				_, _ = w.Write(build.PNG)
			case "PATCH /api/forma/models/test-table":
				var body struct{ Name string }
				if json.NewDecoder(r.Body).Decode(&body) == nil {
					name.Store(body.Name)
				}
				send(model(int(current.Load())))
			case "POST /api/forma/models/test-table/restore":
				var body struct {
					Revision       int
					TargetRevision int `json:"target_revision"`
				}
				if json.NewDecoder(r.Body).Decode(&body) != nil || body.Revision != 2 || body.TargetRevision != 1 {
					http.Error(w, "wrong restore", http.StatusBadRequest)
					return
				}
				send(model(int(current.Add(1))))
			case "POST /api/forma/models/test-table/rotate":
				var body struct {
					Revision int
					Axis     string
					Degrees  int
				}
				if json.NewDecoder(r.Body).Decode(&body) != nil || body.Revision != int(current.Load()) ||
					body.Axis != "y" || body.Degrees != 90 {
					http.Error(w, "wrong rotation", http.StatusBadRequest)
					return
				}
				send(model(int(current.Add(1))))
			case "POST /api/forma/models/test-table/save":
				var body struct{ Format, Directory string }
				if json.NewDecoder(r.Body).Decode(&body) != nil || body.Format != "3mf" || body.Directory != "Desktop" {
					http.Error(w, "wrong export", http.StatusBadRequest)
					return
				}
				saved.Store(true)
				fmt.Fprint(w, `{"status":"ok","path":"Desktop/beistelltisch.3mf"}`)
			case "DELETE /api/forma/models/test-table":
				deleted.Store(true)
				fmt.Fprint(w, `{"status":"ok"}`)
			case "POST /api/forma/jobs":
				switch jobStarts.Add(1) {
				case 1:
					fmt.Fprint(w, `{"id":"test-job","status":"queued","stage":"queued"}`)
				case 2:
					fmt.Fprint(w, `{"id":"test-failure","status":"queued","stage":"queued"}`)
				case 3:
					fmt.Fprint(w, `{"id":"test-success","status":"queued","stage":"queued"}`)
				default:
					http.Error(w, "unexpected job", http.StatusBadRequest)
				}
			case "GET /api/forma/jobs/test-job", "GET /api/forma/jobs/test-success":
				id := strings.TrimPrefix(r.URL.Path, "/api/forma/jobs/")
				if id == "test-job" && jobCancelled.Load() {
					fmt.Fprint(w, `{"id":"test-job","status":"cancelled","stage":"cancelled"}`)
				} else if id == "test-success" && finished.Load() {
					send(map[string]any{"id": id, "status": "completed", "stage": "completed", "model": model(int(current.Load()))})
				} else {
					stage := "generating"
					if repairing.Load() {
						stage = "building"
					}
					latest := sequence.Load()
					send(map[string]any{"id": id, "status": "running", "stage": stage,
						"preview": map[string]any{"sequence": latest, "inspection": draft(latest).Inspection}})
				}
			case "GET /api/forma/jobs/test-job/preview/glb", "GET /api/forma/jobs/test-job/preview/png",
				"GET /api/forma/jobs/test-success/preview/glb", "GET /api/forma/jobs/test-success/preview/png":
				var latest int32
				_, _ = fmt.Sscan(r.URL.Query().Get("sequence"), &latest)
				if latest <= 0 || latest != sequence.Load() || strings.Contains(r.URL.Path, "/test-job/") && jobCancelled.Load() ||
					strings.Contains(r.URL.Path, "/test-success/") && finished.Load() {
					http.NotFound(w, r)
					return
				}
				fixture := draft(latest)
				if strings.HasSuffix(r.URL.Path, "/png") {
					w.Header().Set("Content-Type", "image/png")
					_, _ = w.Write(fixture.PNG)
					return
				}
				if latest == 3 {
					http.Error(w, "unavailable", http.StatusServiceUnavailable)
					return
				}
				w.Header().Set("Content-Type", "model/gltf-binary")
				_, _ = w.Write(fixture.GLB)
			case "DELETE /api/forma/jobs/test-job":
				jobCancelled.Store(true)
				fmt.Fprint(w, `{"id":"test-job","status":"cancelled","stage":"cancelled"}`)
			case "GET /api/forma/jobs/test-failure":
				fmt.Fprintf(w, `{"id":"test-failure","status":"failed","stage":"failed","code":"agent_no_build",
					"error":"The model did not produce a valid Forma build.",
					"inspection":{"diagnostics":[{"message":%q},{"message":%q}]}}`, invalidPart, invalidPart)
			default:
				http.NotFound(w, r)
			}
		}),
	}, func(l *launcher.Launcher) {
		l.Delete("disable-gpu").Set("use-angle", "swiftshader").Set("enable-unsafe-swiftshader")
	}).CancelTimeout().Timeout(90 * time.Second)
	page.MustEval(`words => Object.assign(window.fixtureWords, JSON.parse(words))`, readDesktopAssetText(t, "lang/forma/de.json"))
	setMotion := func(value string) {
		t.Helper()
		if err := (proto.EmulationSetEmulatedMedia{Features: []*proto.EmulationMediaFeature{{Name: "prefers-reduced-motion", Value: value}}}).Call(page); err != nil {
			t.Fatal(err)
		}
	}
	setMotion("no-preference")
	// Observe the actual shader on the GPU path, including the final idle frame.
	page.MustEval(`() => {
		const gl = WebGL2RenderingContext.prototype;
		const locate = gl.getUniformLocation, write = gl.uniform1f;
		const locations = new WeakSet();
		window.formaPulses = [];
		gl.getUniformLocation = function(program, name) {
			const location = locate.call(this, program, name);
			if (name === 'pulse' && location) locations.add(location);
			return location;
		};
		gl.uniform1f = function(location, value) {
			if (locations.has(location)) formaPulses.push(value);
			return write.call(this, location, value);
		};
		document.body.dataset.animations = 'true';
	}`)
	page.MustEval(`() => auditTest.openApp('forma-studio')`)
	// Let the library thumbnail load while the stage is still waiting for its first 3D frame.
	page.MustWait(`() => !!document.querySelector('.forma-viewport canvas') && document.querySelector('.forma-thumb img')?.naturalWidth > 0`)
	loadingWithoutPNG := page.MustEval(`() => !document.querySelector('[data-forma-loading]').hidden &&
		!document.querySelector('[data-forma-fallback]').checkVisibility() &&
		document.querySelector('[data-forma-fallback-note]').hidden`).Bool()
	close(allowGLB)
	if !loadingWithoutPNG {
		t.Fatal("Forma should show only the loading indicator while the 3D model is pending")
	}
	page.MustWait(`() => document.querySelector('.forma-viewport canvas').checkVisibility({ visibilityProperty: true }) &&
		document.querySelector('[data-forma-loading]').hidden && document.querySelector('[data-forma-fallback]').hidden`)
	page.MustWait(`() => document.querySelector('[data-forma-inspection]').textContent.includes('640 × 465 × 460')`)
	page.MustWait(`() => document.querySelector('[data-forma-materials] span').textContent.startsWith('#')`)
	page.MustWait(`() => [...document.querySelectorAll('img[data-vd-logo-img]')].some(img =>
		img.src.includes('forma-studio.svg') && img.naturalWidth > 0)`)
	page.MustWait(`() => formaPulses.some(value => value >= 0) && formaPulses.at(-1) === -1`)
	page.MustEval(`() => { document.body.dataset.animations = 'false'; formaPulses.length = 0; }`)
	page.MustElement(`[data-forma-action="grid"]`).MustClick()
	page.MustWait(`() => document.querySelector('[data-forma-action="grid"]').ariaPressed === 'false'`)
	page.MustElement(`[data-forma-action="grid"]`).MustClick()
	page.MustWait(`() => document.querySelector('[data-forma-action="grid"]').ariaPressed === 'true'`)
	page.MustEval(`() => {
		const view = document.querySelector('[data-forma-view]');
		view.value = 'front';
		view.dispatchEvent(new Event('change'));
	}`)
	page.MustElement(`[data-forma-action="wireframe"]`).MustClick()
	page.MustWait(`() => document.querySelector('[data-forma-action="wireframe"]').getAttribute('aria-pressed') === 'true'`)
	page.MustElement(`[data-forma-action="wireframe"]`).MustClick()
	page.MustEval(`() => {
		const view = document.querySelector('[data-forma-view]');
		view.value = 'perspective';
		view.dispatchEvent(new Event('change'));
	}`)
	for _, tc := range []struct {
		theme         string
		width, height int
	}{{"standard", 1280, 900}, {"fruity", 600, 650}} {
		page.MustSetViewport(tc.width, tc.height, 1, false)
		page.MustEval(`theme => {
			auditTest.state.bootstrap.settings['appearance.theme'] = theme;
			auditTest.applyDesktopSettings();
			auditTest.refreshSpacesForViewport();
			document.querySelector('.forma-workbench').scrollTop = 0;
		}`, tc.theme)
		page.MustWait(`() => {
			const studio = document.querySelector('.forma-studio');
			const viewport = studio.querySelector('.forma-viewport');
			return studio.scrollWidth <= studio.clientWidth + 1 && viewport.getBoundingClientRect().height >= 160;
		}`)
		if dir := os.Getenv("AURAGO_BROWSER_ARTIFACT_DIR"); dir != "" {
			if err := os.MkdirAll(dir, 0o755); err != nil {
				t.Fatal(err)
			}
			page.MustScreenshot(filepath.Join(dir, "forma-studio-"+tc.theme+".png"))
		}
	}
	page.MustElement(`[data-forma-action="library"]`).MustClick()
	page.MustWait(`() => document.activeElement.matches('[data-forma-search]') && document.querySelector('.forma-preview').inert`)
	page.MustElement(`[data-forma-id="test-table"]`).MustClick()
	page.MustWait(`() => document.querySelector('.forma-library').hidden && !document.querySelector('.forma-preview').inert &&
		!document.querySelector('.forma-view-tools').hidden`)
	if page.MustEval(`() => formaPulses.some(value => value >= 0)`).Bool() {
		t.Fatal("Forma animated the grid with Desktop animations disabled")
	}
	page.MustSetViewport(1280, 900, 1, false)
	page.MustEval(`() => {
		auditTest.refreshSpacesForViewport();
		auditTest.applyWindowSnap(auditTest.state.windows.get(auditTest.state.activeWindowId).element, 'maximize');
	}`)
	page.MustWait(`() => !document.querySelector('.forma-library').hidden`)
	page.MustElement(`[data-forma-action="history"]`).MustClick()
	failWebGL.Store(true)
	page.MustElement(`[data-forma-history-version="1"]`).MustClick()
	page.MustWait(`() => {
		const image = document.querySelector('[data-forma-fallback]');
		return image.checkVisibility() && image.naturalWidth > 0 && image.src.endsWith('/artifacts/png?revision=1') &&
			!document.querySelector('[data-forma-fallback-note]').hidden && document.querySelector('[data-forma-revision]').textContent === 'Revision 1';
	}`)
	openLayerling := page.MustElement(`[data-forma-action="open-layerling"]`)
	openParts := page.MustElement(`[data-forma-action="open-layerling-parts"]`)
	layerlingEnabled.Store(false)
	page.MustElement(`[data-forma-action="reload"]`).MustClick()
	page.MustWait(`() => ['open-layerling', 'open-layerling-parts'].every(action =>
		document.querySelector('[data-forma-action="' + action + '"]').hidden)`)
	layerlingEnabled.Store(true)
	layerlingReadonly.Store(true)
	page.MustElement(`[data-forma-action="reload"]`).MustClick()
	page.MustWait(`() => {
		return ['open-layerling', 'open-layerling-parts'].every(action => {
			const button = document.querySelector('[data-forma-action="' + action + '"]');
			return !button.hidden && button.disabled;
		});
	}`)
	layerlingReadonly.Store(false)
	formaReadonly.Store(true)
	page.MustElement(`[data-forma-action="reload"]`).MustClick()
	page.MustWait(`() => {
		const button = document.querySelector('[data-forma-action="open-layerling"]');
		return !button.hidden && !button.disabled && document.querySelector('[data-forma-status]').textContent.includes('Schreibgeschützter Modus');
	}`)
	page.MustEval(`async () => {
		await AuraDesktopModules.loadAppScript('layerling');
		window.layerlingLaunches = [];
		LayerlingApp.render = (_, id, context) => {
			layerlingLaunches.push({ id, path: context.path, formaImport: context.formaImport });
		};
		auditTest.openApp('layerling', { path: 'Documents/Layerling/existing.lyl' });
		auditTest.openApp('forma-studio');
	}`)
	page.MustWait(`() => layerlingLaunches.length === 1`)
	page.MustElement(`[data-forma-more] summary`).MustClick()
	openLayerling.MustClick()
	page.MustWait(`() => layerlingLaunches.length === 2`)
	if !page.MustEval(`() => {
		const [existing, imported] = layerlingLaunches;
		return existing.id !== imported.id && existing.path === 'Documents/Layerling/existing.lyl' &&
			!existing.formaImport && !imported.path && imported.formaImport?.modelId === 'test-table' &&
			imported.formaImport?.revision === 1 && imported.formaImport?.format === 'stl';
	}`).Bool() {
		t.Fatal("Forma did not open the selected historical revision in a new Layerling window")
	}
	page.MustEval(`() => auditTest.openApp('forma-studio')`)
	page.MustElement(`[data-forma-more] summary`).MustClick()
	if openParts.MustText() != "Einzelteile in Layerling öffnen" {
		t.Fatal("missing localized parts button")
	}
	openParts.MustClick()
	page.MustWait(`() => layerlingLaunches.length === 3`)
	if !page.MustEval(`() => {
		const imported = layerlingLaunches[2];
		return !imported.path && imported.formaImport?.modelId === 'test-table' &&
			imported.formaImport?.revision === 1 && imported.formaImport?.format === '3mf' &&
			layerlingLaunches.slice(0, 2).every(other => other.id !== imported.id);
	}`).Bool() {
		t.Fatal("parts button did not open the selected historical revision as 3MF")
	}
	formaReadonly.Store(false)
	page.MustEval(`async () => {
		for (const { id } of layerlingLaunches) await auditTest.closeWindow(id);
		auditTest.openApp('forma-studio');
	}`)
	page.MustElement(`[data-forma-action="reload"]`).MustClick()
	page.MustWait(`() => !document.querySelector('[data-forma-action="restore"]').disabled`)
	page.MustElement(`[data-forma-action="restore"]`).MustClick()
	page.MustElement(`.vd-modal [type="submit"]`).MustClick()
	page.MustWait(`() => document.querySelector('[data-forma-revision]').textContent === 'Revision 3'`)
	if !page.MustEval(`expected => {
		const findings = document.querySelector('[data-forma-findings]');
		const items = [...findings.querySelectorAll('li')].filter(item => item.textContent.includes(expected));
		return !findings.hidden && !findings.open && findings.querySelector('ul img, ul rim') === null &&
			items.length === 1 && items[0].querySelector('b').textContent === 'shelf ↔ leg, top' &&
			findings.querySelector('summary').textContent.includes('Hinweise der Engine');
	}`, findingText).Bool() {
		t.Fatal("Forma did not show the engine findings of the saved model as escaped text")
	}
	if dir := os.Getenv("AURAGO_BROWSER_ARTIFACT_DIR"); dir != "" {
		if err := os.MkdirAll(dir, 0o755); err != nil {
			t.Fatal(err)
		}
		page.MustEval(`() => { document.querySelector('[data-forma-findings]').open = true; }`)
		page.MustScreenshot(filepath.Join(dir, "forma-studio-findings.png"))
		page.MustSetViewport(420, 760, 1, false)
		page.MustWait(`() => document.querySelector('.forma-studio').clientWidth > 0`)
		page.MustScreenshot(filepath.Join(dir, "forma-studio-findings-narrow.png"))
		page.MustSetViewport(1280, 900, 1, false)
		page.MustEval(`() => { document.querySelector('[data-forma-findings]').open = false; }`)
	}
	if !page.MustEval(`() => {
		const findings = document.querySelector('[data-forma-findings]');
		const viewport = document.querySelector('.forma-viewport');
		const before = viewport.getBoundingClientRect().height;
		findings.open = true;
		const box = findings.querySelector('ul').getBoundingClientRect();
		const studio = findings.closest('.forma-studio').getBoundingClientRect();
		const inside = box.left >= studio.left - 1 && box.right <= studio.right + 1 &&
			box.top >= studio.top - 1 && box.bottom <= studio.bottom + 1;
		const same = viewport.getBoundingClientRect().height === before;
		findings.open = false;
		return inside && same;
	}`).Bool() {
		t.Fatal("the Forma findings list resized the viewport or left the window")
	}
	page.MustElement(`[data-forma-action="export"]`).MustClick()
	page.MustEval(`() => {
		const format = document.querySelector('[data-forma-format]');
		format.value = '3mf';
		format.dispatchEvent(new Event('change'));
	}`)
	page.MustWait(`() => document.querySelector('[data-forma-download]').href.endsWith('/3mf?revision=3&download=1')`)
	page.MustElement(`[data-forma-save]`).MustClick()
	page.MustElement(`[data-file-dialog-confirm]`).MustClick()
	page.MustWait(`() => document.querySelector('[data-forma-status]').textContent.includes('Desktop/beistelltisch.3mf')`)
	if !saved.Load() {
		t.Fatal("Forma export was not written to the Desktop folder")
	}
	page.MustElement(`[data-forma-action="change"]`).MustClick()
	page.MustElement(`[data-forma-dialog] textarea`).MustInput("Mach die Platte etwas dicker.")
	page.MustElement(`[data-forma-dialog] [type="submit"]`).MustClick()
	page.MustWait(`() => document.querySelector('[data-forma-request-text]').textContent.includes('Platte')`)
	page.MustWait(`() => {
		const draft = document.querySelector('[data-forma-revision]');
		return draft.textContent === 'Live-Entwurf' && document.querySelector('[data-forma-findings]').hidden &&
			[...document.querySelectorAll('[data-forma-inspection] dd')].at(-1)?.textContent === '1' &&
			document.querySelector('[data-forma-fallback]').hidden;
	}`)
	page.MustEval(`() => { window.liveFormaCanvas = document.querySelector('.forma-viewport canvas'); }`)
	page.MustElement(`[data-forma-action="wireframe"]`).MustClick()
	if !page.MustEval(`() => ['export', 'open-layerling', 'open-layerling-parts'].every(action =>
		document.querySelector('[data-forma-action="' + action + '"]').disabled) &&
		[...document.querySelectorAll('[data-forma-action="rotate"]')].every(button => button.disabled)`).Bool() {
		t.Fatal("Forma allowed export, Layerling import or a rotation of a live draft")
	}
	repairing.Store(true)
	page.MustWait(`() => document.querySelector('[data-forma-status]').textContent === 'Geometrie wird erstellt …'`)
	if !page.MustEval(`() => document.querySelector('.forma-viewport canvas') === liveFormaCanvas &&
		[...document.querySelectorAll('[data-forma-inspection] dd')].at(-1).textContent === '1'`).Bool() {
		t.Fatal("a build in progress replaced the last checked preview")
	}
	sequence.Store(2)
	repairing.Store(false)
	page.MustWait(`() => [...document.querySelectorAll('[data-forma-inspection] dd')].at(-1).textContent === '6'`)
	if !page.MustEval(`() => document.querySelector('.forma-viewport canvas') === liveFormaCanvas &&
		document.querySelector('[data-forma-action="wireframe"]').getAttribute('aria-pressed') === 'true'`).Bool() {
		t.Fatal("a checked update remounted the live viewer or reset its controls")
	}
	sequence.Store(3)
	page.MustWait(`() => {
		const image = document.querySelector('[data-forma-fallback]');
		return !image.hidden && image.src.endsWith('/preview/png?sequence=3') && image.naturalWidth > 0;
	}`)
	page.MustEval(`() => auditTest.openApp('forma-studio', {forceNew:true})`)
	page.MustWait(`() => [...document.querySelectorAll('[data-forma-action="cancel-job"]')].filter(el => !el.hidden).length === 2`)
	page.MustElements(`[data-forma-action="cancel-job"]`)[1].MustClick()
	page.MustWait(`() => [...document.querySelectorAll('[data-forma-action="cancel-job"]')].every(el => el.hidden)`)
	page.MustWait(`() => [...document.querySelectorAll('[data-forma-revision]')].every(el => el.textContent === 'Revision 3')`)
	if jobStarts.Load() != 1 || !jobCancelled.Load() {
		t.Fatal("Forma job creation or cancellation was missing")
	}
	page.MustEval(`() => auditTest.closeWindow(auditTest.state.activeWindowId)`)
	page.MustWait(`() => document.querySelectorAll('.forma-studio').length === 1`)
	page.MustElement(`[data-forma-action="generate"]`).MustClick()
	page.MustElement(`[data-forma-dialog] textarea`).MustInput("Eine schlichte Ablage.")
	page.MustElement(`[data-forma-dialog] [type="submit"]`).MustClick()
	page.MustWait(`expected => {
		const status = document.querySelector('[data-forma-status]');
		return status.dataset.tone === 'error' && status.textContent === expected &&
			document.querySelector('[data-forma-progress]').hidden &&
			!document.querySelector('[data-forma-action="generate"]').disabled;
	}`, "Forma konnte nach den Prüfungen kein gültiges Modell erstellen. Beschreibe zuerst die Grundform und fordere danach die Details an. · "+invalidPart)
	sequence.Store(1)
	failWebGL.Store(false)
	page.MustElement(`[data-forma-action="change"]`).MustClick()
	page.MustElement(`[data-forma-dialog] textarea`).MustSelectAllText().MustInput("Mach die Beine breiter.")
	page.MustElement(`[data-forma-dialog] [type="submit"]`).MustClick()
	page.MustWait(`() => document.querySelector('[data-forma-revision]').textContent === 'Live-Entwurf'`)
	page.MustEval(`() => { window.liveFormaCanvas = document.querySelector('.forma-viewport canvas'); }`)
	current.Store(4)
	finished.Store(true)
	page.MustWait(`() => document.querySelector('[data-forma-revision]').textContent === 'Revision 4' &&
		document.querySelector('[data-forma-loading]').hidden && document.querySelector('[data-forma-fallback]').hidden`)
	if !page.MustEval(`() => document.querySelector('.forma-viewport canvas') === liveFormaCanvas &&
		!document.querySelector('[data-forma-action="export"]').disabled`).Bool() {
		t.Fatal("completion did not replace the draft with the saved revision in the existing viewer")
	}
	page.MustElement(`[data-forma-search]`).MustInput("no match")
	page.MustWait(`() => document.querySelectorAll('[data-forma-id]').length === 0`)
	page.MustElement(`[data-forma-search]`).MustSelectAllText().MustInput("Beistelltisch")
	page.MustWait(`() => document.querySelectorAll('[data-forma-id]').length === 1`)
	page.MustElement(`[data-forma-more] summary`).MustClick()
	page.MustElement(`[data-forma-action="rename"]`).MustClick()
	page.MustElement(`[data-forma-dialog] input[name="name"]`).MustSelectAllText().MustInput("Beistelltisch Studie")
	page.MustElement(`[data-forma-dialog] [type="submit"]`).MustClick()
	page.MustWait(`() => document.querySelector('[data-forma-name]').textContent === 'Beistelltisch Studie'`)
	page.MustWait(`() => {
		const button = document.querySelector('[data-forma-action="rotate"][data-forma-axis="y"][data-forma-degrees="90"]');
		return !!button && !button.disabled && !document.querySelector('.forma-view-tools').hidden;
	}`)
	page.MustElement(`[data-forma-rotate] summary`).MustClick()
	if dir := os.Getenv("AURAGO_BROWSER_ARTIFACT_DIR"); dir != "" {
		if err := os.MkdirAll(dir, 0o755); err != nil {
			t.Fatal(err)
		}
		page.MustScreenshot(filepath.Join(dir, "forma-studio-rotate.png"))
	}
	page.MustElement(`[data-forma-action="rotate"][data-forma-axis="y"][data-forma-degrees="90"]`).MustClick()
	page.MustWait(`() => document.querySelector('[data-forma-revision]').textContent === 'Revision 5' &&
		document.querySelector('[data-forma-status]').textContent === 'Modell gedreht · Revision 5' &&
		!document.querySelector('[data-forma-rotate]').open`)
	setMotion("reduce")
	page.MustEval(`() => { document.body.dataset.animations = 'true'; formaPulses.length = 0; }`)
	page.MustElement(`[data-forma-more] summary`).MustClick()
	page.MustElement(`[data-forma-action="delete"]`).MustClick()
	page.MustElement(`.vd-modal [type="submit"]`).MustClick()
	page.MustWait(`() => !document.querySelector('[data-forma-empty]').hidden && document.querySelectorAll('[data-forma-id]').length === 0`)
	page.MustWait(`() => !!document.querySelector('.forma-viewport canvas') && formaPulses.includes(-1)`)
	if page.MustEval(`() => formaPulses.some(value => value >= 0)`).Bool() {
		t.Fatal("Forma animated the empty workbench with reduced motion enabled")
	}
}
