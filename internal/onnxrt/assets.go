// Package onnxrt is AuraGo's shared ONNX Runtime layer: a purego binding to
// the ONNX Runtime C API, a verified cache for pinned runtime and model
// downloads, and helpers for the isolated worker processes that load them.
// internal/embeddings and internal/persondetect build on it.
package onnxrt

import (
	"archive/tar"
	"archive/zip"
	"compress/gzip"
	"context"
	"crypto/rand"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"os"
	"path"
	"path/filepath"
	"regexp"
	"strings"
	"time"

	"aurago/internal/fileutil"

	"github.com/gofrs/flock"
)

// AssetKind describes how a pinned download is stored and unpacked.
type AssetKind string

const (
	AssetFile    AssetKind = "file"
	AssetZip     AssetKind = "zip"
	AssetTarGzip AssetKind = "tar.gz"
	// AssetWheel is a Python wheel (a zip file). Only Members are extracted,
	// flattened to their base names.
	AssetWheel AssetKind = "wheel"
)

// AssetSpec pins one download by HTTPS URL, size and SHA-256.
type AssetSpec struct {
	ID, URL  string
	Size     int64
	SHA256   string
	Kind     AssetKind
	FileName string
	Members  []string // AssetWheel only
}

// DownloadStatus is safe to expose through status APIs.
type DownloadStatus struct {
	Asset      string  `json:"asset,omitempty"`
	Downloaded int64   `json:"downloaded"`
	Total      int64   `json:"total"`
	Percent    float64 `json:"percent"`
}

// AssetCache downloads pinned assets below root. The process lock
// <root>/.download.lock serializes downloads across AuraGo processes and the
// features that share the root.
type AssetCache struct {
	root       string
	client     *http.Client
	userAgent  string
	onProgress func(DownloadStatus)
}

const runtimeManifestVersion = 1

type runtimeManifestFile struct {
	Path   string `json:"path"`
	Size   int64  `json:"size"`
	SHA256 string `json:"sha256"`
}

type runtimeCompleteManifest struct {
	Version int                   `json:"version"`
	Asset   string                `json:"asset"`
	SHA256  string                `json:"sha256"`
	Size    int64                 `json:"size"`
	Files   []runtimeManifestFile `json:"files"`
}

// NewAssetCache returns a cache rooted at root. userAgent is sent with every
// download; onProgress (optional) receives throttled download progress.
func NewAssetCache(root, userAgent string, onProgress func(DownloadStatus)) *AssetCache {
	if strings.TrimSpace(userAgent) == "" {
		userAgent = "AuraGo"
	}
	return &AssetCache{
		root: root,
		client: &http.Client{
			Timeout: 30 * time.Minute,
			CheckRedirect: func(request *http.Request, via []*http.Request) error {
				if len(via) >= 10 {
					return fmt.Errorf("too many redirects")
				}
				if request.URL.Scheme != "https" {
					return fmt.Errorf("refusing non-HTTPS redirect to %s", request.URL.Redacted())
				}
				return nil
			},
		},
		userAgent:  userAgent,
		onProgress: onProgress,
	}
}

// Root is the cache root directory.
func (c *AssetCache) Root() string {
	return c.root
}

// EnsureFile makes destination a verified copy of spec. A cached file that
// matches size and SHA-256 is reused without network access.
func (c *AssetCache) EnsureFile(ctx context.Context, spec AssetSpec, destination string) error {
	return c.withProcessLock(ctx, func() error {
		return c.ensureFileUnlocked(ctx, spec, destination)
	})
}

