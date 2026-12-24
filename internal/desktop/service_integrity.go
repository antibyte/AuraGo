package desktop

import (
	"bytes"
	"context"
	"crypto/ed25519"
	"crypto/rand"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"io/fs"
	"os"
	slashpath "path"
	"path/filepath"
	"sort"
	"strings"
	"sync"

	"aurago/internal/fileutil"
)

const desktopIntegrityVaultKey = "virtual_desktop.integrity.ed25519_private_key"

var (
	desktopIntegrityFallbackMu         sync.Mutex
	desktopIntegrityFallbackPrivateKey ed25519.PrivateKey
)

// IntegritySecretStore is the minimal vault interface needed for desktop asset signing.
type IntegritySecretStore interface {
	ReadSecret(key string) (string, error)
	WriteSecret(key, value string) error
}

type desktopIntegrityEnvelope struct {
	Kind   string            `json:"kind"`
	ID     string            `json:"id"`
	Hashes map[string]string `json:"hashes"`
}

// SetIntegritySecretStore injects the secret store used for local Ed25519 signing.
func (s *Service) SetIntegritySecretStore(store IntegritySecretStore) {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.integritySecrets = store
	s.integrityPrivateKey = nil
	s.integrityPublicKey = nil
}

// integrityFileLimit bounds each file of an app or a widget. It is never below what the page
// of an app may have, so that a lower limit for files leaves published apps alone.
func (s *Service) integrityFileLimit() int64 {
	return max(int64(s.Config().MaxFileSizeMB)<<20, appProjectMax.bytes)
}

func (s *Service) buildDesktopIntegrity(kind, id, baseRel string, rels []string) (*IntegrityData, error) {
	hashes := map[string]string{}
	for _, rel := range cleanIntegrityRelPaths(rels) {
		fullPath, err := s.resolveWorkspacePathNoSymlinks(filepath.ToSlash(filepath.Join(baseRel, rel)), false)
		if err != nil {
			return nil, err
		}
		if hashes[rel], err = secureHashWorkspaceFile(fullPath, s.integrityFileLimit()); err != nil {
			return nil, fmt.Errorf("read integrity file %q: %w", rel, err)
		}
	}
	signature, err := s.signDesktopIntegrity(kind, id, hashes)
	if err != nil {
		return nil, err
	}
	return &IntegrityData{
		Hashes: hashes,
		Signature: &IntegritySignature{
			Algorithm: "ed25519",
			Value:     signature,
		},
	}, nil
}

func cleanIntegrityRelPaths(rels []string) []string {
	seen := map[string]struct{}{}
	for _, rel := range rels {
		rel = cleanDesktopPathSlash(rel)
		if rel == "" || rel == "." || rel == ".." || strings.HasPrefix(rel, "../") || strings.HasPrefix(rel, "/") {
			continue
		}
		seen[rel] = struct{}{}
	}
	out := make([]string, 0, len(seen))
	for rel := range seen {
		out = append(out, rel)
	}
	sort.Strings(out)
	return out
}

func (s *Service) signDesktopIntegrity(kind, id string, hashes map[string]string) (string, error) {
	privateKey, _, err := s.desktopIntegrityKeys()
	if err != nil {
		return "", err
	}
	payload, err := desktopIntegrityPayload(kind, id, hashes)
	if err != nil {
		return "", err
	}
	return base64.StdEncoding.EncodeToString(ed25519.Sign(privateKey, payload)), nil
}

func (s *Service) verifyDesktopSignature(kind, id string, integrity *IntegrityData) string {
	if integrity == nil || len(integrity.Hashes) == 0 {
		return ""
	}
	if integrity.Signature == nil || strings.TrimSpace(integrity.Signature.Value) == "" {
		return "integrity_signature_missing"
	}
	if strings.TrimSpace(strings.ToLower(integrity.Signature.Algorithm)) != "ed25519" {
		return "integrity_signature_algorithm"
	}
	_, publicKey, err := s.desktopIntegrityKeys()
	if err != nil {
		return "integrity_key_unavailable"
	}
	payload, err := desktopIntegrityPayload(kind, id, integrity.Hashes)
	if err != nil {
		return "integrity_signature_invalid"
	}
	signature, err := base64.StdEncoding.DecodeString(strings.TrimSpace(integrity.Signature.Value))
	if err != nil || !ed25519.Verify(publicKey, payload, signature) {
		return "integrity_signature_invalid"
	}
	return ""
}

func (s *Service) verifyDesktopIntegrity(kind, id, baseRel string, integrity *IntegrityData) string {
	if reason := s.verifyDesktopSignature(kind, id, integrity); reason != "" || integrity == nil {
		return reason
	}
	for rel, want := range integrity.Hashes {
		fullPath, want, reason := s.integrityFilePath(baseRel, rel, want)
		if reason != "" {
			return reason
		}
		got, err := secureHashWorkspaceFile(fullPath, s.integrityFileLimit())
		if reason := integrityHashReason(got, want, err); reason != "" {
			return reason
		}
	}
	return ""
}

