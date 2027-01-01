package agent

import (
	"context"
	"testing"

	"aurago/internal/gamemaker"
)

func TestGameMakerResultOperation(t *testing.T) {
	ctx := gamemaker.WithJobContext(context.Background(), "telemetry")
	for tool, ops := range gameMakerToolOperations() {
		for _, op := range ops {
			call := ToolCall{Action: tool, Params: map[string]interface{}{"operation": op}}
			if got := gameMakerResultOperation(ctx, call); got != op {
				t.Errorf("%s %s recorded as %q", tool, op, got)
			}
		}
	}
	for _, tc := range []struct {
		call ToolCall
		want string
	}{
		{ToolCall{Action: "game_maker_preview", Operation: "private project data"}, "unknown"},
		{ToolCall{Action: "game_maker_file", Operation: "finish"}, "unknown"},
		{ToolCall{Action: "game_maker_file", Content: "body"}, "write"},
		{ToolCall{Action: "game_maker_file", Params: map[string]interface{}{"start_line": 1}}, "read"},
		{ToolCall{Action: "game_maker_validate"}, "validate"},
		{ToolCall{Action: "find_assets"}, "search"},
	} {
		if got := gameMakerResultOperation(ctx, tc.call); got != tc.want {
			t.Errorf("%s: got %q, want %q", tc.call.Action, got, tc.want)
		}
	}
}

func TestGameMakerResultStatus(t *testing.T) {
	for _, tc := range []struct{ action, op, output, want string }{
		{"game_maker_preview", "close", `Tool Output: {"status":"closed"}`, "ok"},
		{"game_maker_preview", "open", `{"status":"closed"}`, "error"},
		{"game_maker_project", "close", `{"status":"closed"}`, "error"},
		{"game_maker_preview", "close", `{"status":"error"}`, "error"},
		{"game_maker_project", "build", `{"status":"ok"}`, "ok"},
		{"game_maker_project", "build", `{"status":"ok"} extra`, "error"},
		{"game_maker_image", "generate", `{"status":"fallback"}`, "fallback"},
	} {
		if got := gameMakerResultStatus(tc.action, tc.op, tc.output); got != tc.want {
			t.Errorf("%s %s %s: got %q, want %q", tc.action, tc.op, tc.output, got, tc.want)
		}
	}
}
