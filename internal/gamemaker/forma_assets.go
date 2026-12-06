package gamemaker

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"io"
	"os"
	"path"
	"strconv"
	"strings"

	"aurago/internal/forma"
)

const maxFormaSelections = 8
const formaPackVersion = "1.0.0"

type FormaSelection struct {
	ModelID string `json:"model_id"`
	Version int    `json:"version"`
}

// FormaHooks keep the project permission boundary separate from the shared library.
type FormaHooks struct {
	Allowed   func(write bool) bool
	Artifact  func(context.Context, string, int) (forma.BuildResult, error)
	Generate  func(context.Context, string) (forma.BuildResult, error)
	Reference func(context.Context) (string, error)
}

func (s *Service) SetForma(hooks FormaHooks) {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.forma = hooks
}

func (s *Service) formaHooks() FormaHooks {
	s.mu.RLock()
	defer s.mu.RUnlock()
	return s.forma
}

func (s *Service) FormaGenerationAvailable() bool {
	hooks := s.formaHooks()
	return hooks.Generate != nil && hooks.Allowed != nil && hooks.Allowed(true)
}

func validateFormaSelections(dimension string, requested []FormaSelection) ([]FormaSelection, error) {
	if len(requested) == 0 {
		return nil, nil
	}
	if dimension != "3d" {
		return nil, fmt.Errorf("Forma models require a 3D project")
	}
	if len(requested) > maxFormaSelections {
		return nil, fmt.Errorf("select at most %d Forma models", maxFormaSelections)
	}
	out := make([]FormaSelection, 0, len(requested))
	seen := map[FormaSelection]bool{}
	for _, ref := range requested {
		if !safeModelComponent(ref.ModelID) || len(ref.ModelID) > 64 || ref.Version <= 0 ||
			strings.IndexFunc(ref.ModelID, func(r rune) bool {
				return !(r >= 'a' && r <= 'z' || r >= 'A' && r <= 'Z' || r >= '0' && r <= '9' || r == '-' || r == '_')
			}) != -1 {
			return nil, fmt.Errorf("Forma selection requires an exact model ID and positive version")
		}
		if !seen[ref] {
			out = append(out, ref)
			seen[ref] = true
		}
	}
	return out, nil
}

func (s *Service) FormaReference(ctx context.Context, jobID string) (string, error) {
	if err := s.checkFormaJob(ctx, jobID); err != nil {
		return "", err
	}
	hooks := s.formaHooks()
	if hooks.Reference == nil || hooks.Allowed == nil || !hooks.Allowed(false) {
		return "", fmt.Errorf("Forma is unavailable in Game Maker")
	}
	return hooks.Reference(ctx)
}

func (s *Service) GenerateFormaModel(ctx context.Context, jobID, name, source string) (ImportedAssetPack, error) {
	if err := s.checkFormaJob(ctx, jobID); err != nil {
		return ImportedAssetPack{}, err
	}
	name = strings.TrimSpace(name)
	if len(name) > 480 {
		return ImportedAssetPack{}, fmt.Errorf("Forma model name is too long")
	}
	hooks := s.formaHooks()
	if hooks.Generate == nil || hooks.Allowed == nil || !hooks.Allowed(true) {
		return ImportedAssetPack{}, fmt.Errorf("Forma generation is unavailable in Game Maker")
	}
	build, err := hooks.Generate(ctx, source)
	if err != nil {
		return ImportedAssetPack{}, err
	}
	pack, err := s.publishFormaModel(ctx, jobID, build, "forma-pipe:"+build.EngineVersion)
	pack.Label = name
	return pack, err
}

func (s *Service) checkFormaJob(ctx context.Context, jobID string) error {
	if err := s.checkFormaJobMutation(ctx, jobID); err != nil {
		return err
	}
	p, _, err := s.ProjectForJob(ctx, jobID)
	if err != nil {
		return err
	}
	if p.Dimension != "3d" {
		return fmt.Errorf("Forma models require a 3D project")
	}
	return nil
}

func (s *Service) checkFormaJobMutation(ctx context.Context, jobID string) error {
	if err := s.CheckJobMutation(ctx, jobID); err != nil {
		return err
	}
	s.mu.RLock()
	jobCtx := s.jobContexts[jobID]
	s.mu.RUnlock()
	if jobCtx != nil && jobCtx.Err() != nil {
		return jobCtx.Err()
	}
	return nil
}

