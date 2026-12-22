package ui

import (
	"strings"
	"testing"
)

func TestDesktopFruityDarkRemapsRaisedEditorSurfaces(t *testing.T) {
	t.Parallel()

	css := readDesktopAssetText(t, "css/desktop-base.css")
	darkBody := desktopExactCSSRuleBody(t, css, `.desktop-body[data-theme="fruity"][data-fruity-mode="dark"]`)
	for _, want := range []string{
		"--ds-color-bg-raised:",
		"--ds-color-bg-overlay:",
		"--ds-color-bg-modal:",
		"--ds-color-fg-primary: #f5f5f7;",
	} {
		if !strings.Contains(darkBody, want) {
			t.Fatalf("fruity dark must remap editor surfaces, missing %q in %q", want, darkBody)
		}
	}
}

func TestDesktopFruityLightKeepsDarkTextOnLightRaisedSurfaces(t *testing.T) {
	t.Parallel()

	css := readDesktopAssetText(t, "css/desktop-base.css")
	for _, want := range []string{
		"--ds-color-fg-primary: #192334;",
		"--ds-color-bg-raised: #e5eaf2;",
	} {
		if !strings.Contains(css, want) {
			t.Fatalf("fruity light editor tokens missing %q", want)
		}
	}
}

func TestDesktopCodeStudioEditorFollowsFruityLightDark(t *testing.T) {
	t.Parallel()

	source := readDesktopAssetText(t, "js/desktop/apps/code-studio/editor.js")
	for _, want := range []string{
		"function usesLightEditorTheme()",
		"function codeMirrorHighlightExtensions(",
		"body.dataset.fruityMode !== 'dark'",
		// The colours of the code are the --cs-syn-* tokens of code-studio-colors.css, which follow light and dark.
		"cm.syntaxHighlighting(studioHighlight(cm))",
	} {
		if !strings.Contains(source, want) {
			t.Fatalf("Code Studio editor missing theme-aware marker %q", want)
		}
	}
	if strings.Contains(source, "            cm.oneDark,\n            cm.closeBrackets") {
		t.Fatalf("Code Studio must not force oneDark on every desktop theme")
	}
	if strings.Contains(source, "cm.oneDark,\n            cm.closeBrackets") {
		t.Fatalf("Code Studio must not force oneDark on every desktop theme")
	}

	css := readDesktopAssetText(t, "css/code-studio-base.css")
	for _, want := range []string{
		"--cs-isle: var(--vd-mat-canvas-color)",
		"--cs-text: var(--vd-text)",
		".desktop-body[data-scheme=\"light\"] {",
	} {
		if !strings.Contains(css, want) {
			t.Fatalf("Code Studio must read theme tokens in source CSS, missing %q", want)
		}
	}
	if strings.Contains(css, ".desktop-body[data-theme=\"fruity\"] .code-studio {\n    --cs-bg: #f7fafc") {
		t.Fatalf("Code Studio must not duplicate fruity palette overrides; shell theme tokens own light/dark")
	}
	if strings.Contains(css, "@media (prefers-color-scheme: dark) {\n    .desktop-body[data-theme=\"fruity\"] .code-studio {") {
		t.Fatalf("Code Studio must not apply OS dark tokens to all fruity desktops")
	}
}

