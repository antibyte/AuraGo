package ui

import (
	"encoding/json"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"unicode/utf8"
)

// Source control stages explicitly: every staging action is a POST of explicit paths, a commit sends staged_only, and
// add_all is only sent when nothing is staged and the question that names the number of files was answered.
func TestCodeStudioGitStagingSourceAndLocales(t *testing.T) {
	read := func(name string) string {
		t.Helper()
		raw, err := os.ReadFile(filepath.Join("js", "desktop", "apps", "code-studio", name))
		if err != nil {
			t.Fatal(err)
		}
		return string(raw)
	}
	markers := map[string][]string{
		"git.js":            {"data-git-init", "git_identity_required"},
		"git-changes.js":    {"data-git-", "['stage', 'stage'", "['unstage', 'unstage'", "['discard', 'discard'"},
		"git-commit.js":     {"const addAll = plan.what === 'all';", "await confirmAllFiles(plan)", "data-git-identity"},
		"git-repository.js": {"reloadCleanTabFromDisk"},
		"git-history.js":    {"openGitCommit"},
		"git-blame.js":      {"cs-blame-gutter", "codeStudio.gitNotCommitted", "csBlame"},
		"blame-line.js":     {"openGitCommit"},
		"core.js":           {"function isVirtualTab(tab)"},
		"api.js":            {"staged_only: !(options && options.addAll)", "action === 'create'", "method: 'POST'", "/api/code-studio/git/branch", "/api/code-studio/git/stage", "/api/code-studio/git/discard"},
		"editor.js":         {"view.csBlame = blame;", "blame.of(gitBlameExtensions(cm, tab))"},
	}
	for name, wanted := range markers {
		source := read(name)
		for _, marker := range wanted {
			if !strings.Contains(source, marker) {
				t.Errorf("%s lacks %q", name, marker)
			}
		}
	}
	if strings.Contains(read("git-changes.js"), "data-git-select") {
		t.Error("git-changes.js renders commit checkboxes")
	}

	load := func(lang string) map[string]string {
		t.Helper()
		raw, err := os.ReadFile(filepath.Join("lang", "desktop", lang+".json"))
		if err != nil {
			t.Fatal(err)
		}
		var values map[string]string
		if err := json.Unmarshal(raw, &values); err != nil {
			t.Fatalf("%s: %v", lang, err)
		}
		return values
	}
	english := load("en")
	keys := []string{"codeStudio.gitStageHunk", "codeStudio.gitNotCommitted", "codeStudio.gitDeleteBranchConfirm", "codeStudio.gitTargetChanged", "codeStudio.replaceAllConfirm"}
	for _, lang := range []string{"cs", "da", "de", "el", "en", "es", "fr", "hi", "it", "ja", "nl", "no", "pl", "pt", "sv", "zh"} {
		values := load(lang)
		for _, key := range keys {
			value := strings.TrimSpace(values[key])
			if value == "" || strings.ContainsRune(value, utf8.RuneError) {
				t.Errorf("%s: %s missing or broken", lang, key)
			}
			if lang != "en" && value == english[key] {
				t.Errorf("%s copies the English %s", lang, key)
			}
			if lang == "de" {
				for _, formal := range []string{" Sie ", " Ihre ", " Ihnen "} {
					if strings.Contains(" "+value+" ", formal) {
						t.Errorf("de: %s uses formal address", key)
					}
				}
			}
		}
		if !strings.Contains(values["codeStudio.gitDeleteBranchConfirm"], "{{name}}") {
			t.Errorf("%s: gitDeleteBranchConfirm must name the branch", lang)
		}
	}
}
