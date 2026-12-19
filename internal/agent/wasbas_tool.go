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
	// A remote A2A peer's run gets no on-device models: its AI jobs answer as when none is installed.
	req.NoAI = isA2ARun(dc)
	exec := tools.ExecuteWasBas(ctx, dc.Cfg, req)
	// A run in which a model answered carries text that a model read from a picture or a sound of the project: the
	// tool already wrapped it as external data, and the session counts as having read untrusted content.
	if exec.ModelText {
		modelIsolatedBodies.noteExternalContact(dc.SessionID)
	}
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
