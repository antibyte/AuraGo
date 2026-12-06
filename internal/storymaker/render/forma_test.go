package render

import (
	"bytes"
	"context"
	"encoding/json"
	"strings"
	"testing"

	"aurago/internal/forma"
	"aurago/internal/storymaker"
)

func TestFormaSnapshotPinsOnlyReferencedGeometry(t *testing.T) {
	ctx := t.Context()
	store := storymaker.NewMemStore()
	projects := storymaker.NewProjectStore(store, "stories")
	pr, story, _, err := projects.Create(ctx, "Scene", "", 0)
	if err != nil {
		t.Fatal(err)
	}
	engine, err := forma.NewEngine(ctx)
	if err != nil {
		t.Fatal(err)
	}
	defer engine.Close(context.Background())
	makeProp := func(source string) storymaker.FormaModel {
		t.Helper()
		build, err := engine.Build(ctx, source)
		if err != nil {
			t.Fatal(err)
		}
		m, err := projects.SaveFormaModel(ctx, pr.ID, "Forma prop", "", 0, build)
		if err != nil {
			t.Fatal(err)
		}
		return m
	}
	m := makeProp("body = box(1, 1, 1)")
	unused := makeProp("unused = sphere(0.5)")
	story.Scenes[0].Props = []storymaker.Prop{{Item: m.Item}}
	story.Scenes[0].Beats = []storymaker.Beat{{Do: "show", Item: m.Item}}
	models, files, err := projects.SnapshotForma(ctx, pr.ID, &story)
	if err != nil || len(models) != 1 || len(files) != 1 {
		t.Fatalf("snapshot: %v %v", models, err)
	}
	plan := Plan{FormaModels: models, FormaFiles: files}
	filename := "stories/" + pr.ID + "/assets/" + m.File().Path
	if _, err = store.WriteFile(ctx, filename, []byte("changed"), ""); err != nil {
		t.Fatal(err)
	}
	if _, _, err = projects.SnapshotForma(ctx, pr.ID, &story); err == nil {
		t.Fatal("accepted modified geometry")
	}
	if _, _, err = projects.LoadFormaModel(ctx, pr.ID, "../"+m.Item); err == nil {
		t.Fatal("accepted invalid model key")
	}
	raw := []byte(`{"entries":[{"id":"prop.pen"}],"files":[],"version":"original"}`)
	snap := &Snapshot{CatalogFiles: map[string][]byte{"catalog.json": raw}}
	if err = plan.addFormaAssets(snap); err != nil {
		t.Fatal(err)
	}
	var catalog struct {
		Entries []struct {
			ID    string `json:"id"`
			Model string `json:"forma_model"`
		} `json:"entries"`
		Files   []storymaker.CatalogFile `json:"files"`
		Version string                   `json:"version"`
	}
	if err = json.Unmarshal(snap.CatalogFiles["catalog.json"], &catalog); err != nil {
		t.Fatal(err)
	}
	if catalog.Version != "original" || len(catalog.Entries) != 2 || catalog.Entries[1].ID != m.Item || catalog.Entries[1].Model != m.File().Path ||
		len(catalog.Files) != 1 || catalog.Files[0] != m.File() || !bytes.HasPrefix(snap.CatalogFiles[m.File().Path], []byte("glTF")) ||
		snap.CatalogFiles[unused.File().Path] != nil || strings.Contains(string(raw), m.Item) {
		t.Fatalf("bad private catalog: %+v", catalog)
	}
}