// integrityFilePath returns where the manifest entry rel below baseRel lies and its
// cleaned hash. A non-empty reason means the entry itself is not acceptable.
func (s *Service) integrityFilePath(baseRel, rel, want string) (string, string, string) {
	cleanRel := cleanDesktopPathSlash(rel)
	if cleanRel == "" || cleanRel == "." || cleanRel == ".." || strings.HasPrefix(cleanRel, "../") || strings.HasPrefix(cleanRel, "/") {
		return "", "", "integrity_path_invalid"
	}
	want = strings.TrimSpace(want)
	if !strings.HasPrefix(want, "sha256:") {
		return "", "", "integrity_hash_invalid"
	}
	fullPath, err := s.resolveWorkspacePathNoSymlinks(filepath.ToSlash(filepath.Join(baseRel, cleanRel)), false)
	if err != nil {
		return "", "", "integrity_path_invalid"
	}
	return fullPath, want, ""
}

// integrityHashReason judges a hashed file. One above the limit cannot be the signed one.
func integrityHashReason(got, want string, err error) string {
	switch {
	case err == nil && strings.EqualFold(got, want):
		return ""
	case err == nil || errors.Is(err, errFileTooLarge):
		return "integrity_hash_mismatch"
	case os.IsNotExist(err):
		return "integrity_file_missing"
	}
	return "integrity_file_unreadable"
}

// integrityReadAtOnce is the size up to which a requested file is read before it is judged.
const integrityReadAtOnce = 4 << 20

// readIntegrityFile reads the manifest entry rel below baseRel and compares it
// with its stored hash. The returned bytes are the ones that were hashed; a
// non-empty reason means they must not be used.
func (s *Service) readIntegrityFile(baseRel, rel, want string) ([]byte, os.FileInfo, string) {
	fullPath, want, reason := s.integrityFilePath(baseRel, rel, want)
	if reason != "" {
		return nil, nil, reason
	}
	limit := s.integrityFileLimit()
	data, info, err := secureReadWorkspaceFile(fullPath, min(limit, integrityReadAtOnce))
	if errors.Is(err, errFileTooLarge) {
		// Judge a big file before keeping it: one that was swapped for a huge one costs no memory.
		got, hashErr := secureHashWorkspaceFile(fullPath, limit)
		if reason := integrityHashReason(got, want, hashErr); reason != "" {
			return nil, nil, reason
		}
		data, info, err = secureReadWorkspaceFile(fullPath, limit)
	}
	got := ""
	if err == nil {
		got, _, err = hashFile(bytes.NewReader(data), limit)
	}
	if reason := integrityHashReason(got, want, err); reason != "" {
		return nil, nil, reason
	}
	return data, info, ""
}

func desktopIntegrityPayload(kind, id string, hashes map[string]string) ([]byte, error) {
	return json.Marshal(desktopIntegrityEnvelope{
		Kind:   strings.TrimSpace(strings.ToLower(kind)),
		ID:     strings.TrimSpace(strings.ToLower(id)),
		Hashes: hashes,
	})
}

func (s *Service) desktopIntegrityKeys() (ed25519.PrivateKey, ed25519.PublicKey, error) {
	s.mu.Lock()
	if s.integrityPrivateKey != nil && s.integrityPublicKey != nil {
		privateKey := ed25519.PrivateKey(append([]byte(nil), s.integrityPrivateKey...))
		publicKey := ed25519.PublicKey(append([]byte(nil), s.integrityPublicKey...))
		s.mu.Unlock()
		return privateKey, publicKey, nil
	}
	store := s.integritySecrets
	s.mu.Unlock()

	var privateKey ed25519.PrivateKey
	if store != nil {
		secret, err := store.ReadSecret(desktopIntegrityVaultKey)
		if err == nil {
			decoded, decodeErr := base64.StdEncoding.DecodeString(strings.TrimSpace(secret))
			if decodeErr != nil {
				return nil, nil, fmt.Errorf("decode desktop integrity key: %w", decodeErr)
			}
			privateKey = ed25519.PrivateKey(decoded)
		} else if !isIntegritySecretMissing(err) {
			return nil, nil, fmt.Errorf("read desktop integrity key: %w", err)
		}
	}
	if privateKey == nil {
		if store == nil {
			generatedPrivate, err := desktopIntegrityFallbackKey()
			if err != nil {
				return nil, nil, err
			}
			privateKey = generatedPrivate
		} else {
			_, generatedPrivate, err := ed25519.GenerateKey(rand.Reader)
			if err != nil {
				return nil, nil, fmt.Errorf("generate desktop integrity key: %w", err)
			}
			privateKey = generatedPrivate
			if err := store.WriteSecret(desktopIntegrityVaultKey, base64.StdEncoding.EncodeToString(privateKey)); err != nil {
				return nil, nil, fmt.Errorf("write desktop integrity key: %w", err)
			}
		}
	}
	if l := len(privateKey); l != ed25519.PrivateKeySize {
		return nil, nil, fmt.Errorf("desktop integrity key has invalid length %d", l)
	}
	publicKey, ok := privateKey.Public().(ed25519.PublicKey)
	if !ok {
		return nil, nil, fmt.Errorf("desktop integrity public key unavailable")
	}

	s.mu.Lock()
	s.integrityPrivateKey = append([]byte(nil), privateKey...)
	s.integrityPublicKey = append([]byte(nil), publicKey...)
	s.mu.Unlock()
	return privateKey, publicKey, nil
}

