// Package localasr owns the optional local Cohere Nano runtime.
package localasr

import (
	"archive/tar"
	"archive/zip"
	"compress/gzip"
	"context"
	_ "embed"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"os"
	"path/filepath"
	"runtime"
	"strings"

	"aurago/internal/config"
	"aurago/internal/fileutil"
	"aurago/internal/onnxrt"
)

const Version = "0.8.59"

//go:embed manifest.json
var manifest []byte

type pin struct {
	Name, SHA256 string
	Size         int64
}
type bundle struct {
	pin
	Files map[string]pin
}

var packages = func() map[string]bundle {
	var m map[string]bundle
	if err := json.Unmarshal(manifest, &m); err != nil {
		panic(err)
	}
	return m
}()
var model = onnxrt.AssetSpec{
	ID: "cohere-nano-q5-k", FileName: "nano-3382370e.gguf", Kind: onnxrt.AssetFile,
	URL:  "https://huggingface.co/cstr/cohere-transcribe-2.0-nano-GGUF/resolve/e6ea048e799a67d0d41085ccb48d72f34a6aaecb/cohere-transcribe-2-nano-q5_k.gguf",
	Size: 338856000, SHA256: "3382370e11f8bc6bf69e98873af20fc8fdb04f30bdc57521640f740405f5acbe",
}

var errVerify = errors.New("verification_failed")
var errUnsupported = errors.New("unsupported_platform")
var errDisk = errors.New("disk_space")

func runtimeKey(backend string) string {
	if runtime.GOOS == "darwin" && backend == "cpu" {
		backend = "metal"
	}
	return runtime.GOOS + "-" + runtime.GOARCH + "-" + backend
}
func backends(c config.LocalASRConfig) []string {
	var choices []string
	for _, b := range []string{"vulkan", "metal", "cpu"} {
		if b != c.Backend && !(b == "cpu" && c.CPUFallback) && !(c.Backend == "auto" && b != "cpu") {
			continue
		}
		if _, ok := packages[runtimeKey(b)]; ok {
			choices = append(choices, b)
		}
	}
	return choices
}
func runtimeDir(root, key string) string { return filepath.Join(root, "crispasr-"+Version+"-"+key) }
func modelPath(root string) string       { return filepath.Join(root, model.FileName) }
func valid(path string, p pin) bool {
	st, err := os.Lstat(path)
	return err == nil && st.Mode().IsRegular() && onnxrt.FileMatches(path, p.Size, p.SHA256)
}
func dirOK(dir string) bool { st, err := os.Lstat(dir); return err == nil && st.IsDir() }
func verified(dir string, b bundle) bool {
	if !dirOK(dir) {
		return false
	}
	items, e := os.ReadDir(dir)
	if e != nil || len(items) != len(b.Files) || len(items) == 0 {
		return false
	}
	for _, p := range b.Files {
		if !valid(filepath.Join(dir, p.Name), p) {
			return false
		}
	}
	return true
}
func runtimeSpec(b bundle) onnxrt.AssetSpec {
	return onnxrt.AssetSpec{ID: "crispasr-" + b.SHA256[:12], URL: "https://github.com/CrispStrobe/CrispASR/releases/download/v" + Version + "/" + b.Name, Size: b.Size, SHA256: b.SHA256, Kind: onnxrt.AssetFile, FileName: b.Name}
}

type Requirements struct {
	DownloadBytes  int64    `json:"download_bytes"`
	InstalledBytes int64    `json:"installed_bytes"`
	FreeBytes      int64    `json:"free_bytes"`
	Backends       []string `json:"backends"`
}

func requirements(dataDir string, c config.LocalASRConfig) Requirements {
	r := Requirements{DownloadBytes: model.Size, InstalledBytes: model.Size, Backends: backends(c)}
	seen := map[string]bool{}
	for _, backend := range r.Backends {
		key := runtimeKey(backend)
		if seen[key] {
			continue
		}
		seen[key] = true
		b := packages[key]
		r.DownloadBytes += b.Size
		r.InstalledBytes += b.Size
		for _, p := range b.Files {
			r.InstalledBytes += p.Size
		}
	}
	r.FreeBytes, _ = fileutil.FreeDiskBytes(dataDir)
	return r
}

