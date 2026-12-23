// Package templates holds the projects that Code Studio can create. The files of a
// template end in .tmpl, because Go would otherwise build them with AuraGo or, next to a
// go.mod, leave them out of the program. Only two marks are replaced: {{name}} and {{title}}.
package templates

import (
	"embed"
	"errors"
	"fmt"
	"io/fs"
	"path"
	"regexp"
	"slices"
	"strings"
)

//go:embed all:go-service all:web-app all:python all:desktop-app all:wasbas
var embedded embed.FS

// Template describes a project. Its texts may hold the mark {{name}} until Create.
type Template struct {
	ID string
	// Open lists the files to show after the creation, the most important one first.
	Open []string
	// Run and Test are shell commands for the project folder. The desktop app has no Run:
	// the desktop opens it.
	Run, Test string
	// Tools are what Run and Test need, with the names that GET /tools uses.
	Tools []string
}

// File is one file of a new project. Path is relative and uses forward slashes.
type File struct {
	Path    string
	Content string
}

// DesktopApp is the template that becomes an app of the desktop.
const DesktopApp = "desktop-app"

var all = []Template{
	{
		ID:   "go-service",
		Open: []string{"cmd/{{name}}/main.go", "internal/api/router.go"},
		Run:  "go run ./cmd/{{name}}", Test: "go test ./...",
		Tools: []string{"go"},
	},
	{
		ID:   "web-app",
		Open: []string{"src/main.js", "src/style.css", "index.html"},
		Run:  "npm run dev", Test: "npm run test",
		Tools: []string{"node", "npm"},
	},
	{
		ID:   "python",
		Open: []string{"app/main.py", "tests/test_main.py"},
		Run:  "python3 app/main.py", Test: "python3 -m unittest",
		Tools: []string{"python3"},
	},
	{
		ID:    DesktopApp,
		Open:  []string{"app.js", "checklist.js", "index.html"},
		Test:  "npm run test",
		Tools: []string{"node", "npm"},
	},
	{
		ID:   "wasbas",
		Open: []string{"main.bas"},
		Run:  "wasbas-dev run .", Test: "wasbas-dev check .",
		Tools: []string{"wasbas_dev"},
	},
}

var (
	// ErrUnknown means that there is no template with this ID.
	ErrUnknown = errors.New("there is no such project template")
	// ErrName means that a project cannot have this name.
	ErrName = errors.New("a project name has up to 49 lowercase letters, digits and single words joined by hyphens")
)

var (
	namePattern = regexp.MustCompile(`^[a-z0-9]([a-z0-9-]{0,47}[a-z0-9])?$`)
	// Windows opens these names as devices in every folder, and a project may be copied there.
	deviceName = regexp.MustCompile(`^(con|prn|aux|nul|(com|lpt)[0-9])$`)
)

// IDs lists the templates in the order of the start page.
func IDs() []string {
	ids := make([]string, len(all))
	for i, t := range all {
		ids[i] = t.ID
	}
	return ids
}

// Create fills a template in for a project with this name.
func Create(id, name string) (Template, []File, error) {
	at := slices.IndexFunc(all, func(t Template) bool { return t.ID == id })
	if at < 0 {
		return Template{}, nil, ErrUnknown
	}
	if !ValidName(name) || id == "go-service" && (name == "vendor" || name == "testdata") {
		// The go command gives folders with these two names a meaning of their own.
		return Template{}, nil, ErrName
	}
	fill := strings.NewReplacer("{{name}}", name, "{{title}}", title(name)).Replace

	t := all[at]
	t.Run, t.Test = fill(t.Run), fill(t.Test)
	t.Open = slices.Clone(t.Open)
	for i, file := range t.Open {
		t.Open[i] = fill(file)
	}
	var files []File
	err := fs.WalkDir(embedded, id, func(file string, entry fs.DirEntry, err error) error {
		if err != nil || entry.IsDir() {
			return err
		}
		content, err := fs.ReadFile(embedded, file)
		if err != nil {
			return err
		}
		target := strings.TrimSuffix(strings.TrimPrefix(file, id+"/"), ".tmpl")
		files = append(files, File{Path: path.Clean(fill(target)), Content: fill(string(content))})
		return nil
	})
	if err != nil {
		return Template{}, nil, fmt.Errorf("read the template %s: %w", id, err)
	}
	return t, files, nil
}

// ValidName reports whether a project can have this name. It is also the name of a folder,
// a Go module path element, an npm package and a desktop app.
func ValidName(name string) bool {
	return namePattern.MatchString(name) && !deviceName.MatchString(name)
}

// title turns "my-app" into "My app".
func title(name string) string {
	words := strings.ReplaceAll(name, "-", " ")
	return strings.ToUpper(words[:1]) + words[1:]
}
