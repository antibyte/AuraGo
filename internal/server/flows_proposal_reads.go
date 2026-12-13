package server

import (
	"slices"
	"strings"

	"aurago/internal/flows"
)

// This small public vocabulary is invariant across installations. Never pass
// the live registry, available tools, configured selectors or resource IDs
// to the proposal model. Verify the operation again on the returned document.
var flowProposalReads = map[string][]string{
	"node_red":   {"list_flows"},
	"olivetin":   {"list_actions"},
	"beszel":     {"list_systems"},
	"tubewatch":  {"list_new", "list_channels"},
	"storymaker": {"list"},
}

func registerFlowProposalReads(reg *flows.Registry) {
	var reads []flows.GenericTool
	for name, ops := range flowProposalReads {
		reads = append(reads, flows.GenericTool{Name: name, Schema: map[string]any{"properties": map[string]any{
			"operation": map[string]any{"type": "string", "enum": ops},
		}, "required": []string{"operation"}}})
	}
	flows.RefreshGenericTools(reg, reads, nil)
}

func flowProposalReadAllowed(n flows.Node) bool {
	name, generic := strings.CutPrefix(n.Type, flows.GenericTypePrefix)
	if !generic {
		return true
	}
	op, ok := n.Params["operation"].(string)
	return ok && len(n.Params) == 1 && slices.Contains(flowProposalReads[name], op)
}
