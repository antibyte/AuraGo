package gamemaker

import (
	"archive/zip"
	"context"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"fmt"
	"io"
	"os"
	"path/filepath"
	"strings"
)

func (s *Service) WriteExport(ctx context.Context, projectID string, output io.Writer) (string, error) {
	project, err := s.GetProject(ctx, projectID)
	if err != nil {
		return "", err
	}
	if project.CurrentRevision <= 0 {
		return "", fmt.Errorf("project has no playable revision")
	}
	// The workspace can be edited in Code Studio or replaced by publication.
	// Export one immutable published revision, including its original runtimes.
	rows, err := s.db.QueryContext(ctx, `SELECT f.path,f.content_hash,f.size
		FROM gm_revision_files f JOIN gm_revisions r ON r.id=f.revision_id
		WHERE r.project_id=? AND r.number=? ORDER BY f.path`, project.ID, project.CurrentRevision)
	if err != nil {
		return "", fmt.Errorf("read exported revision: %w", err)
	}
	defer rows.Close()
	var files []revisionFile
	included := make(map[string]bool)
	for rows.Next() {
		var file revisionFile
		if err := rows.Scan(&file.Path, &file.Hash, &file.Size); err != nil {
			return "", fmt.Errorf("read exported revision file: %w", err)
		}
		rel, err := safeRelativePath(file.Path, true)
		if err != nil || rel != file.Path {
			return "", fmt.Errorf("%w: non-canonical exported revision path", ErrInvalidPath)
		}
		if strings.HasPrefix(rel, ".") || strings.Contains(rel, "/.") {
			continue
		}
		hash, err := hex.DecodeString(file.Hash)
		if err != nil || len(hash) != sha256.Size || file.Size < 0 {
			return "", fmt.Errorf("invalid exported revision metadata for %s", rel)
		}
		included[rel] = true
		files = append(files, file)
	}
	if err := rows.Err(); err != nil {
		return "", fmt.Errorf("read exported revision files: %w", err)
	}
	if err := rows.Close(); err != nil {
		return "", fmt.Errorf("close exported revision files: %w", err)
	}
	requiredFiles := []string{"game.json", "index.html"}
	if included["src/main.ts"] {
		requiredFiles = append(requiredFiles, "dist/game.js")
	}
	for _, required := range requiredFiles {
		if !included[required] {
			return "", fmt.Errorf("published revision is incomplete: missing %s", required)
		}
	}
	archive := zip.NewWriter(output)
	writeFile := func(name string, data []byte) error {
		if err := ctx.Err(); err != nil {
			return err
		}
		header := &zip.FileHeader{Name: name, Method: zip.Deflate}
		header.SetMode(0o644)
		writer, err := archive.CreateHeader(header)
		if err != nil {
			return fmt.Errorf("create export entry %s: %w", name, err)
		}
		if _, err := writer.Write(data); err != nil {
			return fmt.Errorf("write export entry %s: %w", name, err)
		}
		return nil
	}
	var sourceText strings.Builder
	for _, file := range files {
		if err := ctx.Err(); err != nil {
			return "", err
		}
		data, err := os.ReadFile(filepath.Join(s.blobDir, file.Hash[:2], file.Hash))
		if err != nil {
			// Only the project-relative file name belongs in public diagnostics.
			var pathErr *os.PathError
			if errors.As(err, &pathErr) {
				err = pathErr.Err
			}
			return "", fmt.Errorf("read exported revision file %s: %w", file.Path, err)
		}
		sum := sha256.Sum256(data)
		if int64(len(data)) != file.Size || hex.EncodeToString(sum[:]) != file.Hash {
			return "", fmt.Errorf("exported revision integrity check failed for %s", file.Path)
		}
		if !included["src/main.ts"] {
			switch strings.ToLower(filepath.Ext(file.Path)) {
			case ".html", ".js", ".mjs", ".css":
				sourceText.Write(data)
				sourceText.WriteByte('\n')
			}
		}
		if err := writeFile(file.Path, data); err != nil {
			return "", err
		}
	}
	assets := bundledRuntimeAssets(project.Dimension, project.Variant)
	if !included["src/main.ts"] {
		assets = referencedBundledRuntimeAssets(sourceText.String())
	}
	assets = matchPublishedRuntime(assets, included, sourceText.String())
	for _, asset := range assets {
		if included[asset.projectPath] {
			continue
		}
		if project.Variant == "voxel" && asset.projectPath != "vendor/zzfx.js" {
			return "", fmt.Errorf("published voxel runtime is incomplete: %s", asset.projectPath)
		}
		if err := ctx.Err(); err != nil {
			return "", err
		}
		data, err := readRuntimeAsset(asset.embeddedPath)
		if err != nil {
			return "", fmt.Errorf("read exported game runtime %s: %w", asset.embeddedPath, err)
		}
		if err := writeFile(asset.projectPath, data); err != nil {
			return "", err
		}
	}
	if !included["README-AuraGo.txt"] {
		if err := writeFile("README-AuraGo.txt", []byte(exportInstructions)); err != nil {
			return "", err
		}
	}
	if err := archive.Close(); err != nil {
		return "", fmt.Errorf("finish game maker export: %w", err)
	}
	return project.Slug + ".zip", nil
}

