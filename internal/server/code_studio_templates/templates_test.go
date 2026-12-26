package templates

import (
	"encoding/json"
	"errors"
	"go/format"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"slices"
	"strings"
	"testing"

	"aurago/internal/wasbas/compiler"
	"aurago/internal/wasbas/interp"
	"aurago/internal/wasbas/ir"
	"aurago/internal/wasbas/project"
)

// write creates a project in a temporary folder and returns the folder.
func write(t *testing.T, id, name string) (Template, string) {
	t.Helper()
	template, files, err := Create(id, name)
	if err != nil {
		t.Fatal(err)
	}
	dir := t.TempDir()
	for _, file := range files {
		target := filepath.Join(dir, filepath.FromSlash(file.Path))
		if err := os.MkdirAll(filepath.Dir(target), 0o755); err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(target, []byte(file.Content), 0o644); err != nil {
			t.Fatal(err)
		}
	}
	return template, dir
}

// tool returns the first of the programs that works here and skips the test without one.
func tool(t *testing.T, names ...string) string {
	t.Helper()
	for _, name := range names {
		argument := "--version"
		if name == "go" {
			argument = "version"
		}
		if exec.Command(name, argument).Run() == nil {
			return name
		}
	}
	t.Skipf("NOT CHECKED: %s is not installed", names[0])
	return ""
}

func run(t *testing.T, dir string, env []string, program string, args ...string) string {
	t.Helper()
	cmd := exec.CommandContext(t.Context(), program, args...)
	cmd.Dir, cmd.Env = dir, append(os.Environ(), env...)
	out, err := cmd.CombinedOutput()
	if err != nil {
		t.Fatalf("%s %s: %v\n%s", program, strings.Join(args, " "), err, out)
	}
	return string(out)
}

func TestEveryTemplateIsComplete(t *testing.T) {
	if len(IDs()) != 5 {
		t.Fatalf("templates: %v", IDs())
	}
	for _, id := range IDs() {
		t.Run(id, func(t *testing.T) {
			template, files, err := Create(id, "my-app2")
			if err != nil {
				t.Fatal(err)
			}
			var paths []string
			for _, file := range files {
				paths = append(paths, file.Path)
				if strings.Contains(file.Path+file.Content, "{{") || strings.HasSuffix(file.Path, ".tmpl") {
					t.Errorf("%s: a mark was not replaced", file.Path)
				}
				if strings.Contains(file.Content, "\r") || file.Content != "" && !strings.HasSuffix(file.Content, "\n") {
					t.Errorf("%s: line ends", file.Path)
				}
				if strings.Contains(file.Content, "://") {
					for _, word := range strings.Fields(file.Content) {
						if at := strings.Index(word, "http"); at >= 0 && strings.Contains(word, "://") &&
							!strings.Contains(word, "://127.0.0.1") && !strings.Contains(word, "://%s") &&
							!strings.Contains(word, "://${") && !strings.Contains(word, "www.w3.org/2000/svg") {
							t.Errorf("%s: external address %q", file.Path, word)
						}
					}
				}
			}
			for _, needed := range append([]string{"README.md", ".gitignore"}, template.Open...) {
				if !slices.Contains(paths, needed) {
					t.Errorf("%s is missing in %v", needed, paths)
				}
			}
			if (template.Run == "") != (id == DesktopApp) || template.Test == "" || strings.Contains(template.Run+template.Test, "{{") {
				t.Errorf("commands: %q, %q", template.Run, template.Test)
			}
		})
	}
	if _, _, err := Create("no-such-template", "my-app"); !errors.Is(err, ErrUnknown) {
		t.Errorf("unknown template: %v", err)
	}
	if _, _, err := Create("../python", "my-app"); !errors.Is(err, ErrUnknown) {
		t.Errorf("path as template: %v", err)
	}
}

