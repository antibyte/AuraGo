package ui

import (
	"encoding/json"
	"fmt"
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
	ID      string   `json:"id"`
	Shelf   any      `json:"shelf"`
	Art     []string `json:"art"`
	Atlas   bool     `json:"atlas"`
	Endings *int     `json:"endings"`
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
		var storyFile struct {
			Endings []string `json:"endings"`
		}
		if raw, err := os.ReadFile(filepath.Join(dir, "story.json")); err != nil {
			t.Errorf("story %s: read story.json: %v", story.ID, err)
		} else if err := json.Unmarshal(raw, &storyFile); err != nil {
			t.Errorf("story %s: story.json is not valid: %v", story.ID, err)
		} else if story.Endings == nil || *story.Endings != len(storyFile.Endings) {
			t.Errorf("story %s: shelf endings is %v, story.json lists %d", story.ID, story.Endings, len(storyFile.Endings))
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
	if auraSagaDataCheckStoryText(packRoot, t.Errorf, t.Fatalf) == 0 {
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

// auraSagaDataCheckStoryText checks every folder under packRoot that has a story.json or a text/ child.
// It returns how many folders had a readable text/ folder.
func auraSagaDataCheckStoryText(packRoot string, errorf, fatalf func(string, ...any)) int {
	stories, err := os.ReadDir(packRoot)
	if err != nil {
		fatalf("read %s: %v", packRoot, err)
		return 0
	}
	checked := 0
	for _, st := range stories {
		if !st.IsDir() {
			continue
		}
		story := st.Name()
		_, storyErr := os.Stat(filepath.Join(packRoot, story, "story.json"))
		textInfo, textErr := os.Stat(filepath.Join(packRoot, story, "text"))
		hasText := textErr == nil && textInfo.IsDir()
		if storyErr != nil && !hasText {
			continue // only art or audio so far
		}
		if storyErr != nil {
			errorf("%s/%s has a text/ folder but no story.json", packRoot, story)
			continue
		}
		dir := filepath.Join(packRoot, story, "text")
		entries, err := os.ReadDir(dir)
		if err != nil {
			errorf("read %s: %v", dir, err)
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
			errorf("%s must hold de.json alone or all 16 locales, found %v", dir, names)
			continue
		}
		prefix := "saga." + story + "."
		var first map[string]string
		for _, name := range names {
			file := filepath.Join(dir, name)
			raw, err := os.ReadFile(file)
			if err != nil {
				errorf("read %s: %v", file, err)
				continue
			}
			if len(raw) > auraSagaDataStoryTextCap {
				errorf("%s is %d bytes, over the cap of %d", file, len(raw), auraSagaDataStoryTextCap)
			}
			var table map[string]string
			if err := json.Unmarshal(raw, &table); err != nil {
				errorf("%s is not a flat JSON object of strings: %v", file, err)
				continue
			}
			if table == nil {
				errorf("%s is null, not a JSON object", file)
				continue
			}
			for key := range table {
				if !strings.HasPrefix(key, prefix) {
					errorf("%s: key %s does not start with %s", file, key, prefix)
				}
			}
			if first == nil {
				first = table
				continue
			}
			for key := range first {
				if _, ok := table[key]; !ok {
					errorf("%s lacks key %s that %s has", file, key, names[0])
				}
			}
			for key := range table {
				if _, ok := first[key]; !ok {
					errorf("%s has key %s that %s lacks", file, key, names[0])
				}
			}
		}
	}
	return checked
}

// TestAuraSagaStoryTextCatchesBrokenData proves the story text guard fails on data it used to skip.
func TestAuraSagaStoryTextCatchesBrokenData(t *testing.T) {
	root := t.TempDir()
	write := func(rel, content string) {
		path := filepath.Join(root, filepath.FromSlash(rel))
		if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(path, []byte(content), 0o644); err != nil {
			t.Fatal(err)
		}
	}
	write("orphan/text/de.json", `{"saga.orphan.a":"x"}`) // text/ without story.json
	write("nulltable/story.json", `{}`)
	write("nulltable/text/de.json", `null`)
	write("notext/story.json", `{}`)
	write("good/story.json", `{}`)
	write("good/text/de.json", `{"saga.good.a":"x"}`)
	var got []string
	collect := func(format string, args ...any) { got = append(got, fmt.Sprintf(format, args...)) }
	auraSagaDataCheckStoryText(root, collect, collect)
	joined := strings.Join(got, "\n")
	for _, want := range []string{"orphan has a text/ folder but no story.json", "de.json is null", "read " + filepath.Join(root, "notext", "text")} {
		if !strings.Contains(joined, want) {
			t.Errorf("missing error %q in:\n%s", want, joined)
		}
	}
	if strings.Contains(joined, "good") {
		t.Errorf("good folder was flagged:\n%s", joined)
	}
}
