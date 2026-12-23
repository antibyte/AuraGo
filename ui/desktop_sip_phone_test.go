package ui

import (
	"encoding/json"
	"os"
	"reflect"
	"regexp"
	"sort"
	"strings"
	"testing"
)

func TestDesktopSIPPhoneRegistrationAndLazyLifecycle(t *testing.T) {
	t.Parallel()

	desktopTypes, err := os.ReadFile("../internal/desktop/types.go")
	if err != nil {
		t.Fatalf("read desktop app registry: %v", err)
	}
	if !strings.Contains(string(desktopTypes), `{ID: "sip-phone", Name: "Phone"`) {
		t.Fatal("desktop app registry must expose the built-in sip-phone app")
	}

	checks := map[string][]string{
		"js/desktop/core/module-loader.js": {
			"'sip-phone': {",
			"styles: appStyles('/css/desktop-app-sip-phone.css')",
			"scripts: ['/js/desktop/apps/sip-phone-view.js', '/js/desktop/apps/sip-phone-call.js', '/js/desktop/apps/sip-phone.js']",
			"'sip-phone': ['sip_phone']",
		},
		"js/desktop/core/menus-and-routing.js": {
			"if (appId === 'sip-phone')",
			"window.AuraDesktopModules.loadAppScript('sip-phone')",
			"window.SipPhoneApp.render",
		},
		"js/desktop/apps/sip-phone.js": {
			"const instances = new Map()",
			"function mount(host, windowId, context)",
			"dispose(windowId);",
			"function dispose(windowId)",
			"function launchDial(context)",
			"target: launchDial(context),",
			"window.SipPhoneApp = { render: mount, dispose, open }",
		},
		"js/desktop/core/window-shell-runtime.js": {
			"'sip-phone': { width: 420, height: 760 }",
			"'sip-phone': { width: 340, height: 580 }",
			"window.SipPhoneApp?.open?.(existing.id, context)",
		},
		"js/desktop/apps/people.js": {
			"function openSipDial(inst, number)",
			"openApp('sip-phone', { dial: value })",
			"data-people-dial",
		},
	}
	for path, markers := range checks {
		source := readDesktopAssetText(t, path)
		for _, marker := range markers {
			if !strings.Contains(source, marker) {
				t.Fatalf("%s missing SIP phone contract %q", path, marker)
			}
		}
	}

	// The core files are fragments of the main bundle: each one may only use what an earlier one declared.
	bundler, err := os.ReadFile("../scripts/build-ui-bundles.js")
	if err != nil {
		t.Fatalf("read bundle build script: %v", err)
	}
	previous := -1
	for _, part := range []string{"people", "look", "chrome", "audio", "runtime", "gadget-runtime"} {
		marker := "'ui/js/desktop/core/sip-phone-" + part + ".js'"
		at := strings.Index(string(bundler), marker)
		if at <= previous {
			t.Fatalf("main bundle must list %s after the phone parts before it", marker)
		}
		previous = at
	}
}