func TestProjectNames(t *testing.T) {
	for _, name := range []string{"a", "7", "my-app", "a--b", "con1", strings.Repeat("x", 49)} {
		if !ValidName(name) {
			t.Errorf("%q must be allowed", name)
		}
	}
	for _, name := range []string{"", "-a", "a-", "My-app", "my_app", "my app", "a/b", "..", ".", "a.b", "ä", "a\n", "$(id)", "con", "nul", "com1", "lpt9",
		strings.Repeat("x", 50)} {
		if ValidName(name) {
			t.Errorf("%q must be refused", name)
		}
	}
	for _, name := range []string{"vendor", "testdata", "-x"} {
		if _, _, err := Create("go-service", name); !errors.Is(err, ErrName) {
			t.Errorf("%q as a Go project: %v", name, err)
		}
	}
}

func TestGoServiceBuildsAndPassesItsTests(t *testing.T) {
	// "internal" is a name with a meaning in Go, but it does no harm here.
	for _, name := range []string{"internal", "my-app"} {
		template, files, err := Create("go-service", name)
		if err != nil {
			t.Fatal(err)
		}
		for _, file := range files {
			if strings.HasSuffix(file.Path, ".go") {
				if formatted, err := format.Source([]byte(file.Content)); err != nil || string(formatted) != file.Content {
					t.Errorf("%s is not formatted (%v)", file.Path, err)
				}
			}
		}
		if template.Run != "go run ./cmd/"+name {
			t.Errorf("run: %q", template.Run)
		}
		_, dir := write(t, "go-service", name)
		env := []string{"GOPROXY=off", "GOFLAGS=", "GOWORK=off", "GOTOOLCHAIN=local"}
		program := tool(t, "go")
		run(t, dir, env, program, "vet", "./...")
		if name == "my-app" {
			run(t, dir, env, program, "test", "./...")
			run(t, dir, env, program, "build", "-o", filepath.Join(dir, "bin", "service.exe"), "./cmd/"+name)
			checkGoService(t, filepath.Join(dir, "bin", "service.exe"))
		}
	}
}

func TestPythonRunsAndPassesItsTests(t *testing.T) {
	_, dir := write(t, "python", "my-app")
	python := tool(t, "python3", "python")
	env := []string{"PYTHONUTF8=1", "PYTHONDONTWRITEBYTECODE=1"}
	if out := run(t, dir, env, python, "-m", "unittest"); !strings.Contains(out, "\nOK") || strings.Contains(out, "Ran 0") {
		t.Errorf("unittest: %s", out)
	}
	// The start file works from every folder, because an editor may start it anywhere.
	for _, from := range []string{dir, t.TempDir()} {
		if out := run(t, from, env, python, filepath.Join(dir, "app", "main.py")); !strings.Contains(out, "Total        1,313.29") {
			t.Errorf("report: %s", out)
		}
	}
	run(t, dir, env, python, "-m", "app.main")
}

func TestDesktopAppPassesItsTests(t *testing.T) {
	_, dir := write(t, DesktopApp, "my-app")
	manifest, err := os.ReadFile(filepath.Join(dir, "manifest.json"))
	if err != nil || !json.Valid(manifest) {
		t.Fatalf("manifest: %v %s", err, manifest)
	}
	page, err := os.ReadFile(filepath.Join(dir, "index.html"))
	if err != nil {
		t.Fatal(err)
	}
	own := regexp.MustCompile(`(?:href|src)="([^/"][^"]*)"`).FindAllSubmatch(page, -1)
	if len(own) != 3 {
		t.Errorf("the page loads %q", own)
	}
	for _, file := range own {
		if _, err := os.Stat(filepath.Join(dir, string(file[1]))); err != nil {
			t.Errorf("the page loads a file that is not there: %v", err)
		}
	}
	node := tool(t, "node")
	if out := run(t, dir, nil, node, "--test"); !strings.Contains(out, "fail 0") || strings.Contains(out, "pass 0") {
		t.Errorf("node --test: %s", out)
	}
	run(t, dir, nil, node, "--check", "app.js")
}