// EnsureRuntime downloads the archive of spec into <root>/downloads and
// unpacks it into <root>/runtimes/<id>. The .complete.json manifest lists
// every extracted file; a tampered, missing or unexpected file triggers a
// fresh extraction from the verified archive.
func (c *AssetCache) EnsureRuntime(ctx context.Context, spec AssetSpec) (string, error) {
	if spec.ID == "" {
		return "", fmt.Errorf("runtime asset is not available for this platform")
	}
	if err := validateRuntimeArchiveKind(spec); err != nil {
		return "", err
	}
	target := RuntimeDir(c.root, spec)
	runtimesRoot := filepath.Join(c.root, "runtimes")
	err := c.withProcessLock(ctx, func() error {
		archivePath := ArchivePath(c.root, spec)
		if err := c.ensureFileUnlocked(ctx, spec, archivePath); err != nil {
			return err
		}
		if runtimeManifestMatchesContext(ctx, target, spec) {
			return nil
		}
		if err := ctx.Err(); err != nil {
			return err
		}

		if err := SafeRemoveAll(runtimesRoot, target); err != nil {
			return fmt.Errorf("clear incomplete runtime target: %w", err)
		}
		suffix, err := randomSuffix()
		if err != nil {
			return err
		}
		tempTarget := target + ".tmp-" + suffix
		if err := SafeRemoveAll(runtimesRoot, tempTarget); err != nil {
			return fmt.Errorf("clear runtime extraction temp: %w", err)
		}
		if err := os.MkdirAll(tempTarget, 0o750); err != nil {
			return fmt.Errorf("create runtime extraction target: %w", err)
		}
		cleanup := true
		defer func() {
			if cleanup {
				_ = SafeRemoveAll(runtimesRoot, tempTarget)
			}
		}()

		if err := extractRuntimeArchiveContext(ctx, spec, archivePath, tempTarget); err != nil {
			return fmt.Errorf("extract runtime %s: %w", spec.ID, err)
		}
		files, err := buildRuntimeFileManifestContext(ctx, tempTarget)
		if err != nil {
			return fmt.Errorf("inventory runtime %s: %w", spec.ID, err)
		}
		marker := runtimeCompleteManifest{
			Version: runtimeManifestVersion,
			Asset:   spec.ID,
			SHA256:  spec.SHA256,
			Size:    spec.Size,
			Files:   files,
		}
		raw, err := json.Marshal(marker)
		if err != nil {
			return fmt.Errorf("marshal runtime marker: %w", err)
		}
		if err := os.WriteFile(filepath.Join(tempTarget, ".complete.json"), raw, 0o600); err != nil {
			return fmt.Errorf("write runtime marker: %w", err)
		}
		if err := fileutil.RenameContext(ctx, tempTarget, target); err != nil {
			return fmt.Errorf("activate runtime directory: %w", err)
		}
		cleanup = false
		return nil
	})
	if err != nil {
		return "", err
	}
	return target, nil
}

// RuntimeDir is <root>/runtimes/<id>.
func RuntimeDir(root string, spec AssetSpec) string {
	return filepath.Join(root, "runtimes", spec.ID)
}

// ArchivePath is <root>/downloads/<id><suffix>, the verified archive of a
// runtime asset (.zip, .tar.gz, .whl; .bin for anything else).
func ArchivePath(root string, spec AssetSpec) string {
	return filepath.Join(root, "downloads", spec.ID+archiveSuffix(spec.Kind))
}

// validateRuntimeArchiveKind rejects, before anything is downloaded, the
// archive kinds extractRuntimeArchive cannot unpack. Keep both in sync.
func validateRuntimeArchiveKind(spec AssetSpec) error {
	switch spec.Kind {
	case AssetZip, AssetTarGzip, AssetWheel:
		return nil
	default:
		return fmt.Errorf("runtime asset %s has unsupported archive kind %q", spec.ID, spec.Kind)
	}
}

func extractRuntimeArchive(spec AssetSpec, archivePath, target string) error {
	return extractRuntimeArchiveContext(context.Background(), spec, archivePath, target)
}

func extractRuntimeArchiveContext(ctx context.Context, spec AssetSpec, archivePath, target string) error {
	switch spec.Kind {
	case AssetZip:
		return extractZipSecureContext(ctx, archivePath, target)
	case AssetTarGzip:
		return extractTarGzipSecureContext(ctx, archivePath, target)
	case AssetWheel:
		return extractWheelMembers(archivePath, target, spec.Members)
	default:
		return fmt.Errorf("runtime asset %s has unsupported archive kind %q", spec.ID, spec.Kind)
	}
}

