package desktop

import (
	"bytes"
	"context"
	"crypto/sha256"
	"errors"
	"fmt"
	"io"
	"os"
	"path/filepath"
	"strings"

	"aurago/internal/webassets"
)

var bundledAppAssets = webassets.Namespace("desktop")

const nasscadUpstream = "4.7.0-github.c1f3c69f"
const nasscadBundledVersion = nasscadUpstream + "-r2"
const nasscadDefaultDir = "Apps/nasscad"
const nasscadPreviousDir = nasscadDefaultDir + "/" + nasscadUpstream
const nasscadUpgradeDir = nasscadDefaultDir + "/" + nasscadBundledVersion
const nasscadUpgradeKey = "desktop_bundled_app_nasscad_upgrade_dir"

// Only fingerprints of exact, previously seeded entries qualify for an
// automatic side-by-side upgrade. Never infer ownership from a version string.
func previousNasscadEntry(root, appDir string, info os.FileInfo) bool {
	var want string
	switch info.Size() {
	case 7754487: // 83adc998
		want = "7e7247353ef97e526ea21cd19a23b0309b8697e1b5634a80ab3f9ae3cf3effb5"
	case 5881825: // 6825e845
		want = "4fe1d08665409f3a49092a726c79311ed6da723e1caa49f7b7f42efa2838a23c"
	case 6807784: // ba7cc403
		want = "dbbde614e54acf02065d187e2839ccb14574bec46412af6ed4492914d5b4d691"
	case 6796343: // 75ff3e10
		want = "1e7d6f063aa0e4b2298dfcfe6adc8d1426c449ea2bae3ecf16f4b73214cadf7b"
	case 6790452: // 3dae050a
		want = "c6fc94fb0ef2708fa2ce810e6103591ff31edd03a6fc4adc010aa20e85279090"
	default:
		return false
	}
	if !info.Mode().IsRegular() {
		return false
	}
	dir, err := os.OpenRoot(root)
	if err != nil {
		return false
	}
	defer dir.Close()
	file, err := dir.Open(appDir + "/index.html")
	if err != nil {
		return false
	}
	defer file.Close()
	hash := sha256.New()
	n, err := io.Copy(hash, io.LimitReader(file, info.Size()+1))
	return err == nil && n == info.Size() && fmt.Sprintf("%x", hash.Sum(nil)) == want
}

func (s *Service) seedBundledBuiltinAppsLocked(ctx context.Context) error {
	if err := s.seedNasscadAppLocked(ctx); err != nil {
		return err
	}
	return nil
}

func (s *Service) seedNasscadAppLocked(ctx context.Context) error {
	dir := nasscadDefaultDir
	index := filepath.Join(s.cfg.WorkspaceDir, dir, "index.html")
	if info, err := os.Lstat(index); err == nil {
		if validateNoSymlinkComponents(s.cfg.WorkspaceDir, index, false) != nil || !previousNasscadEntry(s.cfg.WorkspaceDir, dir, info) {
			return nil
		}
		return s.seedNasscadUpgradeLocked(ctx)
	} else if !errors.Is(err, os.ErrNotExist) {
		return fmt.Errorf("inspect NASSCAD entry: %w", err)
	}
	return s.seedNasscadDirLocked(ctx, dir)
}

func (s *Service) seedNasscadUpgradeLocked(ctx context.Context) error {
	// If this Desktop already upgraded once, its selected copy can have local edits too.
	var managed bool
	if err := s.db.QueryRowContext(ctx, `SELECT EXISTS(SELECT 1 FROM desktop_meta WHERE key = ? AND value = ?)`, nasscadUpgradeKey, nasscadPreviousDir).Scan(&managed); err != nil {
		return fmt.Errorf("check previous NASSCAD installation: %w", err)
	}
	if managed {
		previous := nasscadPreviousDir + "/index.html"
		index := filepath.Join(s.cfg.WorkspaceDir, previous)
		if info, err := os.Lstat(index); err == nil {
			if !info.Mode().IsRegular() || validateNoSymlinkComponents(s.cfg.WorkspaceDir, index, false) != nil {
				return nil
			}
			s.nasscadEntry = previous
			if !previousNasscadEntry(s.cfg.WorkspaceDir, nasscadPreviousDir, info) {
				return nil
			}
		} else if !errors.Is(err, os.ErrNotExist) {
			return fmt.Errorf("inspect previous NASSCAD entry: %w", err)
		}
	}
	return s.seedNasscadDirLocked(ctx, nasscadUpgradeDir)
}

