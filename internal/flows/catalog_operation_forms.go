package flows

import (
	"slices"
	"strings"
)

// An exclamation mark makes a field required for every operation in its rule.
// Unlisted fields keep the native schema. The same rules drive the editor,
// publish validation and the adapter after resolving templates.
var operationForms = map[string]map[string]string{
	"node_red":     {"node_id": "!trigger", "limit": "list_flows", "offset": "list_flows"},
	"olivetin":     {"action_id": "!execute get_execution", "execution_id": "!get_execution", "arguments": "execute", "limit": "list_actions", "offset": "list_actions"},
	"beszel":       {"system_id": "!host_metrics container_metrics", "limit": "list_systems", "offset": "list_systems"},
	"filebrowser":  {"query": "!search", "path": "list read", "limit": "list search", "offset": "list"},
	"stirling_pdf": {"languages": "!ocr", "pages": "!split"},
	"findit":       {"id": "!get availability shortages location_contents", "query": "search location_contents", "filters": "search", "location_id": "search", "template_id": "search", "category": "search", "package": "search", "available_only": "search", "low_stock": "search", "limit": "search location_contents", "offset": "search location_contents", "location_scope": "location_contents", "favorites_only": "search"},
	"wasbas":       {"code": "check run save", "path": "check run save open", "query": "docs", "limit": "docs", "stdin": "run", "keys": "run", "max_steps": "run", "timeout_ms": "run", "seed": "run", "frames": "run", "key_events": "run"},
	"tubewatch":    {"channel": "list_new", "limit": "list_new", "query": "list_channels", "input": "!add_channel", "mode": "add_channel set_mode", "include_shorts": "add_channel set_mode", "id": "!remove_channel set_mode", "video": "!summarize_video"},
	"storymaker":   {"project_id": "!status revise render open", "topic": "!create", "instruction": "!revise", "request_id": "create revise render", "audience": "create", "length_seconds": "create", "format": "create", "mode": "create", "music_track": "create", "video_studio": "open", "quality": "render", "srt": "render", "vtt": "render", "stems": "render", "burn_in_captions": "render", "silent": "create render"},
}

var operationOutputFields = map[string]string{
	"node_red":     "data:object outcome:text completed:bool flows:list",
	"olivetin":     "data:object action_id:text execution_id:text outcome:text completed:bool",
	"beszel":       "data:object systems:list system_id:text timestamp:text stale:bool metrics:object containers:list",
	"filebrowser":  "data:object path:text content:text bytes:number file:file",
	"stirling_pdf": "data:object path:text bytes:number file:file",
	"ziro_export":  "data:object path:text bytes:number file:file",
	"findit":       "result:object app_links:list",
	"wasbas":       "diagnostics:list path:text",
	"storymaker":   "project_id:text job_id:text projects:list state:text render_job_id:text render_state:text render_revision:text render_stale:bool output_path:text",
	"tubewatch":    "videos:list channels:list summary:text returned:number",
}

func configureOperations(d *NodeDef, choices []string) {
	d.OutputFields = []FieldSpec{{Name: "status", Type: "text"}}
	for _, pair := range strings.Fields(operationOutputFields[d.Tool]) {
		name, kind, _ := strings.Cut(pair, ":")
		d.OutputFields = append(d.OutputFields, FieldSpec{Name: name, Type: kind})
	}
	for i := range d.Params {
		p := &d.Params[i]
		if p.Name == "operation" || p.Name == "action" {
			for j, o := range p.Options {
				switch o.Value {
				case "ocr", "list_flows", "summarize_video", "list_actions", "get_execution", "list_systems", "location_contents", "shortages", "search", "save", "render":
					p.Options[j].LabelKey = "easydrag.option.op_" + o.Value
				}
			}
		}
		if rule := operationForms[d.Tool][p.Name]; rule != "" {
			p.VisibleIf = &Visibility{Param: "operation", Equals: strings.Fields(strings.TrimPrefix(rule, "!"))}
			p.Required = p.Required || strings.HasPrefix(rule, "!")
		}
		switch d.Tool + "." + p.Name {
		case "node_red.node_id":
			p.Kind = ParamSelect
			p.OptionsSource = "node_red_nodes"
			p.SensitiveSink = true
		case "olivetin.action_id":
			p.Kind = ParamSelect
			p.OptionsSource = "olivetin_actions"
			p.SensitiveSink = true
		case "olivetin.arguments", "stirling_pdf.files", "wasbas.code", "virtual_computer_ui.text":
			p.SensitiveSink = true
		}
	}
	var costly []string
	for _, op := range choices {
		if externalWork(d.Tool, op) {
			costly = append(costly, op)
		}
	}
	if len(costly) > 0 {
		d.Params = append(d.Params, ParamSpec{Name: "allow_external_cost", Kind: ParamBool, LabelKey: "easydrag.param.external_cost", Default: false, VisibleIf: &Visibility{Param: "operation", Equals: costly}})
	}
}

func requiresGrant(tool, op string, params map[string]any) bool {
	if !externalWork(tool, op) {
		return false
	}
	if tool == "tubewatch" && op != "summarize_video" {
		mode := strings.ToLower(strings.TrimSpace(Stringify(params["mode"])))
		return mode != "" && mode != "list" && mode != "notify"
	}
	return true
}

func operationIssues(tool, op string, n *Node) []Issue {
	if requiresGrant(tool, op, n.Params) && n.Params["allow_external_cost"] != true {
		return []Issue{paramIssue(n, IssueParamInvalid, SeverityError, "allow_external_cost", "This operation requires explicit consent for costs outside the flow budget")}
	}
	return nil
}

func prepareOperation(tool, op string, args map[string]any, in ExecInput) error {
	if requiresGrant(tool, op, args) && (in.Node == nil || in.Node.Params["allow_external_cost"] != true) {
		return NewNodeError("FLOW_PARAM_INVALID", "This operation requires explicit consent for costs outside the flow budget")
	}
	for field, rule := range operationForms[tool] {
		if !slices.Contains(strings.Fields(strings.TrimPrefix(rule, "!")), op) {
			delete(args, field)
			continue
		}
		if strings.HasPrefix(rule, "!") && isEmptyValue(args[field]) {
			return NewNodeError("FLOW_PARAM_INVALID", "%s is required for %s", field, op)
		}
	}
	return nil
}

// Keep the original Store data intact. Aliases are bounded references to
// known result fields, never a merge of arbitrary remote keys into the envelope.
func projectOperationResult(tool string, args, out map[string]any) {
	if tool == "storymaker" && out["render_stale"] == true {
		delete(out, "output_path")
		delete(out, "export_files")
	}
	data, _ := out["data"].(map[string]any)
	if data == nil {
		return
	}
	switch tool {
	case "beszel", "node_red", "olivetin", "stirling_pdf", "ziro_export", "filebrowser":
	default:
		return
	}
	for _, key := range []string{"flows", "systems", "system_id", "stale", "timestamp", "metrics", "containers", "path", "bytes", "content"} {
		if value, ok := data[key]; ok {
			out[key] = value
		}
	}
	if path, ok := data["path"].(string); ok && path != "" && data["content"] == nil &&
		(tool == "filebrowser" && args["operation"] == "read" || tool == "stirling_pdf" || tool == "ziro_export") {
		out["file"] = map[string]any{"$type": "file", "path": path}
	}
}