func (c *AssetCache) withProcessLock(ctx context.Context, operation func() error) error {
	if err := os.MkdirAll(c.root, 0o750); err != nil {
		return fmt.Errorf("create asset cache: %w", err)
	}
	lock := flock.New(filepath.Join(c.root, ".download.lock"))
	locked, err := lock.TryLockContext(ctx, 250*time.Millisecond)
	if err != nil {
		return fmt.Errorf("lock asset cache: %w", err)
	}
	if !locked {
		return fmt.Errorf("lock asset cache: %w", ctx.Err())
	}
	defer func() {
		_ = lock.Unlock()
	}()
	return operation()
}

func (c *AssetCache) ensureFileUnlocked(ctx context.Context, spec AssetSpec, destination string) error {
	if err := ValidateAssetSpec(spec); err != nil {
		return err
	}
	if fileMatchesContext(ctx, destination, spec.Size, spec.SHA256) {
		if c.onProgress != nil {
			c.onProgress(DownloadStatus{Asset: spec.ID, Downloaded: spec.Size, Total: spec.Size, Percent: 100})
		}
		return nil
	}
	if err := ctx.Err(); err != nil {
		return err
	}
	if err := os.MkdirAll(filepath.Dir(destination), 0o750); err != nil {
		return fmt.Errorf("create asset directory: %w", err)
	}
	partPath := destination + ".part"
	if err := os.Remove(partPath); err != nil && !os.IsNotExist(err) {
		return fmt.Errorf("clear partial asset: %w", err)
	}

	request, err := http.NewRequestWithContext(ctx, http.MethodGet, spec.URL, nil)
	if err != nil {
		return fmt.Errorf("create asset request: %w", err)
	}
	request.Header.Set("User-Agent", c.userAgent)
	response, err := c.client.Do(request)
	if err != nil {
		return fmt.Errorf("download %s: %w", spec.ID, err)
	}
	defer response.Body.Close()
	if response.StatusCode != http.StatusOK {
		return fmt.Errorf("download %s: unexpected HTTP status %s", spec.ID, response.Status)
	}
	if response.ContentLength >= 0 && response.ContentLength != spec.Size {
		return fmt.Errorf("download %s: content length %d, want %d", spec.ID, response.ContentLength, spec.Size)
	}

	file, err := os.OpenFile(partPath, os.O_CREATE|os.O_EXCL|os.O_WRONLY, 0o600)
	if err != nil {
		return fmt.Errorf("create partial asset: %w", err)
	}
	progress := &progressWriter{asset: spec.ID, total: spec.Size, callback: c.onProgress}
	hash := sha256.New()
	limited := io.LimitReader(response.Body, spec.Size+1)
	written, copyErr := io.Copy(io.MultiWriter(file, hash, progress), limited)
	closeErr := file.Close()
	if copyErr != nil {
		_ = os.Remove(partPath)
		return fmt.Errorf("download %s: %w", spec.ID, copyErr)
	}
	if closeErr != nil {
		_ = os.Remove(partPath)
		return fmt.Errorf("close %s partial file: %w", spec.ID, closeErr)
	}
	if written != spec.Size {
		_ = os.Remove(partPath)
		return fmt.Errorf("download %s: received %d bytes, want %d", spec.ID, written, spec.Size)
	}
	actualHash := hex.EncodeToString(hash.Sum(nil))
	if !strings.EqualFold(actualHash, spec.SHA256) {
		_ = os.Remove(partPath)
		return fmt.Errorf("download %s: SHA-256 %s, want %s", spec.ID, actualHash, spec.SHA256)
	}
	if err := fileutil.RenameContext(ctx, partPath, destination); err != nil {
		_ = os.Remove(partPath)
		return fmt.Errorf("activate downloaded asset: %w", err)
	}
	return nil
}

// assetIDPattern keeps asset IDs safe as single path components: RuntimeDir
// and ArchivePath join them below the cache root. It also rules out "." and
// "..", spaces, and a trailing "." because Windows strips trailing dots and
// spaces from path components ("a." and "a" would share one runtime
// directory). Rejecting a trailing "-" or "_" is merely conservative.
var assetIDPattern = regexp.MustCompile(`^[a-z0-9](?:[a-z0-9._-]*[a-z0-9])?$`)

