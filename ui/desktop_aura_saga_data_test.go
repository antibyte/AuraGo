package ui

import (
	"encoding/json"
	"os"
	"path/filepath"
	"regexp"
	"sort"
	"strings"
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

var auraSagaDataLocales = []string{"cs", "da", "de", "el", "en", "es", "fr", "hi", "it", "ja", "nl", "no", "pl", "pt", "sv", "zh"}
var auraSagaDataPlaceholderRE = regexp.MustCompile(`\{([a-z0-9_]+)\}`)

const auraSagaDataLocaleDir = "lang/aura-saga"
const auraSagaDataLocaleCap = 65536

func auraSagaDataPlaceholders(text string) string {
	set := map[string]bool{}
	for _, m := range auraSagaDataPlaceholderRE.FindAllStringSubmatch(text, -1) {
		set[m[1]] = true
	}
	names := make([]string, 0, len(set))
	for name := range set {
		names = append(names, name)
	}
	sort.Strings(names)
	return strings.Join(names, ",")
}

func TestAuraSagaUiLocales(t *testing.T) {
	tables := map[string]map[string]string{}
	for _, locale := range auraSagaDataLocales {
		file := filepath.Join(auraSagaDataLocaleDir, locale+".json")
		raw, err := os.ReadFile(file)
		if err != nil {
			t.Errorf("read %s: %v", file, err)
			continue
		}
		if len(raw) > auraSagaDataLocaleCap {
			t.Errorf("%s is %d bytes, the cap is %d", file, len(raw), auraSagaDataLocaleCap)
		}
		var table map[string]string
		if err := json.Unmarshal(raw, &table); err != nil {
			t.Errorf("%s is not a flat object of strings: %v", file, err)
			continue
		}
		for key, value := range table {
			if !strings.HasPrefix(key, "saga.ui.") && !strings.HasPrefix(key, "saga.lex.") {
				t.Errorf("%s: key %q has no saga.ui. or saga.lex. prefix", file, key)
			}
			if strings.TrimSpace(value) == "" {
				t.Errorf("%s: key %q is empty", file, key)
			}
		}
		tables[locale] = table
	}
	en := tables["en"]
	if en == nil {
		t.Fatal("en table is missing")
	}
	for _, locale := range auraSagaDataLocales {
		table := tables[locale]
		if table == nil || locale == "en" {
			continue
		}
		for key, value := range en {
			other, ok := table[key]
			if !ok {
				t.Errorf("%s: key %q is missing", locale, key)
				continue
			}
			if want, got := auraSagaDataPlaceholders(value), auraSagaDataPlaceholders(other); want != got {
				t.Errorf("%s: key %q has placeholders {%s}, en has {%s}", locale, key, got, want)
			}
		}
		for key := range table {
			if _, ok := en[key]; !ok {
				t.Errorf("%s: key %q is not in en", locale, key)
			}
		}
	}
}

const auraSagaDataStoryTextCap = 512 << 10

// TestAuraSagaStoryText guards the compiled story text next to each pack: 3d/aura-saga/v1/<story>/text/<locale>.json.
// The tables must not live under lang/, because the server merges every JSON there into the global i18n table.
func TestAuraSagaStoryText(t *testing.T) {
	const packRoot = "3d/aura-saga/v1"
	stories, err := os.ReadDir(packRoot)
	if err != nil {
		t.Fatalf("read %s: %v", packRoot, err)
	}
	checked := 0
	for _, st := range stories {
		if !st.IsDir() {
			continue
		}
		story := st.Name()
		if _, err := os.Stat(filepath.Join(packRoot, story, "story.json")); err != nil {
			continue // a folder without a pack (only art or audio so far) has no text yet
		}
		dir := filepath.Join(packRoot, story, "text")
		entries, err := os.ReadDir(dir)
		if err != nil {
			t.Errorf("read %s: %v", dir, err)
			continue
		}
		checked++
		var names []string
		for _, e := range entries {
			names = append(names, e.Name())
		}
		var want []string
		for _, l := range auraSagaDataLocales {
			want = append(want, l+".json")
		}
		sort.Strings(names)
		if !(len(names) == 1 && names[0] == "de.json") && strings.Join(names, ",") != strings.Join(want, ",") {
			t.Errorf("%s must hold de.json alone or all 16 locales, found %v", dir, names)
			continue
		}
		prefix := "saga." + story + "."
		var first map[string]string
		for _, name := range names {
			file := filepath.Join(dir, name)
			raw, err := os.ReadFile(file)
			if err != nil {
				t.Errorf("read %s: %v", file, err)
				continue
			}
			if len(raw) > auraSagaDataStoryTextCap {
				t.Errorf("%s is %d bytes, over the cap of %d", file, len(raw), auraSagaDataStoryTextCap)
			}
			var table map[string]string
			if err := json.Unmarshal(raw, &table); err != nil {
				t.Errorf("%s is not a flat JSON object of strings: %v", file, err)
				continue
			}
			for key := range table {
				if !strings.HasPrefix(key, prefix) {
					t.Errorf("%s: key %s does not start with %s", file, key, prefix)
				}
			}
			if first == nil {
				first = table
				continue
			}
			for key := range first {
				if _, ok := table[key]; !ok {
					t.Errorf("%s lacks key %s that %s has", file, key, names[0])
				}
			}
			for key := range table {
				if _, ok := first[key]; !ok {
					t.Errorf("%s has key %s that %s lacks", file, key, names[0])
				}
			}
		}
	}
	if checked == 0 {
		t.Error("no story folder with a text/ folder found")
	}
	langs, err := os.ReadDir(auraSagaDataLocaleDir)
	if err != nil {
		t.Fatalf("read %s: %v", auraSagaDataLocaleDir, err)
	}
	for _, e := range langs {
		if e.IsDir() {
			t.Errorf("%s/%s: story text belongs in %s/<story>/text/, not under lang/", auraSagaDataLocaleDir, e.Name(), packRoot)
		}
	}
}
