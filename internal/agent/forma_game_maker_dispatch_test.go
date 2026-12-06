package agent

import (
	"context"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"aurago/internal/forma"
	"aurago/internal/gamemaker"
)

func TestGameMakerFormaDispatch(t *testing.T) {
	engine, err := forma.NewEngine(t.Context())
	if err != nil {
		t.Fatal(err)
	}
	defer engine.Close(context.Background())
	const source = "planter = box(1, 0.6, 0.4) | color(0.3, 0.6, 0.2)"
	for _, dimension := range []string{"2d", "3d"} {
		t.Run(dimension, func(t *testing.T) {
			root := t.TempDir()
			service, err := gamemaker.NewService(gamemaker.Options{
				DBPath: filepath.Join(root, "game.db"), WorkspacePath: filepath.Join(root, "workspace"),
				Enabled: true, AllowCreate: true, AllowEdit: true,
			})
			if err != nil {
				t.Fatal(err)
			}
			defer service.Close()
			previous := gamemaker.DefaultService()
			gamemaker.SetDefaultService(service)
			defer gamemaker.SetDefaultService(previous)
			service.SetForma(gamemaker.FormaHooks{Allowed: func(bool) bool { return true }, Generate: engine.Build})
			project, err := service.CreateProject(t.Context(), gamemaker.CreateProjectRequest{
				Name: "Forma dispatch test", Description: "Generate one planter.", Dimension: dimension,
			})
			if err != nil {
				t.Fatal(err)
			}
			replies := make(chan [2]string, 1)
			service.SetRunner(gameMakerPlanTestRunner(func(ctx context.Context, run gamemaker.JobRun) error {
				call := ToolCall{
					Action: "game_maker_asset", Operation: "generate",
					Params: map[string]any{"job_id": run.Job.ID, "kind": "model3d", "source": source, "name": "Planter"},
				}
				unbound, _ := dispatchGameMaker(context.Background(), call, nil)
				bound, _ := dispatchGameMaker(gamemaker.WithJobContext(ctx, run.Job.ID), call, nil)
				replies <- [2]string{unbound, bound}
				return nil
			}))
			if _, err := service.StartJob(t.Context(), project.ID, gamemaker.StartJobRequest{}); err != nil {
				t.Fatal(err)
			}
			select {
			case output := <-replies:
				if !strings.Contains(output[0], "requires a bound 3D Studio job") {
					t.Fatalf("unbound call was admitted: %s", output[0])
				}
				if dimension == "2d" {
					if !strings.Contains(output[1], "Forma models require a 3D project") {
						t.Fatalf("2D call was admitted: %s", output[1])
					}
				} else if !strings.Contains(output[1], `"status":"ok"`) ||
					!strings.Contains(output[1], "assets/forma/") || !strings.Contains(output[1], "manifest.json") {
					t.Fatalf("bound 3D call did not return a local model: %s", output[1])
				}
			case <-time.After(15 * time.Second):
				t.Fatal("Forma dispatch did not complete")
			}
		})
	}
}