// A revision may include multiple modules, each with a separate core import.
func matchPublishedRuntime(assets []runtimeAsset, included map[string]bool, source string) []runtimeAsset {
	const currentModule = "vendor/three-" + ThreeVersion + ".module.min.js"
	const currentCore = "vendor/three-" + ThreeVersion + ".core.min.js"
	// Only add missing cores. Free-form exports can already list them explicitly.
	requested := make(map[string]bool, len(assets))
	for _, a := range assets {
		requested[a.projectPath] = true
	}
	hasLegacyModule := false
	for i := 0; i < len(legacyThreeRuntimeAssets); i += 2 {
		module, core := legacyThreeRuntimeAssets[i], legacyThreeRuntimeAssets[i+1]
		if included[module.projectPath] || requested[module.projectPath] {
			hasLegacyModule = true
			if !requested[core.projectPath] && !included[core.projectPath] {
				assets = append(assets, core)
			}
		}
	}
	out := make([]runtimeAsset, 0, len(assets))
	for _, a := range assets {
		switch a.projectPath {
		case currentModule, currentCore:
			if hasLegacyModule && !included[currentModule] && !strings.Contains(source, currentModule) && !strings.Contains(source, currentCore) {
				continue
			}
		case "vendor/phaser-" + PhaserVersion + ".min.js":
			if included[legacyPhaserRuntimeAsset.projectPath] && !included[a.projectPath] && !strings.Contains(source, a.projectPath) {
				continue
			}
		}
		out = append(out, a)
	}
	return out
}

func referencedBundledRuntimeAssets(source string) []runtimeAsset {
	if source == "" {
		return nil
	}
	seen := map[string]bool{}
	var out []runtimeAsset
	var notices *runtimeAsset
	for _, list := range [][]runtimeAsset{bundledRuntimeAssets("2d"), bundledRuntimeAssets("3d", "voxel"), {legacyPhaserRuntimeAsset}, legacyThreeRuntimeAssets} {
		for _, a := range list {
			if a.projectPath == "THIRD_PARTY_NOTICES.md" {
				copyA := a
				notices = &copyA
				continue
			}
			if seen[a.projectPath] {
				continue
			}
			if strings.Contains(source, a.projectPath) {
				seen[a.projectPath] = true
				out = append(out, a)
			}
		}
	}
	// aurago-three-assets-1 imports three module and three module imports core.
	if seen["vendor/aurago-three-assets-1.js"] && !seen["vendor/three-"+ThreeVersion+".module.min.js"] {
		out = append(out, runtimeAsset{embeddedPath: "runtime/three-" + ThreeVersion + ".module.min.js", projectPath: "vendor/three-" + ThreeVersion + ".module.min.js"})
		seen["vendor/three-"+ThreeVersion+".module.min.js"] = true
	}
	if seen["vendor/three-"+ThreeVersion+".module.min.js"] && !seen["vendor/three-"+ThreeVersion+".core.min.js"] {
		out = append(out, runtimeAsset{embeddedPath: "runtime/three-" + ThreeVersion + ".core.min.js", projectPath: "vendor/three-" + ThreeVersion + ".core.min.js"})
	}
	if len(out) > 0 && notices != nil {
		out = append(out, *notices)
	}
	return out
}

const exportInstructions = `PLAYING THIS GAME / SPIEL STARTEN

Extract the complete ZIP, keeping its directory structure.
The game is already compiled. No AuraGo, npm, build step or internet access is
needed. Serve this folder with a static HTTP server. Do not double-click
index.html (file://): browsers block JavaScript modules and asset loading there.

For example, if Python 3 is installed, open a terminal in this folder and run:
  Windows:       py -3 -m http.server 8000 --bind 127.0.0.1
  Linux / macOS: python3 -m http.server 8000 --bind 127.0.0.1
Open http://127.0.0.1:8000/ in your browser. Stop the server with Ctrl+C.
Any other static HTTP(S) host also works; upload the whole folder, not only dist/.
Sound starts after a click or key press, as required by the browser.

Die ZIP vollstaendig entpacken. Das Spiel ist bereits kompiliert und benoetigt
weder AuraGo noch einen Build oder Internetzugang. Den Ordner ueber einen lokalen
Webserver wie oben starten und http://127.0.0.1:8000/ oeffnen. index.html nicht per
Doppelklick starten: file:// blockiert Module und das Laden von Spieldateien.

This bundle contains the last published revision. Unpublished edits, private
planning/history, validation reports and the Studio test driver are excluded.
See THIRD_PARTY_NOTICES.md and the licenses accompanying the imported assets.
`