// ValidateAssetSpec requires an ID that is a safe path component, an
// absolute HTTPS URL, a positive size and a 64-digit hexadecimal SHA-256;
// wheel assets also need valid Members.
func ValidateAssetSpec(spec AssetSpec) error {
	if !assetIDPattern.MatchString(spec.ID) {
		return fmt.Errorf("asset ID %q must match %s", spec.ID, assetIDPattern)
	}
	parsed, err := url.Parse(spec.URL)
	if err != nil {
		return fmt.Errorf("parse asset URL: %w", err)
	}
	if parsed.Scheme != "https" || parsed.Host == "" {
		return fmt.Errorf("asset %s must use an absolute HTTPS URL", spec.ID)
	}
	if spec.Size <= 0 {
		return fmt.Errorf("asset %s has invalid expected size", spec.ID)
	}
	if len(spec.SHA256) != sha256.Size*2 {
		return fmt.Errorf("asset %s has invalid SHA-256", spec.ID)
	}
	if _, err := hex.DecodeString(spec.SHA256); err != nil {
		return fmt.Errorf("asset %s has invalid SHA-256: %w", spec.ID, err)
	}
	if len(spec.Members) > 0 && spec.Kind != AssetWheel {
		return fmt.Errorf("asset %s lists members but is a %q asset, not a wheel", spec.ID, spec.Kind)
	}
	if spec.Kind == AssetWheel {
		if err := validateWheelMembers(spec.ID, spec.Members); err != nil {
			return err
		}
	}
	return nil
}

// FileMatches reports whether path is a regular file with the given size and
// SHA-256.
func FileMatches(path string, size int64, sha256Hex string) bool {
	return fileMatchesContext(context.Background(), path, size, sha256Hex)
}

// FileMatchesContext is FileMatches that stops hashing once ctx ends; a stopped
// check reports false.
func FileMatchesContext(ctx context.Context, path string, size int64, sha256Hex string) bool {
	return fileMatchesContext(ctx, path, size, sha256Hex)
}

func fileMatchesContext(ctx context.Context, path string, size int64, sha256Hex string) bool {
	info, err := os.Lstat(path)
	if err != nil || !info.Mode().IsRegular() || info.Size() != size {
		return false
	}
	file, err := os.Open(path)
	if err != nil {
		return false
	}
	defer file.Close()
	hash := sha256.New()
	if _, err := io.Copy(hash, &assetContextReader{ctx, file}); err != nil {
		return false
	}
	return strings.EqualFold(hex.EncodeToString(hash.Sum(nil)), sha256Hex)
}

func runtimeManifestMatches(root string, spec AssetSpec) bool {
	return runtimeManifestMatchesContext(context.Background(), root, spec)
}

