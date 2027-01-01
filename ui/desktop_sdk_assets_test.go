package ui

import (
	"strings"
	"testing"
)

func TestDesktopSDKAssetsAreEmbedded(t *testing.T) {
	t.Parallel()

	sdk, err := Content.ReadFile("js/desktop/aura-desktop-sdk.js")
	if err != nil {
		t.Fatalf("SDK asset missing from embedded UI: %v", err)
	}
	sdkText := string(sdk)
	for _, want := range []string{
		"window.AuraDesktop",
		"aurago.desktop.request",
		"window.__AURAGO_DESKTOP_SDK_CHANNEL__",
		"function connectParentPort(port)",
		"widgets.register",
		"fs.read",
		"fs.write = (path, content, versionOrOptions)",
		"error.status = Number(msg.status) || 0",
		"ui.button",
		"ui.select",
		"ui.toast",
		"menu: ui.menu",
		"onAction(handler)",
	} {
		if !strings.Contains(sdkText, want) {
			t.Fatalf("SDK asset does not expose %q", want)
		}
	}
	if strings.Contains(sdkText, "fetch(") {
		t.Fatal("SDK must use the iframe bridge instead of direct fetch calls")
	}

	css, err := Content.ReadFile("css/desktop-sdk.css")
	if err != nil {
		t.Fatalf("SDK stylesheet missing from embedded UI: %v", err)
	}
	cssText := string(css)
	for _, want := range []string{".ad-app", ".ad-button", ".ad-toolbar", ".ad-widget"} {
		if !strings.Contains(cssText, want) {
			t.Fatalf("SDK stylesheet does not define %q", want)
		}
	}

	shellText := readDesktopAssetText(t, "js/desktop/main.js")
	if !strings.Contains(shellText, "aurago.desktop.request") {
		t.Fatal("desktop shell does not handle SDK bridge requests")
	}
	if !strings.Contains(shellText, "/api/desktop/embed-token") {
		t.Fatal("desktop shell does not request embed tokens for generated iframes")
	}
	if !strings.Contains(shellText, "ensureDesktopEmbedHasContent") {
		t.Fatal("desktop shell does not preflight generated iframe content")
	}
	if !strings.Contains(shellText, "desktop.embed_empty") {
		t.Fatal("desktop shell does not expose an empty iframe file error")
	}
	if !strings.Contains(shellText, "widgetFramePath") {
		t.Fatal("desktop shell does not resolve standalone widget frame paths")
	}
	for _, want := range []string{
		"/img/papirus/manifest.json",
		"/img/whitesur/manifest.json",
		"iconThemeManifests",
		"resolveIconSource",
		"vd-theme-icon",
		"icon_theme_manifests: state.iconThemeManifests",
		"icon_catalog: boot.icon_catalog",
	} {
		if !strings.Contains(shellText, want) {
			t.Fatalf("desktop shell is missing themed icon resolver marker %q", want)
		}
	}
}

func TestDesktopSDKResolvesThemedIcons(t *testing.T) {
	t.Parallel()

	sdk, err := Content.ReadFile("js/desktop/aura-desktop-sdk.js")
	if err != nil {
		t.Fatalf("SDK asset missing from embedded UI: %v", err)
	}
	sdkText := string(sdk)
	for _, want := range []string{
		"icon_theme_manifests",
		"function resolveIconSource",
		"ui.icon = function icon",
		"resolve: name =>",
		"ad-theme-icon",
		"appearance.icon_theme",
		"icon_catalog",
		"catalog: () => context().then",
		"sprite:",
		"window.AuraDesktopIcons.path",
		"'papirus', 'whitesur', 'windows_xp', 'tela', 'candy', 'fluent', 'buuf_nestort', 'voxel_harbour', 'night_sketchbook', 'paper_theatre', 'giger_dock'",
		"aurago.desktop.appearance",
	} {
		if !strings.Contains(sdkText, want) {
			t.Fatalf("SDK is missing themed icon resolver marker %q", want)
		}
	}

	css, err := Content.ReadFile("css/desktop-sdk.css")
	if err != nil {
		t.Fatalf("SDK stylesheet missing from embedded UI: %v", err)
	}
	if !strings.Contains(string(css), ".ad-theme-icon") {
		t.Fatal("SDK stylesheet does not style themed icons")
	}

	desktopCSS := readAllDesktopCSS(t)
	if !strings.Contains(desktopCSS, ".vd-theme-icon") {
		t.Fatal("desktop stylesheet does not style themed icons")
	}
}
