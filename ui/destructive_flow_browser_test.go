package ui

import (
	"context"
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"strings"
	"testing"
	"time"

	"github.com/go-rod/rod"
	"github.com/go-rod/rod/lib/launcher"
)

type destructiveFlowFixture struct {
	html         string
	sharedJS     string
	iconsJS      string
	containersJS string
}

func newDestructiveFlowFixture(t *testing.T) *destructiveFlowFixture {
	t.Helper()

	read := func(path string) string {
		raw, err := os.ReadFile(path)
		if err != nil {
			t.Fatalf("read %s: %v", path, err)
		}
		return string(raw)
	}

	html := renderUIPage(t, "containers.html")
	html = strings.ReplaceAll(html, "{{.Lang}}", "en")
	html = strings.ReplaceAll(html, "{{.I18N}}", "{}")
	html = strings.ReplaceAll(html, `<script src="/shared.js?v=12"></script>`, "")
	html = strings.ReplaceAll(html, `<script src="/js/containers/main.js"></script>`, "")

	return &destructiveFlowFixture{
		html:         html,
		sharedJS:     read(filepath.Join(".", "shared.js")),
		iconsJS:      read(filepath.Join(".", "js", "precision", "icons.js")),
		containersJS: read(filepath.Join(".", "js", "containers", "main.js")),
	}
}

func newSmokeBrowser(t *testing.T) *rod.Browser {
	t.Helper()
	return newSmokeBrowserWith(t, nil)
}

// newSmokeBrowserWith is newSmokeBrowser with extra launcher flags from tweak
// (nil keeps the defaults every other test runs with).
func newSmokeBrowserWith(t *testing.T, tweak func(*launcher.Launcher)) *rod.Browser {
	t.Helper()

	browser, stop, failure := launchSmokeBrowser(tweak)
	if failure != nil {
		if failure.unavailable {
			browserSmokeUnavailable(t, "%s", failure.message)
		}
		t.Fatal(failure.message)
	}
	t.Cleanup(stop)
	return browser
}

// smokeBrowserFailure says why launchSmokeBrowser gave no browser. unavailable means Chrome is
// missing or would not start: a test skips then, unless AURAGO_RUN_BROWSER_SMOKE=1 demands it.
type smokeBrowserFailure struct {
	message     string
	unavailable bool
}

// launchSmokeBrowser starts a headless Chrome the way every smoke test does and returns it with a
// stop function (close, kill and reap the browser, then remove its profile). It ties nothing
// to a *testing.T, so the shared EasyDrag browser can outlive the test that started it.
func launchSmokeBrowser(tweak func(*launcher.Launcher)) (*rod.Browser, func(), *smokeBrowserFailure) {
	if os.Getenv("AURAGO_RUN_BROWSER_SMOKE") != "1" {
		return nil, nil, &smokeBrowserFailure{message: "set AURAGO_RUN_BROWSER_SMOKE=1 to run the headless browser smoke test", unavailable: true}
	}
	bin, ok := browserExecutable()
	if !ok {
		return nil, nil, &smokeBrowserFailure{message: "headless browser smoke test requires Chrome or Edge (set CHROME_BIN)", unavailable: true}
	}
	ctx, cancel := context.WithTimeout(context.Background(), 180*time.Second)
	// Chrome 159 stopped falling back to SwiftShader on its own: without enable-unsafe-swiftshader a machine that has no
	// GPU (every CI runner) gives a page no WebGL at all.
	l := launcher.New().
		Context(ctx).
		Bin(bin).
		Headless(true).
		NoSandbox(true).
		Set("disable-gpu").
		Set("enable-unsafe-swiftshader").
		Set("disable-dev-shm-usage")
	kill := l.Kill
	if runtime.GOOS == "windows" {
		// Rod's leakless helper can hang before publishing the child PID on Windows.
		l.Leakless(false)
	}
	if os.Getenv("AURAGO_BROWSER_MUTE_AUDIO") == "1" {
		l.Set("mute-audio")
	}
	if tweak != nil {
		tweak(l)
	}
	u, err := l.Launch()
	if err != nil {
		kill()
		cancel()
		return nil, nil, &smokeBrowserFailure{message: fmt.Sprintf("headless browser launch failed: %v", err), unavailable: true}
	}
	browser := rod.New().ControlURL(u)
	if err := browser.Connect(); err != nil {
		kill()
		cancel()
		l.Cleanup()
		return nil, nil, &smokeBrowserFailure{message: fmt.Sprintf("connect headless browser for UI smoke test: %v", err)}
	}
	return browser, func() { _ = browser.Timeout(10 * time.Second).Close(); kill(); cancel(); l.Cleanup() }, nil
}

