package ui

import (
	"io/fs"
	"regexp"
	"strconv"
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

// The arrangement of Code Studio is computed in layout-model.js and drawn by the stylesheets. Both need the same widths
// and sizes: a container query at another width than the model lays a dock over the editor while the model still reserves
// a column for it, or the other way round.
func TestCodeStudioStylesFollowTheLayoutModel(t *testing.T) {
	t.Parallel()

	model := readDesktopAssetText(t, "js/desktop/apps/code-studio/layout-model.js")
	number := func(pattern string) int {
		t.Helper()
		match := regexp.MustCompile(pattern).FindStringSubmatch(model)
		if len(match) != 2 {
			t.Fatalf("layout-model.js no longer declares %s", pattern)
		}
		value, err := strconv.Atoi(match[1])
		if err != nil {
			t.Fatal(err)
		}
		return value
	}
	widths := map[int]bool{
		number(`const BREAK_RIGHT = (\d+);`): true,
		number(`const BREAK_SIDES = (\d+);`): true,
	}

	sheets, err := fs.Glob(Content, "css/code-studio*.css")
	if err != nil || len(sheets) < 10 {
		t.Fatalf("Code Studio stylesheets: %v, %v", sheets, err)
	}
	query := regexp.MustCompile(`@container code-studio \(width < (\d+)px\)`)
	css, used := "", map[int]bool{}
	for _, sheet := range sheets {
		source := strings.ReplaceAll(readDesktopAssetText(t, sheet), "\r\n", "\n") // As Git checks them out on Windows
		css += source
		if opened, understood := strings.Count(source, "@container code-studio"), len(query.FindAllString(source, -1)); opened != understood {
			t.Errorf("%s: %d container queries, only %d of them have the form (width < N px)", sheet, opened, understood)
		}
		for _, match := range query.FindAllStringSubmatch(source, -1) {
			width, err := strconv.Atoi(match[1])
			if err != nil {
				t.Fatal(err)
			}
			if !widths[width] {
				t.Errorf("%s: a container query at %dpx, the layout model knows only %v", sheet, width, widths)
			}
			used[width] = true
		}
	}
	for width := range widths {
		if !used[width] {
			t.Errorf("no stylesheet of Code Studio reacts to the width %dpx of the layout model", width)
		}
	}

	defaults := regexp.MustCompile(`code: \{ left: \[true, 'files', (\d+)\], right: \[true, 'aura', (\d+)\], bottom: \[true, 'terminal', (\d+)\] \}`).FindStringSubmatch(model)
	if len(defaults) != 4 {
		t.Fatal("layout-model.js: the standard sizes of the layout Code were not found")
	}
	for _, marker := range []string{
		".cs-body {\n    position: relative;",
		`.cs-dock[data-dock="left"] { width: var(--cs-left-size, ` + defaults[1] + `px); }`,
		`.cs-dock[data-dock="right"] { width: var(--cs-right-size, ` + defaults[2] + `px); }`,
		`.cs-dock[data-dock="bottom"] { height: var(--cs-bottom-size, ` + defaults[3] + `px); }`,
	} {
		if !strings.Contains(css, marker) {
			t.Errorf("Code Studio stylesheets do not contain %q", marker)
		}
	}
}
