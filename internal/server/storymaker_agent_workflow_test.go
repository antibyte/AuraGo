package server

import (
	"context"
	"encoding/json"
	"fmt"
	"strings"
	"testing"
	"time"

	sm "aurago/internal/storymaker"
	"aurago/internal/storymaker/render"
)

func TestStorymakerAgentWorkflow(t *testing.T) {
	ctx := context.Background()
	for _, mode := range []string{sm.ModeCatalog, sm.ModeFree} {
		t.Run(mode, func(t *testing.T) {
			turns := smScriptHappyTurns()
			if mode == sm.ModeFree {
				turns = smScriptFreeTurns()
			}
			first := turns[sm.PhaseOutline][0].args["data"].(map[string]any)
			first["logline"] = "LOG_MARK"
			first["scenes"].([]any)[0].(map[string]any)["intent"] = "INTENT_MARK"
			if mode == sm.ModeCatalog {
				turns[sm.PhaseFill] = []smScriptTurn{smScriptStoryCall("put_scene", "s1", smScriptSceneOne())}
			}
			client := &smScriptClient{turns: turns}
			env := newSMScriptEnvMode(t, smScriptNativeModel, client, mode)
			run := func(payload storymakerAgentPayload) render.Job {
				payload.ProjectID = env.id
				job, _, err := env.rt.agent.Enqueue(render.EnqueueRequest{ProjectID: env.id, Kind: render.KindAgent, Payload: payload})
				if err != nil {
					t.Fatal(err)
				}
				return smScriptWait(t, env.rt.agent, job.ID)
			}
			initial := run(storymakerAgentPayload{Kind: sm.AgentKindCreate, Topic: "Explain how a firewall works. Use a recurring motif of a key travelling between two buildings. The key must always be made of BRIEF_MARK.", Audience: "AUDIENCE_MARK", Language: "de", LengthSeconds: 15})
			if initial.Agent == nil {
				t.Fatalf("no agent job, %s", initial.Status)
			}
			at := len(client.seen())
			revised := run(storymakerAgentPayload{Kind: sm.AgentKindRevise, Instruction: "REVISION_MARK Finish incomplete scenes."})
			if revised.Agent == nil || len(client.seen()) == at {
				t.Fatal("no revision")
			}
			if mode == sm.ModeCatalog {
				b, _ := json.Marshal(revised.Agent.OpenChecks)
				if revised.Agent.Outcome != sm.OutcomeIncomplete || !strings.Contains(string(b), "scene_fallback") {
					t.Errorf("revision forgot placeholder: %s %s", revised.Agent.Outcome, b)
				}
			}
			for i, req := range client.seen() {
				data, _ := json.Marshal(req.Messages)
				markers := []string{"BRIEF_MARK", "AUDIENCE_MARK"}
				if i >= at {
					markers = append(markers, "REVISION_MARK")
				}
				for _, marker := range markers {
					if !strings.Contains(string(data), marker) {
						t.Errorf("request #%d %s missing %s", i, smScriptPhase(req), marker)
					}
				}
			}
			deps := sm.StudioDeps{Projects: env.rt.projects, Catalog: env.rt.catalog, MaxDurationSeconds: 30}
			duration := int64(12000)
			deps.Compile = func(context.Context, string) (sm.CompileSummary, error) {
				return sm.CompileSummary{Available: true, DurationMS: duration}, nil
			}
			binding := sm.StudioJob{ProjectID: env.id, Mode: mode, Language: "de", Kind: sm.AgentKindRevise, TargetSeconds: 15}
			studio, err := sm.NewStudio(deps, binding)
			if err != nil {
				t.Fatal(err)
			}
			studio.SetPhase(sm.PhaseRevise, "")
			pkt, err := studio.Packet(ctx, false)
			if err != nil {
				t.Fatal(err)
			}
			if mode == sm.ModeCatalog && !strings.Contains(fmt.Sprint(pkt["unfilled"]), "s2") {
				t.Errorf("missing work in %v", pkt["unfilled"])
			}
			if mode == sm.ModeFree {
				args := map[string]any{"scene_id": "s3", "after": "s1", "data": map[string]any{"kind": "code", "narration": "New idea."}}
				call := func(op string) sm.StudioResult {
					return studio.Call(ctx, sm.StudioCall{Tool: sm.ToolStory, Operation: op, Args: args})
				}
				if result := call("dry_run"); result.Status == "ok" {
					t.Fatalf("missing source passed: %s", result.JSON)
				}
				args["op"] = "insert_code_scene"
				args["data"].(map[string]any)["source"] = "export default function scene(api) { api.headline('New idea'); }"
				for _, op := range []string{"dry_run", "insert_code_scene"} {
					if res := call(op); res.Status != "ok" {
						t.Fatalf("%s: %s", op, res.JSON)
					}
				}
				if got := smScriptStory(t, env); len(got.Scenes) != 3 || got.Scenes[1].ID != "s3" {
					t.Fatal("insert order")
				}
				if res := call("undo_scene"); res.Status != "ok" || len(smScriptStory(t, env).Scenes) != 2 {
					t.Fatalf("undo: %s", res.JSON)
				}
			}
			studio.SetPhase(sm.PhaseCheck, "")
			if _, err := studio.Check(ctx); err != nil {
				t.Fatal(err)
			}
			duration = 48000
			job := storymakerAgentJob{rt: env.rt, studio: studio, studioJob: binding, deps: deps}
			if _, err := job.finalCheck(ctx); err != nil {
				t.Fatal(err)
			}
			repair, err := studio.Packet(ctx, false)
			if err != nil {
				t.Fatal(err)
			}
			if repair["total_seconds"] != float64(48) || !sm.HasBlockingIssue(repair["issues"].([]sm.Issue)) {
				t.Fatalf("stale repair %v %v", repair["total_seconds"], repair["issues"])
			}
		})
	}
	t.Run("render", func(t *testing.T) {
		manager, err := render.NewManager(render.ManagerOptions{Dir: t.TempDir(), Run: func(context.Context, render.Job, any, *render.Handle) (render.Output, error) {
			return render.Output{}, render.Fail("test_encoder_failed", "Synthetic failure")
		}})
		if err != nil {
			t.Fatal(err)
		}
		defer manager.Close()
		job, _, err := manager.Enqueue(render.EnqueueRequest{ProjectID: "76b1bf55-c94c-478a-b58d-07b80ceab89a", Kind: render.KindRender})
		if err != nil {
			t.Fatal(err)
		}
		done := smScriptWait(t, manager, job.ID)
		status := sm.AgentStatus{State: sm.OutcomeReady}
		storymakerAttachRender(context.Background(), &status, &storymakerRuntime{jobs: manager}, job.ProjectID, time.Time{})
		if status.RenderState != render.StatusFailed || status.RenderErrorCode != "test_encoder_failed" || status.RenderJobID != done.ID {
			t.Fatalf("status: %+v", status)
		}
	})
}

