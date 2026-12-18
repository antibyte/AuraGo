package wbapp

import (
	"archive/zip"
	"bytes"
	"encoding/json"
	"fmt"
	"testing"

	"aurago/internal/wasbas/models"
)

// dummyModels swaps ModelLookup for a two-entry catalogue. Tests that use it
// must not run in parallel.
func dummyModels(t *testing.T) (needle, whistle []byte) {
	t.Helper()
	needle, whistle = make([]byte, 64), make([]byte, 32)
	for i := range needle {
		needle[i] = byte(i*7 + 1)
	}
	for i := range whistle {
		whistle[i] = byte(i*5 + 3)
	}
	pins := map[string]models.Model{
		"needle3": {Name: "needle3", Size: int64(len(needle)), SHA256: Digest(needle)},
		"whistle": {Name: "whistle", Size: int64(len(whistle)), SHA256: Digest(whistle)},
	}
	old := ModelLookup
	ModelLookup = func(name string) (models.Model, bool) { m, ok := pins[name]; return m, ok }
	t.Cleanup(func() { ModelLookup = old })
	return needle, whistle
}

func modelPage(native bool, list ...pageModel) []byte {
	raw, _ := json.Marshal(list)
	return []byte(fmt.Sprintf(`%s{"backend":%t,"native":%t,"assets":{},"scalar":{"wasm_b64":"AGFzbQEAAAA=","imports":[]},"models":%s}</script>`, packageMarker, !native, native, raw))
}

func pin(name string, data []byte, mode string) pageModel {
	return pageModel{Name: name, Size: int64(len(data)), SHA256: Digest(data), Mode: mode}
}

// handPack builds an archive like PackModels, but lets the test choose the
// method and extra entries of the model files.
func handPack(t *testing.T, page []byte, entries []handEntry, manifestFiles map[string]string) []byte {
	t.Helper()
	private, _ := json.Marshal(Definition{})
	files := map[string]string{"public/index.html": Digest(page), "private/app.json": Digest(private)}
	for k, v := range manifestFiles {
		files[k] = v
	}
	meta, _ := json.Marshal(manifest{1, files})
	var out bytes.Buffer
	w := zip.NewWriter(&out)
	all := append([]handEntry{{"manifest.json", meta, zip.Deflate}, {"public/index.html", page, zip.Deflate}, {"private/app.json", private, zip.Deflate}}, entries...)
	for _, e := range all {
		if err := zipEntry(w, e.name, 0600, e.data, e.method); err != nil {
			t.Fatal(err)
		}
	}
	if err := w.Close(); err != nil {
		t.Fatal(err)
	}
	return out.Bytes()
}

type handEntry struct {
	name   string
	data   []byte
	method uint16
}

func load(raw []byte) (*Package, error) { return LoadPackage(raw, Digest(raw)) }

