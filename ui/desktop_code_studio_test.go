package ui

import (
	"strings"
	"testing"
)

func TestCodeStudioUsesPerWindowStateAndClosesTerminal(t *testing.T) {
	t.Parallel()

	source := readDesktopAssetText(t, "js/desktop/apps/code-studio.js")
	for _, marker := range []string{
		"const instances = new Map()",
		"function createInstance",
		"instances.set(windowId, instance)",
		"window.CodeStudioApp = {\n        render,\n        dispose,",
		"instance.terminalSessions.forEach(session => session.dispose && session.dispose())",
		"endTerminalSocket(session.ws)",
		"function runWithInstance(instance, fn)",
		"finally {",
		"async function runAsyncStep",
		"instances.get(state.windowId) === state",
		"if (!isLiveInstance(instance)) return;",
		"const target = state;",
		"if (!isLiveInstance(target)) return;",
		"if (!isLiveInstance(instance)) return undefined;",
		"renderStatus(tr('codeStudio.running'",
		"function destroyTabView",
		"destroyTabView(openTab)",
		"function registerDisposer",
		"state.disposers = state.disposers.filter(item => item !== disposeFn)",
		"unregister = registerDisposer(cancel);",
		"term.dispose()",
		"closeTerminalSessionSockets(instance);",
		"function closeTerminalSessionSockets(instance)",
		"session.ws = null",
		"terminalDisposed",
		"disposeViews(instance);",
		"for (const disposeFn of [...(instance.disposers || [])])",
		"cancelValue: ''",
		"cancelValue: false",
		"cancelValue: 'cancel'",
		"function normalizeCodeStudioPath(rawPath)",
		"path = normalizeCodeStudioPath(path)",
		"if (path === WORKSPACE_ROOT)",
	} {
		if !strings.Contains(source, marker) {
			t.Fatalf("Code Studio per-window lifecycle missing marker %q", marker)
		}
	}
	// Which window a step belongs to, and that nobody has it while the step waits: window-steps.test.cjs.
	if !strings.Contains(source, "window.CodeStudio = window.CodeStudioApp") {
		t.Fatalf("Code Studio compatibility export missing")
	}
}

// A run belongs to the server, so that it outlives the window. What a file is started with: run-entries.test.cjs.
func TestDesktopCodeStudioRunsBelongToTheServer(t *testing.T) {
	t.Parallel()

	bundle := readDesktopAssetText(t, "js/desktop/apps/code-studio.js")
	for _, gone := range []string{"runInTerminal", "writeTerminalBytes(command + "} {
		if strings.Contains(bundle, gone) {
			t.Errorf("Code Studio still starts programs by typing into a shell: %q", gone)
		}
	}
	control := readDesktopAssetText(t, "js/desktop/apps/code-studio/run-control.js")
	if strings.Contains(control, "/exec") || !strings.Contains(control, "startRun({") {
		t.Error("the run button does not start a run of the server")
	}
	// Ctrl+C is still what ends a program that somebody has typed into a shell.
	terminal := readDesktopAssetText(t, "js/desktop/apps/code-studio/terminal.js")
	for _, want := range []string{"function writeTerminalBytes(", "function stopTerminalRun()", "new Uint8Array([0x03])"} {
		if !strings.Contains(terminal, want) {
			t.Errorf("Code Studio terminal misses %q", want)
		}
	}
}

func TestCodeStudioMarkdownLinksRejectUnsafeProtocols(t *testing.T) {
	t.Parallel()

	source := readDesktopAssetText(t, "js/desktop/apps/code-studio.js")
	for _, marker := range []string{
		"markdownit({ html: false, linkify: true })",
		"if (name !== 'http' && name !== 'https' && name !== 'mailto') return null;",
		"auraLink(AURA_MODEL.linkTarget(token.attrGet('href')))",
		"link.rel = 'noopener noreferrer';",
	} {
		if !strings.Contains(source, marker) {
			t.Fatalf("Code Studio markdown link sanitizer missing marker %q", marker)
		}
	}
	if strings.Contains(source, `'<a href="$2" target="_blank" rel="noopener">$1</a>'`) {
		t.Fatalf("Code Studio markdown renderer must not emit raw hrefs from agent text")
	}
}

