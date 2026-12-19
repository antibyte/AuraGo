package wbapp

import (
	"archive/zip"
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/json"
	"fmt"
	"io"
	"os"
	"path"
	"sort"
	"strings"

	"aurago/internal/wasbas/models"
)

const MaxPage = 128 << 20
const MaxArchive = 232 << 20
const packageMarker = `<script type="application/json" id="package">`

// ModelLookup finds a pinned AI model by its catalogue name. Tests replace it
// with a dummy catalogue; do not call t.Parallel in such tests.
var ModelLookup = models.Lookup

// ModelFile is one AI model file to pack as a stored models/<name>.cact entry.
type ModelFile struct {
	Name string
	Data []byte
}

type pageModel struct {
	Name   string `json:"name"`
	Size   int64  `json:"size"`
	SHA256 string `json:"sha256"`
	Mode   string `json:"mode"`
}

type Package struct {
	Definition
	Page   []byte
	Assets map[string][]byte
	// Models holds the verified model files of the pack. Each value is a
	// zero-copy subslice of the archive.
	Models map[string][]byte
	Hash   string
}
type manifest struct {
	Version int               `json:"version"`
	Files   map[string]string `json:"files"`
}

func Digest(data []byte) string { return fmt.Sprintf("%x", sha256.Sum256(data)) }

type pagePayload struct {
	Backend bool              `json:"backend"`
	Native  bool              `json:"native"`
	Assets  map[string][]byte `json:"assets"`
	Models  []pageModel       `json:"models"`
	Scalar  struct {
		Wasm    []byte   `json:"wasm_b64"`
		Imports []string `json:"imports"`
	} `json:"scalar"`
}

func checkPage(page []byte) (map[string][]byte, error) {
	payload, err := parsePage(page, false)
	if err != nil {
		return nil, err
	}
	return payload.Assets, nil
}

// NativeImports checks the offline player envelope and asset budgets. The page
// remains untrusted application content, never a source of host privileges.
func NativeImports(page []byte) ([]string, error) {
	payload, err := parsePage(page, true)
	if err != nil || !bytes.HasPrefix(payload.Scalar.Wasm, []byte("\x00asm\x01\x00\x00\x00")) {
		return nil, denied
	}
	return payload.Scalar.Imports, nil
}

func parsePage(page []byte, native bool) (*pagePayload, error) {
	if len(page) == 0 || len(page) > MaxPage {
		return nil, denied
	}
	_, after, ok := bytes.Cut(page, []byte(packageMarker))
	if !ok {
		return nil, denied
	}
	raw, _, ok := bytes.Cut(after, []byte("</script>"))
	if !ok {
		return nil, denied
	}
	var payload pagePayload
	if json.Unmarshal(raw, &payload) != nil || payload.Backend == native || payload.Native != native || len(payload.Assets) > 4096 {
		return nil, denied
	}
	n := 0
	for k, b := range payload.Assets {
		n += len(b)
		if !strings.HasPrefix(k, "assets/") || !local(k) || strings.EqualFold(path.Base(k), "wasbas.json") || len(b) > 16<<20 || n > 64<<20 {
			return nil, denied
		}
		switch strings.ToLower(path.Ext(k)) {
		case ".bas", ".sqlite", ".db", ".sqlite3", ".wbpack", ".pem", ".key":
			return nil, denied
		}
	}
	if payload.Assets == nil {
		payload.Assets = map[string][]byte{}
	}
	if checkModels(payload.Models, native) != nil {
		return nil, denied
	}
	return &payload, nil
}

// checkModels validates the model list of a page payload against the pins:
// at most three catalogue models, unique, with the pinned size and SHA-256 and
// one shared mode (native pages embed, backend pages use remote or host).
func checkModels(list []pageModel, native bool) error {
	if len(list) > 3 {
		return denied
	}
	seen := map[string]bool{}
	for _, m := range list {
		pin, ok := ModelLookup(m.Name)
		if !ok || seen[m.Name] || m.Size != pin.Size || m.SHA256 != pin.SHA256 || m.Mode != list[0].Mode {
			return denied
		}
		seen[m.Name] = true
		if native && m.Mode != "embed" || !native && m.Mode != "remote" && m.Mode != "host" {
			return denied
		}
	}
	return nil
}

// matchModels requires that the payload models in mode host and the packed
// files are the same set, and that every file has the pinned size and digest.
func matchModels(list []pageModel, files []ModelFile) error {
	host := map[string]bool{}
	for _, m := range list {
		if m.Mode == "host" {
			host[m.Name] = true
		}
	}
	seen := map[string]bool{}
	for _, f := range files {
		pin, ok := ModelLookup(f.Name)
		if !ok || seen[f.Name] || !host[f.Name] || int64(len(f.Data)) != pin.Size || Digest(f.Data) != pin.SHA256 {
			return denied
		}
		seen[f.Name] = true
	}
	if len(seen) != len(host) {
		return denied
	}
	return nil
}
func zipEntry(w *zip.Writer, name string, mode os.FileMode, b []byte, method uint16) error {
	h := &zip.FileHeader{Name: name, Method: method}
	h.SetMode(mode)
	f, e := w.CreateHeader(h)
	if e != nil {
		return e
	}
	_, e = f.Write(b)
	return e
}
func Pack(page []byte, d Definition) ([]byte, error) { return PackModels(page, d, nil) }