func TestDesktopFruityWorkbenchesDoNotPaintDarkGlassOnLightText(t *testing.T) {
	t.Parallel()

	openscad := readDesktopAssetText(t, "css/desktop-app-openscad.css")
	fruityOpenSCAD := cssRuleBodyInFruityThemeTest(t, openscad, `.desktop-body[data-theme="fruity"] .openscad-app`)
	if strings.Contains(fruityOpenSCAD, "rgba(18, 24, 34") {
		t.Fatalf("fruity light OpenSCAD must not force dark glass over --vd-text: %q", fruityOpenSCAD)
	}
	for _, want := range []string{
		"--oscad-text: var(--vd-text",
		"--oscad-surface:",
	} {
		if !strings.Contains(fruityOpenSCAD, want) {
			t.Fatalf("fruity OpenSCAD missing token remap %q in %q", want, fruityOpenSCAD)
		}
	}

	homepage := readDesktopAssetText(t, "css/desktop-app-homepage-studio.css")
	homepageTheme := cssRuleBodyInFruityThemeTest(t, homepage, `.vd-hp-studio`)
	if strings.Contains(homepageTheme, "rgba(18, 24, 34") {
		t.Fatalf("Homepage Studio must not force dark glass over --vd-text: %q", homepageTheme)
	}
	if !strings.Contains(homepage, "--hp-bg: var(--vd-theme-app-bg)") {
		t.Fatalf("Homepage Studio must read theme tokens in source CSS")
	}
	if !strings.Contains(openscad, "--oscad-bg: var(--vd-theme-app-bg)") {
		t.Fatalf("OpenSCAD must read theme tokens in source CSS")
	}
	teevee := readDesktopAssetText(t, "css/teevee.css")
	if !strings.Contains(teevee, "--tv-text: #ded1bb") || !strings.Contains(teevee, "color: var(--tv-text)") {
		t.Fatalf("TeeVee's theme-independent receiver must supply its own readable text color")
	}
	if strings.Contains(teevee, `.desktop-body[data-theme="light"] .teevee-app`) {
		t.Fatalf("TeeVee must not duplicate light palette overrides; shell theme tokens own light/dark")
	}
	chess := readDesktopAssetText(t, "css/desktop-app-chess.css")
	if !strings.Contains(chess, "--chess-panel: var(--vd-theme-panel-bg)") {
		t.Fatalf("Chess chrome must read theme tokens in source CSS")
	}

	editor := readDesktopAssetText(t, "js/desktop/apps/openscad-editor.js")
	if strings.Contains(editor, "backgroundColor: 'rgba(5,11,18,0.68)'") || strings.Contains(editor, "color: '#eef7f7'") {
		t.Fatalf("OpenSCAD CodeMirror theme must follow --oscad-* tokens instead of hardcoded dark colors")
	}
	if !strings.Contains(editor, "backgroundColor: 'var(--oscad-surface)'") || !strings.Contains(editor, "color: 'var(--oscad-text)'") {
		t.Fatalf("OpenSCAD CodeMirror theme must paint from --oscad-surface/--oscad-text")
	}
}

func TestDesktopOfficeChromeUsesThemeSurfacesInsteadOfDarkWash(t *testing.T) {
	t.Parallel()

	css := readDesktopAssetText(t, "css/desktop-app-office.css")
	if strings.Contains(css, "rgba(8, 12, 18") {
		t.Fatalf("office chrome must not hardcode a dark wash that disappears on fruity light")
	}
	for _, want := range []string{
		"--vd-editor-toolbar-bg: var(--vd-mat-bar, var(--vd-theme-chrome-bg));",
		"background: var(--vd-mat-bar, var(--vd-theme-chrome-bg));",
		"--vd-editor-bg: var(--vd-mat-canvas, var(--vd-theme-app-bg));",
	} {
		if !strings.Contains(css, want) {
			t.Fatalf("office chrome missing theme surface marker %q", want)
		}
	}
}