func TestDesktopSIPPhoneBrowserMediaAndShellContracts(t *testing.T) {
	t.Parallel()

	runtime := readDesktopAssetText(t, "js/desktop/core/sip-phone-runtime.js")
	for _, marker := range []string{
		"new RTCPeerConnection({ iceServers: [] })",
		"codec.mimeType || '').toLowerCase() === 'audio/pcmu'",
		"Number(codec.clockRate) === 8000",
		"media_mode: 'browser'",
		"browser_session_id: sipPhoneShellState.browserSessionID",
		"new EventSource('/api/desktop/integrations/sip/events'",
		"sipPhoneTerminalEventMessage(event.data, sipPhoneShellState.callID)",
		"describeEndReason: sipPhoneEndReasonMessage",
		"await refreshSIPPhoneState()",
		"await audioLease.acquire('sip-phone'",
		"track.enabled = false",
		"call.state === 'active'",
		"disposeSIPPhoneMediaResources",
		"startSIPPhoneRinging()",
		"startSIPPhoneOutgoingRingback()",
		"call.direction === 'inbound' && call.state === 'ringing'",
		"sipPhoneText('outgoing_ringing', 'The other phone is ringing')",
		"document.createElement('audio')",
		"document.body.appendChild(pendingRemoteAudio)",
		"new MediaStream([event.track])",
		"startSIPPhoneRemoteAudio(pendingRemoteAudio)",
		"enableAudio: enableSIPPhoneAudio",
		"window.SipPhoneRuntime = {",
	} {
		if !strings.Contains(runtime, marker) {
			t.Fatalf("SIP phone runtime missing media or shell contract %q", marker)
		}
	}
	bootstrap := readDesktopAssetText(t, "js/desktop/core/sdk-events-bootstrap.js")
	if !strings.Contains(bootstrap, "window.addEventListener('beforeunload', cleanupDesktopShellRuntime)") ||
		!strings.Contains(bootstrap, "closeSIPPhoneShellRuntime()") {
		t.Fatal("desktop shell must end SIP browser media when the tab closes")
	}

	lease := readDesktopAssetText(t, "js/shared/browser-audio-lease.js")
	for _, marker := range []string{
		"new BroadcastChannel",
		"localStorage.setItem",
		"navigator.locks.request",
		"ifAvailable: true",
		"audio_session_busy",
		"window.addEventListener('pagehide'",
	} {
		if !strings.Contains(lease, marker) {
			t.Fatalf("shared browser audio lease missing %q", marker)
		}
	}

	speech := readDesktopAssetText(t, "js/realtime-speech/core.js")
	if !strings.Contains(speech, "await window.AuraBrowserAudioLease.acquire") ||
		!strings.Contains(speech, "window.AuraBrowserAudioLease.release") {
		t.Fatal("Realtime Speech must participate in the shared browser audio lease")
	}
}

var sipPhoneAppScripts = []string{
	"js/desktop/apps/sip-phone-view.js",
	"js/desktop/apps/sip-phone-call.js",
	"js/desktop/apps/sip-phone.js",
}

var sipPhoneCoreScripts = []string{
	"js/desktop/core/sip-phone-people.js",
	"js/desktop/core/sip-phone-look.js",
	"js/desktop/core/sip-phone-chrome.js",
	"js/desktop/core/sip-phone-audio.js",
	"js/desktop/core/sip-phone-runtime.js",
	"js/desktop/core/sip-phone-gadget-runtime.js",
}

func TestDesktopSIPPhoneComfortAndPrivacyContracts(t *testing.T) {
	t.Parallel()

	checks := map[string][]string{
		"js/desktop/apps/sip-phone.js": {
			"'/api/desktop/integrations/contacts'",
			"V.favoritesOf(ui.state).length >= V.MAX_FAVORITES",
			"runtime().enableAudio()",
			"runtime().setInputDevice(id)",
			"runtime().setOutputDevice(id)",
			"runtime().setMuted(!ui.state.muted)",
			"runtime().sendDTMF(key)",
			"root.addEventListener('keydown'",
			"event.key === 'Escape'",
			"'ArrowLeft', 'ArrowRight', 'Home', 'End'",
		},
		"js/desktop/apps/sip-phone-view.js": {
			"const MAX_FAVORITES = 24;",
			"'unavailable'", "'insecure_context'",
			"'disabled'", "'not_registered'", "'browser_media_disabled'", "'browser_media_restart_required'", "'docker_advertised_host_required'",
			"'readonly'", "'outbound_policy_migration_required'", "'outbound_disabled'",
			"'data-sip-block'",
			`role="switch" data-sip-phone-action="ringtone"`,
			`data-sip-select="${key}"`,
		},
		"js/desktop/apps/sip-phone-call.js": {
			`data-sip-phone-action="enable-audio"`,
			"pane.accept.setAttribute('aria-busy'",
			`class="sip-state sip-cstate" aria-live="polite"`,
			"runtime().describeEndReason(result.end_reason)",
		},
		"js/desktop/core/sip-phone-runtime.js": {
			"result.favorites.slice(0, 24)",
		},
	}
	for path, markers := range checks {
		source := readDesktopAssetText(t, path)
		for _, marker := range markers {
			if !strings.Contains(source, marker) {
				t.Fatalf("%s missing comfort contract %q", path, marker)
			}
		}
	}

	combined := readDesktopAssetText(t, "css/desktop-app-sip-phone.css")
	for _, path := range sipPhoneAppScripts {
		combined += readDesktopAssetText(t, path)
	}
	combined = strings.ToLower(combined)
	if strings.Contains(combined, "voicemail") || strings.Contains(combined, "mailbox") {
		t.Fatal("SIP phone must not expose a voicemail or mailbox UI without backend support")
	}
}