func formaModelPack(hash, provenance string) ImportedAssetPack {
	base := "assets/forma/" + hash + "/"
	manifest := base + "manifest.json"
	id := "forma-" + hash[:16]
	return ImportedAssetPack{
		ID: id, Kind: "model3d", Version: formaPackVersion, Metadata: manifest, Base: base, Image: base + "model.glb",
		AssetIDs: []string{id}, Manifests: map[string]string{id: manifest},
		Generator: "forma", Provenance: provenance,
		Guide: "This static model is in metres with +Y up. The manifest and GLB are project-local. Pass base to loadAsset, and dispose the instance and asset handle during teardown.",
		ThreeExample: fmt.Sprintf(`import { loadAsset, createInstance } from '../vendor/aurago-three-assets-1.js';
import meta from '../%s';
const asset = await loadAsset(meta, %q, %q);
const instance = createInstance(asset);
scene.add(instance.root);`, manifest, id, base),
	}
}

func (s *Service) publishFormaModel(ctx context.Context, jobID string, build forma.BuildResult, provenance string) (ImportedAssetPack, error) {
	if err := build.VerifyGLB(); err != nil {
		return ImportedAssetPack{}, err
	}
	if int64(len(build.GLB)) > s.opts.MaxAssetBytes {
		return ImportedAssetPack{}, fmt.Errorf("Forma model exceeds the configured asset limit")
	}
	hash := sha256Bytes(build.GLB)
	pack := formaModelPack(hash, provenance)
	asset := ModelAsset{
		ID: pack.AssetIDs[0], Name: "Forma model", Kind: "model3d", View: "3d",
		Category: "forma", Forward: "+Z", Up: "+Y", Units: "m", Origin: "authored",
		LODs: []ModelFile{{
			File: "model.glb", Bytes: int64(len(build.GLB)), SHA256: hash,
			Triangles: build.Triangles, Level: 0,
		}},
		Animations: []ModelAnimation{},
		Materials:  build.Materials,
	}
	asset.Bounds.Min, asset.Bounds.Max = build.Bounds[0], build.Bounds[1]
	manifest, err := json.Marshal(ModelManifest{
		AssetPackSummary: AssetPackSummary{ID: pack.ID, Kind: pack.Kind, Version: pack.Version, Name: "Forma model"},
		SchemaVersion:    1, Assets: []ModelAsset{asset},
	})
	if err != nil {
		return ImportedAssetPack{}, fmt.Errorf("encode Forma model manifest: %w", err)
	}
	if int64(len(manifest)+1) > s.opts.MaxFileBytes {
		return ImportedAssetPack{}, fmt.Errorf("Forma manifest exceeds the configured file limit")
	}
	stage, err := s.JobDirectory(jobID)
	if err != nil {
		return ImportedAssetPack{}, err
	}
	s.buildMu.Lock()
	defer s.buildMu.Unlock()
	admit := func() error {
		if err := s.checkFormaJobMutation(ctx, jobID); err != nil {
			return err
		}
		hooks := s.formaHooks()
		if hooks.Allowed == nil || !hooks.Allowed(true) {
			return fmt.Errorf("Forma is unavailable in Game Maker")
		}
		return nil
	}
	if err := admit(); err != nil {
		return ImportedAssetPack{}, err
	}
	return s.publishAssetSelection(ctx, jobID, stage, path.Dir(pack.Metadata), map[string][]byte{
		"model.glb": build.GLB, "manifest.json": append(manifest, '\n'),
	}, pack, admit)
}

