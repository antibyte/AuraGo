package flows

import (
	"context"
	"strings"
)

func haListDomain(v any) (string, error) {
	if isEmptyValue(v) {
		return "", nil
	}
	domain, ok := v.(string)
	if !ok || len(domain) > 64 || !isHAIdent(domain) {
		return "", NewNodeError("FLOW_PARAM_INVALID", "Invalid Home Assistant domain")
	}
	return domain, nil
}

func homeList(ctx context.Context, in ExecInput, op string) (ExecResult, error) {
	domain, err := haListDomain(in.Params["domain"])
	if err != nil {
		return ExecResult{}, err
	}
	args := map[string]any{"operation": op}
	setArg(args, "domain", domain)
	out, err := callTool(ctx, in, "home_assistant", args)
	if err != nil {
		return ExecResult{}, err
	}
	if err = requireSuccess(out, "Home Assistant tool"); err != nil {
		return ExecResult{}, err
	}
	key := "states"
	if op == "list_services" {
		key = "services"
	}
	items, ok := out[key].([]any)
	if !ok {
		if v, present := out[key]; !present || v != nil || out["count"] != float64(0) {
			return ExecResult{}, NewNodeError("FLOW_TOOL_ERROR", "Invalid Home Assistant list")
		}
		items = []any{}
	}
	truncated := len(items) > 2000
	items = items[:min(2000, len(items))]
	return ExecResult{Output: map[string]any{"items": items, "count": len(items), "truncated": truncated}, ItemCount: len(items)}, nil
}

func emailFiles(first string, v any) ([]any, error) {
	var files []any
	if first != "" {
		files = append(files, first)
	}
	if isEmptyValue(v) {
		return files, nil
	}
	var list []any
	switch x := v.(type) {
	case []any:
		list = x
	case []string:
		for _, s := range x {
			list = append(list, s)
		}
	case string:
		for _, s := range strings.Split(x, ",") {
			list = append(list, strings.TrimSpace(s))
		}
	default:
		return nil, NewNodeError("FLOW_PARAM_INVALID", "Invalid attachments")
	}
	if len(files)+len(list) > 10 {
		return nil, NewNodeError("FLOW_PARAM_INVALID", "At most ten attachments are allowed")
	}
	for _, raw := range list {
		path, err := attachmentParam(raw)
		if err != nil {
			return nil, err
		}
		if path == "" {
			return nil, NewNodeError("FLOW_PARAM_INVALID", "Empty attachment")
		}
		files = append(files, path)
	}
	return files, nil
}