// The window is the phone: no drawn device with a screen inside it, nothing scaled to fit such a frame, and no
// app rule that could reach beyond the phone, its menu or the gadget body.
func TestDesktopSIPPhoneNoDeviceFrameAndScopedStylesContract(t *testing.T) {
	t.Parallel()

	paths := []string{"css/desktop-app-sip-phone.css", "css/desktop-sip-phone-shell.css"}
	paths = append(paths, sipPhoneAppScripts...)
	paths = append(paths, sipPhoneCoreScripts...)
	for _, path := range paths {
		source := readDesktopAssetText(t, path)
		for _, part := range []string{
			"sip-phone-device", "sip-phone-screen", "sip-phone-statusbar", "sip-phone-island", "sip-phone-hw",
			"sip-phone-wallpaper", "sip-phone-glare", "sip-phone-home", "sip-phone-tabbar", "sip-phone-clock",
			"sip-phone-battery", "sip-phone-signal", "sip-phone-gadget-scale", "--sip-screen",
		} {
			if strings.Contains(source, part) {
				t.Fatalf("%s still contains %q of the old device frame", path, part)
			}
		}
	}

	selectors := cssStyleSelectors(t, readDesktopAssetText(t, "css/desktop-app-sip-phone.css"))
	if len(selectors) < 200 {
		t.Fatalf("read only %d selectors from the app stylesheet; the reader lost the rest", len(selectors))
	}
	for _, selector := range selectors {
		if !sipPhoneScopedSelector(selector) {
			t.Errorf("app stylesheet rule %q is not scoped to the phone", selector)
		}
	}
}

// cssStyleSelectors returns every selector of every style rule, also those inside @media and @container.
// Keyframe steps are not selectors; any other at-rule fails the test until someone decides what it may reach.
func cssStyleSelectors(t *testing.T, css string) []string {
	t.Helper()
	css = regexp.MustCompile(`(?s)/\*.*?\*/`).ReplaceAllString(css, "")
	var selectors []string
	var read func(string)
	read = func(block string) {
		for start := 0; start < len(block); {
			open := strings.IndexByte(block[start:], '{')
			if open < 0 {
				if strings.TrimSpace(block[start:]) != "" {
					t.Fatalf("stylesheet ends in %q", strings.TrimSpace(block[start:]))
				}
				return
			}
			open += start
			depth, end := 1, open+1
			for ; end < len(block) && depth > 0; end++ {
				switch block[end] {
				case '{':
					depth++
				case '}':
					depth--
				}
			}
			if depth != 0 {
				t.Fatal("stylesheet has unbalanced braces")
			}
			prelude := strings.TrimSpace(block[start:open])
			switch {
			case strings.HasPrefix(prelude, "@media"), strings.HasPrefix(prelude, "@container"):
				read(block[open+1 : end-1])
			case strings.HasPrefix(prelude, "@keyframes"):
			case strings.HasPrefix(prelude, "@"):
				t.Fatalf("unexpected at-rule %q", prelude)
			default:
				selectors = append(selectors, splitCSSTopLevel(prelude, ",")...)
			}
			start = end
		}
	}
	read(css)
	return selectors
}

// splitCSSTopLevel splits at any of the separators outside of parentheses and brackets.
func splitCSSTopLevel(value, separators string) []string {
	var parts []string
	depth, from := 0, 0
	flush := func(to int) {
		if part := strings.TrimSpace(value[from:to]); part != "" {
			parts = append(parts, part)
		}
	}
	for i, char := range value {
		switch {
		case char == '(' || char == '[':
			depth++
		case char == ')' || char == ']':
			depth--
		case depth == 0 && strings.ContainsRune(separators, char):
			flush(i)
			from = i + 1
		}
	}
	flush(len(value))
	return parts
}

