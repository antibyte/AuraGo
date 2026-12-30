package ui

import (
	"encoding/json"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestDesktopWindowMenuAssets(t *testing.T) {
	t.Parallel()

	mainText := readDesktopAssetText(t, "js/desktop/main.js")
	for _, want := range []string{
		"windowMenus: new Map()",
		"function setWindowMenus(windowId, menus)",
		"function clearWindowMenus(windowId)",
		"function renderWindowMenus(windowId)",
		"function normalizeWindowMenuItems(",
		"function automaticWindowMenu(",
		"function handleWindowMenuShortcut(event)",
		"function shortcutMatches(event, shortcut)",
		"class=\"vd-window-menubar\"",
		"has-window-menu",
		"desktop:menu:set",
		"desktop:menu:clear",
		"postSDKMenuAction(",
		"setEditorMenus(id,",
		"setCalendarMenus(id,",
		"setWindowMenus,",
		"setQuickConnectMenus(id,",
		"setMusicPlayerMenus(id,",
		"setLaunchpadMenus(id,",
		"setTodoMenus(",
		"setFallbackFileMenus(id,",
	} {
		if !strings.Contains(mainText, want) {
			t.Fatalf("desktop shell missing menu marker %q", want)
		}
	}
	menuSource := readDesktopAssetText(t, "js/desktop/core/menus-and-routing.js")
	for _, want := range []string{"__vd_compact_menus", "has-window-menu-compact", "desktop.menu_all"} {
		if !strings.Contains(menuSource, want) {
			t.Fatalf("desktop shell missing compact menu marker %q", want)
		}
	}

	sdkBytes, err := Content.ReadFile("js/desktop/aura-desktop-sdk.js")
	if err != nil {
		t.Fatalf("read desktop SDK: %v", err)
	}
	sdkText := string(sdkBytes)
	for _, want := range []string{
		"const menuActionHandlers = new Map()",
		"ui.menu = {",
		"set(menus)",
		"clear()",
		"onAction(handler)",
		"desktop:menu:set",
		"desktop:menu:clear",
		"aurago.desktop.menu-action",
	} {
		if !strings.Contains(sdkText, want) {
			t.Fatalf("desktop SDK missing menu marker %q", want)
		}
	}

	cssText := readAllDesktopCSS(t)
	for _, want := range []string{
		".vd-window.has-window-menu",
		".vd-window-menubar",
		".vd-window-menu-compact",
		".vd-window-menu-button",
		".vd-window-menu-popover",
		".vd-window-menu-item.checked",
		".vd-window-menu-submenu",
		".desktop-body[data-theme=\"fruity\"] .vd-window-menubar",
		".desktop-body[data-theme=\"fruity\"] .vd-window.has-window-menu",
	} {
		if !strings.Contains(cssText, want) {
			t.Fatalf("desktop css missing menu marker %q", want)
		}
	}

	for _, path := range []string{
		filepath.Join("js", "desktop", "apps", "writer-menus.js"),
		filepath.Join("js", "desktop", "apps", "sheets.js"),
		filepath.Join("js", "desktop", "apps", "code-studio.js"),
		filepath.Join("js", "desktop", "apps", "radio.js"),
		filepath.Join("js", "desktop", "apps", "teevee.js"),
		filepath.Join("js", "desktop", "file-manager.js"),
	} {
		text := readDesktopAssetText(t, path)
		if !strings.Contains(text, "setWindowMenus") {
			t.Fatalf("%s missing setWindowMenus integration", path)
		}
	}
}

func TestDesktopWindowMenuRendersAboveWindowContent(t *testing.T) {
	t.Parallel()

	cssText := strings.ReplaceAll(readDesktopAssetText(t, "css/desktop-windows.css"), "\r\n", "\n")
	for _, check := range []struct {
		name     string
		selector string
		wants    []string
	}{
		{
			name:     "titlebar creates visible overlay layer",
			selector: ".vd-window-titlebar",
			wants: []string{
				"position: relative;",
				"z-index: 2;",
				"overflow: visible;",
			},
		},
		{
			name:     "content stays below titlebar overlay layer",
			selector: ".vd-window-content",
			wants: []string{
				"position: relative;",
				"z-index: 1;",
			},
		},
		{
			name:     "menubar stays above app content",
			selector: ".vd-window-menubar",
			wants: []string{
				"position: relative;",
				"z-index: 3;",
			},
		},
		{
			name:     "popover rises above shell menus in titlebar layer",
			selector: ".vd-window-menu-popover",
			wants: []string{
				"z-index: calc(var(--vd-z-menu) + 1);",
			},
		},
		{
			name:     "popover is as wide as its text",
			selector: ".vd-window-menu-popover",
			wants: []string{
				"min-width: 210px;",
				"width: max-content;",
				"max-width: min(360px, calc(100vw - 16px));",
			},
		},
	} {
		body := desktopExactCSSRuleBody(t, cssText, check.selector)
		for _, want := range check.wants {
			if !strings.Contains(body, want) {
				t.Fatalf("desktop window menu %s rule %q missing %q in body %q", check.name, check.selector, want, body)
			}
		}
	}
}

func TestDesktopWindowMenuTranslations(t *testing.T) {
	t.Parallel()

	keys := []string{
		"desktop.menu_file",
		"desktop.menu_edit",
		"desktop.menu_view",
		"desktop.menu_insert",
		"desktop.menu_run",
		"desktop.menu_playback",
		"desktop.menu_window",
		"desktop.menu_help",
		"desktop.menu_all",
		"desktop.menu_minimize_window",
		"desktop.menu_maximize_window",
		"desktop.menu_restore_window",
		"desktop.menu_close_window",
		"desktop.menu_agent_panel",
		"desktop.menu_terminal",
		"desktop.menu_play_pause",
		"desktop.menu_mute",
		"desktop.menu_favorite",
		"desktop.menu_reopen_player",
		"desktop.menu_load_folder",
		"codeStudio.zoomIn",
		"codeStudio.zoomOut",
		"codeStudio.zoomReset",
	}
	for _, lang := range []string{"cs", "da", "de", "el", "en", "es", "fr", "hi", "it", "ja", "nl", "no", "pl", "pt", "sv", "zh"} {
		path := filepath.Join("lang", "desktop", lang+".json")
		data, err := os.ReadFile(path)
		if err != nil {
			t.Fatalf("read %s: %v", path, err)
		}
		var values map[string]string
		if err := json.Unmarshal(data, &values); err != nil {
			t.Fatalf("parse %s: %v", path, err)
		}
		for _, key := range keys {
			if strings.TrimSpace(values[key]) == "" {
				t.Fatalf("%s missing non-empty translation for %s", path, key)
			}
		}
	}
}

func TestDesktopWindowMenuSelectiveMigration(t *testing.T) {
	t.Parallel()

	mainText := readDesktopAssetText(t, "js/desktop/main.js")
	fileManagerText := readDesktopAssetText(t, filepath.Join("js", "desktop", "file-manager.js"))
	sheetsText := readDesktopAssetText(t, filepath.Join("js", "desktop", "apps", "sheets.js"))

	fileToolbar := jsFunctionBodyInWindowMenuTest(t, fileManagerText, "function renderToolbarHtml()")
	for _, movedAction := range []string{
		`data-action="sort-menu"`,
		`data-action="refresh"`,
		`data-action="upload"`,
		`data-action="new-file"`,
		`data-action="new-folder"`,
	} {
		if strings.Contains(fileToolbar, movedAction) {
			t.Fatalf("file manager toolbar still contains menu-migrated action %s", movedAction)
		}
	}
	for _, retainedAction := range []string{
		`data-action="back"`,
		`data-action="forward"`,
		`data-action="up"`,
		`data-action="search-toggle"`,
		`data-action="view-grid"`,
		`data-action="view-list"`,
	} {
		if !strings.Contains(fileToolbar, retainedAction) {
			t.Fatalf("file manager toolbar lost direct UX action %s", retainedAction)
		}
	}

	toolbarStart := strings.Index(sheetsText, "<div class=\"sheets-toolbar")
	toolbarEnd := strings.Index(sheetsText, "<div class=\"sheets-formula-line")
	if toolbarStart < 0 || toolbarEnd < toolbarStart {
		t.Fatal("Sheets toolbar missing")
	}
	sheetsMarkup := sheetsText[toolbarStart:toolbarEnd]
	for _, movedAction := range []string{
		`data-action="save"`,
		`data-action="download"`,
		`data-action="export-csv"`,
		`data-action="add-row"`,
		`data-action="add-col"`,
	} {
		if strings.Contains(sheetsMarkup, movedAction) {
			t.Fatalf("sheets primary toolbar still contains menu-migrated action %s", movedAction)
		}
	}
	if !strings.Contains(sheetsText, "button('commitFormula','apply'") {
		t.Fatalf("sheets lost direct formula apply action")
	}

	for _, check := range []struct {
		name     string
		body     string
		removed  []string
		retained []string
	}{
		{
			name:     "calendar",
			body:     jsFunctionBodyInWindowMenuTest(t, mainText, "function calendarShellHTML(session)"),
			removed:  []string{`data-cal-new`},
			retained: []string{`data-cal-today`, `data-cal-nav`, `data-cal-view`},
		},
		{
			name:     "gallery",
			body:     jsFunctionBodyInWindowMenuTest(t, readDesktopAssetText(t, "js/desktop/apps/gallery-view.js"), "function shellHTML(v, state)"),
			removed:  []string{`data-gallery-refresh`},
			retained: []string{`data-gallery-tab`, `data-gallery-more`, `data-gallery-search`},
		},
		{
			name:     "quick connect",
			body:     jsFunctionBodyInWindowMenuTest(t, mainText, "function renderQuickConnect(id, context)"),
			removed:  []string{`data-action="add"`, `data-action="refresh"`},
			retained: []string{`data-device-list`, `data-terminal-area`},
		},
		{
			name:     "music player",
			body:     jsFunctionBodyInWindowMenuTest(t, mainText, "async function renderMusicPlayer(id)"),
			removed:  []string{`data-action="refresh-music"`, `data-action="load-folder"`, `data-action="reopen-webamp"`},
			retained: []string{`data-track-count`, `data-folder`, `data-webamp-action="play"`, `data-webamp-action="pause"`, `data-webamp-volume`},
		},
		{
			name:     "launchpad",
			body:     jsFunctionBodyInWindowMenuTest(t, mainText, "function renderLaunchpad(id)"),
			removed:  []string{`data-action="add"`},
			retained: []string{`vd-launchpad-search`, `vd-launchpad-category`},
		},
	} {
		for _, marker := range check.removed {
			if strings.Contains(check.body, marker) {
				t.Fatalf("%s still contains menu-migrated action %s", check.name, marker)
			}
		}
		for _, marker := range check.retained {
			if !strings.Contains(check.body, marker) {
				t.Fatalf("%s lost retained direct UX marker %s", check.name, marker)
			}
		}
	}
}

func TestCodeStudioWindowMenuEditorZoom(t *testing.T) {
	t.Parallel()

	codeStudioText := readDesktopAssetText(t, filepath.Join("js", "desktop", "apps", "code-studio.js"))
	codeStudioCSS := readDesktopAssetText(t, filepath.Join("css", "code-studio-editor.css"))
	mainText := readDesktopAssetText(t, "js/desktop/main.js")

	// The commands carry label and shortcut; the menus only name the commands.
	commands := readDesktopAssetText(t, "js/desktop/apps/code-studio/commands.js")
	for _, want := range []string{
		`['zoom-in', () => tr('codeStudio.zoomIn', 'Zoom In'), { icon: 'zoom-in', shortcut: 'Ctrl+='`,
		`['zoom-out', () => tr('codeStudio.zoomOut', 'Zoom Out'), { icon: 'zoom-out', shortcut: 'Ctrl+-'`,
		`['zoom-reset', () => tr('codeStudio.zoomReset', 'Reset Zoom'), { icon: 'zoom-reset', shortcut: 'Ctrl+0'`,
		`'zoom-in', 'zoom-out', 'zoom-reset']],`,
	} {
		if !strings.Contains(commands, want) {
			t.Fatalf("Code Studio view menu missing editor zoom marker %q", want)
		}
	}

	for _, want := range []string{
		"editorFontSize:",
		"saved.editorFontSize",
		"editorFontSize: state.editorFontSize",
		"function adjustEditorZoom(",
		"function resetEditorZoom()",
		"function refreshActiveEditorZoomLayout()",
		"requestMeasure",
		"root.style.setProperty('--cs-code-size'",
		"const root = studioRoot();",
	} {
		if !strings.Contains(codeStudioText, want) {
			t.Fatalf("Code Studio editor zoom implementation missing marker %q", want)
		}
	}
	if strings.Contains(codeStudioText, "shellPart('.code-studio')") {
		t.Fatalf("Code Studio editor zoom must update the shell root itself, not query for a nested .code-studio element")
	}
	if !strings.Contains(codeStudioCSS, "font-size: var(--cs-code-size)") {
		t.Fatalf("Code Studio CSS does not bind editor font size to --cs-code-size")
	}
	for _, shortcut := range []string{"ctrl+=", "ctrl+-", "ctrl+0"} {
		if !strings.Contains(mainText, shortcut) {
			t.Fatalf("desktop menu shortcut router does not allow editor zoom shortcut %q", shortcut)
		}
	}
}

func TestWindowMenuShortcutRouterMatchesBrowserZoomKeyCodes(t *testing.T) {
	t.Parallel()

	mainText := readDesktopAssetText(t, "js/desktop/main.js")
	for _, want := range []string{
		"function shortcutKeyMatches(eventKey, eventCode, wanted)",
		"const codeAliases = {",
		"equal: ['=', '+']",
		"numpadadd: ['=', '+']",
		"minus: ['-']",
		"numpadsubtract: ['-']",
		"digit0: ['0']",
		"numpad0: ['0']",
		"shortcutKeyMatches(eventKey, eventCode, wanted)",
	} {
		if !strings.Contains(mainText, want) {
			t.Fatalf("desktop menu shortcut router missing browser zoom key-code support marker %q", want)
		}
	}
}

func TestDesktopWindowMenuDoesNotRenderMojibakeArrows(t *testing.T) {
	t.Parallel()

	source := readDesktopAssetText(t, "js/desktop/core/menus-and-routing.js")
	for _, forbidden := range []string{"â€º", "Â·"} {
		if strings.Contains(source, forbidden) {
			t.Fatalf("desktop window menu source contains mojibake marker %q", forbidden)
		}
	}
	if !strings.Contains(source, `vd-window-menu-arrow">${iconMarkup('chevron-right', '', '', 12, 'action')}</span>`) {
		t.Fatalf("desktop window menu should render submenu arrow with the shared symbol sprite")
	}
}

func TestDesktopLooperUsesThemeIconMapping(t *testing.T) {
	t.Parallel()

	mainText := readDesktopAssetText(t, "js/desktop/main.js")
	for _, want := range []string{
		"looper: 'looper'",
		"looper: 'Lp'",
	} {
		if !strings.Contains(mainText, want) {
			t.Fatalf("desktop shell missing Looper theme icon marker %q", want)
		}
	}

	for _, manifestPath := range []string{
		filepath.Join("img", "papirus", "manifest.json"),
		filepath.Join("img", "whitesur", "manifest.json"),
	} {
		manifest := readDesktopAssetText(t, manifestPath)
		if !strings.Contains(manifest, `"looper"`) {
			t.Fatalf("%s does not expose the Looper icon through the active theme manifest", manifestPath)
		}
	}
}

func readDesktopAssetText(t *testing.T, path string) string {
	t.Helper()
	data, err := Content.ReadFile(filepath.ToSlash(path))
	if err != nil {
		t.Fatalf("read %s: %v", path, err)
	}
	// A checkout on Windows may have CRLF line ends; what ships is LF.
	text := strings.ReplaceAll(string(data), "\r\n", "\n")
	if strings.Contains(text, "loadBundle(") {
		for _, line := range strings.Split(text, "\n") {
			line = strings.TrimSpace(line)
			if !strings.Contains(line, "loadBundle(") || !strings.Contains(line, "/js/desktop/bundles/") {
				continue
			}
			start := strings.Index(line, "'/js/desktop/bundles/")
			quote := "'"
			if start < 0 {
				start = strings.Index(line, "\"/js/desktop/bundles/")
				quote = "\""
			}
			if start < 0 {
				continue
			}
			bundle := line[start+1:]
			if end := strings.Index(bundle, quote); end >= 0 {
				bundle = bundle[:end]
			}
			if idx := strings.Index(bundle, "?"); idx >= 0 {
				bundle = bundle[:idx]
			}
			bundleData, err := Content.ReadFile(filepath.ToSlash(strings.TrimPrefix(bundle, "/")))
			if err != nil {
				t.Fatalf("read %s referenced by %s: %v", bundle, path, err)
			}
			return string(bundleData)
		}
	}
	if filepath.ToSlash(path) != "js/desktop/core/module-loader.js" && strings.Contains(text, "loadScriptParts(") {
		var combined strings.Builder
		for _, line := range strings.Split(text, "\n") {
			line = strings.TrimSpace(line)
			if !strings.HasPrefix(line, "'/js/desktop/") {
				continue
			}
			part := strings.Trim(line, "',")
			if idx := strings.Index(part, "?"); idx >= 0 {
				part = part[:idx]
			}
			part = strings.TrimPrefix(part, "/")
			partData, err := Content.ReadFile(filepath.ToSlash(part))
			if err != nil {
				t.Fatalf("read %s referenced by %s: %v", part, path, err)
			}
			combined.Write(partData)
			combined.WriteByte('\n')
		}
		if combined.Len() > 0 {
			return combined.String()
		}
	}
	return text
}

func readAllDesktopCSS(t *testing.T) string {
	t.Helper()
	var cssFiles = []string{
		"css/desktop-base.css",
		"css/desktop-taskbar.css",
		"css/desktop-start-menu.css",
		"css/desktop-windows.css",
		"css/desktop-icons.css",
		"css/desktop-widgets.css",
		"css/desktop-widget-fritzbox.css",
		"css/desktop-widget-cameras.css",
		"css/desktop-modals.css",
		"css/desktop-file-dialog.css",
		"css/desktop-sdk.css",
		"css/desktop-shell-overrides.css",
	}
	var buf strings.Builder
	for _, f := range cssFiles {
		data, err := Content.ReadFile(f)
		if err != nil {
			t.Fatalf("read %s: %v", f, err)
		}
		buf.Write(data)
		buf.WriteByte('\n')
	}
	buf.WriteString(readAllDesktopAppCSS(t))
	return buf.String()
}

func readAllDesktopAppCSS(t *testing.T) string {
	t.Helper()
	var cssFiles = []string{
		"css/desktop-app-common.css",
		"css/desktop-app-file-manager.css",
		"css/desktop-app-office.css",
		"css/desktop-app-settings.css",
		"css/desktop-app-calculator.css",
		"css/desktop-app-planning.css",
		"css/desktop-app-calendar.css",
		"css/desktop-app-chat.css",
		"css/desktop-app-quick-connect.css",
		"css/desktop-app-gallery.css",
		"css/desktop-app-launchpad.css",
		"css/desktop-app-system-info.css",
		"css/desktop-app-looper.css",
		"css/desktop-app-viewer.css",
		"css/desktop-app-software-store.css",
		"css/desktop-app-cheater.css",
	}
	var buf strings.Builder
	for _, f := range cssFiles {
		data, err := Content.ReadFile(f)
		if err != nil {
			t.Fatalf("read %s: %v", f, err)
		}
		buf.Write(data)
		buf.WriteByte('\n')
	}
	return buf.String()
}

func desktopExactCSSRuleBody(t *testing.T, source, selector string) string {
	t.Helper()
	haystack := "\n" + strings.ReplaceAll(source, "\r\n", "\n")
	start := strings.Index(haystack, "\n"+selector+" {")
	if start < 0 {
		t.Fatalf("missing exact CSS selector %q", selector)
	}
	start++
	open := strings.Index(haystack[start:], "{")
	if open < 0 {
		t.Fatalf("missing CSS block for selector %q", selector)
	}
	pos := start + open
	depth := 0
	for i := pos; i < len(haystack); i++ {
		switch haystack[i] {
		case '{':
			depth++
		case '}':
			depth--
			if depth == 0 {
				return haystack[pos : i+1]
			}
		}
	}
	t.Fatalf("missing closing brace for CSS selector %q", selector)
	return ""
}

func jsFunctionBodyInWindowMenuTest(t *testing.T, source, signature string) string {
	t.Helper()
	start := strings.Index(source, signature)
	if start < 0 {
		t.Fatalf("missing JS function %q", signature)
	}
	open := strings.Index(source[start:], "{")
	if open < 0 {
		t.Fatalf("missing opening brace for %q", signature)
	}
	pos := start + open
	depth := 0
	for i := pos; i < len(source); i++ {
		switch source[i] {
		case '{':
			depth++
		case '}':
			depth--
			if depth == 0 {
				return source[pos : i+1]
			}
		}
	}
	t.Fatalf("missing closing brace for %q", signature)
	return ""
}