func runtimeManifestMatchesContext(ctx context.Context, root string, spec AssetSpec) bool {
	raw, err := os.ReadFile(filepath.Join(root, ".complete.json"))
	if err != nil {
		return false
	}
	var marker runtimeCompleteManifest
	if err := json.Unmarshal(raw, &marker); err != nil {
		return false
	}
	if marker.Version != runtimeManifestVersion ||
		marker.Asset != spec.ID ||
		marker.Size != spec.Size ||
		!strings.EqualFold(marker.SHA256, spec.SHA256) ||
		len(marker.Files) == 0 {
		return false
	}
	expected := make(map[string]runtimeManifestFile, len(marker.Files))
	for _, file := range marker.Files {
		cleanPath := filepath.Clean(filepath.FromSlash(file.Path))
		if cleanPath == "." || cleanPath == ".complete.json" || filepath.IsAbs(cleanPath) ||
			cleanPath == ".." || strings.HasPrefix(cleanPath, ".."+string(filepath.Separator)) ||
			file.Size < 0 || len(file.SHA256) != sha256.Size*2 {
			return false
		}
		normalized := filepath.ToSlash(cleanPath)
		if _, duplicate := expected[normalized]; duplicate {
			return false
		}
		expected[normalized] = file
	}
	if spec.Kind == AssetWheel {
		// A wheel's extracted files depend on Members as well as on the
		// archive: the marker must list exactly the flattened members.
		wanted := make(map[string]bool, len(spec.Members))
		for _, member := range spec.Members {
			wanted[path.Base(member)] = true
		}
		if len(expected) != len(wanted) {
			return false
		}
		for name := range expected {
			if !wanted[name] {
				return false
			}
		}
	}
	seen := make(map[string]bool, len(expected))
	err = filepath.WalkDir(root, func(entryPath string, entry os.DirEntry, walkErr error) error {
		if walkErr != nil {
			return walkErr
		}
		if entryPath == root {
			return nil
		}
		relative, err := filepath.Rel(root, entryPath)
		if err != nil {
			return err
		}
		relative = filepath.ToSlash(relative)
		info, err := entry.Info()
		if err != nil {
			return err
		}
		if info.Mode()&os.ModeSymlink != 0 {
			return fmt.Errorf("runtime entry %s is a symlink", relative)
		}
		if relative == ".complete.json" {
			if !info.Mode().IsRegular() {
				return fmt.Errorf("runtime marker is not a regular file")
			}
			return nil
		}
		if entry.IsDir() {
			return nil
		}
		file, ok := expected[relative]
		if !ok || !info.Mode().IsRegular() || info.Size() != file.Size ||
			!fileMatchesContext(ctx, entryPath, file.Size, file.SHA256) {
			return fmt.Errorf("runtime entry %s failed manifest validation", relative)
		}
		seen[relative] = true
		return nil
	})
	return err == nil && len(seen) == len(expected)
}

func buildRuntimeFileManifest(root string) ([]runtimeManifestFile, error) {
	return buildRuntimeFileManifestContext(context.Background(), root)
}

func buildRuntimeFileManifestContext(ctx context.Context, root string) ([]runtimeManifestFile, error) {
	var files []runtimeManifestFile
	err := filepath.WalkDir(root, func(entryPath string, entry os.DirEntry, walkErr error) error {
		if walkErr != nil {
			return walkErr
		}
		if entryPath == root || entry.IsDir() {
			return nil
		}
		info, err := entry.Info()
		if err != nil {
			return err
		}
		if info.Mode()&os.ModeSymlink != 0 || !info.Mode().IsRegular() {
			return fmt.Errorf("runtime entry %s is not a regular file", entryPath)
		}
		relative, err := filepath.Rel(root, entryPath)
		if err != nil {
			return err
		}
		hash, err := hashFileContext(ctx, entryPath)
		if err != nil {
			return err
		}
		files = append(files, runtimeManifestFile{
			Path:   filepath.ToSlash(relative),
			Size:   info.Size(),
			SHA256: hash,
		})
		return nil
	})
	if err != nil {
		return nil, err
	}
	if len(files) == 0 {
		return nil, fmt.Errorf("runtime archive contained no regular files")
	}
	return files, nil
}

func hashFile(filePath string) (string, error) {
	return hashFileContext(context.Background(), filePath)
}

func hashFileContext(ctx context.Context, filePath string) (string, error) {
	file, err := os.Open(filePath)
	if err != nil {
		return "", err
	}
	defer file.Close()
	hash := sha256.New()
	if _, err := io.Copy(hash, &assetContextReader{ctx, file}); err != nil {
		return "", err
	}
	return hex.EncodeToString(hash.Sum(nil)), nil
}

type progressWriter struct {
	asset    string
	total    int64
	written  int64
	lastSent time.Time
	callback func(DownloadStatus)
}

func (w *progressWriter) Write(data []byte) (int, error) {
	w.written += int64(len(data))
	if w.callback != nil && (w.lastSent.IsZero() || time.Since(w.lastSent) >= 200*time.Millisecond || w.written == w.total) {
		percent := float64(w.written) * 100 / float64(w.total)
		w.callback(DownloadStatus{Asset: w.asset, Downloaded: w.written, Total: w.total, Percent: percent})
		w.lastSent = time.Now()
	}
	return len(data), nil
}