func TestCodeStudioTerminalSwitchPreservesMountedSession(t *testing.T) {
	t.Parallel()

	source := readDesktopAssetText(t, "js/desktop/apps/code-studio.js")
	for _, marker := range []string{
		"function mountActiveTerminalSession(session, quiet)",
		"mountActiveTerminalSession(session, quiet);",
		"renderTerminal();",
		"function connectTerminalSession(index, quiet)",
		"connectTerminalSession(index);",
	} {
		if !strings.Contains(source, marker) {
			t.Fatalf("Code Studio terminal lifecycle missing marker %q", marker)
		}
	}
	if strings.Contains(source, "state.ws = session?.ws || null;\n        renderTerminal();") {
		t.Fatalf("Code Studio terminal switch must not rerender after mounting an existing xterm session")
	}
}

func TestDesktopCodeStudioOpenAppReusesWindowAndSanitizesLaunchPath(t *testing.T) {
	t.Parallel()

	runtime := readDesktopAssetText(t, "js/desktop/core/window-shell-runtime.js")
	for _, marker := range []string{
		"appId === 'code-studio' && context && context.path != null",
		"window.CodeStudio.openPath(context.path, true, existing.id)",
	} {
		if !strings.Contains(runtime, marker) {
			t.Fatalf("desktop runtime missing Code Studio reuse marker %q", marker)
		}
	}

	source := readDesktopAssetText(t, "js/desktop/apps/code-studio.js")
	for _, marker := range []string{
		"if (/^[a-zA-Z]:\\//.test(value) || value.startsWith('~')) return WORKSPACE_ROOT;",
		"lower.startsWith('/home/')",
		"if (value === 'workspace' || lower.startsWith('workspace/'))",
		"return '/' + parts.join('/');",
	} {
		if !strings.Contains(source, marker) {
			t.Fatalf("Code Studio path sanitizer missing marker %q", marker)
		}
	}
}

func TestCodeStudioScriptsUseBuildVersionCacheBusting(t *testing.T) {
	t.Parallel()

	desktopHTML := rawDesktopAssetText(t, "desktop.html")
	if !strings.Contains(desktopHTML, `{{.TemplateDataJSON}}`) ||
		!strings.Contains(desktopHTML, `/js/shared/template-data.js?v={{.BuildVersion}}`) {
		t.Fatalf("desktop BUILD_VERSION must be exported through template-data for deferred module loaders")
	}
	if strings.Contains(desktopHTML, `<script defer src="/js/desktop/apps/code-studio.js`) {
		t.Fatalf("Code Studio app script must be lazy-loaded instead of upfront in desktop.html")
	}

	loader := rawDesktopAssetText(t, "js/desktop/core/module-loader.js")
	for _, marker := range []string{
		"/js/desktop/bundles/code-studio.bundle.js",
		"window.BUILD_VERSION || 'dev'",
		"function versionedURL(url)",
	} {
		if !strings.Contains(loader, marker) {
			t.Fatalf("Code Studio lazy loader missing cache-busting marker %q", marker)
		}
	}

	source := rawDesktopAssetText(t, "js/desktop/apps/code-studio.js")
	for _, marker := range []string{
		"loadBundle('code-studio', '/js/desktop/bundles/code-studio.bundle.js')",
	} {
		if !strings.Contains(source, marker) {
			t.Fatalf("Code Studio loader missing bundle marker %q", marker)
		}
	}
	if strings.Contains(source, "?v=1") {
		t.Fatalf("Code Studio loader must not pin module parts to a stale cache version")
	}

	foundation := rawDesktopAssetText(t, "js/desktop/core/desktop-foundation.js")
	for _, marker := range []string{
		"function versionedIconAssetPath(path)",
		"var v = window.BUILD_VERSION || 'dev';",
		"encodeURIComponent(v)",
		"function iconUrlStyle(path) { return 'url(' + versionedIconAssetPath(path) + ')'; }",
	} {
		if !strings.Contains(foundation, marker) {
			t.Fatalf("desktop theme icon cache-busting missing marker %q", marker)
		}
	}
}

func TestCodeStudioSmallControlIconsStaySymbolic(t *testing.T) {
	t.Parallel()

	for _, path := range []string{
		"img/papirus/icons/terminal.svg",
		"img/papirus/icons/chat.svg",
		"img/whitesur/icons/terminal.svg",
		"img/whitesur/icons/chat.svg",
	} {
		svg := rawDesktopAssetText(t, path)
		for _, marker := range []string{`width="24"`, `height="24"`, "currentColor"} {
			if !strings.Contains(svg, marker) {
				t.Fatalf("%s must stay a compact symbolic icon, missing %q", path, marker)
			}
		}
		for _, forbidden := range []string{"<image", "base64", `width="64"`, `height="64"`} {
			if strings.Contains(svg, forbidden) {
				t.Fatalf("%s must not use raster or full-size app icon artwork, found %q", path, forbidden)
			}
		}
	}
}