func (s *Service) prepareFormaPacks(ctx context.Context, job Job, project Project, selections []FormaSelection) ([]ImportedAssetPack, error) {
	if project.Dimension != "3d" {
		return nil, nil
	}
	packs, err := s.retainedFormaPacks(ctx, job)
	if err != nil {
		return nil, err
	}
	for _, sel := range selections {
		provenance := "library:" + sel.ModelID + "@" + strconv.Itoa(sel.Version)
		retained := false
		for _, pack := range packs {
			if pack.Provenance == provenance {
				retained = true
				break
			}
		}
		if retained {
			continue
		}
		if err := s.checkFormaJobMutation(ctx, job.ID); err != nil {
			return nil, err
		}
		hooks := s.formaHooks()
		if hooks.Artifact == nil || hooks.Allowed == nil || !hooks.Allowed(true) {
			return nil, fmt.Errorf("Forma library imports are unavailable in Game Maker")
		}
		build, err := hooks.Artifact(ctx, sel.ModelID, sel.Version)
		if err != nil {
			return nil, fmt.Errorf("read selected Forma model version: %w", err)
		}
		pack, err := s.publishFormaModel(ctx, job.ID, build, provenance)
		if err != nil {
			return nil, err
		}
		packs = append(packs, pack)
	}
	unique := packs[:0]
	seenPath := map[string]bool{}
	for _, pack := range packs {
		if !seenPath[pack.Metadata] {
			unique = append(unique, pack)
			seenPath[pack.Metadata] = true
		}
	}
	return unique, nil
}

// A resumed or edited game already owns copies of its dependencies.
func (s *Service) retainedFormaPacks(ctx context.Context, job Job) ([]ImportedAssetPack, error) {
	stage, err := s.JobDirectory(job.ID)
	if err != nil {
		return nil, err
	}
	rows, err := s.db.QueryContext(ctx, `SELECT path, content_hash, provenance FROM gm_assets
		WHERE project_id=? AND generator='forma' AND path LIKE 'assets/forma/%/manifest.json'
		ORDER BY created_at DESC LIMIT 32`, job.ProjectID)
	if err != nil {
		return nil, fmt.Errorf("read project Forma assets: %w", err)
	}
	defer rows.Close()
	var out []ImportedAssetPack
	verified := map[string]bool{}
	checked := map[string]bool{}
	for rows.Next() {
		var relative, digest, provenance string
		if err := rows.Scan(&relative, &digest, &provenance); err != nil {
			return nil, err
		}
		hash := path.Base(path.Dir(relative))
		if len(hash) != 64 {
			continue
		}
		if _, err := hex.DecodeString(hash); err != nil || relative != "assets/forma/"+hash+"/manifest.json" {
			continue
		}
		if !checked[hash] {
			verified[hash] = s.verifyRetainedFormaModel(stage, relative, digest, hash)
			checked[hash] = true
		}
		if verified[hash] {
			out = append(out, formaModelPack(hash, provenance))
		}
	}
	return out, rows.Err()
}

func (s *Service) verifyRetainedFormaModel(stage, metadata, metadataHash, modelHash string) bool {
	name, _, err := secureJoin(stage, metadata, false)
	if err != nil {
		return false
	}
	info, err := os.Lstat(name)
	if err != nil || !info.Mode().IsRegular() || info.Size() > 16<<10 {
		return false
	}
	file, err := os.Open(name)
	if err != nil {
		return false
	}
	raw, err := io.ReadAll(io.LimitReader(file, (16<<10)+1))
	_ = file.Close()
	if err != nil || sha256Bytes(raw) != metadataHash {
		return false
	}
	var manifest ModelManifest
	if json.Unmarshal(raw, &manifest) != nil || manifest.Version != formaPackVersion ||
		manifest.Kind != "model3d" || len(manifest.Assets) != 1 || len(manifest.Assets[0].LODs) != 1 {
		return false
	}
	model := manifest.Assets[0].LODs[0]
	if model.File != "model.glb" || model.SHA256 != modelHash ||
		model.Bytes < 28 || model.Bytes > min(s.opts.MaxAssetBytes, forma.MaxArtifactBytes) {
		return false
	}
	name, _, err = secureJoin(stage, path.Join(path.Dir(metadata), model.File), false)
	if err != nil {
		return false
	}
	info, err = os.Lstat(name)
	if err != nil || !info.Mode().IsRegular() || info.Size() != model.Bytes {
		return false
	}
	file, err = os.Open(name)
	if err != nil {
		return false
	}
	defer file.Close()
	digest := sha256.New()
	n, err := io.Copy(digest, io.LimitReader(file, model.Bytes+1))
	return err == nil && n == model.Bytes && hex.EncodeToString(digest.Sum(nil)) == modelHash
}
