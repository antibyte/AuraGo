package ui

import (
	"bytes"
	"encoding/json"
	"fmt"
	"image/png"
	"math"
	"net/http"
	"net/http/httptest"
	"regexp"
	"sort"
	"strings"
	"testing"
	"time"

	"aurago/internal/desktop"
	"github.com/go-rod/rod"
	"github.com/go-rod/rod/lib/launcher"
	"github.com/go-rod/rod/lib/proto"
)

// The chess buttons drew their glyph as a plain theme image. That image keeps the colour of its own
// file, so the dark chevrons of the review scrubber sat in the dark grey of their own button and
// were not readable. Every chess glyph is an action icon now, so the runtime draws it in the colour
// of its control and the theme of the window.
//
// AURAGO_RUN_BROWSER_SMOKE=1 go test ./ui -run TestDesktopChessIconsStayVisible -count=1
func TestDesktopChessIconsStayVisible(t *testing.T) {
	requirePrecisionBrowserSmoke(t)

	html := regexp.MustCompile(`(?s)<script\b[^>]*>.*?</script>`).ReplaceAllString(readDesktopAssetText(t, "desktop.html"), "")
	html = regexp.MustCompile(`\{\{[^}]*\}\}`).ReplaceAllString(html, "")
	html = strings.Replace(html, "</body>", `<link rel="stylesheet" href="/css/desktop-app-chess.css"><script src="/chess-shell.js"></script><script src="/testdata/aurora-fixture.js"></script><script src="/js/desktop/apps/chess-fx.js"></script><script src="/chess-fixture.js"></script></body>`, 1)
	shell := readDesktopAssetText(t, "js/desktop/bundles/main.bundle.js")
	cut := strings.LastIndex(shell, "    ensureDesktopRadialMenuAnchor();")
	if cut < 0 {
		t.Fatal("desktop startup seam missing")
	}
	shell = shell[:cut] + `window.aurora={state,loadIconManifest,applyDesktopSettings,renderIcons,renderStartApps,renderStartButtonIcon,wireShellChromeControls,bindViewportMetrics,handleDesktopKeydown,closeContextMenu,openApp,closeWindow,iconMarkup,desktopThemeById,desktopThemes,settingValue};})();`

	mux := http.NewServeMux()
	mux.Handle("/", http.FileServer(http.FS(Content)))
	mux.HandleFunc("/fixture", func(w http.ResponseWriter, _ *http.Request) { fmt.Fprint(w, html) })
	mux.HandleFunc("/chess-shell.js", func(w http.ResponseWriter, _ *http.Request) {
		w.Header().Set("Content-Type", "text/javascript")
		fmt.Fprint(w, shell)
	})
	mux.HandleFunc("/chess-fixture.js", func(w http.ResponseWriter, _ *http.Request) {
		w.Header().Set("Content-Type", "text/javascript")
		fmt.Fprint(w, chessIconFixture)
	})
	mux.HandleFunc("/fixture-words", func(w http.ResponseWriter, _ *http.Request) {
		fmt.Fprint(w, readDesktopAssetText(t, "lang/desktop/de.json"))
	})
	mux.HandleFunc("/fixture-apps", func(w http.ResponseWriter, _ *http.Request) { json.NewEncoder(w).Encode(desktop.BuiltinApps()) })
	server := httptest.NewServer(mux)
	defer server.Close()

	profile := t.TempDir()
	page := newSmokeBrowserWith(t, func(l *launcher.Launcher) { l.UserDataDir(profile) }).MustPage(server.URL + "/fixture").Timeout(60 * time.Second)
	defer page.Close()
	page.MustWaitLoad()
	page.MustSetViewport(1280, 1000, 1, false)
	page.MustEval(`()=>window.fixtureChessRender()`)

	// The glyphs of the review scrubber and of the settings row must be drawn by the action icon
	// runtime: a packed atlas or a symbol in the colour of the control, never a theme image that
	// keeps its own dark colour.
	glyphs := []struct {
		name     string
		selector string
		// The minimum contrast the glyph has to reach against the control behind it. A button
		// glyph asks for the 3:1 of the Web Content Accessibility Guidelines, the muted marker of
		// the settings row only has to stay readable next to its label.
		contrast float64
	}{
		{"review first", ".vd-chess-replay [data-review-first] .vd-chess-replay-icon", 3},
		{"review previous", ".vd-chess-replay [data-review-prev] .vd-chess-replay-icon", 3},
		{"review next", ".vd-chess-replay [data-review-next] .vd-chess-replay-icon", 3},
		{"review last", ".vd-chess-replay [data-review-last] .vd-chess-replay-icon", 3},
		{"settings chevron", ".vd-chess-settings-chevron", 2},
		// The gear is packed atlas artwork and keeps its own colours.
		{"settings gear", ".vd-chess-settings-icon", 0},
	}
	// The standard and the black gloss theme are dark, amiga and lollipop are light. The icon theme
	// changes with them, so the glyph has to survive every pairing.
	for _, theme := range []string{"standard", "black_gloss", "amiga", "lollipop"} {
		page.MustEval(`function(name){fixtureTheme(name);return true;}`, theme)
		page.MustEval(`()=>window.fixtureChessRender()`)
		for _, glyph := range glyphs {
			element, err := page.Element(glyph.selector)
			if err != nil {
				t.Fatalf("%s: the %s glyph is missing: %v", theme, glyph.name, err)
			}
			attribute, err := element.Attribute("class")
			if err != nil || attribute == nil {
				t.Fatalf("%s: the %s glyph has no class: %v", theme, glyph.name, err)
			}
			classes := *attribute
			if glyph.contrast > 0 {
				// The glyph is drawn in the colour of its control, so the pixels of the icon must
				// stand out from the button behind it.
				contrast := chessIconContrast(t, element)
				if contrast < glyph.contrast {
					t.Fatalf("%s: the %s glyph is not readable (contrast %.2f:1, wanted %.2f:1)", theme, glyph.name, contrast, glyph.contrast)
				}
			}
			if !strings.Contains(classes, "vd-mini-symbol") && !strings.Contains(classes, "vd-mini-icon") && !strings.Contains(classes, "vd-mini-themed-icon") {
				t.Fatalf("%s: the %s glyph is not an action icon (%s)", theme, glyph.name, classes)
			}
		}
	}

	if errors := page.MustEval(`()=>JSON.stringify(window.fixtureErrors||[])`).Str(); errors != "[]" {
		t.Fatal(errors)
	}
}

