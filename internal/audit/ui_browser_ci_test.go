package audit

import (
	"go/ast"
	"go/parser"
	"go/token"
	"os"
	"regexp"
	"slices"
	"strings"
	"testing"

	"gopkg.in/yaml.v3"
)

func TestUIBrowserCIShardsCoverEveryTest(t *testing.T) {
	var workflow struct {
		Jobs map[string]struct {
			Env      map[string]string `yaml:"env"`
			Timeout  int               `yaml:"timeout-minutes"`
			Strategy struct {
				FailFast *bool `yaml:"fail-fast"`
				Matrix   struct {
					Include []struct{ Name, Run, Skip string } `yaml:"include"`
				} `yaml:"matrix"`
			} `yaml:"strategy"`
			Steps []struct {
				Run string `yaml:"run"`
				If  string `yaml:"if"`
			} `yaml:"steps"`
		} `yaml:"jobs"`
	}
	if err := yaml.Unmarshal([]byte(readRepoFile(t, ".github/workflows/security-gates.yml")), &workflow); err != nil {
		t.Fatal(err)
	}
	job := workflow.Jobs["ui-browser"]
	if job.Timeout != 60 || job.Env["AURAGO_RUN_BROWSER_SMOKE"] != "1" || job.Strategy.FailFast == nil || *job.Strategy.FailFast {
		t.Fatal("browser jobs must require a browser and finish independently after another shard fails")
	}
	usesSelectors := false
	for _, step := range job.Steps {
		usesSelectors = usesSelectors || strings.Contains(step.Run, "go test ./ui ") &&
			strings.Contains(step.Run, "-run '${{ matrix.run }}'") && strings.Contains(step.Run, "-skip '${{ matrix.skip }}'") && strings.Contains(step.Run, "-timeout=30m")
	}
	if !usesSelectors {
		t.Fatal("UI test command does not apply both matrix selectors")
	}
	// Server-backed browser fixtures sit outside the ./ui shard walk.
	serverTests := topLevelGoTestNames(t, "internal/server")
	for _, name := range []string{"TestDesktopHomeDashLiveHABrowser", "TestRTLSDRDesktopBrowser"} {
		if !slices.Contains(serverTests, name) {
			t.Errorf("%s disappeared from internal/server", name)
		}
		runs := 0
		for _, step := range job.Steps {
			if !strings.Contains(step.Run, "go test ./internal/server ") || !strings.Contains(step.Run, "-run '^"+name+"$'") {
				continue
			}
			matched := false
			for _, shard := range job.Strategy.Matrix.Include {
				if step.If == "matrix.name == '"+shard.Name+"'" {
					runs++
					matched = true
				}
			}
			if !matched {
				t.Errorf("%s needs an existing named shard, got if %q", name, step.If)
			}
		}
		if runs != 1 {
			t.Errorf("ui-browser selects %s %d times, want exactly once", name, runs)
		}
	}
	if job.Env["HOMEDASH_M4_PERF"] != "log" {
		t.Error("the ui-browser job must set HOMEDASH_M4_PERF=log (the D11 budget is wall-clock sensitive on a shared runner)")
	}
	type selection struct {
		run, skip *regexp.Regexp
		count     int
	}
	expected := map[string]string{
		"TestEasyDragLabBrowser":                     "EasyDrag lab",
		"TestEasyDragLabPseudoBrowser":               "EasyDrag lab",
		"TestMailReceiptsConfigBrowser":              "General G-M",
		"TestCodeStudioAuraQuestionSendsBrowser":     "Code Studio A-F",
		"TestCodeStudioSelectionBarPlacesBrowser":    "Code Studio remaining",
		"TestConfigEveryControlLabeledBrowser":       "General A-C",
		"TestDecisionsModelAvailabilityBrowser":      "General D-F",
		"TestYepAPIReadOnlyProbeBrowser":             "General remaining",
		"TestAuraDriftSurveyBrowser":                 "Aura Drift other flows",
		"TestDesktopAuraDriftGTAOShadowReuseBrowser": "Aura Drift quality and controls",
		"TestDesktopLeafyRuntimeBrowser":             "Leafy",
		"TestDesktopMinigolfBrowser":                 "Minigolf",
		"TestPinballAudioRender":                     "Pinball",
		"TestDesktopPinballSurvey":                   "Pinball",
		"TestDesktopOrbitPosterBrowser":              "Orbit",
		"TestDesktopSoundBrowser":                    "Desktop S",
		"TestDesktopWriterAppBrowser":                "Desktop T-Z",
		"TestDesktopVoxelTerritoryBrowser":           "Voxel Territory",
	}
	var selections []selection
	for _, shard := range job.Strategy.Matrix.Include {
		if strings.ContainsAny(shard.Run+shard.Skip, "/") {
			t.Fatal("UI shard selectors must select whole top-level tests")
		}
		run, err := regexp.Compile(shard.Run)
		if err != nil {
			t.Fatal(err)
		}
		skip, err := regexp.Compile(shard.Skip)
		if err != nil {
			t.Fatal(err)
		}
		selections = append(selections, selection{run: run, skip: skip})
	}
	for _, name := range topLevelGoTestNames(t, "ui") {
		matches := 0
		for i := range selections {
			if selections[i].run.MatchString(name) && !selections[i].skip.MatchString(name) {
				if want := expected[name]; want != "" && job.Strategy.Matrix.Include[i].Name != want {
					t.Errorf("%s belongs in dedicated shard %s", name, want)
				}
				delete(expected, name)
				matches++
				selections[i].count++
			}
		}
		if matches != 1 {
			t.Errorf("%s belongs to %d UI shards, want exactly one", name, matches)
		}
	}
	for name := range expected {
		t.Errorf("dedicated browser test %s disappeared", name)
	}
	for _, id := range []string{"easydrag-t0", "browser-sidecar"} {
		if len(workflow.Jobs[id].Steps) == 0 {
			t.Errorf("missing independent check %s", id)
		}
	}
	for i, selected := range selections {
		if selected.count == 0 {
			t.Errorf("UI shard %q selects no tests", job.Strategy.Matrix.Include[i].Name)
		}
		t.Logf("%s: %d top-level tests", job.Strategy.Matrix.Include[i].Name, selected.count)
	}
}

func topLevelGoTestNames(t *testing.T, directory string) []string {
	t.Helper()
	packages, err := parser.ParseDir(token.NewFileSet(), repoPath(directory), func(info os.FileInfo) bool { return strings.HasSuffix(info.Name(), "_test.go") }, parser.SkipObjectResolution)
	if err != nil {
		t.Fatal(err)
	}
	var names []string
	for _, pkg := range packages {
		for _, file := range pkg.Files {
			for _, declaration := range file.Decls {
				fn, ok := declaration.(*ast.FuncDecl)
				if !ok || fn.Recv != nil || fn.Name.Name == "TestMain" {
					continue
				}
				name := fn.Name.Name
				if strings.HasPrefix(name, "Test") || strings.HasPrefix(name, "Example") || strings.HasPrefix(name, "Fuzz") {
					names = append(names, name)
				}
			}
		}
	}
	return names
}
