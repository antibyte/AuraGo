package server

import (
	"bytes"
	"encoding/json"
	"net/http"
	"strings"
	"testing"

	"aurago/internal/agent"
	"aurago/internal/config"
	"aurago/internal/storymaker"
)

func TestStorymakerFormaProjectIsolation(t *testing.T) {
	s, read, write := storymakerAPIFixture(t)
	t.Cleanup(s.closeForma)
	s.Cfg.Forma = config.FormaConfig{Enabled: true}
	s.Cfg.Storymaker.Agent.Enabled = true
	ctx := t.Context()
	acc, err := s.openForma(ctx, formaStudio, true)
	if err != nil {
		t.Fatal(err)
	}
	one, _, err := acc.buildAndSave(ctx, "", 0, "Roadster", formaDraftExample)
	if err != nil {
		t.Fatal(err)
	}
	if _, _, err = acc.buildAndSave(ctx, one.ID, 1, "Roadster", formaSmokeSource); err != nil {
		t.Fatal(err)
	}
	project := createStorymakerProject(t, s, write)
	id := project.Project.ID
	path := "/projects/" + id + "/forma"
	importRevision := func(token string, revision int, want int) *storymaker.FormaModel {
		t.Helper()
		body, _ := json.Marshal(map[string]any{"model_id": one.ID, "revision": revision})
		w := storymakerRequest(s, token, http.MethodPost, path, bytes.NewReader(body), map[string]string{"Content-Type": "application/json"})
		if w.Code != want {
			t.Fatalf("import status %d, want %d: %s", w.Code, want, w.Body)
		}
		if want != http.StatusOK {
			return nil
		}
		var model storymaker.FormaModel
		decodeBody(t, w, &model)
		return &model
	}
	importRevision(write, 1, http.StatusServiceUnavailable)
	formaTestUpdate(s, func(c *config.Config) { c.Forma.StorymakerEnabled = true; c.Forma.ReadOnly = true })
	importRevision(read, 1, http.StatusForbidden)
	importRevision(write, 0, http.StatusBadRequest)
	model := importRevision(write, 1, http.StatusOK)
	if !storymaker.IsFormaItem(model.Item) || model.Revision != 1 || model.ModelID != one.ID {
		t.Fatalf("incorrect project copy: %+v", model)
	}
	if again := importRevision(write, 1, http.StatusOK); again.Item != model.Item {
		t.Fatal("identical geometry was not reused")
	}
	rt, err := s.storymakerRuntime()
	if err != nil {
		t.Fatal(err)
	}
	generate := func() map[string]any {
		return s.storymakerFormaTool(ctx, rt.projects, id, agent.ToolCall{Operation: "generate", Params: map[string]any{"source": "tower = cyl(0.8, 3)", "name": "Tower"}})
	}
	out := generate()
	if out["status"] != "ok" {
		t.Fatalf("generate: %v", out)
	}
	created, _ := out["item"].(string)
	if !storymaker.IsFormaItem(created) || created == model.Item {
		t.Fatalf("generated item: %q", created)
	}
	library, err := acc.library.List(ctx, formaOwnerScope, "", 10, 0)
	if err != nil || len(library) != 1 || library[0].Revision != 2 {
		t.Fatalf("agent changed owner library: %v %v", library, err)
	}
	items, err := rt.projects.FormaModels(ctx, id)
	if err != nil || len(items) != 2 {
		t.Fatalf("project list: %v %v", items, err)
	}
	other := createStorymakerProject(t, s, write)
	if w := storymakerRequest(s, read, "GET", "/projects/"+other.Project.ID+"/forma/"+model.Item, nil, nil); w.Code != 404 {
		t.Fatalf("another project could read the prop: %d", w.Code)
	}
	formaTestUpdate(s, func(c *config.Config) { c.VirtualDesktop.ReadOnly = true })
	if out := generate(); out["code"] != "read_only" {
		t.Fatalf("readonly: %v", out)
	}
	formaTestUpdate(s, func(c *config.Config) { c.VirtualDesktop.ReadOnly = false; c.Forma.Enabled = false })
	if out := generate(); out["code"] != "disabled" {
		t.Fatalf("revoked: %v", out)
	}
	w := storymakerRequest(s, read, "GET", path+"/"+model.Item, nil, nil)
	if w.Code != 200 || w.Header().Get("Content-Type") != "model/gltf-binary" || !bytes.Equal(w.Body.Bytes(), one.GLB) {
		t.Fatalf("missing exact pinned copy: %d (%d bytes)", w.Code, w.Body.Len())
	}
	project.Story.Scenes[0].Props = []storymaker.Prop{{Item: model.Item}}
	project.Story.Scenes[0].Beats = []storymaker.Beat{{Do: "show", Item: created}}
	data, err := storymaker.CanonicalJSON(project.Story)
	if err != nil {
		t.Fatal(err)
	}
	w = storymakerRequest(s, write, "PUT", "/projects/"+id+"/story", bytes.NewReader(data), map[string]string{"If-Match": project.ETag})
	if w.Code != 200 || strings.Contains(w.Body.String(), "unknown_asset") {
		t.Fatalf("project props rejected: %d %s", w.Code, w.Body)
	}
}
