package agent

import (
	"context"
	"encoding/json"

	"aurago/internal/tools"
)

func dispatchNetworkRadar(ctx context.Context, tc ToolCall, dc *DispatchContext) string {
	args, err := json.Marshal(builtinArgsFromToolCall(tc))
	if err != nil {
		return `Tool Output: {"status":"error","code":"invalid","message":"network_radar arguments could not be read."}`
	}
	var req tools.RadarToolRequest
	if err := json.Unmarshal(args, &req); err != nil {
		return `Tool Output: {"status":"error","code":"invalid","message":"network_radar arguments are invalid."}`
	}
	return tools.ExecuteNetworkRadar(ctx, dc.Cfg, req)
}
