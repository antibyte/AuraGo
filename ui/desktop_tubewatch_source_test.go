package ui

import (
	"regexp"
	"strings"
	"testing"
)

// The TubeWatch module keeps the Desktop app rules: the dispose lifecycle (timer, requests, document listeners), the
// read-only policy, a status live region, YouTube-only links opened without an opener, no native dialogs or storage,
// materials with focus and narrow layouts, and tw- classes that neither ad blockers nor cookie blockers hide. Search,
// status chips and the summary preview stay outside the re-rendered rows, so a refresh never steals the focus.
func TestTubeWatchSourceRules(t *testing.T) {
	t.Parallel()
	js := rawDesktopAssetText(t, "js/desktop/apps/tubewatch.js")
	css := rawDesktopAssetText(t, "css/desktop-app-tubewatch.css")
	for _, want := range []string{
		"window.TubeWatchApp = { render, dispose }", "instances.delete(windowId)", "clearInterval(refreshTimer)", "refreshSubscribers.delete(st)", "st.controller.abort()",
		"document.removeEventListener('aurago:desktop-policy', onPolicy)", `role="status"`,
		"window.open(url, '_blank', 'noopener,noreferrer')", "u.hostname === 'www.youtube.com'", "ctx.confirmDialog(",
		"st.gen", "gen === st.gen", `data-fk="t:${video.id}:${sec}"`, "onReadonly", "if (ro()) { msg.textContent = tr('readonly')",
		`data-act="status"`, `class="tw-preview"`, `data-act="reload"`, "clearTimeout(st.toast)",
		"loadSharedState(ctx.api)", "If-None-Match", "st.seenPending", "mutation !== st.mutation", "const locked = hidden || ro()",
		"LIST_CAP", "document.addEventListener('keydown', onKey, true)", "channel_busy", "import_error_unknown",
	} {
		if !strings.Contains(js, want) {
			t.Errorf("tubewatch.js is missing %q", want)
		}
	}
	for _, code := range []string{"invalid_channel_id", "channel_limit", "store_failed"} {
		if !strings.Contains(js, code) {
			t.Errorf("tubewatch.js does not map the import error code %q", code)
		}
	}
	for _, forbidden := range []string{"window.confirm(", "window.alert(", "window.prompt(", "localStorage", "sessionStorage", "eval(", "new Function(", "http://", "insertAdjacentHTML"} {
		if strings.Contains(js, forbidden) {
			t.Errorf("tubewatch.js must not use %q", forbidden)
		}
	}
	for _, want := range []string{"--vd-mat-bar", "--vd-mat-side", "--vd-mat-card", "--vd-mat-btn", "--vd-mat-primary", "--vd-mat-field", "--vd-mat-selected", ":focus-visible", "@container tw", "@media (pointer:coarse)", ".tw-run", ".tw-preview", "@media (hover:none)", ".tw-row.tw-unseen::before", "[aria-busy=true] .tw-name"} {
		if !strings.Contains(css, want) {
			t.Errorf("desktop-app-tubewatch.css is missing %q", want)
		}
	}
	blocked := regexp.MustCompile(`(^|[^A-Za-z0-9_-])(ad|cc)-[a-z]`)
	classes := regexp.MustCompile(`\btw-[a-z0-9-]+`)
	for name, source := range map[string]string{"tubewatch.js": js, "desktop-app-tubewatch.css": css} {
		if loc := blocked.FindStringIndex(source); loc != nil {
			t.Errorf("%s uses a blocker-prone class prefix at byte %d", name, loc[0])
		}
		for _, class := range classes.FindAllString(source, -1) {
			if strings.Contains(class, "ad") {
				t.Errorf("%s: class %q contains the ad substring", name, class)
			}
		}
	}
}
