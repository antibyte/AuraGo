package agent

import (
	"context"
	"encoding/json"
	"strings"
	"time"

	"aurago/internal/gamemaker"
)

func gameMakerResultOperation(ctx context.Context, call ToolCall) string {
	operation := firstNonEmptyToolString(call.Operation, toolArgString(call.Params, "operation"))
	if call.Action == "find_assets" {
		return "search"
	}
	if call.Action == "game_maker_validate" && (operation == "" || operation == "validate") {
		return "validate"
	}
	if call.Action == "game_maker_file" {
		operation = gameMakerFileOperation(call, gamemaker.JobIDFromContext(ctx) != "")
	}
	if owner, ok := gameMakerOperationOwners()[operation]; ok && owner == call.Action {
		return operation
	}
	return "unknown"
}

func recordGameMakerToolResult(ctx context.Context, service *gamemaker.Service, jobID string, call ToolCall, output string, elapsed time.Duration) {
	operation := gameMakerResultOperation(ctx, call)
	var envelope struct {
		Status string `json:"status"`
	}
	_ = json.Unmarshal([]byte(strings.TrimPrefix(output, "Tool Output: ")), &envelope)
	status := "error"
	if envelope.Status == "ok" || envelope.Status == "fallback" {
		status = envelope.Status
	}
	// Emit metadata only. Tool arguments, results, source and errors stay out of
	// progress events; status describes the tool result, never publication.
	emitCtx, cancel := context.WithTimeout(context.WithoutCancel(ctx), time.Second)
	defer cancel()
	job, err := service.GetJob(emitCtx, jobID)
	if err != nil {
		return
	}
	_ = service.EmitAgentEvent(emitCtx, job.ProjectID, jobID, "tool_result", map[string]any{"tool": call.Action, "operation": operation, "status": status, "phase": job.Phase, "duration_ms": elapsed.Milliseconds()})
}