func browserExecutable() (string, bool) {
	if explicit := strings.TrimSpace(os.Getenv("CHROME_BIN")); explicit != "" {
		bin, err := exec.LookPath(explicit)
		return bin, err == nil
	}
	candidates := []string{
		"google-chrome", "google-chrome-stable", "chromium", "chromium-browser", "chrome", "msedge",
		`C:\Program Files\Google\Chrome\Application\chrome.exe`,
		`C:\Program Files (x86)\Google\Chrome\Application\chrome.exe`,
		`C:\Program Files\Microsoft\Edge\Application\msedge.exe`,
		`C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe`,
		"/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
		"/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge",
	}
	for _, candidate := range candidates {
		if bin, err := exec.LookPath(candidate); err == nil {
			return bin, true
		}
	}
	return "", false
}

func browserSmokeUnavailable(t *testing.T, format string, args ...any) {
	t.Helper()
	if os.Getenv("AURAGO_RUN_BROWSER_SMOKE") == "1" {
		t.Fatalf(format, args...)
	}
	t.Skipf(format, args...)
}

func TestContainersDestructiveDeleteFlowBrowserSmoke(t *testing.T) {
	if os.Getenv("AURAGO_RUN_BROWSER_SMOKE") != "1" {
		t.Skip("set AURAGO_RUN_BROWSER_SMOKE=1 to run the headless browser smoke test")
	}

	fixture := newDestructiveFlowFixture(t)
	browser := newSmokeBrowser(t)

	for _, viewport := range []struct {
		name   string
		width  int
		height int
		mobile bool
	}{
		{name: "desktop", width: 1280, height: 800},
		{name: "mobile", width: 390, height: 844, mobile: true},
	} {
		t.Run(viewport.name, func(t *testing.T) {
			page := browser.MustPage("about:blank")
			page.MustSetViewport(viewport.width, viewport.height, 1, viewport.mobile)
			defer page.MustClose()
			fixture.loadContainersPage(t, page)

			waitForJSBool(t, page, `() => document.querySelectorAll('.ct-card').length === 1`)
			page.MustElement(".ct-card .btn-danger").MustClick()

			if !page.MustEval(`() => document.getElementById('delete-modal').classList.contains('active')`).Bool() {
				t.Fatal("delete modal did not open")
			}
			if got := page.MustElement("#delete-container-name").MustText(); got != "aurago-test" {
				t.Fatalf("delete modal target name = %q, want aurago-test", got)
			}
			if page.MustEval(`() => document.getElementById('delete-force').checked`).Bool() {
				t.Fatal("force checkbox should reset to unchecked when opening delete modal")
			}
			if page.MustElement("#delete-confirm-btn") == nil {
				t.Fatal("delete confirmation button needs a stable smoke-test selector")
			}

			page.MustEval(`() => {
				document.getElementById('delete-confirm-btn').click();
				document.getElementById('delete-confirm-btn').click();
			}`)
			waitForJSBool(t, page, `() => !document.getElementById('delete-modal').classList.contains('active')`)
			if got := page.MustEval(`() => window.__deleteCalls`).Int(); got != 1 {
				t.Fatalf("double-clicking delete confirm issued %d DELETE requests, want 1", got)
			}
			waitForJSBool(t, page, `() => document.getElementById('ct-total').textContent === '0'`)
			if page.MustEval(`() => document.documentElement.scrollWidth <= window.innerWidth + 2`).Bool() != true {
				t.Fatalf("page overflows horizontally at %s viewport", viewport.name)
			}
		})
	}
}