// sipPhoneScopedSelector accepts a selector whose first element below an optional page state
// (.desktop-body… or body[…]) is the phone, its menu or the gadget, and that only goes down from there.
func sipPhoneScopedSelector(selector string) bool {
	compounds := splitCSSTopLevel(selector, " \t\r\n>")
	at := 0
	for at < len(compounds) && (strings.HasPrefix(compounds[at], ".desktop-body") || strings.HasPrefix(compounds[at], "body[")) {
		at++
	}
	if at >= len(compounds) || (at+1 < len(compounds) && (compounds[at+1] == "~" || compounds[at+1] == "+")) {
		return false
	}
	root := regexp.MustCompile(`^\.(sip-phone|sip-menu|vd-sip-phone-gadget)($|[.:\[])`)
	if root.MatchString(compounds[at]) {
		return true
	}
	list := regexp.MustCompile(`^:(?:is|where)\(([^()]*)\)`).FindStringSubmatch(compounds[at])
	if list == nil {
		return false
	}
	for _, item := range strings.Split(list[1], ",") {
		if !root.MatchString(strings.TrimSpace(item)) {
			return false
		}
	}
	return true
}

// A reload leaves the call running without media in this tab. It can still be ended from here, and only that;
// the browser test proves the behaviour.
func TestDesktopSIPPhoneReloadObserverCanEndCall(t *testing.T) {
	t.Parallel()

	runtime := readDesktopAssetText(t, "js/desktop/core/sip-phone-runtime.js")
	if !strings.Contains(runtime, "sipPhoneShellState.callID || (sipPhoneShellState.appState && sipPhoneShellState.appState.active_call && sipPhoneShellState.appState.active_call.id)") {
		t.Fatal("SIP hangup must fall back to the server-reported active call after a page reload")
	}

	call := readDesktopAssetText(t, "js/desktop/apps/sip-phone-call.js")
	for _, control := range []string{"mute", "keys", "volbtn", "audiobtn"} {
		if !strings.Contains(call, "pane."+control+".disabled = observer;") {
			t.Fatalf("an observer must not regain browser media control: %s is not disabled for it", control)
		}
	}
	if !strings.Contains(call, `<button type="button" class="sip-hang" data-sip-phone-action="hangup">`) || strings.Contains(call, "pane.hang.disabled") {
		t.Fatal("hang up must never be disabled, so that an observer can end the call")
	}
}

func TestDesktopSIPPhoneFloatingGadgetContracts(t *testing.T) {
	t.Parallel()

	bundler, err := os.ReadFile("../scripts/build-ui-bundles.js")
	if err != nil {
		t.Fatalf("read bundle build script: %v", err)
	}
	if !strings.Contains(string(bundler), "'ui/js/desktop/core/sip-phone-gadget-runtime.js'") {
		t.Fatal("desktop main bundle must include the floating phone gadget runtime")
	}

	desktopTypes, err := os.ReadFile("../internal/desktop/types.go")
	if err != nil {
		t.Fatalf("read desktop types: %v", err)
	}
	for _, marker := range []string{
		`{Key: "phone_gadget.enabled", Default: "false", Values: []string{"true", "false"}}`,
		`{Key: "phone_gadget.position_x", Default: ""}`,
		`{Key: "phone_gadget.position_y", Default: ""}`,
		`{Key: "phone_gadget.always_on_top", Default: "false", Values: []string{"true", "false"}}`,
	} {
		if !strings.Contains(string(desktopTypes), marker) {
			t.Fatalf("backend desktop setting definitions missing %q", marker)
		}
	}

	checks := map[string][]string{
		"js/desktop/core/sip-phone-gadget-runtime.js": {
			"settingValue('phone_gadget.enabled')",
			"settingValue('phone_gadget.always_on_top')",
			"'phone_gadget.position_x'",
			"modules.loadAppScript('sip-phone')",
			"window.SipPhoneApp.render(host, GADGET_WINDOW_ID, {",
			"window.SipPhoneApp.dispose(GADGET_WINDOW_ID)",
			"showPhoneGadgetContextMenu",
			"openApp('sip-phone')",
			"window.SipPhoneGadget = {",
			`<button type="button" class="vd-sip-gadget-grab" aria-haspopup="menu">`,
		},
		"js/desktop/bundles/main.bundle.js": {
			"window.SipPhoneGadget = {",
		},
		"js/desktop/core/desktop-foundation.js": {
			"'phone_gadget.enabled': 'false'",
			"window.SipPhoneGadget.sync()",
		},
		"js/desktop/core/sdk-events-bootstrap.js": {
			"window.SipPhoneGadget.init()",
		},
		"js/desktop/core/settings-catalog-runtime.js": {
			"settingToggle('phone_gadget.enabled', 'desktop.settings_phone_gadget', 'desktop.settings_phone_gadget_desc')",
		},
		"css/desktop-sip-phone-shell.css": {
			".vd-sip-phone-gadget {",
			".vd-sip-phone-gadget[data-always-on-top=\"true\"]",
			".vd-sip-phone-gadget button.vd-sip-gadget-grab {",
		},
	}
	for path, markers := range checks {
		source := readDesktopAssetText(t, path)
		for _, marker := range markers {
			if !strings.Contains(source, marker) {
				t.Fatalf("%s missing floating phone gadget contract %q", path, marker)
			}
		}
	}

	locales := []string{"cs", "da", "de", "el", "en", "es", "fr", "hi", "it", "ja", "nl", "no", "pl", "pt", "sv", "zh"}
	keys := []string{
		"desktop.settings_phone_gadget",
		"desktop.settings_phone_gadget_desc",
		"desktop.phone_gadget_open_window",
		"desktop.phone_gadget_always_on_top",
		"desktop.phone_gadget_remove",
	}
	for _, locale := range locales {
		values := map[string]string{}
		if err := json.Unmarshal([]byte(readDesktopAssetText(t, "lang/desktop/"+locale+".json")), &values); err != nil {
			t.Fatalf("parse lang/desktop/%s.json: %v", locale, err)
		}
		for _, key := range keys {
			if strings.TrimSpace(values[key]) == "" {
				t.Fatalf("lang/desktop/%s.json is missing floating phone gadget key %q", locale, key)
			}
		}
	}
}

