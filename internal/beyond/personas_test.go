package beyond

import (
	"encoding/json"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestPersonaTableMatchesFilesAndCatalog(t *testing.T) {
	root := filepath.Join("..", "..")

	files, err := filepath.Glob(filepath.Join(root, "prompts", "personalities", "*.md"))
	if err != nil {
		t.Fatalf("glob personalities: %v", err)
	}
	onDisk := make(map[string]bool, len(files))
	for _, f := range files {
		onDisk[strings.TrimSuffix(filepath.Base(f), ".md")] = true
	}
	if len(onDisk) != 12 {
		t.Fatalf("found %d personality files, want 12", len(onDisk))
	}

	data, err := os.ReadFile(filepath.Join(root, "ui", "img", "personas", "animated", "catalog.json"))
	if err != nil {
		t.Fatalf("read catalog: %v", err)
	}
	var catalog struct {
		Personas []struct {
			Key    string `json:"key"`
			Name   string `json:"name"`
			Poster string `json:"poster"`
		} `json:"personas"`
	}
	if err := json.Unmarshal(data, &catalog); err != nil {
		t.Fatalf("parse catalog: %v", err)
	}
	if len(catalog.Personas) != 12 {
		t.Fatalf("catalog has %d personas, want 12", len(catalog.Personas))
	}
	byKey := make(map[string]struct {
		name   string
		poster string
	}, len(catalog.Personas))
	for _, p := range catalog.Personas {
		byKey[p.Key] = struct {
			name   string
			poster string
		}{name: p.Name, poster: p.Poster}
	}

	if len(Personas) != 12 {
		t.Fatalf("Personas has %d entries, want 12", len(Personas))
	}
	seen := make(map[string]bool, len(Personas))
	for i, p := range Personas {
		if seen[p.ID] {
			t.Errorf("persona %s listed twice", p.ID)
		}
		seen[p.ID] = true
		if !onDisk[p.ID] {
			t.Errorf("persona %s has no file prompts/personalities/%s.md", p.ID, p.ID)
		}
		want, ok := byKey[p.ID]
		if !ok {
			t.Errorf("persona %s is missing from the animated catalog", p.ID)
			continue
		}
		if p.Name != want.name {
			t.Errorf("persona %s: name %q, catalog has %q", p.ID, p.Name, want.name)
		}
		if p.Poster != want.poster {
			t.Errorf("persona %s: poster %q, catalog has %q", p.ID, p.Poster, want.poster)
		}
		poster := filepath.Join(root, "ui", strings.TrimPrefix(p.Poster, "/"))
		if _, err := os.Stat(poster); err != nil {
			t.Errorf("persona %s: poster %s unreadable: %v", p.ID, poster, err)
		}
		// The table order follows the catalog order.
		if catalog.Personas[i].Key != p.ID {
			t.Errorf("persona %d is %s, catalog has %s", i, p.ID, catalog.Personas[i].Key)
		}
	}
	for id := range onDisk {
		if !seen[id] {
			t.Errorf("personality file %s.md is not in the table", id)
		}
	}
}

func TestPersonaByID(t *testing.T) {
	p, ok := PersonaByID("neutral")
	if !ok || p.Name != "Silver" || p.Poster != "/img/personas/neutral.png" {
		t.Fatalf("neutral = %+v (%v)", p, ok)
	}
	if _, ok := PersonaByID("../rules"); ok {
		t.Error("an unsafe identifier resolved to a persona")
	}
	if _, ok := PersonaByID(""); ok {
		t.Error("the empty identifier resolved to a persona")
	}
}