// PackModels packs a backend page, its private definition and up to three
// verified AI model files as stored models/<name>.cact entries.
func PackModels(page []byte, d Definition, files []ModelFile) ([]byte, error) {
	payload, e := parsePage(page, false)
	if e != nil || matchModels(payload.Models, files) != nil {
		return nil, denied
	}
	private, e := json.Marshal(d)
	if e != nil || len(private) > 12<<20 {
		return nil, denied
	}
	m := manifest{1, map[string]string{"public/index.html": Digest(page), "private/app.json": Digest(private)}}
	for _, f := range files {
		m.Files["models/"+f.Name+".cact"] = Digest(f.Data)
	}
	meta, _ := json.Marshal(m)
	var out bytes.Buffer
	w := zip.NewWriter(&out)
	for _, entry := range []struct {
		name    string
		content []byte
	}{{"manifest.json", meta}, {"public/index.html", page}, {"private/app.json", private}} {
		if e = zipEntry(w, entry.name, 0600, entry.content, zip.Deflate); e != nil {
			return nil, e
		}
	}
	for _, f := range files {
		if e = zipEntry(w, "models/"+f.Name+".cact", 0600, f.Data, zip.Store); e != nil {
			return nil, e
		}
	}
	if e = w.Close(); e != nil {
		return nil, e
	}
	return out.Bytes(), nil
}
func LoadPackage(data []byte, expected string) (*Package, error) {
	if len(data) > MaxArchive {
		return nil, fmt.Errorf("package too large: %d bytes, the limit is %d bytes", len(data), MaxArchive)
	}
	if expected == "" || Digest(data) != expected {
		return nil, fmt.Errorf("package SHA-256 mismatch")
	}
	archive, e := zip.NewReader(bytes.NewReader(data), int64(len(data)))
	if e != nil || len(archive.File) < 3 || len(archive.File) > 6 {
		return nil, denied
	}
	entries := map[string][]byte{}
	limits := map[string]int{"manifest.json": 4096, "public/index.html": MaxPage, "private/app.json": 12 << 20}
	mods := map[string][]byte{}
	for _, f := range archive.File {
		if strings.HasPrefix(f.Name, "models/") {
			name := strings.TrimSuffix(strings.TrimPrefix(f.Name, "models/"), ".cact")
			pin, ok := ModelLookup(name)
			if !ok || f.Name != "models/"+name+".cact" || mods[name] != nil || f.Method != zip.Store || !f.Mode().IsRegular() ||
				f.UncompressedSize64 != uint64(pin.Size) || f.CompressedSize64 != uint64(pin.Size) {
				return nil, denied
			}
			off, e := f.DataOffset()
			if e != nil || off < 0 || off+pin.Size > int64(len(data)) {
				return nil, denied
			}
			mods[name] = data[off : off+pin.Size : off+pin.Size]
			continue
		}
		n := limits[f.Name]
		if n == 0 || !f.Mode().IsRegular() || f.UncompressedSize64 > uint64(n) {
			return nil, denied
		}
		delete(limits, f.Name)
		reader, e := f.Open()
		if e != nil {
			return nil, e
		}
		raw, e := io.ReadAll(io.LimitReader(reader, int64(n)+1))
		reader.Close()
		if e != nil || len(raw) > n {
			return nil, denied
		}
		entries[f.Name] = raw
	}
	var m manifest
	if json.Unmarshal(entries["manifest.json"], &m) != nil || m.Version != 1 || len(m.Files) != 2+len(mods) {
		return nil, denied
	}
	for _, p := range []string{"public/index.html", "private/app.json"} {
		if Digest(entries[p]) != m.Files[p] {
			return nil, denied
		}
	}
	for name, b := range mods {
		pin, _ := ModelLookup(name)
		if d := Digest(b); d != m.Files["models/"+name+".cact"] || d != pin.SHA256 {
			return nil, denied
		}
	}
	p := &Package{Page: entries["public/index.html"], Hash: expected}
	if json.Unmarshal(entries["private/app.json"], &p.Definition) != nil || p.Schema.Validate() != nil {
		return nil, denied
	}
	if len(p.Actions) > 16 {
		return nil, denied
	}
	for name, a := range p.Actions {
		if !ValidID(name) || a.Source != "" || a.Function != "" || !a.validGrants() || !a.Verify(context.Background()) {
			return nil, denied
		}
	}
	payload, e := parsePage(p.Page, false)
	if e != nil {
		return nil, e
	}
	names := make([]string, 0, len(mods))
	for name := range mods {
		names = append(names, name)
	}
	sort.Strings(names)
	files := make([]ModelFile, 0, len(names))
	for _, name := range names {
		files = append(files, ModelFile{name, mods[name]})
	}
	if matchModels(payload.Models, files) != nil {
		return nil, denied
	}
	p.Assets = payload.Assets
	p.Models = mods
	return p, nil
}
func Download(out io.Writer, windows bool, binary, archive []byte) error {
	name := "wasbas-server"
	if windows {
		name += ".exe"
	}
	w := zip.NewWriter(out)
	if e := zipEntry(w, name, 0755, binary, zip.Deflate); e != nil {
		return e
	}
	if e := zipEntry(w, "app.wbpack", 0644, archive, zip.Store); e != nil {
		return e
	}
	return w.Close()
}