func TestPackModels(t *testing.T) {
	needle, whistle := dummyModels(t)
	hostPage := modelPage(false, pin("needle3", needle, "host"))

	t.Run("round trip", func(t *testing.T) {
		raw, err := PackModels(hostPage, Definition{}, []ModelFile{{"needle3", needle}})
		if err != nil {
			t.Fatal(err)
		}
		p, err := load(raw)
		if err != nil {
			t.Fatal(err)
		}
		if !bytes.Equal(p.Models["needle3"], needle) || len(p.Models) != 1 {
			t.Fatal("model bytes differ")
		}
		z, _ := zip.NewReader(bytes.NewReader(raw), int64(len(raw)))
		for _, f := range z.File {
			if f.Name == "models/needle3.cact" && f.Method != zip.Store {
				t.Fatal("model entry is not stored")
			}
		}
	})
	t.Run("two models", func(t *testing.T) {
		page := modelPage(false, pin("needle3", needle, "host"), pin("whistle", whistle, "host"))
		raw, err := PackModels(page, Definition{}, []ModelFile{{"needle3", needle}, {"whistle", whistle}})
		if err != nil {
			t.Fatal(err)
		}
		if p, err := load(raw); err != nil || len(p.Models) != 2 {
			t.Fatal(err)
		}
	})
	t.Run("wrong hash", func(t *testing.T) {
		bad := append([]byte(nil), needle...)
		bad[3] ^= 1
		if _, err := PackModels(hostPage, Definition{}, []ModelFile{{"needle3", bad}}); err == nil {
			t.Fatal("flipped byte accepted")
		}
	})
	t.Run("wrong size", func(t *testing.T) {
		if _, err := PackModels(hostPage, Definition{}, []ModelFile{{"needle3", needle[:63]}}); err == nil {
			t.Fatal("short file accepted")
		}
	})
	t.Run("unknown name", func(t *testing.T) {
		if _, err := PackModels(hostPage, Definition{}, []ModelFile{{"evil", needle}}); err == nil {
			t.Fatal("unknown name accepted")
		}
	})
	t.Run("payload size differs from the pin", func(t *testing.T) {
		m := pin("needle3", needle, "host")
		m.Size++
		if _, err := PackModels(modelPage(false, m), Definition{}, []ModelFile{{"needle3", needle}}); err == nil {
			t.Fatal("payload with a wrong size accepted")
		}
	})
	t.Run("deflated entry", func(t *testing.T) {
		raw := handPack(t, hostPage, []handEntry{{"models/needle3.cact", needle, zip.Deflate}},
			map[string]string{"models/needle3.cact": Digest(needle)})
		if _, err := load(raw); err == nil {
			t.Fatal("compressed model accepted")
		}
		good := handPack(t, hostPage, []handEntry{{"models/needle3.cact", needle, zip.Store}},
			map[string]string{"models/needle3.cact": Digest(needle)})
		if _, err := load(good); err != nil {
			t.Fatalf("hand-built stored pack refused: %v", err)
		}
	})
	t.Run("entry bytes differ from the manifest", func(t *testing.T) {
		bad := append([]byte(nil), needle...)
		bad[0] ^= 1
		raw := handPack(t, hostPage, []handEntry{{"models/needle3.cact", bad, zip.Store}},
			map[string]string{"models/needle3.cact": Digest(needle)})
		if _, err := load(raw); err == nil {
			t.Fatal("changed model bytes accepted")
		}
	})
	t.Run("manifest lists a model that is not in the archive", func(t *testing.T) {
		raw := handPack(t, hostPage, nil, map[string]string{"models/needle3.cact": Digest(needle)})
		if _, err := load(raw); err == nil {
			t.Fatal("extra manifest entry accepted")
		}
	})
	t.Run("payload lists whistle but no file", func(t *testing.T) {
		page := modelPage(false, pin("needle3", needle, "host"), pin("whistle", whistle, "host"))
		if _, err := PackModels(page, Definition{}, []ModelFile{{"needle3", needle}}); err == nil {
			t.Fatal("missing file accepted")
		}
		raw := handPack(t, page, []handEntry{{"models/needle3.cact", needle, zip.Store}},
			map[string]string{"models/needle3.cact": Digest(needle)})
		if _, err := load(raw); err == nil {
			t.Fatal("pack without the listed file accepted")
		}
	})
	t.Run("file the payload does not list", func(t *testing.T) {
		raw := handPack(t, hostPage, []handEntry{{"models/needle3.cact", needle, zip.Store}, {"models/whistle.cact", whistle, zip.Store}},
			map[string]string{"models/needle3.cact": Digest(needle), "models/whistle.cact": Digest(whistle)})
		if _, err := load(raw); err == nil {
			t.Fatal("unlisted file accepted")
		}
	})
	t.Run("unknown and nested entries", func(t *testing.T) {
		for _, name := range []string{"models/evil.cact", "models/needle3.bin", "models/sub/needle3.cact"} {
			raw := handPack(t, hostPage, []handEntry{{name, needle, zip.Store}}, map[string]string{name: Digest(needle)})
			if _, err := load(raw); err == nil {
				t.Fatalf("%s accepted", name)
			}
		}
	})
	t.Run("duplicate entry", func(t *testing.T) {
		raw := handPack(t, hostPage, []handEntry{{"models/needle3.cact", needle, zip.Store}, {"models/needle3.cact", needle, zip.Store}},
			map[string]string{"models/needle3.cact": Digest(needle)})
		if _, err := load(raw); err == nil {
			t.Fatal("duplicate model entry accepted")
		}
	})
	t.Run("four model entries", func(t *testing.T) {
		raw := handPack(t, hostPage, []handEntry{
			{"models/needle3.cact", needle, zip.Store}, {"models/whistle.cact", whistle, zip.Store},
			{"models/mirage.cact", needle, zip.Store}, {"models/extra.cact", needle, zip.Store},
		}, map[string]string{"models/needle3.cact": Digest(needle)})
		if _, err := load(raw); err == nil {
			t.Fatal("four model entries accepted")
		}
		list := []pageModel{pin("needle3", needle, "host"), pin("whistle", whistle, "host"), pin("needle3", needle, "host"), pin("whistle", whistle, "host")}
		if _, err := PackModels(modelPage(false, list...), Definition{}, nil); err == nil {
			t.Fatal("four payload models accepted")
		}
	})
	t.Run("remote without files", func(t *testing.T) {
		raw, err := PackModels(modelPage(false, pin("needle3", needle, "remote")), Definition{}, nil)
		if err != nil {
			t.Fatal(err)
		}
		p, err := load(raw)
		if err != nil || len(p.Models) != 0 {
			t.Fatalf("remote pack: %v", err)
		}
	})
	t.Run("remote with a file", func(t *testing.T) {
		if _, err := PackModels(modelPage(false, pin("needle3", needle, "remote")), Definition{}, []ModelFile{{"needle3", needle}}); err == nil {
			t.Fatal("file for a remote model accepted")
		}
	})
	t.Run("mixed modes", func(t *testing.T) {
		page := modelPage(false, pin("needle3", needle, "host"), pin("whistle", whistle, "remote"))
		if _, err := PackModels(page, Definition{}, []ModelFile{{"needle3", needle}}); err == nil {
			t.Fatal("mixed modes accepted")
		}
	})
	t.Run("embed in a backend page", func(t *testing.T) {
		if _, err := PackModels(modelPage(false, pin("needle3", needle, "embed")), Definition{}, nil); err == nil {
			t.Fatal("embed accepted in a backend page")
		}
	})
	t.Run("duplicate payload names", func(t *testing.T) {
		page := modelPage(false, pin("needle3", needle, "remote"), pin("needle3", needle, "remote"))
		if _, err := PackModels(page, Definition{}, nil); err == nil {
			t.Fatal("duplicate names accepted")
		}
	})
	t.Run("pack without models", func(t *testing.T) {
		raw, err := Pack([]byte(packageMarker+`{"backend":true,"assets":{}}</script>`), Definition{})
		if err != nil {
			t.Fatal(err)
		}
		if p, err := load(raw); err != nil || len(p.Models) != 0 {
			t.Fatal(err)
		}
	})
}

func TestNativeModels(t *testing.T) {
	needle, _ := dummyModels(t)
	if _, err := NativeImports(modelPage(true, pin("needle3", needle, "embed"))); err != nil {
		t.Fatalf("native embed refused: %v", err)
	}
	for _, mode := range []string{"remote", "host", ""} {
		if _, err := NativeImports(modelPage(true, pin("needle3", needle, mode))); err == nil {
			t.Fatalf("native %q accepted", mode)
		}
	}
	if _, err := NativeImports(modelPage(true, pin("whistle", needle, "embed"))); err == nil {
		t.Fatal("native page with a wrong pin accepted")
	}
}
