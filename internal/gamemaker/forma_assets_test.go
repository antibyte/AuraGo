package gamemaker

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"aurago/internal/forma"
)

func TestRetainedFormaModelVerifiesGLB(t *testing.T) {
	service := &Service{opts: Options{MaxAssetBytes: forma.MaxArtifactBytes}}
	stage := t.TempDir()
	// The receipt is written after validating the GLB and contains its exact hash.
	glb := bytes.Repeat([]byte{1, 2, 3, 4}, 16)
	modelHash := sha256Bytes(glb)
	pack := formaModelPack(modelHash, "library:example@1")
	manifest := ModelManifest{
		AssetPackSummary: AssetPackSummary{Kind: pack.Kind, Version: pack.Version},
		Assets: []ModelAsset{{LODs: []ModelFile{{
			File: "model.glb", Bytes: int64(len(glb)), SHA256: modelHash,
		}}}},
	}
	raw, err := json.Marshal(manifest)
	if err != nil {
		t.Fatal(err)
	}
	metadataPath := filepath.Join(stage, filepath.FromSlash(pack.Metadata))
	if err := os.MkdirAll(filepath.Dir(metadataPath), 0750); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(metadataPath, raw, 0600); err != nil {
		t.Fatal(err)
	}
	modelPath := filepath.Join(filepath.Dir(metadataPath), "model.glb")
	if err := os.WriteFile(modelPath, glb, 0600); err != nil {
		t.Fatal(err)
	}
	metadataHash := sha256Bytes(raw)
	if !service.verifyRetainedFormaModel(stage, pack.Metadata, metadataHash, modelHash) {
		t.Fatal("valid retained Forma copy was not recognized")
	}
	glb[17]++
	if err := os.WriteFile(modelPath, glb, 0600); err != nil {
		t.Fatal(err)
	}
	if service.verifyRetainedFormaModel(stage, pack.Metadata, metadataHash, modelHash) {
		t.Fatal("retained Forma copy accepted modified GLB bytes")
	}
}

func TestFormaSelectionReusesGeneratedCopyOnResume(t *testing.T) {
	s := newTestService(t)
	ctx := t.Context()
	engine, err := forma.NewEngine(ctx)
	if err != nil {
		t.Fatal(err)
	}
	defer engine.Close(context.Background())
	const source = "planter = box(1, 0.6, 0.4)"
	build, err := engine.Build(ctx, source)
	if err != nil {
		t.Fatal(err)
	}
	s.SetForma(FormaHooks{
		Allowed: func(bool) bool { return true },
		Artifact: func(_ context.Context, id string, revision int) (forma.BuildResult, error) {
			if id != "model_for_test" || revision != 7 {
				return forma.BuildResult{}, fmt.Errorf("unexpected library selection %q@%d", id, revision)
			}
			return build, nil
		},
		Generate: engine.Build,
	})
	project := createTestProject(t, s, "3d")
	s.SetRunner(freeAgentRunner(func(ctx context.Context, run JobRun) error {
		if len(run.AssetPacks) != 1 {
			return fmt.Errorf("expected one Forma copy, got %d", len(run.AssetPacks))
		}
		if run.Job.ResumeFrom != "" {
			return fmt.Errorf("existing Forma model ready")
		}
		pack, err := s.GenerateFormaModel(ctx, run.Job.ID, "Planter", source)
		if err != nil {
			return err
		}
		if pack.Metadata != run.AssetPacks[0].Metadata {
			return fmt.Errorf("byte-identical models used distinct files")
		}
		var provenanceCount int
		err = s.db.QueryRowContext(ctx, `SELECT COUNT(DISTINCT provenance) FROM gm_assets
			WHERE project_id=? AND generator='forma' AND path=?`, run.Project.ID, pack.Metadata).Scan(&provenanceCount)
		if err != nil || provenanceCount != 2 {
			return fmt.Errorf("received %d records for identical models: %v", provenanceCount, err)
		}
		return fmt.Errorf("stop after copied models")
	}))
	request := StartJobRequest{FormaModels: []FormaSelection{{ModelID: "model_for_test", Version: 7}}}
	job, err := s.StartJob(ctx, project.ID, request)
	if err != nil {
		t.Fatal(err)
	}
	if stopped := waitJob(t, s, job.ID); !strings.Contains(stopped.Error, "stop after copied models") {
		t.Fatalf("first run did not copy models: %+v", stopped)
	}
	s.SetForma(FormaHooks{}) // The resumed job cannot read the original library.
	request.Resume = true
	job, err = s.StartJob(ctx, project.ID, request)
	if err != nil {
		t.Fatal(err)
	}
	if resumed := waitJob(t, s, job.ID); !strings.Contains(resumed.Error, "existing Forma model ready") {
		t.Fatalf("resumed job could not use its local copy: %+v", resumed)
	}
}