func TestContainersDestructiveDeleteFlowContract(t *testing.T) {
	t.Parallel()

	html, err := os.ReadFile(filepath.Join(".", "containers.html"))
	if err != nil {
		t.Fatalf("read containers.html: %v", err)
	}
	js, err := os.ReadFile(filepath.Join(".", "js", "containers", "main.js"))
	if err != nil {
		t.Fatalf("read containers main.js: %v", err)
	}

	htmlText := string(html)
	jsText := string(js)
	for _, marker := range []string{
		`id="delete-confirm-btn"`,
		`onclick="confirmDelete()"`,
	} {
		if !strings.Contains(htmlText, marker) {
			t.Fatalf("containers delete modal is missing stable destructive-flow marker %q", marker)
		}
	}
	for _, marker := range []string{
		"let deleteInFlight = false;",
		"if (!deleteTarget || deleteInFlight) return;",
		"deleteInFlight = true;",
		"setDeleteConfirmBusy(true);",
		"setDeleteConfirmBusy(false);",
		"function setDeleteConfirmBusy(busy)",
		"confirmBtn.disabled = busy;",
	} {
		if !strings.Contains(jsText, marker) {
			t.Fatalf("containers delete flow is missing double-submit guard marker %q", marker)
		}
	}
}

func TestGalleryDestructiveDeleteFlowContract(t *testing.T) {
	t.Parallel()

	html, err := os.ReadFile(filepath.Join(".", "media.html"))
	if err != nil {
		t.Fatalf("read media.html: %v", err)
	}
	js, err := os.ReadFile(filepath.Join(".", "js", "gallery", "main.js"))
	if err != nil {
		t.Fatalf("read gallery main.js: %v", err)
	}

	htmlText := string(html)
	jsText := string(js)
	// The standalone gallery page and its page-level delete modal are gone; the
	// media lightbox is the only delete surface and confirms through showConfirm.
	for _, marker := range []string{
		`id="lightbox-delete"`,
		`onclick="galleryDeleteCurrent()"`,
	} {
		if !strings.Contains(htmlText, marker) {
			t.Fatalf("gallery delete flow is missing stable destructive-flow marker %q", marker)
		}
	}
	for _, dead := range []string{`id="delete-modal"`, `id="gallery-delete-confirm-btn"`, `confirmDeleteGallery`} {
		if strings.Contains(htmlText, dead) || strings.Contains(jsText, dead) {
			t.Fatalf("dead gallery delete modal path %q must stay removed", dead)
		}
	}
	if _, err := os.Stat("gallery.html"); err == nil {
		t.Fatal("gallery.html is removed; /gallery redirects to /media")
	}
	for _, marker := range []string{
		"let galleryDeleteInFlight = false;",
		"if (galleryDeleteInFlight) return;",
		"galleryDeleteInFlight = true;",
		"setGalleryDeleteBusy(true);",
		"setGalleryDeleteBusy(false);",
		"function setGalleryDeleteBusy(busy)",
		"lightboxBtn.disabled = busy;",
	} {
		if !strings.Contains(jsText, marker) {
			t.Fatalf("gallery delete flow is missing double-submit guard marker %q", marker)
		}
	}
}