func TestStorymakerGuidedExamples(t *testing.T) {
	for _, mode := range []string{sm.ModeCatalog, sm.ModeFree} {
		t.Run(mode, func(t *testing.T) {
			env := newSMScriptEnvMode(t, smScriptNativeModel, &smScriptClient{}, mode)
			studio, err := sm.NewStudio(sm.StudioDeps{Projects: env.rt.projects, Catalog: env.rt.catalog}, sm.StudioJob{ProjectID: env.id, Kind: sm.AgentKindCreate, Mode: mode, Language: "de", TargetSeconds: 60})
			if err != nil {
				t.Fatal(err)
			}
			examples := storymakerToolExamples
			if mode == sm.ModeFree {
				examples = storymakerFreeToolExamples
			}
			for _, phase := range []string{sm.PhaseOutline, sm.PhaseCast, sm.PhaseFill, sm.PhaseCheck, sm.PhaseRevise} {
				for _, example := range examples[phase] {
					var args map[string]any
					if err := json.Unmarshal([]byte(strings.ReplaceAll(example, "<code_rev of the context>", sm.MustNotExist)), &args); err != nil {
						t.Fatal(err)
					}
					id, _ := args["scene_id"].(string)
					if phase == sm.PhaseFill && id == "" {
						id = "s1"
					}
					studio.SetPhase(phase, id)
					action, op := args["action"].(string), args["operation"].(string)
					delete(args, "action")
					delete(args, "operation")
					result := studio.Call(t.Context(), sm.StudioCall{Tool: action, Operation: op, Args: args})
					if result.Status != "ok" {
						t.Fatalf("%s %s: %s", phase, op, result.JSON)
					}
				}
			}
			if mode == sm.ModeCatalog {
				entry, ok := env.rt.catalog.Lookup("prop.key")
				if !ok {
					t.Fatal("missing key")
				}
				if image, ok := env.s.storymakerThumbnail(env.rt.catalog, entry); !ok || len(image.Data) == 0 || image.Label != "Catalog prop.key" {
					t.Fatal("missing verified thumbnail")
				}
				entry.Thumb = "../anything"
				if _, ok := env.s.storymakerThumbnail(env.rt.catalog, entry); ok {
					t.Fatal("accepted a non-catalog path")
				}
			}
		})
	}
}