func TestDesktopProductivityAppsUseThemeSurfacesInsteadOfDarkWash(t *testing.T) {
	t.Parallel()

	missionControl := readDesktopAssetText(t, "css/desktop-app-mission-control.css")
	for _, banned := range []string{
		"#181c24",
		"#22262e",
		"--vd-text: #e8ecf1",
	} {
		if strings.Contains(missionControl, banned) {
			t.Fatalf("mission control must not force dark-only palette marker %q", banned)
		}
	}
	for _, want := range []string{
		"background: var(--vd-mat-canvas, var(--vd-theme-app-bg));",
		"--vd-surface: var(--vd-theme-panel-bg);",
	} {
		if !strings.Contains(missionControl, want) {
			t.Fatalf("mission control missing theme surface marker %q", want)
		}
	}

	chat := readDesktopAssetText(t, "css/desktop-app-chat.css")
	if strings.Contains(chat, "rgba(9, 13, 22") || strings.Contains(chat, "rgba(10, 15, 26") {
		t.Fatalf("chat chrome must not hardcode a dark wash that disappears on fruity light")
	}
	if !strings.Contains(chat, "background: var(--vd-mat-card, var(--vd-theme-panel-bg));") {
		t.Fatalf("chat agent bubbles must use theme panel material")
	}

	store := readDesktopAssetText(t, "css/desktop-app-software-store.css")
	if strings.Contains(store, "rgba(4, 8, 14") {
		t.Fatalf("software store must not hardcode a dark app wash")
	}
	if !strings.Contains(store, "background: var(--vd-mat-canvas, var(--vd-theme-app-bg));") {
		t.Fatalf("software store missing theme app background marker")
	}

	radio := readDesktopAssetText(t, "css/radio.css")
	if strings.Contains(radio, "rgba(9, 18, 32") {
		t.Fatalf("radio must not hardcode a dark glass wash in source aliases")
	}
	if !strings.Contains(radio, ".vd-window[data-app-id=\"radio\"]") || !strings.Contains(radio, "url('/img/radio/metal.webp')") {
		t.Fatalf("radio must scope its independent receiver material to its own window")
	}

	camera := readDesktopAssetText(t, "css/camera.css")
	if strings.Contains(camera, "rgba(9, 18, 32") {
		t.Fatalf("camera must not hardcode a dark glass wash in source aliases")
	}
	if !strings.Contains(camera, "background: var(--vd-theme-app-bg);") {
		t.Fatalf("camera missing theme app background marker")
	}

	// Only Standard, a dark theme, names its own surfaces; every other theme paints Code Studio with its materials.
	codeStudio := readDesktopAssetText(t, "css/code-studio-base.css")
	if !strings.Contains(codeStudio, "--cs-panel: var(--cs-isle)") || !strings.Contains(codeStudio, "--cs-isle: var(--vd-mat-canvas-color)") {
		t.Fatalf("code studio must take its panel colour from the theme material")
	}

	networkCameras := readDesktopAssetText(t, "css/desktop-app-network-cameras.css")
	if strings.Contains(networkCameras, "var(--vd-surface, #111827)") {
		t.Fatalf("network cameras must not mix a dark surface wash into --nc-bg")
	}
	if !strings.Contains(networkCameras, "--nc-bg: var(--vd-theme-app-bg)") {
		t.Fatalf("network cameras missing theme app background marker")
	}

	noisemaker := readDesktopAssetText(t, "css/desktop-app-noisemaker.css")
	if strings.Contains(noisemaker, "var(--vd-surface, #111827)") {
		t.Fatalf("noisemaker must not mix a dark surface wash into --nm-bg")
	}
	if !strings.Contains(noisemaker, "--nm-bg: var(--vd-theme-app-bg)") {
		t.Fatalf("noisemaker missing theme app background marker")
	}

	liveSpeech := readDesktopAssetText(t, "css/desktop-app-live-speech.css")
	if strings.Contains(liveSpeech, "var(--vd-surface, #121920)") {
		t.Fatalf("live speech must not hardcode a dark surface wash")
	}
	if !strings.Contains(liveSpeech, "background: var(--vd-mat-canvas, var(--vd-theme-app-bg));") {
		t.Fatalf("live speech missing theme app background marker")
	}

	homepageStudio := readDesktopAssetText(t, "css/desktop-app-homepage-studio.css")
	if strings.Contains(homepageStudio, "--hp-bg: var(--vd-bg, #071018)") {
		t.Fatalf("homepage studio must not fall back to a dark-only --vd-bg wash")
	}
	if !strings.Contains(homepageStudio, "--hp-glass: var(--vd-theme-chrome-bg)") {
		t.Fatalf("homepage studio missing theme chrome marker")
	}

	gameMaker := readDesktopAssetText(t, "css/desktop-app-game-maker-studio.css")
	if strings.Contains(gameMaker, "--gm-bg: #11121a") {
		t.Fatalf("game maker must not hardcode a dark-only studio palette")
	}
	if !strings.Contains(gameMaker, "--gm-bg: var(--vd-theme-app-bg)") {
		t.Fatalf("game maker missing theme app background marker")
	}

	sysworld := readDesktopAssetText(t, "css/desktop-app-sysworld.css")
	// The city shares the same theme-token mapping for Standard and both Fruity variants.
	city := cssRuleBodyInFruityThemeTest(t, sysworld, ".sysworld")
	for _, want := range []string{
		"--sw-text: var(--vd-text,",
		"--sw-panel: var(--vd-theme-panel-bg,",
		"--sw-muted: var(--vd-theme-muted,",
		"background: #08121e",
	} {
		if !strings.Contains(city, want) {
			t.Fatalf("Sysworld city/theme surface missing %q", want)
		}
	}

	calculator := readDesktopAssetText(t, "css/desktop-app-calculator.css")
	for _, banned := range []string{
		"rgba(7, 16, 20",
		"rgba(5, 12, 16",
	} {
		if strings.Contains(calculator, banned) {
			t.Fatalf("calculator chrome must not hardcode a dark wash that disappears on fruity light: %q", banned)
		}
	}
	if !strings.Contains(calculator, ".vd-calc-prog-display") {
		t.Fatalf("calculator missing programmer display rule")
	}
	if !strings.Contains(calculator, "background: var(--vd-mat-well, var(--vd-theme-panel-bg))") {
		t.Fatalf("calculator programmer display must use theme panel material")
	}
}