func archiveSuffix(kind AssetKind) string {
	switch kind {
	case AssetZip:
		return ".zip"
	case AssetTarGzip:
		return ".tar.gz"
	case AssetWheel:
		return ".whl"
	default:
		return ".bin"
	}
}

func extractZipSecure(archivePath, target string) error {
	return extractZipSecureContext(context.Background(), archivePath, target)
}

func extractZipSecureContext(ctx context.Context, archivePath, target string) error {
	reader, err := zip.OpenReader(archivePath)
	if err != nil {
		return fmt.Errorf("open zip: %w", err)
	}
	defer reader.Close()
	for _, entry := range reader.File {
		if err := ctx.Err(); err != nil {
			return err
		}
		if entry.Mode()&os.ModeSymlink != 0 {
			return fmt.Errorf("zip entry %q is a symlink", entry.Name)
		}
		destination, err := secureArchiveDestination(target, entry.Name)
		if err != nil {
			return err
		}
		if entry.FileInfo().IsDir() {
			if err := os.MkdirAll(destination, 0o750); err != nil {
				return fmt.Errorf("create zip directory: %w", err)
			}
			continue
		}
		if !entry.Mode().IsRegular() {
			return fmt.Errorf("zip entry %q is not a regular file", entry.Name)
		}
		if err := os.MkdirAll(filepath.Dir(destination), 0o750); err != nil {
			return fmt.Errorf("create zip parent: %w", err)
		}
		source, err := entry.Open()
		if err != nil {
			return fmt.Errorf("open zip entry: %w", err)
		}
		mode := sanitizedArchiveMode(entry.Mode(), entry.Name)
		destinationFile, err := os.OpenFile(destination, os.O_CREATE|os.O_EXCL|os.O_WRONLY, mode)
		if err != nil {
			source.Close()
			return fmt.Errorf("create zip output: %w", err)
		}
		_, copyErr := io.Copy(destinationFile, &assetContextReader{ctx, source})
		closeDestinationErr := destinationFile.Close()
		closeSourceErr := source.Close()
		if copyErr != nil {
			return fmt.Errorf("extract zip entry: %w", copyErr)
		}
		if closeDestinationErr != nil {
			return fmt.Errorf("close zip output: %w", closeDestinationErr)
		}
		if closeSourceErr != nil {
			return fmt.Errorf("close zip entry: %w", closeSourceErr)
		}
	}
	return nil
}

func extractTarGzipSecure(archivePath, target string) error {
	return extractTarGzipSecureContext(context.Background(), archivePath, target)
}

func extractTarGzipSecureContext(ctx context.Context, archivePath, target string) error {
	file, err := os.Open(archivePath)
	if err != nil {
		return fmt.Errorf("open tar.gz: %w", err)
	}
	defer file.Close()
	gzipReader, err := gzip.NewReader(file)
	if err != nil {
		return fmt.Errorf("open gzip stream: %w", err)
	}
	defer gzipReader.Close()
	reader := tar.NewReader(gzipReader)
	for {
		if err := ctx.Err(); err != nil {
			return err
		}
		header, err := reader.Next()
		if err == io.EOF {
			return nil
		}
		if err != nil {
			return fmt.Errorf("read tar entry: %w", err)
		}
		destination, err := secureArchiveDestination(target, header.Name)
		if err != nil {
			return err
		}
		switch header.Typeflag {
		case tar.TypeDir:
			if err := os.MkdirAll(destination, 0o750); err != nil {
				return fmt.Errorf("create tar directory: %w", err)
			}
		case tar.TypeReg, tar.TypeRegA:
			if err := os.MkdirAll(filepath.Dir(destination), 0o750); err != nil {
				return fmt.Errorf("create tar parent: %w", err)
			}
			mode := sanitizedArchiveMode(os.FileMode(header.Mode), header.Name)
			destinationFile, err := os.OpenFile(destination, os.O_CREATE|os.O_EXCL|os.O_WRONLY, mode)
			if err != nil {
				return fmt.Errorf("create tar output: %w", err)
			}
			_, copyErr := io.Copy(destinationFile, &assetContextReader{ctx, reader})
			closeErr := destinationFile.Close()
			if copyErr != nil {
				return fmt.Errorf("extract tar entry: %w", copyErr)
			}
			if closeErr != nil {
				return fmt.Errorf("close tar output: %w", closeErr)
			}
		case tar.TypeSymlink, tar.TypeLink:
			// Native release archives commonly contain convenience links such
			// as libonnxruntime.so -> libonnxruntime.so.1.26.0. AuraGo never
			// materializes links; the real versioned file is discovered below
			// the private runtime directory instead.
			continue
		default:
			return fmt.Errorf("tar entry %q has unsupported type %d", header.Name, header.Typeflag)
		}
	}
}

