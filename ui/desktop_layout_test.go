package ui

import (
	"strings"
	"testing"
)

func TestVirtualDesktopFooterOwnsSystemControls(t *testing.T) {
	t.Parallel()

	htmlBytes, err := Content.ReadFile("desktop.html")
	if err != nil {
		t.Fatalf("desktop template missing from embedded UI: %v", err)
	}
	html := string(htmlBytes)

	if strings.Contains(html, `class="vd-topbar"`) {
		t.Fatal("virtual desktop should not render the old header/topbar")
	}
	for _, marker := range []string{
		`<section class="vd-taskbar">`,
		`id="vd-clock"`,
		`class="vd-taskbar-system"`,
	} {
		if !strings.Contains(html, marker) {
			t.Fatalf("desktop footer is missing system control marker %q", marker)
		}
	}
}

func TestVirtualDesktopShowDesktopButtonUsesDesktopIcon(t *testing.T) {
	t.Parallel()

	htmlBytes, err := Content.ReadFile("desktop.html")
	if err != nil {
		t.Fatalf("desktop template missing from embedded UI: %v", err)
	}
	html := string(htmlBytes)
	if strings.Contains(html, `id="vd-show-desktop-btn" type="button" title="Show Desktop" aria-label="Show Desktop">&#9603;</button>`) {
		t.Fatal("show desktop button should not render the legacy block glyph")
	}

	css := readAllDesktopCSS(t)
	for _, marker := range []string{
		".vd-show-desktop-btn {",
		"width: 32px;",
		"min-width: 32px;",
		"display: inline-grid;",
		"place-items: center;",
		".vd-show-desktop-btn::before",
		"viewBox='0 0 24 24'",
	} {
		if !strings.Contains(css, marker) {
			t.Fatalf("show desktop button CSS is missing desktop icon marker %q", marker)
		}
	}
}

func TestVirtualDesktopMaximizeUsesFullWorkspace(t *testing.T) {
	t.Parallel()

	layout := readDesktopAssetText(t, "js/desktop/core/window-layouts-runtime.js")
	if !strings.Contains(layout, "maximize: { left: 0, top: 0, width: w, height: h }") {
		t.Fatal("maximize must use the entire available workspace")
	}
	js := readDesktopAssetText(t, "js/desktop/core/window-interactions-runtime.js")
	for _, marker := range []string{
		"desktopWindowLayoutRect('maximize', bounds.width, bounds.height)",
		"win.style.left = rect.left + 'px';",
		"win.style.top = rect.top + 'px';",
		"win.style.width = rect.width + 'px';",
		"win.style.height = rect.height + 'px';",
	} {
		if !strings.Contains(js, marker) {
			t.Fatalf("desktop maximize logic is missing full-workspace marker %q", marker)
		}
	}
}

func TestVirtualDesktopStartButtonUsesLaunchpadIcon(t *testing.T) {
	t.Parallel()

	htmlBytes, err := Content.ReadFile("desktop.html")
	if err != nil {
		t.Fatalf("desktop template missing from embedded UI: %v", err)
	}
	html := string(htmlBytes)
	if !strings.Contains(html, `class="vd-start-label"`) {
		t.Fatal("start button label should remain in the DOM with the visual-hidden label class")
	}

	js := readDesktopAssetText(t, "js/desktop/main.js")
	if !strings.Contains(js, "iconMarkup('launchpad', 'A', 'vd-sprite-start', 32)") {
		t.Fatal("start button should use the themed launchpad icon as the launcher glyph")
	}

	css := readAllDesktopCSS(t)
	for _, marker := range []string{
		"--vd-start-button-size: 52px;",
		"--vd-start-recess-size: 64px;",
		".vd-taskbar::before",
		"border-radius: 50%;",
		".vd-start-label",
		".vd-start-button .vd-papirus-icon",
	} {
		if !strings.Contains(css, marker) {
			t.Fatalf("desktop start button CSS is missing marker %q", marker)
		}
	}
}

func TestCodeStudioAgentPanelGetsVisibleColumn(t *testing.T) {
	t.Parallel()

	// The layout lives in the shared file, the agent panel in its own one.
	css := ""
	for _, sheet := range []string{"css/code-studio.css", "css/code-studio-aura.css"} {
		cssBytes, err := Content.ReadFile(sheet)
		if err != nil {
			t.Fatalf("Code Studio stylesheet missing from embedded UI: %v", err)
		}
		css += strings.ReplaceAll(string(cssBytes), "\r\n", "\n")
	}
	for _, marker := range []string{
		".code-studio-body {\n    display: flex;",
		".code-studio-main {\n    position: relative;\n    z-index: 1;",
		".code-studio-chat {\n    position: relative;\n    z-index: 2;",
		`flex: 0 0 var(--cs-agent-width, 340px);`,
		`min-width: 320px;`,
	} {
		if !strings.Contains(css, marker) {
			t.Fatalf("Code Studio agent panel CSS is missing visibility marker %q", marker)
		}
	}
}
