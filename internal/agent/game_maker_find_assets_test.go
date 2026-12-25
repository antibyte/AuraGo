package agent

import (
	"context"
	"encoding/json"
	"errors"
	"path/filepath"
	"slices"
	"strings"
	"testing"
	"time"

	"aurago/internal/config"
	"aurago/internal/gamemaker"
	"aurago/internal/prompts"

	openai "github.com/sashabaranov/go-openai"
)

func TestGameMakerFindAssets(t *testing.T) {
	root := t.TempDir()
	s, err := gamemaker.NewService(gamemaker.Options{
		DBPath: filepath.Join(root, "games.db"), WorkspacePath: filepath.Join(root, "games"),
		Enabled: true, AllowCreate: true, AllowEdit: true,
	})
	if err != nil {
		t.Fatal(err)
	}
	defer s.Close()
	previous := gamemaker.DefaultService()
	gamemaker.SetDefaultService(s)
	defer gamemaker.SetDefaultService(previous)
	s.SetSkillStatus(nil, true)
	project, err := s.CreateProject(t.Context(), gamemaker.CreateProjectRequest{Name: "Race", Description: "Private project description", Dimension: "3d"})
	if err != nil {
		t.Fatal(err)
	}
	ready := make(chan struct{})
	stop := make(chan struct{})
	defer close(stop)
	s.SetRunner(gameMakerPlanTestRunner(func(ctx context.Context, run gamemaker.JobRun) error {
		close(ready)
		select {
		case <-stop:
		case <-ctx.Done():
		}
		return errors.New("fixture complete")
	}))
	job, err := s.StartJob(t.Context(), project.ID, gamemaker.StartJobRequest{})
	if err != nil {
		t.Fatal(err)
	}
	select {
	case <-ready:
	case <-time.After(10 * time.Second):
		t.Fatal("job not started")
	}
	bound := gamemaker.WithJobContext(t.Context(), job.ID)
	call := ToolCall{Action: "find_assets", Query: "Rainy car race"}
	if d := DescribeAction(call, nil); d.Mutating || d.Operation != "search" || d.HighRisk {
		t.Fatalf("unexpected action: %+v", d)
	}
	if prompts.ToolManualID(call.Action) != "game_maker" || toolSchemaExists(call.Action, appendGameMakerToolSchemas(nil, ToolFeatureFlags{GameMakerEnabled: true})) {
		t.Fatal("finder must use the shared manual and remain private to Studio")
	}
	unbound := ToolCall{Action: call.Action, Params: map[string]any{"job_id": job.ID}}
	if out, _ := dispatchGameMaker(t.Context(), unbound, nil); !strings.Contains(out, "requires a bound Studio job") {
		t.Fatal(out)
	}
	if out, _ := dispatchGameMaker(bound, ToolCall{Action: call.Action, Params: map[string]any{"job_id": "other"}}, nil); !strings.Contains(out, "does not match") {
		t.Fatal(out)
	}
	before, err := s.ListJobFiles(bound, job.ID)
	if err != nil {
		t.Fatal(err)
	}
	const carSearch = `{"searches":[{"query":"sedan","kind":"art"},{"query":"sedan","kind":"art"}]}`
	for _, test := range []struct {
		name, search, ranking string
		calls                 int
		want                  string
	}{
		{"model", carSearch, `{"picks":[1,-1,1,1000]}`, 2, `"kind":"model3d"`},
		{"empty library search", `{"searches":[{"query":"zzzznosuchasset"}]}`, "", 1, `"matches":[]`},
		{"no suitable picks", carSearch, `{"picks":[]}`, 2, `"matches":[]`},
		{"invalid search", "not JSON", "", 1, `"status":"error"`},
		{"unsupported kind", `{"searches":[{"kind":"shell","query":"x"}]}`, "", 1, `"status":"error"`},
		{"invalid picks", carSearch, `{"picks":["not-an-id"]}`, 2, `"status":"error"`},
		{"cancelled", carSearch, "", 1, `"status":"error"`},
		{"missing budget", carSearch, "", 0, `"status":"error"`},
		{"unexpected tool", carSearch, "", 1, `"status":"error"`},
	} {
		t.Run(test.name, func(t *testing.T) {
			ctx, cancel := context.WithCancel(bound)
			defer cancel()
			cfg := &config.Config{}
			cfg.LLM.Model = "primary-model"
			cfg.Agent.ContextWindow = 6000
			cfg.Budget.Enabled = test.name == "missing budget"
			client := &minimalLoopRouteClient{routes: minimalLoopTestRoutes()}
			client.respond = func(req openai.ChatCompletionRequest, n int) (openai.ChatCompletionResponse, error) {
				if len(req.Tools) != 0 || req.Model != cfg.LLM.Model {
					t.Fatalf("unexpected finder request: %s %d", req.Model, len(req.Tools))
				}
				if test.name == "cancelled" {
					cancel()
				}
				if test.name == "unexpected tool" {
					return gameMakerCacheToolResponse("unwanted", "execute"), nil
				}
				response := gameMakerCacheFinalResponse()
				response.Choices[0].Message.Content = test.search
				if n == 2 {
					response.Choices[0].Message.Content = test.ranking
				}
				return response, nil
			}
			observed := 0
			dc := &DispatchContext{Cfg: cfg, LLMClient: client, toolLLMUsageObserver: &PromptUsageObserver{Observe: func(PromptUsageObservation) { observed++ }}}
			out, handled := dispatchGameMaker(ctx, call, dc)
			if !handled || !strings.Contains(out, test.want) || len(client.requests) != test.calls || observed != test.calls {
				t.Fatalf("calls=%d observed=%d: %s", len(client.requests), observed, out)
			}
			if test.name == "model" {
				var reply struct {
					Matches []gamemaker.AssetSearchResult `json:"matches"`
				}
				if err := json.Unmarshal([]byte(strings.TrimPrefix(out, "Tool Output: ")), &reply); err != nil || len(reply.Matches) != 1 {
					t.Fatalf("invalid result %s", out)
				}
				m := reply.Matches[0]
				if _, err := s.DescribeAsset(m.PackID, m.AssetID, m.AssemblyID); err != nil {
					t.Fatalf("unusable model: %v", err)
				}
			}
		})
	}
	after, err := s.ListJobFiles(bound, job.ID)
	if err != nil || !slices.Equal(before, after) {
		t.Fatalf("finder changed draft files: %v -> %v, %v", before, after, err)
	}
}