func desktopIntegrityFallbackKey() (ed25519.PrivateKey, error) {
	desktopIntegrityFallbackMu.Lock()
	defer desktopIntegrityFallbackMu.Unlock()
	if desktopIntegrityFallbackPrivateKey != nil {
		return append(ed25519.PrivateKey(nil), desktopIntegrityFallbackPrivateKey...), nil
	}
	_, privateKey, err := ed25519.GenerateKey(rand.Reader)
	if err != nil {
		return nil, fmt.Errorf("generate desktop integrity key: %w", err)
	}
	desktopIntegrityFallbackPrivateKey = append(ed25519.PrivateKey(nil), privateKey...)
	return append(ed25519.PrivateKey(nil), privateKey...), nil
}

func isIntegritySecretMissing(err error) bool {
	if err == nil {
		return false
	}
	return errors.Is(err, os.ErrNotExist) || strings.Contains(strings.ToLower(err.Error()), "secret not found")
}

// GeneratedAppCoversFiles reports whether every file (relative to the app folder)
// is listed in the published manifest of that generated app. No manifest covers
// nothing. Contents are checked separately by OpenSignedApp.
func (s *Service) GeneratedAppCoversFiles(ctx context.Context, appID string, files ...string) (bool, error) {
	if err := s.ensureReady(ctx); err != nil {
		return false, err
	}
	app, ok, err := s.findApp(ctx, appID)
	if err != nil || !ok || app.Builtin || app.Integrity == nil {
		return false, err
	}
	for _, file := range files {
		if !app.Integrity.lists(file) {
			return false, nil
		}
	}
	return len(files) > 0, nil
}

// lists reports whether the manifest names the slash-separated file. Manifests
// signed on Windows spell subfolders with backslashes, and the signature covers
// that spelling, so it has to be understood here instead of rewritten.
func (d *IntegrityData) lists(file string) bool {
	_, ok := d.hash(file)
	return ok
}

