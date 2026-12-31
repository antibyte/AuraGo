package cydcreator

import (
	"encoding/json"
	"io/fs"
	"regexp"
	"slices"
	"strconv"
	"strings"
	"testing"
)

// templateFiles is the complete embedded template tree. A new runtime file
// must be added here, so the generator (plan 1c) and the builder image never
// miss one.
var templateFiles = []string{
	"lib/cyd_template/config/cyd_strings.h",
	"lib/cyd_template/config/cyd_wm_strings.h",
	"lib/cyd_template/config/lv_conf.h",
	"lib/cyd_template/library.json",
	"lib/cyd_template/src/cyd.h",
	"lib/cyd_template/src/cyd_board.cpp",
	"lib/cyd_template/src/cyd_build_info.cpp",
	"lib/cyd_template/src/cyd_config.h",
	"lib/cyd_template/src/cyd_display.cpp",
	"lib/cyd_template/src/cyd_http.cpp",
	"lib/cyd_template/src/cyd_layout.cpp",
	"lib/cyd_template/src/cyd_layout_selftest.cpp",
	"lib/cyd_template/src/cyd_link.cpp",
	"lib/cyd_template/src/cyd_log.cpp",
	"lib/cyd_template/src/cyd_main.cpp",
	"lib/cyd_template/src/cyd_net.h",
	"lib/cyd_template/src/cyd_portal.cpp",
	"lib/cyd_template/src/cyd_private.h",
	"lib/cyd_template/src/cyd_rollback.cpp",
	"lib/cyd_template/src/cyd_screens.cpp",
	"lib/cyd_template/src/cyd_storage.cpp",
	"lib/cyd_template/src/cyd_touchcal.cpp",
	"lib/cyd_template/src/cyd_wifi.cpp",
	"lib/cyd_template/src/cyd_wifi_ui.cpp",
	"scaffold/src/app/app_main.cpp",
	"strings.json",
}

// A server that goes silent or drips bytes must not hold the one worker task.
func TestTemplateRequestsHaveADeadline(t *testing.T) {
	read := func(name string) string {
		raw, err := fs.ReadFile(TemplateFS(), "lib/cyd_template/src/"+name)
		if err != nil {
			t.Fatal(err)
		}
		return string(raw)
	}
	net, http, link := read("cyd_net.h"), read("cyd_http.cpp"), read("cyd_link.cpp")
	// Only the deadline clients are constructed.
	bare := regexp.MustCompile(`new\s+WiFiClient(Secure)?\b|make_(unique|shared)\s*<\s*WiFiClient(Secure)?\s*>|\bWiFiClient(Secure)?\s+\w+\s*[;({]`)
	for name, src := range map[string]string{"cyd_http.cpp": http, "cyd_link.cpp": link} {
		if m := bare.FindString(src); m != "" {
			t.Errorf("%s constructs a client without a deadline: %q", name, m)
		}
	}
	for src, steps := range map[string][]string{
		net: {
			"int available() override { return cut() ? 0 : Base::available(); }",
			"uint8_t connected() override { return cut() ? 0 : Base::connected(); }",
			"int n = cut() ? -1 : Base::read(buf, size);",
			"int connect(const char* host, uint16_t port, int32_t timeout_ms) override {",
			"if (sealed_ || cut()) {",
		},
		http: {
			"bool cut = deadline.hit && !body_complete(http, sink.body);",
			"if (http.writeToStream(&sink) < 0 || sink.over) return false;",
			"if (deadline.hit && !body_complete(http, sink.body)) return false;",
		},
		link: {
			`*err = c.deadline.hit ? "timeout" : "invalid response";`,
			`return ota_fail(u, c.deadline.hit ? "timeout" : "download interrupted");`,
			"link_open(&c, post, path, body, kJsonDeadlineMs, err)",
			"link_open(&c, false, firmware_path(u), String(), kOtaDeadlineMs, &err)",
		},
	} {
		for _, step := range steps {
			if !strings.Contains(src, step) {
				t.Errorf("missing deadline step %q", step)
			}
		}
	}
	minutes := func(name string) int {
		m := regexp.MustCompile(name + ` = (\d+)UL \* 60UL \* 1000UL;`).FindStringSubmatch(link)
		if m == nil {
			t.Fatalf("cyd_link.cpp has no %s in minutes", name)
		}
		n, err := strconv.Atoi(m[1])
		if err != nil {
			t.Fatal(err)
		}
		return n
	}
	if ota, watchdog := minutes("kOtaDeadlineMs"), minutes("kBusyWatchdogMs"); ota >= watchdog {
		t.Errorf("OTA deadline %d min is not below the busy watchdog of %d min", ota, watchdog)
	}
}

