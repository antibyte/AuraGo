package prompts

import (
	"strings"
	"testing"
)

func TestBrowserLinuxListedInEnabledToolsOverview(t *testing.T) {
	if got := buildEnabledToolsOverview(&ContextFlags{BrowserLinuxEnabled: true}); !strings.Contains(got, "browser_linux (the user's browser Linux, only while its page is open)") {
		t.Errorf("overview lacks browser_linux: %q", got)
	}
	if got := buildEnabledToolsOverview(&ContextFlags{}); strings.Contains(got, "browser_linux") {
		t.Errorf("overview lists browser_linux while off: %q", got)
	}
}
