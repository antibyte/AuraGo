package server

import (
	"context"
	"encoding/json"
	"strings"

	"aurago/internal/agent"
	"aurago/internal/storymaker"
)

func (j *storymakerAgentJob) addFormaPropsToPacket(ctx context.Context, packet map[string]any, phase string) {
	if !agent.StorymakerFormaPhase(j.studioJob.Mode, phase) {
		return
	}
	models, err := j.rt.projects.FormaModels(ctx, j.job.ProjectID)
	if err != nil || len(models) == 0 {
		return
	}
	props := make([]map[string]string, 0, len(models))
	for _, model := range models {
		props = append(props, map[string]string{"item": model.Item, "name": model.Name})
	}
	packet["project_props"] = props
}

func (j *storymakerAgentJob) callFormaProp(ctx context.Context, tc agent.ToolCall, loop storymakerAgentLoop, allowed bool) storymaker.StudioResult {
	if !allowed || loop.advice || !agent.StorymakerFormaPhase(j.studioJob.Mode, loop.phase) ||
		formaPolicy(j.s.ConfigSnapshot(), formaStorymaker, true) != nil {
		return storymaker.StudioResult{Status: "error", JSON: []byte(`{"status":"error","code":"forma_unavailable","message":"Forma props are unavailable in this run."}`)}
	}
	tc.Operation = strings.ToLower(storymakerStudioCall(tc).Operation)
	if tc.Operation != "reference" && tc.Operation != "generate" {
		return storymaker.StudioResult{Status: "error", JSON: []byte(`{"status":"error","code":"invalid_operation","message":"Use reference or generate."}`)}
	}
	// Scope comes from the running job. Only the prop arguments reach the
	// server tool even when a model adds fields outside the schema.
	tc.Params = map[string]any{"source": tc.Params["source"], "name": tc.Params["name"]}
	result := j.s.storymakerFormaTool(ctx, j.rt.projects, j.job.ProjectID, tc)
	status := "error"
	if result["status"] == "ok" {
		status = "ok"
	}
	body, err := json.Marshal(result)
	if err != nil {
		status = "error"
		body = []byte(`{"status":"error","code":"forma_failed","message":"The Forma result could not be encoded."}`)
	}
	return storymaker.StudioResult{Status: status, Operation: tc.Operation, JSON: body}
}
