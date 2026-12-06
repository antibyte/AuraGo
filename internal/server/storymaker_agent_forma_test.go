package server

import (
	"encoding/json"
	"slices"
	"strings"
	"testing"

	"aurago/internal/agent"
	"aurago/internal/config"
	"aurago/internal/storymaker"
	"aurago/internal/storymaker/render"

	"github.com/sashabaranov/go-openai"
)

func TestStorymakerFormaAgentProfilesTeachProjectPropPlacement(t *testing.T) {
	for _, text := range []bool{false, true} {
		profile, err := storymakerAgentProfileFor(storymaker.ModeCatalog, storymaker.PhaseFill, true, text, false, agent.StorymakerNames{FormaProps: true})
		if err != nil {
			t.Fatal(err)
		}
		if !slices.ContainsFunc(profile.Tools(), func(tool openai.Tool) bool { return tool.Function.Name == agent.StorymakerFormaTool }) ||
			!strings.Contains(profile.Name(), "/forma") || !strings.Contains(profile.SystemPrompt(), "props[].item or a show beat's item") {
			t.Fatalf("missing Forma tool or prop placement guidance: %s", profile.Name())
		}
		guide := `{"action":"storymaker_forma","operation":"generate","name":"Small box","source":"part = box(1, 1, 1)"}`
		if strings.Contains(profile.SystemPrompt(), guide) != text {
			t.Fatalf("text tool example missing or sent in native mode: %s", profile.Name())
		}
	}
	profile, err := storymakerAgentProfileFor(storymaker.ModeFree, storymaker.PhaseFill, true, true, false, agent.StorymakerNames{FormaProps: true})
	if err != nil {
		t.Fatal(err)
	}
	if strings.Contains(profile.SystemPrompt(), agent.StorymakerFormaTool) {
		t.Fatal("free scene profile mentioned a Forma prop tool")
	}
}

func TestStorymakerFormaAgentDispatchRechecksScope(t *testing.T) {
	s := formaTestServer(t, true)
	s.Cfg.Forma.StorymakerEnabled = true
	s.Cfg.Storymaker.Enabled, s.Cfg.Storymaker.Agent.Enabled = true, true
	j := &storymakerAgentJob{
		s: s, rt: &storymakerRuntime{}, job: render.Job{ID: "test-job", ProjectID: "35cfaa97-a06e-4e15-9864-bd69362578ef"},
		studioJob: storymaker.StudioJob{Mode: storymaker.ModeCatalog},
	}
	loop := storymakerAgentLoop{phase: storymaker.PhaseFill}
	dc := &agent.DispatchContext{
		Cfg: s.ConfigSnapshot(), Logger: s.Logger, MessageSource: "storymaker", SessionID: "storymaker-test-job",
		ToolScopeRestricted: true, AllowedTools: map[string]struct{}{agent.StorymakerFormaTool: {}},
		ExecutionHooks: j.hooks(loop, true),
	}
	native := agent.NativeToolCallToToolCall(openai.ToolCall{
		ID: "forma-reference", Type: openai.ToolTypeFunction,
		Function: openai.FunctionCall{Name: agent.StorymakerFormaTool, Arguments: `{"operation":"reference"}`},
	}, s.Logger)
	var text agent.ToolCall
	if err := json.Unmarshal([]byte(`{"action":"storymaker_forma","operation":"reference"}`), &text); err != nil {
		t.Fatal(err)
	}
	for _, call := range []agent.ToolCall{native, text} {
		result := agent.DispatchToolCallResult(t.Context(), &call, dc, "Read the local reference for a custom prop.")
		if result.Status != agent.ToolResultSuccess || !strings.Contains(result.Output, "<external_data>") ||
			!strings.Contains(result.Output, "reference") || strings.Contains(result.Output, "[QUARANTINE NOTICE]") {
			t.Fatalf("Forma reference did not reach the catalog job: %+v", result)
		}
	}
	for _, phase := range []storymakerAgentLoop{
		{phase: storymaker.PhaseOutline},
		{phase: storymaker.PhaseCheck, advice: true},
	} {
		got := j.callFormaProp(t.Context(), native, phase, true)
		if got.Status != "error" {
			t.Fatalf("Forma accepted outside the supported authoring phase %+v: %s", phase, got.JSON)
		}
	}
	formaTestUpdate(s, func(cfg *config.Config) { cfg.Forma.StorymakerEnabled = false })
	// The phase tool set remains pinned, but the live grant no longer permits it.
	got := j.callFormaProp(t.Context(), native, loop, true)
	if got.Status != "error" || !strings.Contains(string(got.JSON), "forma_unavailable") {
		t.Fatalf("Forma ignored grant revocation: %s", got.JSON)
	}
}
