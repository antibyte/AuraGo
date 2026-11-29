package agent

import (
	"context"
	"fmt"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"aurago/internal/gamemaker"
)

// describe_pack must answer with the bounded pack overview: a scoped Studio
// run has no read_tool_output, so the legacy full sheet/manifest answer above
// the tool output limit collapsed into a truncated envelope without pack data.
func TestGameMakerDescribePackReturnsBoundedOverview(t *testing.T) {
	root := t.TempDir()
	s, err := gamemaker.NewService(gamemaker.Options{DBPath: filepath.Join(root, "games.db"), WorkspacePath: filepath.Join(root, "games"), Enabled: true, AllowCreate: true, AllowEdit: true})
	if err != nil {
		t.Fatal(err)
	}
	defer s.Close()
	previous := gamemaker.DefaultService()
	gamemaker.SetDefaultService(s)
	defer gamemaker.SetDefaultService(previous)
	s.SetSkillStatus(nil, true)
	project, err := s.CreateProject(context.Background(), gamemaker.CreateProjectRequest{Name: "Overview", Description: "Browse asset packs", Dimension: "2d"})
	if err != nil {
		t.Fatal(err)
	}
	s.SetRunner(gameMakerPlanTestRunner(func(ctx context.Context, run gamemaker.JobRun) error {
		bound := gamemaker.WithJobContext(ctx, run.Job.ID)
		for _, pack := range []struct{ id, want string }{
			{"buildings-structures", `"assets_total":100`},
			{"aurago-isometric", `"assets_total":240`},
			{"human-characters-animated", `"columns":10`},
		} {
			out, _ := dispatchGameMaker(bound, ToolCall{Action: "game_maker_asset", Params: map[string]any{"operation": "describe_pack", "pack_id": pack.id}}, nil)
			if !strings.Contains(out, `"status":"ok"`) || !strings.Contains(out, pack.want) {
				return fmt.Errorf("describe_pack %s lost its overview: %s", pack.id, out)
			}
			if len(out) >= 50000 {
				return fmt.Errorf("describe_pack %s answer is %d bytes; the bounded overview must stay inline", pack.id, len(out))
			}
			if !strings.Contains(out, `"next_action"`) || !strings.Contains(out, "describe_asset") {
				return fmt.Errorf("describe_pack %s omits the describe_asset continuation", pack.id)
			}
		}
		return fmt.Errorf("verified overview")
	}))
	job, err := s.StartJob(context.Background(), project.ID, gamemaker.StartJobRequest{})
	if err != nil {
		t.Fatal(err)
	}
	for deadline := time.Now().Add(15 * time.Second); ; {
		done, err := s.GetJob(context.Background(), job.ID)
		if err == nil && done.Status == "failed" {
			if done.Error != "verified overview" {
				t.Fatal(done.Error)
			}
			break
		}
		if time.Now().After(deadline) {
			t.Fatal("overview check did not finish")
		}
		time.Sleep(5 * time.Millisecond)
	}
}

// The vendor hint must stay honest: several vendor files are readable helper
// sources, so the hint points to the reference that carries their complete
// API instead of claiming every bundle is a minified build.
func TestGameMakerVendorHintRedirectsWithoutFalseClaims(t *testing.T) {
	for path, want := range map[string]string{
		"vendor/aurago-game-1.js":                  "game_maker_project reference",
		"vendor/phaser-4.2.1.min.js":               "read-only",
		"./vendor/aurago-three-assets-1.js":        "do not reverse-engineer",
		"vendor/aurago-effects-3d-1.js":            "game_maker_project reference",
		"src/main.ts":                              "",
		"vendor/notes.txt":                         "",
		"assets/builtin/space-shooter/2/sheet.png": "",
	} {
		hint := gameMakerVendorHint(path)
		if want == "" {
			if hint != "" {
				t.Fatalf("hint for %q must stay empty, got %q", path, hint)
			}
			continue
		}
		if !strings.Contains(hint, want) {
			t.Fatalf("hint for %q lacks %q: %q", path, want, hint)
		}
		if strings.Contains(hint, "minified runtime builds") {
			t.Fatalf("hint for %q keeps the blanket minified claim: %q", path, hint)
		}
	}
}