func TestWasBasDrawsAMaze(t *testing.T) {
	_, dir := write(t, "wasbas", "my-app")
	source, err := project.Load(dir)
	if err != nil {
		t.Fatal(err)
	}
	built := compiler.IR(t.Context(), source, ir.L1, ir.ProfileIDERun)
	if len(built.Diagnostics) > 0 || built.Module == nil {
		t.Fatalf("diagnostics: %+v", built.Diagnostics)
	}
	result := interp.Run(t.Context(), built.Module, interp.Options{})
	if result.Stop != interp.StopDone || result.Error != nil {
		t.Fatalf("stopped: %v %+v", result.Stop, result.Error)
	}
	rows := strings.Split(strings.TrimSpace(result.Stdout), "\n")
	if len(rows) != 19 {
		t.Fatalf("maze: %d rows\n%s", len(rows), result.Stdout)
	}
	// Every room must be reachable from the entrance, and through one way only.
	type place struct{ x, y int }
	open := func(p place) bool {
		return p.y >= 0 && p.y < len(rows) && p.x < len(rows[p.y]) && rows[p.y][p.x] == ' '
	}
	seen, queue, passages := map[place]bool{{1, 1}: true}, []place{{1, 1}}, 0
	for len(queue) > 0 {
		at := queue[0]
		queue = queue[1:]
		for _, step := range []place{{1, 0}, {0, 1}, {-1, 0}, {0, -1}} {
			next := place{at.x + 2*step.x, at.y + 2*step.y}
			if next.y < 1 || next.y > 17 || !open(place{at.x + step.x, at.y + step.y}) {
				continue
			}
			passages++
			if !seen[next] {
				seen[next] = true
				queue = append(queue, next)
			}
		}
	}
	if len(seen) != 24*9 || passages != 2*(24*9-1) {
		t.Errorf("reached %d rooms through %d passages\n%s", len(seen), passages/2, result.Stdout)
	}
}

// Code Studio must find a way to start and to test every project.
func TestRunEntriesAreFound(t *testing.T) {
	models, err := filepath.Abs("../../../ui/js/desktop/apps/code-studio")
	if err != nil {
		t.Fatal(err)
	}
	node := tool(t, "node")
	want := map[string]struct{ Start, Tests []string }{
		"go-service": {[]string{"go run ./cmd/my-app", "make run", "make test", "make build"}, []string{"go"}},
		"web-app":    {[]string{"npm run dev"}, []string{"node"}},
		"python":     {[]string{"python3 app/main.py", "make run", "make test"}, []string{"unittest"}},
		DesktopApp:   {[]string{"app:publish"}, []string{"node"}},
		"wasbas":     {[]string{"wasbas-dev run .", "make run", "make check"}, []string{"wasbas"}},
	}
	const script = `const fs = require('node:fs'), path = require('node:path');
const { P, R } = require(path.join(process.argv[1], 'test-samples.fixture.cjs'));
const { pureModel } = require(path.join(process.argv[1], 'commands.fixture.cjs'));
const { detectRunEntries } = pureModel('run-entries.js', 'run-codes.js', 'hidden-signs.js', 'fingerprint.js', 'run-model.js');
// The paths as the page sees them from the workspace on; folder: where the project lies there.
const folder = process.argv[2];
const files = fs.readdirSync('.', { recursive: true }).map(name => name.replaceAll('\\', '/')).filter(name => fs.statSync(name).isFile()).map(name => folder + name);
const projects = P.findProjects(files).map(found => P.describeProject(found, Object.fromEntries(P.manifestsToRead(found).map(name => [name, fs.readFileSync(path.join(found.dir.slice(folder.length), name), 'utf8')]))));
console.log(JSON.stringify({
  start: projects.flatMap(project => detectRunEntries(project, { local: true })).map(entry => entry.command || entry.id),
  tests: R.testProjects(projects, files).flatMap(project => project.runners).map(runner => runner.id)
}));`
	for _, id := range IDs() {
		_, dir := write(t, id, "my-app")
		// An app of the desktop counts only in its folder below Apps.
		folder := ""
		if id == DesktopApp {
			folder = "Apps/my-app/"
		}
		var got struct{ Start, Tests []string }
		if err := json.Unmarshal([]byte(run(t, dir, nil, node, "-e", script, models, folder)), &got); err != nil {
			t.Fatal(err)
		}
		if !slices.Equal(got.Start, want[id].Start) || !slices.Equal(got.Tests, want[id].Tests) {
			t.Errorf("%s: %q, want %q", id, got, want[id])
		}
	}
}
