package ui

import (
	"os"
	"os/exec"
	"regexp"
	"strings"
	"testing"
)

func TestRTLSDRTranslations(t *testing.T) {
	english := readMergedLangMap(t, "en")
	source, err := os.ReadFile("js/desktop/apps/rtl-sdr.js")
	if err != nil {
		t.Fatal(err)
	}
	errors := regexp.MustCompile(`const ERRORS = \[([^\]]+)\]`).FindSubmatch(source)
	if errors == nil {
		t.Fatal("missing RTL-SDR error list")
	}
	dynamic := strings.Fields("ready preparing live recording scanning stopped transcribing missed failed interrupted complete partial once daily weekly")
	dynamic = append(dynamic, regexp.MustCompile(`sdr_[a-z_]+`).FindAllString(string(errors[1]), -1)...)
	for _, key := range dynamic {
		if strings.TrimSpace(english["rtlSdr."+key]) == "" {
			t.Errorf("unknown dynamic key rtlSdr.%s", key)
		}
	}
	for _, locale := range []string{"cs", "da", "de", "el", "en", "es", "fr", "hi", "it", "ja", "nl", "no", "pl", "pt", "sv", "zh"} {
		t.Run(locale, func(t *testing.T) {
			words := readMergedLangMap(t, locale)
			for key := range words {
				if strings.HasPrefix(key, "rtlSdr.") && english[key] == "" {
					t.Errorf("unexpected translation %s", key)
				}
			}
			for key := range english {
				if !strings.HasPrefix(key, "rtlSdr.") && key != "desktop.app_rtl_sdr" {
					continue
				}
				if strings.TrimSpace(words[key]) == "" || strings.ContainsRune(words[key], '\ufffd') {
					t.Errorf("missing or damaged translation %s", key)
				}
			}
		})
	}
}

func TestRTLSDRRuntimeHeartbeat(t *testing.T) {
	node, err := exec.LookPath("node")
	if err != nil {
		t.Skip("Node.js is required for RTL-SDR runtime checks")
	}
	if out, err := exec.Command(node, "testdata/rtl-sdr-runtime.cjs").CombinedOutput(); err != nil {
		t.Fatalf("RTL-SDR runtime: %v\n%s", err, out)
	}
}
