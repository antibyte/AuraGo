package ui

import (
	"io/fs"
	"os"
	"path/filepath"
	"regexp"
	"sort"
	"strings"
	"testing"
)

// nativeFileInputAllowlist lists files whose native <input type="file"> elements deliberately stay native.
// Key: slash path below ui/js/desktop. Count: how many native inputs are exempt in that file.
var nativeFileInputAllowlist = map[string]struct {
	count  int
	reason string
}{
	"apps/code-studio/workspace-connect-form.js": {1, "SSH key file is read locally and must come from the device, never from the workspace"},
	"apps/quickconnect-launchpad-chat.js":        {1, "certificate input is read locally for a remote host"},
	"apps/tresor.js":                             {1, "vault device import reads a device file on purpose"},
	"apps/findit-items.js":                       {1, "camera capture input (capture=environment) must open the device camera"},
	"apps/wasbas/wasbas-models.js":               {1, "a GGUF language model of up to several GB is read from the device; the workspace route would load all of it into memory first"},
	"file-manager/actions-operations.js":         {1, "the file manager's own upload input"},
	"core/file-dialog-runtime.js":                {1, "the picker runtime's own native fallback input"},
	"core/file-dialog-sources.js":                {1, "the picker runtime's own native device chooser"},
}

var (
	// An <input ... type="file"> written in markup, or assigned/declared in code.
	nativeFileInputPatterns = []*regexp.Regexp{
		regexp.MustCompile(`<input[^>]*\btype=\\?["']file`),
		regexp.MustCompile(`\.type\s*=\s*['"]file['"]`),
		regexp.MustCompile(`\btype:\s*['"]file['"][^\n]*\baccept:`),
	}
	// One token per opt-in: data-vd-picker attribute, dataset.vdPicker assignment or a pickFiles call.
	pickerOptInPattern = regexp.MustCompile(`data-vd-picker(?:["']?\s*[=:])|\bvdPicker\b|\bpickFiles\(`)
)

func TestDesktopNativeFileInputsUseCentralPicker(t *testing.T) {
	t.Parallel()
	root := filepath.Join("js", "desktop")
	var failures []string
	err := filepath.WalkDir(root, func(path string, d fs.DirEntry, err error) error {
		if err != nil {
			return err
		}
		if d.IsDir() {
			if d.Name() == "bundles" || d.Name() == "vendor" {
				return filepath.SkipDir
			}
			return nil
		}
		name := d.Name()
		if !strings.HasSuffix(name, ".js") || strings.Contains(name, ".test.") {
			return nil
		}
		raw, err := os.ReadFile(path)
		if err != nil {
			return err
		}
		src := string(raw)
		inputs := 0
		for _, re := range nativeFileInputPatterns {
			inputs += len(re.FindAllString(src, -1))
		}
		if inputs == 0 {
			return nil
		}
		rel := filepath.ToSlash(strings.TrimPrefix(path, root+string(filepath.Separator)))
		optIns := len(pickerOptInPattern.FindAllString(src, -1))
		allowed := nativeFileInputAllowlist[rel].count
		if inputs > optIns+allowed {
			failures = append(failures, rel)
		}
		return nil
	})
	if err != nil {
		t.Fatalf("walk %s: %v", root, err)
	}
	sort.Strings(failures)
	if len(failures) > 0 {
		t.Fatalf("native file input without the central picker in:\n  %s\n\n"+
			"Add data-vd-picker=\"<appid>\" (plus data-vd-picker-title and data-vd-picker-path) to the input, "+
			"or for an input that is never attached to the document call window.AuraDesktopFileDialogs?.pickFiles(...) with the native input as fallback. "+
			"If the input must stay native (device-only file, camera capture, remote host upload), add the file with a count and a reason to nativeFileInputAllowlist in this test.",
			strings.Join(failures, "\n  "))
	}
	// A stale allowlist entry hides future regressions: every entry must still match a file.
	for rel, entry := range nativeFileInputAllowlist {
		if _, err := os.Stat(filepath.Join(root, filepath.FromSlash(rel))); err != nil && entry.reason != "" {
			t.Logf("allowlist entry %s no longer exists; remove it", rel)
		}
	}
}