func TestDesktopSIPPhoneTranslationsAreComplete(t *testing.T) {
	t.Parallel()

	locales := []string{"cs", "da", "de", "el", "en", "es", "fr", "hi", "it", "ja", "nl", "no", "pl", "pt", "sv", "zh"}
	var baseKeys []string
	var english map[string]string
	for _, locale := range locales {
		path := "lang/sip_phone/" + locale + ".json"
		values := map[string]string{}
		if err := json.Unmarshal([]byte(readDesktopAssetText(t, path)), &values); err != nil {
			t.Fatalf("parse %s: %v", path, err)
		}
		if len(values) < 64 {
			t.Fatalf("%s has only %d SIP phone translations", path, len(values))
		}
		configValues := map[string]string{}
		if err := json.Unmarshal([]byte(readDesktopAssetText(t, "lang/config/"+locale+".json")), &configValues); err != nil {
			t.Fatalf("parse %s SIP config translations: %v", locale, err)
		}
		if strings.TrimSpace(configValues["config.sip.restart_required"]) == "" {
			t.Fatalf("lang/config/%s.json is missing the browser media restart notice", locale)
		}
		desktopValues := map[string]string{}
		if err := json.Unmarshal([]byte(readDesktopAssetText(t, "lang/desktop/"+locale+".json")), &desktopValues); err != nil {
			t.Fatalf("parse %s desktop translations: %v", locale, err)
		}
		if strings.TrimSpace(desktopValues["desktop.app_sip_phone"]) == "" {
			t.Fatalf("lang/desktop/%s.json is missing the SIP phone app name", locale)
		}
		keys := make([]string, 0, len(values))
		for key, value := range values {
			if !strings.HasPrefix(key, "desktop.sip_phone_") {
				t.Fatalf("%s contains unrelated key %q", path, key)
			}
			if strings.TrimSpace(value) == "" {
				t.Fatalf("%s contains an empty translation for %q", path, key)
			}
			keys = append(keys, key)
		}
		sort.Strings(keys)
		if locale == "en" {
			baseKeys = keys
			english = values
			continue
		}
		if baseKeys == nil {
			continue
		}
		if !reflect.DeepEqual(keys, baseKeys) {
			t.Fatalf("%s does not match the English SIP phone key set", path)
		}
	}

	if english == nil {
		t.Fatal("English SIP phone translations were not loaded")
	}
	for _, locale := range locales {
		if locale == "en" {
			continue
		}
		values := map[string]string{}
		if err := json.Unmarshal([]byte(readDesktopAssetText(t, "lang/sip_phone/"+locale+".json")), &values); err != nil {
			t.Fatalf("parse %s translations: %v", locale, err)
		}
		if reflect.DeepEqual(values, english) {
			t.Fatalf("%s must contain localized SIP phone text, not the English file", locale)
		}
		keys := make([]string, 0, len(values))
		for key := range values {
			keys = append(keys, key)
		}
		sort.Strings(keys)
		if !reflect.DeepEqual(keys, baseKeys) {
			t.Fatalf("%s does not match the English SIP phone key set", locale)
		}
	}
}