func TestDesktopUtilityAppsUseThemeSurfacesInsteadOfDarkWash(t *testing.T) {
	t.Parallel()

	chrome := readDesktopAssetText(t, "css/desktop-chrome.css")
	if strings.Contains(chrome, ".vd-notes-toolbar {\n    background: var(--ds-color-surface-2);") {
		t.Fatalf("notes/terminal toolbars must not use design-system dark wash")
	}
	for _, want := range []string{
		"background: var(--vd-theme-chrome-bg);",
		"background: var(--vd-theme-app-bg);",
		"background: #0f172a;",
	} {
		if !strings.Contains(chrome, want) {
			t.Fatalf("terminal/notes chrome missing theme marker %q", want)
		}
	}

	viewer := readDesktopAssetText(t, "css/desktop-app-viewer.css")
	if strings.Contains(viewer, "rgba(255,255,255,0.1)") {
		t.Fatalf("viewer chrome must not use fixed white-glass borders")
	}
	if !strings.Contains(viewer, "background: var(--vd-mat-canvas, var(--vd-theme-app-bg));") {
		t.Fatalf("viewer missing theme app background marker")
	}

	looper := readDesktopAssetText(t, "css/desktop-app-looper.css")
	if strings.Contains(looper, "rgba(20,24,30,0.85)") {
		t.Fatalf("looper must not hardcode a dark app wash")
	}
	if !strings.Contains(looper, "background: var(--vd-mat-canvas, var(--vd-theme-app-bg));") {
		t.Fatalf("looper missing theme app background marker")
	}
}

func TestDesktopCheaterCodeBlocksKeepReadableForeground(t *testing.T) {
	t.Parallel()

	css := readDesktopAssetText(t, "css/desktop-app-cheater.css")
	if !strings.Contains(css, "--cheater-code-fg: #e8eef6;") {
		t.Fatalf("cheater code blocks must keep a light foreground on the dark code surface")
	}
}