// chessIconFixture renders the chess template into the fixture page with the icon runtime of the
// real desktop shell.
const chessIconFixture = `
window.fixtureChessRender=async()=>{
    await window.fixtureReady;
    let host=document.getElementById('chess-icon-host');
    if(!host){
        host=document.createElement('div');
        host.id='chess-icon-host';
        host.style.cssText='position:fixed;left:0;top:0;width:1180px;height:940px;overflow:auto;background:var(--vd-theme-app-bg);color:var(--vd-text);z-index:50';
        document.body.appendChild(host);
    }
    const ctx={
        t:key=>(window.I18N&&window.I18N[key])||key,
        esc:value=>String(value==null?'':value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])),
        iconMarkup:aurora.iconMarkup,
        api:async()=>({})
    };
    host.innerHTML=window.renderChessTemplate(ctx,{k:'♚'});
    const replay=host.querySelector('[data-replay]');
    if(replay)replay.hidden=false;
    await document.fonts.ready;
    return true;
};
`

// chessIconContrast returns the contrast ratio between the darkest and the lightest pixel of an
// element. A glyph that keeps the colour of its own file stays close to the button behind it and
// lands far below the 3:1 that the Web Content Accessibility Guidelines ask for.
func chessIconContrast(t *testing.T, element *rod.Element) float64 {
	t.Helper()
	shot, err := element.Screenshot(proto.PageCaptureScreenshotFormatPng, 0)
	if err != nil {
		t.Fatalf("screenshot: %v", err)
	}
	decoded, err := png.Decode(bytes.NewReader(shot))
	if err != nil {
		t.Fatalf("decode screenshot: %v", err)
	}
	bounds := decoded.Bounds()
	luminances := make([]float64, 0, bounds.Dx()*bounds.Dy())
	for y := bounds.Min.Y; y < bounds.Max.Y; y++ {
		for x := bounds.Min.X; x < bounds.Max.X; x++ {
			red, green, blue, alpha := decoded.At(x, y).RGBA()
			if alpha == 0 {
				continue
			}
			luminances = append(luminances, chessRelativeLuminance(uint8(red>>8), uint8(green>>8), uint8(blue>>8)))
		}
	}
	if len(luminances) == 0 {
		t.Fatal("the glyph drew no pixel")
	}
	sort.Float64s(luminances)
	darkest := luminances[len(luminances)*5/100]
	lightest := luminances[len(luminances)*95/100]
	return (lightest + 0.05) / (darkest + 0.05)
}

// chessRelativeLuminance is the relative luminance of a colour as the Web Content Accessibility
// Guidelines define it.
func chessRelativeLuminance(red, green, blue uint8) float64 {
	channel := func(value uint8) float64 {
		scaled := float64(value) / 255
		if scaled <= 0.03928 {
			return scaled / 12.92
		}
		return math.Pow((scaled+0.055)/1.055, 2.4)
	}
	return 0.2126*channel(red) + 0.7152*channel(green) + 0.0722*channel(blue)
}
