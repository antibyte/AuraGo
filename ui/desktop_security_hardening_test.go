package ui

import (
	"strings"
	"testing"
)

func TestDesktopViewerUsesDOMPurifyForDocumentHTML(t *testing.T) {
	t.Parallel()
	source := rawDesktopAssetText(t, "js/desktop/apps/viewer.js")
	body := jsFunctionBodyInWindowMenuTest(t, source, "function sanitizeViewerHTML(html)")
	for _, want := range []string{"window.DOMPurify.sanitize", "FORBID_TAGS", "FORBID_ATTR: ['srcdoc']", "return esc(html)"} {
		if !strings.Contains(body, want) {
			t.Fatalf("viewer document sanitizer missing %q", want)
		}
	}
	if strings.Contains(body, "div.innerHTML = html") {
		t.Fatal("viewer must not fall back to its former regex/DOM sanitizer")
	}
}

func TestDesktopBatchRenameBoundsRegularExpressions(t *testing.T) {
	t.Parallel()
	source := rawDesktopAssetText(t, "js/desktop/file-manager/advanced-actions.js")
	worker := rawDesktopAssetText(t, "js/desktop/workers/batch-rename-regex-worker.js")
	for _, want := range []string{"new Worker('/js/desktop/workers/batch-rename-regex-worker.js?v='", "findText.length > 256", "}, 200)", "worker.terminate()", "generation !== previewGeneration", "replaceAll(findText, replaceText)"} {
		if !strings.Contains(source, want) {
			t.Fatalf("batch rename regex guard missing %q", want)
		}
	}
	if !strings.Contains(worker, "new RegExp") || !strings.Contains(worker, "self.postMessage") {
		t.Fatal("batch rename regex worker is incomplete")
	}
	if strings.Contains(source, "new RegExp(findText") {
		t.Fatal("batch rename must not evaluate user regexes on the UI thread")
	}
}

func TestDesktopAppsDoNotFallBackToNativeDialogs(t *testing.T) {
	t.Parallel()
	for _, asset := range []string{
		"js/desktop/apps/looper.js",
		"js/desktop/apps/quickconnect-launchpad-chat.js",
		"js/desktop/core/file-dialog-runtime.js",
	} {
		source := rawDesktopAssetText(t, asset)
		for _, forbidden := range []string{"window.prompt(", "window.confirm(", "const newName = prompt(", "const dirName = prompt(", "const dstPath = prompt("} {
			if strings.Contains(source, forbidden) {
				t.Fatalf("%s still uses native dialog %q", asset, forbidden)
			}
		}
	}
}

func TestVirtualComputersPreservesTextErrorBodies(t *testing.T) {
	t.Parallel()
	source := rawDesktopAssetText(t, "js/desktop/bundles/virtual-computers.bundle.js")
	body := jsFunctionBodyInWindowMenuTest(t, source, "async function request(path, options)")
	for _, want := range []string{"const raw = await resp.text()", "JSON.parse(raw)", "textBody", ".slice(0, 4096)", "resp.statusText", "'HTTP ' + resp.status"} {
		if !strings.Contains(body, want) {
			t.Fatalf("virtual computer request error handling missing %q", want)
		}
	}
}

func TestCodeStudioSanitizesPersistedStateAndSocketAliases(t *testing.T) {
	t.Parallel()
	for part, wanted := range map[string][]string{
		// Sizes, dock names and view names of a stored arrangement are checked field by field.
		"layout-model.js": {
			"left: { min: 200, max: 520 }", "right: { min: 280, max: 640 }", "bottom: { min: 120, least: 76, maxShare: 0.7 }",
			"if (LAYOUTS.includes(raw.layout)) model.layout = raw.layout;", "VIEW_ID.test(saved.view)", "clamp(Number(saved.size), LIMITS[dock].min",
		},
		"session.js": {
			"state.layout = LAYOUT_MODEL.sanitize((session && session.layout) || saved, width);", "clampEditorFontSize(saved.editorFontSize)",
			"SESSION_MODEL.read(sessionsOf.page, id, place) || SESSION_MODEL.read(sessionsOf.browser, id, place)",
		},
		// Every stored path is checked when it is read, and every list has an end. What the rules do: session-model.test.cjs.
		"session-model.js": {
			`/^\/workspace\/./.test(path)`, `!path.includes('\0')`, "part === '..' || part === '.'", "paths(raw.openTabs, MAX_TABS, wanted)",
			"paths(raw.pinnedTabs, MAX_TABS)", "paths(raw.folders, MAX_FOLDERS)", "recentFiles: sanitizeRecent(raw.recentFiles)", "RECORD_KEY.test(key) ? sanitize(data[key]) : null",
		},
		"core.js": {
			"instance.terminalSessions.forEach(session => session.dispose && session.dispose())",
			"instance.ws = instance.terminal = instance.fitAddon = instance.runSession = null",
		},
	} {
		source := rawDesktopAssetText(t, "js/desktop/apps/code-studio/"+part)
		for _, want := range wanted {
			if !strings.Contains(source, want) {
				t.Errorf("Code Studio persisted-state hardening: %s lacks %q", part, want)
			}
		}
	}
}

func TestLiveSpeechSeparatesDeploymentAndRealtimeInitialization(t *testing.T) {
	t.Parallel()
	source := rawDesktopAssetText(t, "js/desktop/apps/live-speech.js")
	for _, want := range []string{"Promise.allSettled", "statusResult.status !== 'fulfilled'", "realtimeResult.status === 'rejected'", "desktop.live_speech_config_unavailable", "activate.disabled = configurationUnavailable"} {
		if !strings.Contains(source, want) {
			t.Fatalf("Live Speech initialization handling missing %q", want)
		}
	}
	if strings.Contains(source, "initialize().catch(() => null)") {
		t.Fatal("Live Speech must not swallow realtime initialization errors")
	}
}

func TestVirtualWorkspaceToolsHaveDedicatedManuals(t *testing.T) {
	t.Parallel()
	workspace := string(mustReadUIFile(t, "../prompts/tools_manuals/virtual_workspace.md"))
	browser := string(mustReadUIFile(t, "../prompts/tools_manuals/virtual_browser.md"))
	if !strings.Contains(workspace, "workspace_agent_upgrade_required") || !strings.Contains(workspace, "request_credential_grant") {
		t.Fatal("virtual_workspace manual is missing upgrade or credential boundaries")
	}
	if !strings.Contains(browser, "untrusted external data") || !strings.Contains(browser, "credential_fill") {
		t.Fatal("virtual_browser manual is missing page-trust or credential boundaries")
	}
}
