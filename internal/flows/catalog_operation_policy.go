package flows

import (
	"context"
	"errors"
	"slices"
	"strings"
)

// These operations have consequences that cannot be inferred from the verb.
// A nil list is an explicit read. A missing entry still uses the general rules.
var operationEffects = map[string]map[string][]Effect{
	"node_red":            {"trigger": {EffectSystemChange}},
	"olivetin":            {"execute": {EffectRunsCode}, "get_execution": nil},
	"beszel":              {"host_metrics": nil, "container_metrics": nil},
	"filebrowser":         {"read": {EffectWritesFiles}},
	"stirling_pdf":        {"ocr": {EffectWritesFiles}, "split": {EffectWritesFiles}, "merge": {EffectWritesFiles}, "cert_sign": {EffectWritesFiles, EffectSystemChange}},
	"ziro_export":         {"netlist": {EffectWritesFiles}, "manufacturing": {EffectWritesFiles}},
	"wasbas":              {"save": {EffectWritesFiles}, "run": {EffectRunsCode}, "check": nil},
	"gog_gmail":           {"send": {EffectSendsMessage}, "send_draft": {EffectSendsMessage}},
	"gog_calendar":        {"events": nil, "freebusy": nil},
	"storymaker":          {"create": {EffectWritesFiles, EffectSystemChange}, "revise": {EffectWritesFiles, EffectSystemChange}, "render": {EffectWritesFiles, EffectSystemChange}, "open": {EffectControlsDevices}},
	"tubewatch":           {"summarize_video": {EffectSystemChange}, "add_channel": {EffectSystemChange}, "set_mode": {EffectSystemChange}, "remove_channel": {EffectDeletes, EffectSystemChange}},
	"findit":              {"availability": nil, "shortages": nil, "location_contents": nil},
	"virtual_computer_ui": {"status": nil, "list_apps": nil, "list_windows": nil, "list_surfaces": nil, "snapshot": nil, "find": nil, "wait": nil, "screenshot": nil},
}

func reviewedEffects(tool, op string) ([]Effect, bool) {
	effects, ok := operationEffects[tool][op]
	if !ok && tool == "virtual_computer_ui" {
		return []Effect{EffectControlsDevices, EffectSystemChange}, true
	}
	return slices.Clone(effects), ok
}

func storeSubmission(tool, op string) bool {
	return tool == "node_red" && op == "trigger" || tool == "olivetin" && op == "execute" ||
		tool == "stirling_pdf" || tool == "ziro_export"
}

func externalWork(tool, op string) bool {
	return tool == "storymaker" && (op == "create" || op == "revise" || op == "render") ||
		tool == "tubewatch" && (op == "summarize_video" || op == "add_channel" || op == "set_mode")
}

func singleAttempt(typ string, params map[string]any) bool {
	if !strings.HasPrefix(typ, GenericTypePrefix) {
		return false
	}
	tool := strings.TrimPrefix(typ, GenericTypePrefix)
	op, _ := params["operation"].(string)
	op = strings.ToLower(strings.TrimSpace(op))
	return storeSubmission(tool, op) || externalWork(tool, op)
}

// Only the Store adapters own these envelopes. An ordinary HTTP response or a
// user-supplied result with an "uncertain" key cannot set engine policy.
func storeOutcome(tool, op string, out map[string]any, err error) error {
	if err != nil && hopeless(err) {
		return err
	}
	data, _ := out["data"].(map[string]any)
	id, _ := data["execution_id"].(string)
	if id == "" {
		id, _ = data["executionTrackingId"].(string)
	}
	if out["uncertain"] == true || data["uncertain"] == true || data["status"] == "unknown" ||
		(storeSubmission(tool, op) && (errors.Is(err, context.DeadlineExceeded) || errors.Is(err, context.Canceled))) {
		msg := "Delivery is unconfirmed. Check the target before submitting again."
		if id != "" {
			msg += " execution_id=" + truncateRunes(id, 128)
		}
		return NewNodeError("FLOW_TOOL_UNCERTAIN", "%s", msg)
	}
	if err != nil {
		return err
	}
	if tool != "olivetin" && tool != "node_red" {
		return nil
	}
	if data == nil || out["status"] != "ok" {
		return NewNodeError("FLOW_TOOL_UNCERTAIN", "The Store did not confirm the action")
	}
	if id != "" {
		out["execution_id"] = id
	}
	if action, ok := data["action_id"].(string); ok {
		out["action_id"] = action
	}
	if action, ok := data["bindingId"].(string); ok {
		out["action_id"] = action
	}
	state, _ := data["status"].(string)
	if op == "get_execution" {
		state = "accepted"
		if data["executionStarted"] == true {
			state = "running"
		}
		if data["executionFinished"] == true {
			state = "completed"
			if code, ok := data["exitCode"].(float64); !ok || code != 0 {
				state = "failed"
			}
		}
		if data["blocked"] == true || data["timedOut"] == true {
			state = "failed"
		}
	}
	if state == "failed" && storeSubmission(tool, op) {
		return NewNodeError("FLOW_TOOL_ERROR", "Store action failed (execution_id=%s)", truncateRunes(id, 128))
	}
	switch state {
	case "accepted", "running", "completed", "failed":
		out["outcome"] = state
		out["completed"] = state == "completed" || state == "failed"
	default:
		return NewNodeError("FLOW_TOOL_UNCERTAIN", "The Store did not confirm the action")
	}
	return nil
}