func TestSkillsDestructiveDeleteFlowContract(t *testing.T) {
	t.Parallel()

	html, err := os.ReadFile(filepath.Join(".", "skills.html"))
	if err != nil {
		t.Fatalf("read skills.html: %v", err)
	}
	js, err := os.ReadFile(filepath.Join(".", "js", "skills", "main.js"))
	if err != nil {
		t.Fatalf("read skills main.js: %v", err)
	}

	htmlText := string(html)
	jsText := string(js)
	// The shared confirm dialog owns the double-submit guard (busy onConfirm);
	// the page only has to hand over a danger dialog with the files checkbox.
	if strings.Contains(htmlText, `id="delete-skill-modal"`) {
		t.Fatal("skills delete must use the shared confirm dialog, not a page modal")
	}
	for _, marker := range []string{
		"showConfirmDialog({",
		"danger: true,",
		"checkbox: { label: t('skills.delete_files'), checked: true },",
		"onConfirm: ({ checked }) => performSkillDelete(targetId, checked)",
		"async function performSkillDelete(targetId, deleteFiles)",
	} {
		if !strings.Contains(jsText, marker) {
			t.Fatalf("skills delete flow is missing shared-dialog marker %q", marker)
		}
	}
}

func TestAgentSkillsResourceDialogContract(t *testing.T) {
	t.Parallel()

	html, err := os.ReadFile(filepath.Join(".", "skills.html"))
	if err != nil {
		t.Fatalf("read skills.html: %v", err)
	}
	js, err := os.ReadFile(filepath.Join(".", "js", "skills", "main.js"))
	if err != nil {
		t.Fatalf("read skills main.js: %v", err)
	}

	htmlText := string(html)
	jsText := string(js)
	for _, marker := range []string{
		`id="agent-resource-path-modal"`,
		`id="agent-resource-path-input"`,
		`id="agent-resource-path-error"`,
		`id="agent-resource-path-confirm-btn"`,
		`id="agent-file-delete-modal"`,
		`id="agent-file-delete-message"`,
		`id="agent-file-delete-confirm-btn"`,
		`id="agent-file-delete-cancel-btn"`,
	} {
		if !strings.Contains(htmlText, marker) {
			t.Fatalf("agent skill resource dialog is missing stable modal marker %q", marker)
		}
	}
	for _, marker := range []string{
		`/css/skills.css?v={{.BuildVersion}}`,
		`/js/skills/main.js?v={{.BuildVersion}}`,
	} {
		if !strings.Contains(htmlText, marker) {
			t.Fatalf("skills page must cache-bust agent skills asset %q so native prompt() code cannot stay cached", marker)
		}
	}
	for _, marker := range []string{
		"function showAgentResourcePathDialog",
		"function validateAgentResourcePath",
		"let agentFileDeleteInFlight = false;",
		"if (agentFileDeleteInFlight) return;",
		"agentFileDeleteInFlight = true;",
		"setAgentFileDeleteBusy(true);",
		"setAgentFileDeleteBusy(false);",
		"function setAgentFileDeleteBusy(busy)",
		"agent-file-delete-confirm-btn",
		"function confirmAgentFileDeleteDialog()",
		"function cancelAgentFileDeleteDialog()",
	} {
		if !strings.Contains(jsText, marker) {
			t.Fatalf("agent skill resource dialog flow is missing JS marker %q", marker)
		}
	}
	guardIndex := strings.Index(jsText, "agentFileDeleteInFlight = true;")
	confirmIndex := strings.Index(jsText, "await showAgentFileDeleteConfirm(msg)")
	if guardIndex < 0 || confirmIndex < 0 || guardIndex > confirmIndex {
		t.Fatalf("agent skill delete guard must be set before opening the confirm dialog")
	}
	for _, forbidden := range []string{
		"shared-modal-confirm",
		"modal-confirm",
		"confirmBtn.id = 'agent-file-delete-confirm-btn'",
	} {
		if strings.Contains(jsText, forbidden) {
			t.Fatalf("agent skill file delete flow must not mutate shared confirm modal marker %q", forbidden)
		}
	}
	uploadSuccessIndex := strings.Index(jsText, "if (data.status === 'uploaded')")
	if uploadSuccessIndex < 0 || !strings.Contains(jsText[uploadSuccessIndex:], "loadAgentSkillResource(path);") {
		t.Fatalf("agent skill upload flow must select the uploaded resource after success")
	}
}

