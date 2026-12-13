package server

import (
	"maps"
	"slices"
)

func (s *Server) refreshFlowCapabilities() {
	if s.flowsCatalog != nil && s.Flows != nil {
		s.flowsCatalog.refreshRegistry(s.Flows.Registry(), s.ConfigSnapshot())
	}
}

// Never modify a shared native schema. Restrict both the picker and the
// operation list checked after template resolution.
func (c flowCapabilities) restrict(tool string, schema map[string]any) map[string]any {
	var ops []string
	switch tool {
	case "findit":
		ops = []string{"location_contents"}
	case "node_red":
		if !c.grants[0] {
			ops = []string{"list_flows"}
		}
	case "olivetin":
		if !c.grants[1] {
			ops = []string{"list_actions", "get_execution"}
		}
	case "stirling_pdf":
		if c.grants[2] {
			ops = append(ops, "ocr", "split", "merge")
		}
		if c.grants[3] {
			ops = append(ops, "cert_sign")
		}
	}
	if len(ops) == 0 && tool == "stirling_pdf" {
		return nil
	}
	if len(ops) == 0 {
		return schema
	}
	props, _ := schema["properties"].(map[string]any)
	selector, _ := props["operation"].(map[string]any)
	var native []string
	switch values := selector["enum"].(type) {
	case []string:
		native = slices.Clone(values)
	case []any:
		for _, raw := range values {
			if v, ok := raw.(string); ok {
				native = append(native, v)
			}
		}
	}
	if len(native) == 0 {
		return nil
	}
	if tool == "findit" {
		if !slices.Contains(native, "location_contents") {
			native = append(native, "location_contents")
		}
	} else {
		native = slices.DeleteFunc(native, func(v string) bool { return !slices.Contains(ops, v) })
	}
	if len(native) == 0 {
		return nil
	}
	schema, props, selector = maps.Clone(schema), maps.Clone(props), maps.Clone(selector)
	if tool == "findit" {
		props["favorites_only"] = map[string]any{"type": "boolean"}
		props["location_scope"] = map[string]any{"type": "string", "enum": []string{"direct", "subtree"}}
	}
	selector["enum"] = native
	props["operation"] = selector
	schema["properties"] = props
	return schema
}
