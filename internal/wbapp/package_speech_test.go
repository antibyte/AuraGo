package wbapp

import (
	"archive/zip"
	"bytes"
	"encoding/json"
	"fmt"
	"strings"
	"testing"

	"aurago/internal/phonon"
)

// speechStandIns swaps the Phonon pins for tiny stand-ins (three model files,
// two voices) and returns their bytes by entry name. Tests that use it must not
// run in parallel.
func speechStandIns(t *testing.T) map[string][]byte {
	t.Helper()
	data := map[string][]byte{
		"model.q8.gguf":           bytes.Repeat([]byte{1, 2, 3}, 32),
		"tokenizer.json":          []byte(`{"t":1}`),
		"config.json":             []byte(`{"c":2}`),
		"voices/zoey.safetensors": bytes.Repeat([]byte{4}, 40),
		"voices/max.safetensors":  bytes.Repeat([]byte{5}, 41),
	}
	voices := map[string]phonon.Voice{
		"zoey": {ID: "zoey", Name: "Zoey", Language: "en", Size: 40, SHA256: Digest(data["voices/zoey.safetensors"])},
		"max":  {ID: "max", Name: "Max", Language: "de", Size: 41, SHA256: Digest(data["voices/max.safetensors"])},
	}
	oldFiles, oldLookup := SpeechModelFiles, SpeechVoiceLookup
	t.Cleanup(func() { SpeechModelFiles, SpeechVoiceLookup = oldFiles, oldLookup })
	SpeechModelFiles = func() []phonon.File {
		out := []phonon.File{}
		for _, name := range []string{"model.q8.gguf", "tokenizer.json", "config.json"} {
			out = append(out, phonon.File{Name: name, Size: int64(len(data[name])), SHA256: Digest(data[name])})
		}
		return out
	}
	SpeechVoiceLookup = func(id string) (phonon.Voice, bool) {
		v, ok := voices[id]
		return v, ok
	}
	return data
}

// speechPage builds a page whose payload carries data.speech in mode for the
// given voices.
func speechPage(native bool, mode string, ids ...string) []byte {
	s := pageSpeech{Mode: mode}
	for _, f := range SpeechModelFiles() {
		s.Files = append(s.Files, speechPin{f.Name, f.Size, f.SHA256})
	}
	for _, id := range ids {
		v, _ := SpeechVoiceLookup(id)
		s.Voices = append(s.Voices, speechVoice{v.ID, v.Name, v.Language, v.Size, v.SHA256})
	}
	raw, _ := json.Marshal(s)
	return []byte(fmt.Sprintf(`%s{"backend":%t,"native":%t,"assets":{},"scalar":{"wasm_b64":"AGFzbQEAAAA=","imports":[]},"speech":%s}</script>`,
		packageMarker, !native, native, raw))
}

func speechFiles(data map[string][]byte, names ...string) []SpeechFile {
	out := []SpeechFile{}
	for _, name := range names {
		out = append(out, SpeechFile{name, data[name]})
	}
	return out
}

func TestPackSpeech(t *testing.T) {
	data := speechStandIns(t)
	all := []string{"model.q8.gguf", "tokenizer.json", "config.json", "voices/zoey.safetensors", "voices/max.safetensors"}
	page := speechPage(false, "host", "zoey", "max")

	t.Run("round trip", func(t *testing.T) {
		raw, err := PackApp(page, Definition{}, nil, speechFiles(data, all...))
		if err != nil {
			t.Fatal(err)
		}
		p, err := load(raw)
		if err != nil {
			t.Fatal(err)
		}
		if len(p.Speech) != len(all) {
			t.Fatalf("%d speech entries, want %d", len(p.Speech), len(all))
		}
		for _, name := range all {
			if !bytes.Equal(p.Speech[name], data[name]) {
				t.Fatalf("%s differs", name)
			}
		}
		z, _ := zip.NewReader(bytes.NewReader(raw), int64(len(raw)))
		for _, f := range z.File {
			if strings.HasPrefix(f.Name, "speech/") && f.Method != zip.Store {
				t.Fatalf("%s is not stored", f.Name)
			}
		}
	})
	t.Run("pack refuses a flipped byte and a missing voice", func(t *testing.T) {
		bad := speechFiles(data, all...)
		bad[3].Data = append([]byte(nil), bad[3].Data...)
		bad[3].Data[0] ^= 1
		if _, err := PackApp(page, Definition{}, nil, bad); err == nil {
			t.Fatal("changed voice accepted")
		}
		if _, err := PackApp(page, Definition{}, nil, speechFiles(data, all[:4]...)); err == nil {
			t.Fatal("pack without a listed voice accepted")
		}
	})
	t.Run("load refuses an entry that differs from the manifest", func(t *testing.T) {
		build := func(changed bool) []byte {
			entries := []handEntry{}
			digests := map[string]string{}
			for _, name := range all {
				b := data[name]
				digests["speech/"+name] = Digest(b)
				if changed && name == "config.json" {
					b = []byte(`{"c":3}`)
				}
				entries = append(entries, handEntry{"speech/" + name, b, zip.Store})
			}
			return handPack(t, page, entries, digests)
		}
		if _, err := load(build(false)); err != nil {
			t.Fatalf("hand-built speech pack refused: %v", err)
		}
		if _, err := load(build(true)); err == nil {
			t.Fatal("changed speech entry accepted")
		}
	})
	t.Run("native pages embed listed voices", func(t *testing.T) {
		if _, err := NativeImports(speechPage(true, "embed", "zoey")); err != nil {
			t.Fatalf("native embed refused: %v", err)
		}
		for _, bad := range [][]byte{speechPage(true, "host", "zoey"), speechPage(true, "embed"), speechPage(true, "embed", "zoey", "zoey")} {
			if _, err := NativeImports(bad); err == nil {
				t.Fatal("bad native speech accepted")
			}
		}
	})
}