func TestAgentSkillsDoNotUseNativeBrowserDialogs(t *testing.T) {
	t.Parallel()

	js, err := os.ReadFile(filepath.Join(".", "js", "skills", "main.js"))
	if err != nil {
		t.Fatalf("read skills main.js: %v", err)
	}
	jsText := string(js)
	for _, forbidden := range []string{"prompt(", "confirm(", "alert("} {
		if strings.Contains(jsText, forbidden) {
			t.Fatalf("agent skills UI must use AuraGo modals instead of native browser dialog %q", forbidden)
		}
	}
}

func TestKnowledgeDestructiveDeleteFlowContract(t *testing.T) {
	t.Parallel()

	html, err := os.ReadFile(filepath.Join(".", "knowledge.html"))
	if err != nil {
		t.Fatalf("read knowledge.html: %v", err)
	}
	js, err := os.ReadFile(filepath.Join(".", "js", "knowledge", "main.js"))
	if err != nil {
		t.Fatalf("read knowledge main.js: %v", err)
	}

	htmlText := string(html)
	jsText := string(js)
	// One shared danger dialog for all six delete entry points; the dialog's
	// busy onConfirm replaces the page-level in-flight flag.
	if strings.Contains(htmlText, `id="delete-modal"`) {
		t.Fatal("knowledge delete must use the shared confirm dialog, not a page modal")
	}
	for _, marker := range []string{
		"function askDeleteKnowledgeItem(type, id, message, options)",
		"showConfirmDialog({",
		"danger: true,",
		"onConfirm: ({ checked }) => performKnowledgeDelete(type, id, !!checked)",
		"async function performKnowledgeDelete(type, id, deleteMemories)",
	} {
		if !strings.Contains(jsText, marker) {
			t.Fatalf("knowledge delete flow is missing shared-dialog marker %q", marker)
		}
	}
	for _, file := range []string{"appointments.js", "todos.js"} {
		extra, err := os.ReadFile(filepath.Join(".", "js", "knowledge", file))
		if err != nil {
			t.Fatalf("read knowledge %s: %v", file, err)
		}
		if !strings.Contains(string(extra), "askDeleteKnowledgeItem(") {
			t.Fatalf("knowledge %s delete must go through askDeleteKnowledgeItem", file)
		}
	}
}

func TestConfigEmbeddingsResetRestartFlowContract(t *testing.T) {
	t.Parallel()

	html, err := os.ReadFile(filepath.Join(".", "config.html"))
	if err != nil {
		t.Fatalf("read config.html: %v", err)
	}
	js, err := os.ReadFile(filepath.Join(".", "js", "config", "main.js"))
	if err != nil {
		t.Fatalf("read config main.js: %v", err)
	}

	htmlText := string(html)
	jsText := string(js)
	for _, marker := range []string{
		`id="cfg-restart-btn"`,
		`data-config-action="restart"`,
		`id="btnSave"`,
		`data-config-action="save"`,
	} {
		if !strings.Contains(htmlText, marker) {
			t.Fatalf("config restart/save flow is missing stable action marker %q", marker)
		}
	}
	for _, marker := range []string{
		`id="embeddings-reset-cancel"`,
		`id="embeddings-reset-continue"`,
		"let configSaveInFlight = false;",
		"if (configSaveInFlight) return;",
		"configSaveInFlight = true;",
		"setConfigSaveBusy(true);",
		"setConfigSaveBusy(false);",
		"function setConfigSaveBusy(busy)",
		"let restartInFlight = false;",
		"if (restartInFlight) return;",
		"restartInFlight = true;",
		"setRestartBusy(true);",
		"setRestartBusy(false);",
		"function setRestartBusy(busy)",
		"restartBtn.disabled = busy;",
	} {
		if !strings.Contains(jsText, marker) {
			t.Fatalf("config embeddings reset/restart flow is missing in-flight guard marker %q", marker)
		}
	}
}