func (s *Service) seedNasscadDirLocked(ctx context.Context, dir string) error {
	entry := dir + "/index.html"
	full := filepath.Join(s.cfg.WorkspaceDir, filepath.FromSlash(entry))
	// A user may already have a project under the versioned directory.
	// Only resume or launch a directory that this Desktop created.
	reserveUpgrade := false
	if dir == nasscadUpgradeDir {
		parent := filepath.Dir(full)
		if validateNoSymlinkComponents(s.cfg.WorkspaceDir, parent, true) != nil {
			return nil
		}
		if info, err := os.Lstat(parent); err == nil {
			var owned bool
			if err := s.db.QueryRowContext(ctx, `SELECT EXISTS(SELECT 1 FROM desktop_meta WHERE key = ? AND value = ?)`, nasscadUpgradeKey, dir).Scan(&owned); err != nil {
				return fmt.Errorf("check NASSCAD installation: %w", err)
			}
			if !info.IsDir() || !owned {
				return nil
			}
		} else if errors.Is(err, os.ErrNotExist) {
			reserveUpgrade = true
		} else {
			return fmt.Errorf("inspect NASSCAD directory: %w", err)
		}
	}
	if info, err := os.Lstat(full); err == nil {
		if info.Mode().IsRegular() && validateNoSymlinkComponents(s.cfg.WorkspaceDir, full, false) == nil {
			s.nasscadEntry = entry
		}
		return nil
	} else if !errors.Is(err, os.ErrNotExist) {
		return fmt.Errorf("inspect NASSCAD update: %w", err)
	}
	const metaKey = "desktop_bundled_app_nasscad_version"
	runtimeAssets := []string{
		"nasscad_occt_wasm.js", "opencascade.wasm.wasm", "nasscad-manifold-wasm.js",
		"web-ifc-api-iife.js", "nasscad-ifc-wasm.js", "nass-demo-engine.js", "nass-demo-solar.js",
		"nasscad_user_manual.html", "nasscript_doc.html", "nassscript-engine-preview.png", "solar-system-snapshot.png",
		"license.html", "NASSCAD_User_Manual_EN.pdf", "occt-import-js.js",
		"nasscad-openscad-worker.js", "nasscad-openscad-examples.js", "openscad-wasm-build.zip", "SOURCE.md",
		"LICENSE", "THIRD-PARTY.md", "web-ifc-LICENSE.md",
	}

	indexHTML, err := bundledAppAssets.ReadFile("bundled_apps/nasscad/index.html")
	if errors.Is(err, webassets.ErrUnavailable) {
		return nil
	}
	if err != nil {
		return fmt.Errorf("read bundled nasscad index: %w", err)
	}
	monolithic, err := buildMonolithicNasscadHTML(indexHTML, bundledAppAssets, "bundled_apps/nasscad")
	if err != nil {
		return fmt.Errorf("build monolithic nasscad html: %w", err)
	}
	if reserveUpgrade {
		root, err := os.OpenRoot(s.cfg.WorkspaceDir)
		if err != nil {
			return fmt.Errorf("open desktop root: %w", err)
		}
		defer root.Close()
		if err := root.Mkdir(dir, 0o700); errors.Is(err, os.ErrExist) {
			return nil
		} else if err != nil {
			return fmt.Errorf("create NASSCAD directory: %w", err)
		}
		if _, err := s.db.ExecContext(ctx, `INSERT INTO desktop_meta(key, value) VALUES(?, ?)
			ON CONFLICT(key) DO UPDATE SET value = excluded.value`, nasscadUpgradeKey, dir); err != nil {
			return fmt.Errorf("record NASSCAD directory: %w", err)
		}
	}
	for _, name := range runtimeAssets {
		data, err := bundledAppAssets.ReadFile("bundled_apps/nasscad/" + name)
		if err != nil {
			return fmt.Errorf("read bundled nasscad asset %s: %w", name, err)
		}
		if err := s.seedWorkspaceFileLocked(dir+"/"+name, data); err != nil {
			return fmt.Errorf("seed nasscad asset %s: %w", name, err)
		}
	}

	// Publish the entry page last, so a failed first install remains retryable.
	if err := s.seedWorkspaceFileLocked(entry, monolithic); err != nil {
		return fmt.Errorf("seed nasscad app: %w", err)
	}
	if _, err := s.db.ExecContext(ctx, `INSERT INTO desktop_meta(key, value) VALUES(?, ?)
		ON CONFLICT(key) DO UPDATE SET value = excluded.value`, metaKey, nasscadBundledVersion); err != nil {
		return fmt.Errorf("mark nasscad bundled app seeded: %w", err)
	}
	s.nasscadEntry = entry
	return nil
}

func bytesContainsNasscadMonolithMarkers(data []byte) bool {
	return len(data) > 0 &&
		bytes.Contains(data, []byte("THREE.REVISION")) &&
		bytes.Contains(data, []byte("function nasLog"))
}

func (s *Service) seedWorkspaceFileLocked(rawPath string, content []byte) error {
	workspaceDir := strings.TrimSpace(s.cfg.WorkspaceDir)
	if workspaceDir == "" {
		return fmt.Errorf("desktop workspace is not configured")
	}
	cleaned := cleanDesktopPath(rawPath)
	path := filepath.Join(workspaceDir, cleaned)
	pathAbs, err := filepath.Abs(path)
	if err != nil {
		return fmt.Errorf("resolve bundled app path: %w", err)
	}
	rootAbs, err := filepath.Abs(workspaceDir)
	if err != nil {
		return fmt.Errorf("resolve desktop root: %w", err)
	}
	if !isWithinPath(rootAbs, pathAbs) {
		return fmt.Errorf("bundled app path escapes workspace")
	}
	if err := validateNoSymlinkComponents(rootAbs, pathAbs, true); err != nil {
		return err
	}
	if err := os.MkdirAll(filepath.Dir(pathAbs), 0o700); err != nil {
		return fmt.Errorf("create bundled app directory: %w", err)
	}
	root, err := os.OpenRoot(rootAbs)
	if err != nil {
		return fmt.Errorf("open desktop root: %w", err)
	}
	defer root.Close()
	if err := createRootFileExclusive(root, cleaned, content); err != nil {
		return fmt.Errorf("write bundled app file: %w", err)
	}
	return nil
}