// HTTPClient reconnects a dropped socket on its own; after the pin check that
// would send the token to an unverified peer.
func TestTemplateLinkNeverReconnectsAfterThePinCheck(t *testing.T) {
	raw, err := fs.ReadFile(TemplateFS(), "lib/cyd_template/src/cyd_link.cpp")
	if err != nil {
		t.Fatal(err)
	}
	src, at := string(raw), 0
	for _, step := range []string{"tls->verify(", "tls->seal();", "c->http.begin(", `"Bearer " + g_cfg.token`} {
		i := strings.Index(src[at:], step)
		if i < 0 {
			t.Fatalf("%q is missing or out of order", step)
		}
		at += i
	}
}

func TestTemplateHTTPOTANeedsUSBConsent(t *testing.T) {
	raw, err := fs.ReadFile(TemplateFS(), "lib/cyd_template/src/cyd_link.cpp")
	if err != nil {
		t.Fatal(err)
	}
	src := string(raw)
	for _, step := range []string{
		`if (https && !is_hex64(out->cert_sha256))`,
		`out->ota_allowed = https || (doc["allow_http_ota"].is<bool>() && doc["allow_http_ota"].as<bool>());`,
		`bool offered = g_cfg.ota_allowed && r.ok && !resp["update"].isNull();`,
		`r.has_update = offered && resp["update"].is<JsonObject>();`,
	} {
		if !strings.Contains(src, step) {
			t.Errorf("missing OTA policy check %q", step)
		}
	}
	if strings.Contains(src, `resp["allow_http_ota"]`) {
		t.Fatal("a heartbeat must never grant HTTP OTA permission")
	}
}

func TestTemplateFSContainsExpectedFiles(t *testing.T) {
	var got []string
	err := fs.WalkDir(TemplateFS(), ".", func(p string, d fs.DirEntry, err error) error {
		if err != nil {
			return err
		}
		if !d.IsDir() {
			got = append(got, p)
		}
		return nil
	})
	if err != nil {
		t.Fatal(err)
	}
	slices.Sort(got)
	want := slices.Clone(templateFiles)
	slices.Sort(want)
	if !slices.Equal(got, want) {
		t.Fatalf("embedded template tree mismatch\n got: %q\nwant: %q", got, want)
	}
	for _, p := range got {
		data, err := fs.ReadFile(TemplateFS(), p)
		if err != nil {
			t.Fatal(err)
		}
		if len(data) == 0 {
			t.Errorf("%s is empty", p)
		}
		if strings.Contains(string(data), "\r") {
			t.Errorf("%s has CR line endings", p)
		}
	}
}

func TestTemplateVersionMatchesLibraryJSON(t *testing.T) {
	data, err := fs.ReadFile(TemplateFS(), "lib/cyd_template/library.json")
	if err != nil {
		t.Fatal(err)
	}
	var lib struct {
		Name    string `json:"name"`
		Version string `json:"version"`
		Build   struct {
			LibArchive *bool `json:"libArchive"`
		} `json:"build"`
		Dependencies any `json:"dependencies"`
	}
	if err := json.Unmarshal(data, &lib); err != nil {
		t.Fatal(err)
	}
	if lib.Name != "cyd_template" || lib.Version != TemplateVersion {
		t.Fatalf("library.json = %s %s, want cyd_template %s", lib.Name, lib.Version, TemplateVersion)
	}
	// libArchive=false links every object directly, so the strong
	// verifyRollbackLater() and setup()/loop() always win over weak defaults.
	if lib.Build.LibArchive == nil || *lib.Build.LibArchive {
		t.Fatal("library.json must set build.libArchive to false")
	}
	// Builds are offline: a dependency here would make PlatformIO try the registry.
	if lib.Dependencies != nil {
		t.Fatal("library.json must not declare dependencies (platformio.ini lib_deps pins them)")
	}
}
