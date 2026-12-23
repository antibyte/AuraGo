package ui

import (
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"io/fs"
	"path"
	"regexp"
	"strings"
	"testing"
)

// Every registered chat soundscape has a manifest whose files exist in the embedded UI with the
// recorded size and hash, a licence note, and stays small enough to ship.
func TestChatSoundscapeManifestsAndRegistry(t *testing.T) {
	t.Parallel()

	controller := readDesktopAssetText(t, "js/chat/soundscape.js")
	block := regexp.MustCompile(`(?s)const packs = \{(.*?)\n    \};`).FindStringSubmatch(controller)
	if block == nil {
		t.Fatal("soundscape.js has no pack registry")
	}
	packs := regexp.MustCompile(`'?([a-z0-9-]+)'?: '/(img/soundscapes/[^']+/manifest\.json)'`).FindAllStringSubmatch(block[1], -1)
	if len(packs) == 0 || packs[0][1] != "ocean" {
		t.Fatalf("registry = %v, want the ocean pack", packs)
	}

	for _, pack := range packs {
		manifestPath := pack[2]
		dir := path.Dir(manifestPath)
		raw, err := fs.ReadFile(Content, manifestPath)
		if err != nil {
			t.Fatalf("read %s: %v", manifestPath, err)
		}
		type sound struct {
			Src json.RawMessage `json:"src"`
		}
		var manifest struct {
			Schema int              `json:"schema"`
			Beds   []sound          `json:"beds"`
			Random []sound          `json:"random"`
			Events map[string]sound `json:"events"`
			Music  struct {
				Tracks []sound `json:"tracks"`
			} `json:"music"`
			License string `json:"license"`
			Files   map[string]struct {
				Bytes  int    `json:"bytes"`
				SHA256 string `json:"sha256"`
			} `json:"files"`
		}
		if err := json.Unmarshal(raw, &manifest); err != nil {
			t.Fatalf("parse %s: %v", manifestPath, err)
		}
		if manifest.Schema != 1 {
			t.Fatalf("%s: schema %d, want 1", manifestPath, manifest.Schema)
		}

		sounds := append(append(append([]sound{}, manifest.Beds...), manifest.Random...), manifest.Music.Tracks...)
		for _, event := range manifest.Events {
			sounds = append(sounds, event)
		}
		referenced := 0
		for _, entry := range sounds {
			var names []string
			var one string
			if json.Unmarshal(entry.Src, &one) == nil {
				names = []string{one}
			} else if err := json.Unmarshal(entry.Src, &names); err != nil {
				t.Fatalf("%s: unreadable src %s", manifestPath, entry.Src)
			}
			for _, name := range names {
				referenced++
				if _, ok := manifest.Files[name]; !ok {
					t.Errorf("%s: %s has no entry in files", manifestPath, name)
				}
			}
		}
		if referenced == 0 {
			t.Fatalf("%s references no sound", manifestPath)
		}

		total := 0
		for name, want := range manifest.Files {
			data, err := fs.ReadFile(Content, path.Join(dir, name))
			if err != nil {
				t.Errorf("%s: %v", name, err)
				continue
			}
			total += len(data)
			sum := sha256.Sum256(data)
			if len(data) != want.Bytes || hex.EncodeToString(sum[:]) != want.SHA256 {
				t.Errorf("%s: size or SHA-256 differs from the manifest", name)
			}
		}
		if total > 9_500_000 {
			t.Errorf("%s: %d bytes of audio, budget is 9.5 MB", dir, total)
		}
		license, err := fs.ReadFile(Content, path.Join(dir, manifest.License))
		if err != nil || !strings.Contains(string(license), "no third-party recordings") {
			t.Errorf("%s: missing licence note (%v)", dir, err)
		}
	}

	index := readDesktopAssetText(t, "index.html")
	button, picker := strings.Index(index, `id="chat-soundscape-btn"`), strings.Index(index, `id="chat-theme-picker"`)
	if button < 0 || picker < 0 || button > picker {
		t.Error("index.html: the soundscape button belongs left of the theme picker")
	}
}