func TestGameMakerFindAssetsTextMode(t *testing.T) {
	r := replayGameMaker(t, "2d", []string{
		`{"tool":"find_assets","arguments":{"query":"Cozy rainy forest, rain effect"}}`,
		`{"searches":[{"query":"rain","kind":"effect"}]}`,
		`{"picks":[1]}`,
		`{"tool":"game_maker_project","arguments":{"operation":"finish"}}`,
	}, func(run *RunConfig) {
		run.NativeToolSchemas = GameMakerPhaseToolSchemas("building", "2d")
		run.Config.Agent.ActionPolicy.Enabled = true
		run.ExecutionHooks = &ExecutionHooks{}
	})
	requireTextModeWithoutDenial(t, r)
	if !r.accepted || !slices.Contains(r.toolResults(), "find_assets/search:ok") || !strings.Contains(r.shown, "aurago-effects") {
		t.Fatalf("finder did not reach the text-mode agent: %v, %.1400s", r.toolResults(), r.shown)
	}
}

func TestGameMakerFindAssetsCompleteAssembliesAndEffects(t *testing.T) {
	root := t.TempDir()
	s, err := gamemaker.NewService(gamemaker.Options{DBPath: filepath.Join(root, "games.db"), WorkspacePath: filepath.Join(root, "games"), Enabled: true})
	if err != nil {
		t.Fatal(err)
	}
	defer s.Close()
	search := gameAssetSearch{Query: "tank", Kind: "art", View: "side"}
	matches, err := gameAssetCandidates(t.Context(), s, "2d", []gameAssetSearch{search, search, {Query: "rain", Kind: "effect"}})
	if err != nil {
		t.Fatal(err)
	}
	var tank, effect bool
	seen := map[string]bool{}
	for _, m := range matches {
		key := m.PackID + "/" + m.Entity
		if m.Fragment || seen[key] || m.Kind == "model3d" {
			t.Fatalf("invalid candidate: %+v", m)
		}
		seen[key] = true
		tank = tank || m.PackID == "vehicles-planes" && m.AssemblyID == "tank" && m.AssetID == ""
		effect = effect || m.Kind == "effect"
		if _, err := s.DescribeAsset(m.PackID, m.AssetID, m.AssemblyID); err != nil {
			t.Fatalf("%s: %v", key, err)
		}
	}
	if !tank || !effect {
		t.Fatalf("missing tank or rain: %+v", matches)
	}
}