// Every text the phone asks for must exist in the English file, or a user of any language reads the built-in
// fallback. The call sites are read from the scripts, so a new key cannot be forgotten here.
func TestDesktopSIPPhoneTextKeysExist(t *testing.T) {
	t.Parallel()

	load := func(path string) map[string]string {
		t.Helper()
		values := map[string]string{}
		if err := json.Unmarshal([]byte(readDesktopAssetText(t, path)), &values); err != nil {
			t.Fatalf("parse %s: %v", path, err)
		}
		return values
	}
	own := load("lang/sip_phone/en.json")
	shared := load("lang/desktop/en.json")

	// text(), ui.text() and sipPhoneText() prefix desktop.sip_phone_; text.shared() prefixes desktop.
	call := regexp.MustCompile(`\b(sipPhoneText|(?:ui\.)?text(?:\.shared)?)\(`)
	literal := regexp.MustCompile(`'([a-z0-9_]+)'`)
	used := map[string]string{}
	var computed []string
	paths := append(append([]string{}, sipPhoneAppScripts...), sipPhoneCoreScripts...)
	for _, path := range paths {
		source := readDesktopAssetText(t, path)
		for _, found := range call.FindAllStringSubmatchIndex(source, -1) {
			if strings.HasSuffix(source[:found[0]], "function ") {
				continue
			}
			argument := firstJSArgument(source[found[1]:])
			keys := literal.FindAllStringSubmatch(argument, -1)
			if len(keys) == 0 {
				computed = append(computed, argument)
				continue
			}
			prefix := "desktop.sip_phone_"
			if strings.HasSuffix(source[found[2]:found[3]], ".shared") {
				prefix = "desktop."
			}
			for _, key := range keys {
				used[prefix+key[1]] = path
			}
		}
	}

	// The only computed key is the lookup of the end reasons; its keys stand in the table above it.
	if !reflect.DeepEqual(computed, []string{"entry[0]"}) {
		t.Fatalf("text keys computed at run time %q cannot be checked; teach this test their table", computed)
	}
	runtime := readDesktopAssetText(t, "js/desktop/core/sip-phone-runtime.js")
	reasons := regexp.MustCompile(`\['(call_end_[a-z_]+)',`).FindAllStringSubmatch(runtime, -1)
	if len(reasons) < 10 {
		t.Fatalf("found only %d end reason texts in the runtime table", len(reasons))
	}
	for _, reason := range reasons {
		used["desktop.sip_phone_"+reason[1]] = "js/desktop/core/sip-phone-runtime.js"
	}

	if len(used) < 130 {
		t.Fatalf("found only %d text keys in the scripts; the reader lost the rest", len(used))
	}
	for key, path := range used {
		values := own
		if !strings.HasPrefix(key, "desktop.sip_phone_") {
			values = shared
		}
		if strings.TrimSpace(values[key]) == "" {
			t.Errorf("%s uses %q, which the English language file does not have", path, key)
		}
	}
}

// firstJSArgument returns the source of the first argument of a call whose "(" was just passed.
func firstJSArgument(source string) string {
	depth := 0
	var quote byte
	for i := 0; i < len(source); i++ {
		char := source[i]
		switch {
		case quote != 0:
			if char == quote {
				quote = 0
			}
		case char == '\'' || char == '"' || char == '`':
			quote = char
		case char == '(' || char == '[' || char == '{':
			depth++
		case depth == 0 && (char == ',' || char == ')'):
			return strings.TrimSpace(source[:i])
		case char == ')' || char == ']' || char == '}':
			depth--
		}
	}
	return strings.TrimSpace(source)
}
