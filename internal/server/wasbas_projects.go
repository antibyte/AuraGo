package server

import (
	"embed"
	"errors"
	"io/fs"
	"strings"

	"aurago/internal/wasbas/service"
)

// The gallery and the server panel share one catalogue. Only the files below
// become project buffers. A local run must never include real project data.
//
//go:embed wasbas_apps/*/main.bas wasbas_apps/*/api.bas wasbas_apps/*/wasbas.json wasbas_apps/jobs.bas
var wasbasDemoFiles embed.FS

type wasbasApplication struct {
	ID    string         `json:"id"`
	Title string         `json:"title"`
	Files []service.File `json:"files"`
}

func wasbasApplications() ([]wasbasApplication, error) {
	apps := []wasbasApplication{
		{ID: "assistant", Title: "AI Assistant"},
		{ID: "inventory", Title: "Smart Inventory"},
		{ID: "reports", Title: "Report Studio"},
		{ID: "decisions", Title: "Decision Lab"},
		{ID: "livechat", Title: "Live Chat"},
		{ID: "highscores", Title: "Online Highscores"},
		{ID: "weather", Title: "Weather Dashboard"},
		{ID: "hostscope", Title: "Host Scope"},
		{ID: "fieldnotes", Title: "Field Notes"},
		{ID: "relay", Title: "Signal Relay"},
	}
	jobs, err := wasbasDemoFiles.ReadFile("wasbas_apps/jobs.bas")
	if err != nil {
		return nil, err
	}
	for i := range apps {
		dir := "wasbas_apps/" + apps[i].ID + "/"
		manifest, err := wasbasDemoFiles.ReadFile(dir + "wasbas.json")
		if errors.Is(err, fs.ErrNotExist) {
			manifest = []byte("{\n  \"entry\": \"src/main.bas\"\n}\n")
		} else if err != nil {
			return nil, err
		}
		main, err := wasbasDemoFiles.ReadFile(dir + "main.bas")
		if err != nil {
			return nil, err
		}
		files := []service.File{
			{Path: "wasbas.json", Text: string(manifest)},
			{Path: "src/main.bas", Text: string(main)},
		}
		if strings.Contains(string(main), "Import jobs") {
			files = append(files, service.File{Path: "src/jobs.bas", Text: string(jobs)})
		}
		if api, err := wasbasDemoFiles.ReadFile(dir + "api.bas"); err == nil {
			files = append(files, service.File{Path: "server/api.bas", Text: string(api)})
		} else if !errors.Is(err, fs.ErrNotExist) {
			return nil, err
		}
		apps[i].Files = files
	}
	return apps, nil
}