func secureArchiveDestination(root, name string) (string, error) {
	if strings.IndexByte(name, 0) >= 0 {
		return "", fmt.Errorf("archive entry %q contains a NUL byte", name)
	}
	archiveName := strings.ReplaceAll(name, `\`, "/")
	if path.IsAbs(archiveName) || hasArchiveVolumeName(archiveName) {
		return "", fmt.Errorf("archive entry %q is absolute", name)
	}
	cleanName := path.Clean(archiveName)
	if cleanName == "." || cleanName == "" {
		return filepath.Clean(root), nil
	}
	if cleanName == ".." || strings.HasPrefix(cleanName, "../") {
		return "", fmt.Errorf("archive entry %q escapes extraction root", name)
	}
	destination := filepath.Join(root, filepath.FromSlash(cleanName))
	if !PathWithinRoot(destination, root) {
		return "", fmt.Errorf("archive entry %q escapes extraction root", name)
	}
	return destination, nil
}

func hasArchiveVolumeName(name string) bool {
	if len(name) < 2 || name[1] != ':' {
		return false
	}
	return (name[0] >= 'a' && name[0] <= 'z') || (name[0] >= 'A' && name[0] <= 'Z')
}

// sanitizedArchiveMode keeps the executable bit (0750) for executables and
// the llama.cpp server binaries embeddings extracts; everything else is 0640.
func sanitizedArchiveMode(mode os.FileMode, name string) os.FileMode {
	result := os.FileMode(0o640)
	lower := strings.ToLower(filepath.Base(name))
	if mode&0o111 != 0 || lower == "llama-server" || lower == "llama-server.exe" {
		result = 0o750
	}
	return result
}

// PathWithinRoot reports whether path is root or below it (lexically, after
// making both absolute).
func PathWithinRoot(path, root string) bool {
	absolutePath, err := filepath.Abs(path)
	if err != nil {
		return false
	}
	absoluteRoot, err := filepath.Abs(root)
	if err != nil {
		return false
	}
	relative, err := filepath.Rel(filepath.Clean(absoluteRoot), filepath.Clean(absolutePath))
	if err != nil {
		return false
	}
	return relative == "." || (relative != ".." && !strings.HasPrefix(relative, ".."+string(filepath.Separator)))
}

// SafeRemoveAll removes target recursively only when it lies strictly below
// root.
func SafeRemoveAll(root, target string) error {
	if strings.TrimSpace(target) == "" || strings.TrimSpace(root) == "" {
		return fmt.Errorf("remove target and root are required")
	}
	absoluteRoot, err := filepath.Abs(root)
	if err != nil {
		return fmt.Errorf("resolve remove root: %w", err)
	}
	absoluteTarget, err := filepath.Abs(target)
	if err != nil {
		return fmt.Errorf("resolve remove target: %w", err)
	}
	if filepath.Clean(absoluteRoot) == filepath.Clean(absoluteTarget) || !PathWithinRoot(absoluteTarget, absoluteRoot) {
		return fmt.Errorf("refusing to recursively remove %s outside %s", absoluteTarget, absoluteRoot)
	}
	if err := os.RemoveAll(absoluteTarget); err != nil {
		return fmt.Errorf("remove %s: %w", absoluteTarget, err)
	}
	return nil
}

func randomSuffix() (string, error) {
	var data [8]byte
	if _, err := rand.Read(data[:]); err != nil {
		return "", fmt.Errorf("generate random suffix: %w", err)
	}
	return hex.EncodeToString(data[:]), nil
}