func TestSetupSkipFlowContract(t *testing.T) {
	t.Parallel()

	html, err := os.ReadFile(filepath.Join(".", "setup.html"))
	if err != nil {
		t.Fatalf("read setup.html: %v", err)
	}
	js, err := os.ReadFile(filepath.Join(".", "js", "setup", "main.js"))
	if err != nil {
		t.Fatalf("read setup main.js: %v", err)
	}

	htmlText := string(html)
	jsText := string(js)
	for _, marker := range []string{
		`id="btn-skip-setup"`,
		`onclick="skipSetup()"`,
		`id="btn-skip-step"`,
		`onclick="nextStep(true)"`,
		`id="btn-next"`,
		`onclick="nextStep()"`,
	} {
		if !strings.Contains(htmlText, marker) {
			t.Fatalf("setup skip/navigation flow is missing stable action marker %q", marker)
		}
	}
	for _, marker := range []string{
		"let setupStepInFlight = false;",
		"let setupSkipInFlight = false;",
		"if (setupStepInFlight || saving) return;",
		"setupStepInFlight = true;",
		"setSetupStepBusy(true);",
		"releaseSetupStepBusySoon();",
		"function setSetupStepBusy(busy)",
		"function releaseSetupStepBusySoon()",
		"if (setupSkipInFlight) return;",
		"setupSkipInFlight = true;",
		"setSetupSkipBusy(true);",
		"setSetupSkipBusy(false);",
		"function setSetupSkipBusy(busy)",
		"skipBtn.disabled = busy;",
	} {
		if !strings.Contains(jsText, marker) {
			t.Fatalf("setup skip/navigation flow is missing in-flight guard marker %q", marker)
		}
	}
}

func (f *destructiveFlowFixture) loadContainersPage(t *testing.T, page *rod.Page) {
	t.Helper()

	page.MustSetDocumentContent(f.html)
	if err := page.AddScriptTag("", `
		window.__deleteCalls = 0;
		window.__containers = [{
			id: 'abc123',
			names: ['/aurago-test'],
			image: 'aurago:test',
			state: 'running',
			status: 'Up 1 minute'
		}];
		window.EventSource = function () {
			this.close = function () {};
			setTimeout(() => { if (this.onopen) this.onopen({}); }, 0);
		};
		window.fetch = function (url, options) {
			const method = (options && options.method) || 'GET';
			if (url === '/api/auth/status') {
				return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve({ authenticated: true }) });
			}
			if (url === '/api/containers' && method === 'GET') {
				return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve({ status: 'ok', containers: window.__containers }) });
			}
			if (String(url).startsWith('/api/containers/') && method === 'DELETE') {
				window.__deleteCalls++;
				return new Promise(resolve => setTimeout(() => {
					window.__containers = [];
					resolve({ ok: true, status: 200, json: () => Promise.resolve({ status: 'ok' }) });
				}, 150));
			}
			return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve({ status: 'ok' }), text: () => Promise.resolve('ok') });
		};
	`); err != nil {
		t.Fatalf("install browser fixture script: %v", err)
	}
	if err := page.AddScriptTag("", f.sharedJS); err != nil {
		t.Fatalf("install shared.js: %v", err)
	}
	if err := page.AddScriptTag("", f.iconsJS); err != nil {
		t.Fatalf("install icons.js: %v", err)
	}
	if err := page.AddScriptTag("", f.containersJS); err != nil {
		t.Fatalf("install containers main.js: %v", err)
	}
	page.MustEval(`() => document.dispatchEvent(new Event('DOMContentLoaded', { bubbles: true }))`)
}

func waitForJSBool(t *testing.T, page *rod.Page, expr string) {
	t.Helper()
	deadline := time.Now().Add(5 * time.Second)
	for time.Now().Before(deadline) {
		result := page.MustEval(expr)
		if result.Bool() {
			return
		}
		time.Sleep(25 * time.Millisecond)
	}
	t.Fatalf("condition did not become true: %s", expr)
}