func install(ctx context.Context, root string, c config.LocalASRConfig, progress func(onnxrt.DownloadStatus)) error {
	r := requirements(filepath.Dir(root), c)
	if len(r.Backends) == 0 {
		return errUnsupported
	}
	if err := os.MkdirAll(root, 0700); err != nil {
		return err
	}
	if !dirOK(root) {
		return errVerify
	}
	cache := onnxrt.NewAssetCache(root, "AuraGo-LocalASR/"+Version, progress)
	check := func(n int64) error {
		free, err := fileutil.FreeDiskBytes(root)
		if err != nil {
			return err
		}
		if free < n+(32<<20) {
			return errDisk
		}
		return nil
	}
	// Fail before the first network request when the whole selection
	// cannot fit. Count only missing files and the extraction staging area.
	var needed int64
	if !onnxrt.FileMatches(modelPath(root), model.Size, model.SHA256) {
		needed = model.Size
	}
	seen := map[string]bool{}
	for _, backend := range r.Backends {
		key := runtimeKey(backend)
		b := packages[key]
		if seen[key] || verified(runtimeDir(root, key), b) {
			continue
		}
		seen[key] = true
		if !valid(filepath.Join(root, b.Name), b.pin) {
			needed += b.Size
		}
		for _, p := range b.Files {
			needed += p.Size
		}
	}
	if needed > 0 {
		if err := check(needed); err != nil {
			return err
		}
	}
	ensure := func(spec onnxrt.AssetSpec, path string) error {
		if st, e := os.Lstat(path); e == nil && !st.Mode().IsRegular() {
			return errVerify
		}
		if !onnxrt.FileMatches(path, spec.Size, spec.SHA256) {
			if err := check(spec.Size); err != nil {
				return err
			}
		}
		return cache.EnsureFile(ctx, spec, path)
	}
	if err := ensure(model, modelPath(root)); err != nil {
		return err
	}
	for _, backend := range r.Backends {
		key := runtimeKey(backend)
		b := packages[key]
		dir := runtimeDir(root, key)
		if verified(dir, b) {
			continue
		}
		archive := filepath.Join(root, b.Name)
		if err := ensure(runtimeSpec(b), archive); err != nil {
			return err
		}
		var size int64
		for _, p := range b.Files {
			size += p.Size
		}
		if err := check(size); err != nil {
			return err
		}
		if err := extract(ctx, root, archive, dir, b); err != nil {
			return err
		}
	}
	return nil
}

// Archive paths only index the embedded manifest. Relative upstream SONAME
// symlinks are represented by pinned regular files under their loader names.
func extract(ctx context.Context, root, archive, dir string, b bundle) error {
	tmp, err := os.MkdirTemp(root, ".stage-")
	if err != nil {
		return err
	}
	defer os.RemoveAll(tmp)
	copyEntry := func(name string, size int64, reader io.Reader) error {
		if err := ctx.Err(); err != nil {
			return err
		}
		p, ok := b.Files[name]
		if !ok {
			return nil
		}
		if filepath.Base(p.Name) != p.Name || size != p.Size {
			return errVerify
		}
		f, err := os.OpenFile(filepath.Join(tmp, p.Name), os.O_CREATE|os.O_WRONLY|os.O_EXCL, 0600)
		if err != nil {
			return err
		}
		_, err = io.CopyN(f, reader, p.Size)
		ce := f.Close()
		if err != nil {
			return err
		}
		return ce
	}
	if strings.HasSuffix(b.Name, ".zip") {
		z, err := zip.OpenReader(archive)
		if err != nil {
			return err
		}
		defer z.Close()
		for _, f := range z.File {
			if _, ok := b.Files[f.Name]; !ok {
				continue
			}
			if !f.Mode().IsRegular() {
				return errVerify
			}
			rd, err := f.Open()
			if err != nil {
				return err
			}
			err = copyEntry(f.Name, int64(f.UncompressedSize64), rd)
			rd.Close()
			if err != nil {
				return err
			}
		}
	} else {
		f, err := os.Open(archive)
		if err != nil {
			return err
		}
		defer f.Close()
		gz, err := gzip.NewReader(f)
		if err != nil {
			return err
		}
		defer gz.Close()
		tr := tar.NewReader(gz)
		for {
			h, err := tr.Next()
			if err == io.EOF {
				break
			}
			if err != nil {
				return err
			}
			if h.Typeflag == tar.TypeReg {
				if err := copyEntry(h.Name, h.Size, tr); err != nil {
					return err
				}
			}
		}
	}
	if !verified(tmp, b) {
		return errVerify
	}
	if err := ctx.Err(); err != nil {
		return err
	}
	if _, err := os.Lstat(dir); os.IsNotExist(err) {
		return os.Rename(tmp, dir)
	}
	if !dirOK(dir) {
		return errVerify
	}
	old := tmp + ".previous"
	if err := os.Rename(dir, old); err != nil {
		return err
	}
	if err := os.Rename(tmp, dir); err != nil {
		return fmt.Errorf("publish runtime: %w", errors.Join(err, os.Rename(old, dir)))
	}
	return os.RemoveAll(old)
}
