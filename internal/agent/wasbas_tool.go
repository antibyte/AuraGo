package agent

import (
	"context"
	"encoding/json"

	"aurago/internal/desktop"
	"aurago/internal/tools"
)

// dispatchWasBas runs the wasbas tool and forwards the open_app event of an open to the desktop exactly like ecalc
// does. The answer is sized to the inline budget so the output vault never archives it. The gates of path reads, save
// and open live in tools.ExecuteWasBas; the A2A restriction of save and open is the role policy's (a2aDesktopWrite).
// The context bounds a run together with the run's own time limit.
func dispatchWasBas(ctx context.Context, tc ToolCall, dc *DispatchContext) string {
	req := decodeWasBasArgs(tc)
	req.OutputBudget = toolResultInlineBudget(dc)
	if dc.Logger != nil {
		dc.Logger.Info("LLM requested WasBas", "operation", req.Operation, "path", req.Path)
	}
	exec := tools.ExecuteWasBas(ctx, dc.Cfg, req)
	if exec.Event != nil && dc.Broker != nil {
		payload, err := json.Marshal(struct {
			Type    string         `json:"type"`
			Payload *desktop.Event `json:"payload"`
		}{"virtual_desktop_event", exec.Event})
		if err == nil {
			dc.Broker.SendJSON(string(payload))
		}
	}
	return "Tool Output: " + exec.Output
}
