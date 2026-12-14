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
	"strings"
)

const MaxPage = 128 << 20
const MaxArchive = 152 << 20
const packageMarker = `<script type="application/json" id="package">`

type Package struct {
	Definition
	Page   []byte
	Assets map[string][]byte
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
	return &payload, nil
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
func Pack(page []byte, d Definition) ([]byte, error) {
	if _, e := checkPage(page); e != nil {
		return nil, e
	}
	private, e := json.Marshal(d)
	if e != nil || len(private) > 12<<20 {
		return nil, denied
	}
	m := manifest{1, map[string]string{"public/index.html": Digest(page), "private/app.json": Digest(private)}}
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
	if e = w.Close(); e != nil {
		return nil, e
	}
	return out.Bytes(), nil
}
func LoadPackage(data []byte, expected string) (*Package, error) {
	if len(data) > MaxArchive || expected == "" || Digest(data) != expected {
		return nil, fmt.Errorf("package SHA-256 mismatch")
	}
	archive, e := zip.NewReader(bytes.NewReader(data), int64(len(data)))
	if e != nil || len(archive.File) != 3 {
		return nil, denied
	}
	entries := map[string][]byte{}
	limits := map[string]int{"manifest.json": 4096, "public/index.html": MaxPage, "private/app.json": 12 << 20}
	for _, f := range archive.File {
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
	if json.Unmarshal(entries["manifest.json"], &m) != nil || m.Version != 1 || len(m.Files) != 2 {
		return nil, denied
	}
	for _, p := range []string{"public/index.html", "private/app.json"} {
		if Digest(entries[p]) != m.Files[p] {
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
	p.Assets, e = checkPage(p.Page)
	return p, e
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
