package ui

import (
	"encoding/json"
	"os"
	"path/filepath"
	"regexp"
	"testing"
)

// AuraSaga data guards: the hand-written shelf file (3d/aura-saga/v1/shelf.json) and the story folders it lists.

const (
	auraSagaDataShelfFile = "3d/aura-saga/v1/shelf.json"
	auraSagaDataShelfCap  = 64 * 1024
)

var auraSagaDataNameRE = regexp.MustCompile(`^[a-z0-9_-]{1,64}$`)
var auraSagaDataStoryRE = regexp.MustCompile(`^[a-z][a-z0-9_]{0,39}$`)

type auraSagaDataShelf struct {
	V       int                   `json:"v"`
	Stories []auraSagaDataStories `json:"stories"`
}

type auraSagaDataStories struct {
	ID    string   `json:"id"`
	Shelf any      `json:"shelf"`
	Art   []string `json:"art"`
	Atlas bool     `json:"atlas"`
}

func TestAuraSagaShelf(t *testing.T) {
	raw, err := os.ReadFile(auraSagaDataShelfFile)
	if err != nil {
		t.Fatalf("read %s: %v", auraSagaDataShelfFile, err)
	}
	if len(raw) > auraSagaDataShelfCap {
		t.Fatalf("%s is %d bytes, the cap is %d", auraSagaDataShelfFile, len(raw), auraSagaDataShelfCap)
	}
	var shelf auraSagaDataShelf
	if err := json.Unmarshal(raw, &shelf); err != nil {
		t.Fatalf("%s does not parse: %v", auraSagaDataShelfFile, err)
	}
	if shelf.V != 1 {
		t.Errorf("%s: v is %d, want 1", auraSagaDataShelfFile, shelf.V)
	}
	if len(shelf.Stories) == 0 {
		t.Fatalf("%s lists no story", auraSagaDataShelfFile)
	}
	seen := map[string]bool{}
	for _, story := range shelf.Stories {
		if !auraSagaDataStoryRE.MatchString(story.ID) {
			t.Errorf("%s: invalid story id %q", auraSagaDataShelfFile, story.ID)
			continue
		}
		if seen[story.ID] {
			t.Errorf("%s: story %s is listed twice", auraSagaDataShelfFile, story.ID)
		}
		seen[story.ID] = true
		switch v := story.Shelf.(type) {
		case bool:
		case string:
			if v != "dev" {
				t.Errorf("%s: story %s has shelf %q, want true, false or \"dev\"", auraSagaDataShelfFile, story.ID, v)
			}
		default:
			t.Errorf("%s: story %s has a shelf value of the wrong type", auraSagaDataShelfFile, story.ID)
		}
		dir := filepath.Join("3d", "aura-saga", "v1", story.ID)
		if info, err := os.Stat(dir); err != nil || !info.IsDir() {
			t.Errorf("story %s has no pack folder %s", story.ID, dir)
			continue
		}
		for _, name := range []string{"story", "places", "things", "people", "dialogue", "beats", "rules", "windows"} {
			if _, err := os.Stat(filepath.Join(dir, name+".json")); err != nil {
				t.Errorf("story %s: pack file %s.json is missing", story.ID, name)
			}
		}
		for _, art := range story.Art {
			if !auraSagaDataNameRE.MatchString(art) {
				t.Errorf("story %s: art name %q is not a bare name", story.ID, art)
				continue
			}
			if _, err := os.Stat(filepath.Join(dir, "art", art+".webp")); err != nil {
				t.Errorf("story %s: art file %s.webp is missing", story.ID, art)
			}
		}
		if story.Atlas {
			if _, err := os.Stat(filepath.Join(dir, "art", "atlas.json")); err != nil {
				t.Errorf("story %s: atlas is true but art/atlas.json is missing", story.ID)
			}
		}
	}
}
