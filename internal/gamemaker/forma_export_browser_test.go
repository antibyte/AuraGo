package gamemaker

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"path/filepath"
	"strings"
	"testing"
	"testing/fstest"
	"time"

	"aurago/internal/forma"
	"aurago/internal/testutil"

	"github.com/go-rod/rod"
	"github.com/go-rod/rod/lib/launcher"
)

// Load the published ZIP in a fresh origin with the source library deleted.
// Both independently generated and explicitly selected models must survive.
func TestFormaGameExportBrowser(t *testing.T) {
	bin := testutil.RequireBrowserBin(t)
	ctx := t.Context()
	engine, err := forma.NewEngine(ctx)
	if err != nil {
		t.Fatal(err)
	}
	defer engine.Close(context.Background())
	lib, err := forma.OpenLibrary(filepath.Join(t.TempDir(), "forma.db"))
	if err != nil {
		t.Fatal(err)
	}
	defer lib.Close()
	const source = "planter = box(1, 1, 0.5) | color(0.3, 0.6, 0.8)"
	build, err := engine.Build(ctx, source)
	if err != nil {
		t.Fatal(err)
	}
	saved, err := lib.Save(ctx, "owner", forma.SaveRequest{Name: "Planter", Source: source, Build: build})
	if err != nil {
		t.Fatal(err)
	}
	s := newTestService(t)
	s.SetForma(FormaHooks{
		Allowed: func(bool) bool { return true },
		Artifact: func(ctx context.Context, id string, version int) (forma.BuildResult, error) {
			rev, err := lib.Get(ctx, "owner", id, version)
			return forma.BuildResult{Inspection: rev.Inspection, GLB: rev.GLB}, err
		},
		Generate:  engine.Build,
		Reference: func(ctx context.Context) (string, error) { return engine.Reference(ctx, "") },
	})
	project := createTestProject(t, s, "3d")
	s.SetRunner(freeAgentRunner(func(ctx context.Context, run JobRun) error {
		if len(run.AssetPacks) != 1 {
			return fmt.Errorf("expected one selected Forma model, got %d packs", len(run.AssetPacks))
		}
		if _, err := s.AddLibrary(ctx, run.Job.ID, "three"); err != nil {
			return err
		}
		generated, err := s.GenerateFormaModel(ctx, run.Job.ID, "Ball", "ball = sphere(0.35) | color(0.9, 0.5, 0.2)")
		if err != nil {
			return err
		}
		paths, err := json.Marshal([]string{run.AssetPacks[0].Metadata, generated.Metadata})
		if err != nil {
			return err
		}
		html := strings.Replace(formaExportPage, "MODEL_PATHS", string(paths), 1)
		if _, err := s.WriteJobFileChecked(ctx, run.Job.ID, "index.html", html, ""); err != nil {
			return err
		}
		if build := s.FinishJob(ctx, run.Job.ID); !build.OK {
			return fmt.Errorf("finish: %+v", build.Diagnostics)
		}
		return nil
	}))
	job, err := s.StartJob(ctx, project.ID, StartJobRequest{
		Prompt:      "Show a planter and a ball.",
		FormaModels: []FormaSelection{{ModelID: saved.ID, Version: saved.Revision}},
	})
	if err != nil {
		t.Fatal(err)
	}
	if done := waitJob(t, s, job.ID); done.Status != "ready" {
		t.Fatalf("publish: %s: %s", done.Status, done.Error)
	}
	if err := lib.Delete(ctx, "owner", saved.ID, saved.Revision); err != nil {
		t.Fatal(err)
	}
	fs := fstest.MapFS{}
	glbs := 0
	for name, data := range readExportFixture(t, s, project) {
		if strings.HasSuffix(name, ".forma") || strings.HasPrefix(name, ".") {
			t.Fatalf("unexpected private source in game: %s", name)
		}
		if strings.HasSuffix(name, ".glb") {
			glbs++
		}
		fs[name] = &fstest.MapFile{Data: data}
	}
	if glbs != 2 {
		t.Fatalf("ZIP has %d GLBs, want 2", glbs)
	}
	server := testutil.NewHTTPServer(t, http.StripPrefix("/game/", http.FileServerFS(fs)))
	defer server.Close()
	launch := launcher.New().Bin(bin).Headless(true).NoSandbox(true).Set("enable-unsafe-swiftshader")
	browser := rod.New().ControlURL(launch.MustLaunch()).MustConnect()
	defer launch.Cleanup()
	defer browser.Close()
	page := browser.MustPage(server.URL + "/game/").Timeout(45 * time.Second)
	page.MustWait(`() => !!window.formaResult`)
	if got := page.MustEval(`() => window.formaResult`).Str(); got != "ok" {
		t.Fatal(got)
	}
}

const formaExportPage = `<!doctype html><title>Forma export</title><body>
<script type="module">
try {
    const A = await import('./vendor/aurago-three-assets-1.js');
    const scene = new A.THREE.Scene();
    const camera = new A.THREE.PerspectiveCamera(45, 2, 0.01, 20);
    camera.position.z = 4;
    const renderer = new A.THREE.WebGLRenderer();
    renderer.setSize(480, 240);
    document.body.append(renderer.domElement);
    scene.add(new A.THREE.HemisphereLight(0xffffff, 0x666666, 2));
    for (const path of MODEL_PATHS) {
        const manifest = await (await fetch(path)).json();
        const base = path.slice(0, path.lastIndexOf('/') + 1);
        const asset = await A.loadAsset(manifest, manifest.assets[0].id, base);
        const instance = A.createInstance(asset);
        if (new A.THREE.Box3().setFromObject(instance.root).isEmpty()) throw Error('empty model');
        instance.root.position.x = scene.children.length === 1 ? -0.75 : 0.75;
        scene.add(instance.root);
    }
    renderer.render(scene, camera);
    if (renderer.info.render.calls < 2) throw Error('missing model draw');
    window.formaResult = 'ok';
} catch (error) {
    window.formaResult = String(error);
}
</script>`