// hash returns the stored hash of the slash-separated file in either spelling.
func (d *IntegrityData) hash(file string) (string, bool) {
	if want, ok := d.Hashes[file]; ok {
		return want, true
	}
	want, ok := d.Hashes[strings.ReplaceAll(file, "/", `\`)]
	return want, ok
}

// SignedAppFile is one requested file of a signed generated app. Its Read
// checks the manifest signature and that file alone. Nothing is remembered
// between requests, so an app reinstalled under the same id is judged by its
// own manifest.
type SignedAppFile struct {
	svc    *Service
	app    AppManifest
	file   string
	reason string
}

// OpenSignedApp returns the file of a signed app that rawPath leads to, or nil
// when the path does not belong to such an app. The text of the path is not
// enough: other spellings and links reach the same files.
func (s *Service) OpenSignedApp(ctx context.Context, rawPath string) (*SignedAppFile, error) {
	if err := s.ensureReady(ctx); err != nil {
		return nil, err
	}
	if rest, ok := strings.CutPrefix(cleanDesktopPathSlash(rawPath), "Apps/"); ok {
		id, file, _ := strings.Cut(rest, "/")
		if signed, err := s.signedAppFile(ctx, strings.ToLower(id), file); err != nil || signed != nil {
			return signed, err
		}
	}
	id, file, err := s.appBehindPath(ctx, rawPath)
	if err != nil {
		return nil, err
	}
	return s.signedAppFile(ctx, id, file)
}

// signedAppFile returns file of the app id, or nil when that app is not a
// signed generated app.
func (s *Service) signedAppFile(ctx context.Context, id, file string) (*SignedAppFile, error) {
	if strings.TrimSpace(id) == "" {
		return nil, nil
	}
	app, found, err := s.findApp(ctx, id)
	if err != nil || !found || app.Builtin || app.Integrity == nil {
		return nil, err
	}
	return &SignedAppFile{svc: s, app: app, file: file, reason: s.verifyDesktopSignature("app", app.ID, app.Integrity)}, nil
}

// appBehindPath returns the installed app whose real folder holds the file at
// rawPath, and the file's place in it. An empty id means none. It compares file
// identities, never names.
func (s *Service) appBehindPath(ctx context.Context, rawPath string) (string, string, error) {
	root := s.Config().WorkspaceDir
	target, err := realDesktopPath(root, rawPath)
	if errors.Is(err, fs.ErrNotExist) {
		return "", "", nil
	}
	if err != nil {
		return "", "", fmt.Errorf("resolve desktop path: %w", err)
	}
	appsInfo, err := os.Stat(filepath.Join(root, "Apps"))
	if errors.Is(err, fs.ErrNotExist) {
		return "", "", nil
	}
	if err != nil {
		return "", "", fmt.Errorf("inspect apps folder: %w", err)
	}
	// Walk up to the entry directly inside Apps.
	folder := target
	for {
		parent := filepath.Dir(folder)
		if folder == root || parent == folder {
			return "", "", nil
		}
		if info, err := os.Stat(parent); err == nil && os.SameFile(info, appsInfo) {
			break
		}
		folder = parent
	}
	folderInfo, err := os.Stat(folder)
	if err != nil {
		return "", "", fmt.Errorf("inspect app folder: %w", err)
	}
	apps, err := s.listApps(ctx)
	if err != nil {
		return "", "", err
	}
	for _, app := range apps {
		// Lstat: an app folder that is a link does not make its target the app.
		info, err := os.Lstat(filepath.Join(root, "Apps", app.ID))
		if err != nil || !os.SameFile(info, folderInfo) {
			continue
		}
		file, err := filepath.Rel(folder, target)
		if err != nil {
			return "", "", fmt.Errorf("locate app file: %w", err)
		}
		if file == "." {
			file = ""
		}
		return app.ID, filepath.ToSlash(file), nil
	}
	return "", "", nil
}

// realDesktopPath returns where the slash-separated rel below root really lies.
// Some Windows volumes cannot name the final path, so it is only asked for when
// the path holds a link (Go reports junctions as irregular files).
func realDesktopPath(root, rel string) (string, error) {
	joined := root
	linked := false
	for _, part := range strings.Split(slashpath.Clean("/"+rel), "/") {
		if part == "" {
			continue
		}
		joined = filepath.Join(joined, part)
		info, err := os.Lstat(joined)
		if err != nil {
			return "", err
		}
		linked = linked || info.Mode()&(os.ModeSymlink|os.ModeIrregular) != 0
	}
	if !linked {
		return joined, nil
	}
	return fileutil.FinalPath(joined)
}

// Read returns the content of the file, or the reason why it must not be
// served. The returned bytes are the ones that were hashed: callers serve these
// and never open the path again.
func (f *SignedAppFile) Read() ([]byte, os.FileInfo, string) {
	want, listed := f.app.Integrity.hash(f.file)
	if f.file == "" || !listed {
		return nil, nil, "integrity_file_untracked"
	}
	var data []byte
	var info os.FileInfo
	reason := f.reason
	if reason == "" {
		data, info, reason = f.svc.readIntegrityFile("Apps/"+f.app.ID, f.file, want)
	}
	if reason != "" {
		// The next Bootstrap checks the whole app again and reports it broken.
		f.svc.InvalidateApps()
	}
	return data, info, reason
}

// VerifyGeneratedAssetIntegrity checks whether a generated app/widget asset is still trusted.
func (s *Service) VerifyGeneratedAssetIntegrity(ctx context.Context, rawPath string) (bool, string, error) {
	signed, err := s.OpenSignedApp(ctx, rawPath)
	if err != nil {
		return false, "", err
	}
	if signed != nil {
		_, _, reason := signed.Read()
		return reason == "", reason, nil
	}
	return s.VerifyWidgetIntegrity(ctx, rawPath)
}

// VerifyWidgetIntegrity checks a generated widget's entry file; it is true for
// every other path.
func (s *Service) VerifyWidgetIntegrity(ctx context.Context, rawPath string) (bool, string, error) {
	if err := s.ensureReady(ctx); err != nil {
		return false, "", err
	}
	clean := cleanDesktopPathSlash(rawPath)
	if strings.HasPrefix(clean, "Widgets/") {
		widgets, err := s.listWidgets(ctx)
		if err != nil {
			return false, "", err
		}
		for _, widget := range widgets {
			if widget.Builtin || widget.Integrity == nil {
				continue
			}
			widget = s.validateWidgetEntry(widget)
			if widget.EntryPath == clean && widget.Health == "broken" && strings.HasPrefix(widget.HealthReason, "integrity_") {
				return false, widget.HealthReason, nil
			}
		}
	}
	return true, "", nil
}
