package agent

import (
	"slices"

	"aurago/internal/security"
)

func reportGuardianToolDecision(dc *DispatchContext, subject ToolCall, result security.GuardianResult) {
	if !security.GuardianEventsObserved() {
		return
	}
	toolName, operation := "", ""
	for _, tool := range dispatchCatalogSchemas(dc) {
		if tool.Function == nil || tool.Function.Name != subject.Action {
			continue
		}
		toolName = tool.Function.Name
		params, _ := tool.Function.Parameters.(map[string]interface{})
		properties, _ := params["properties"].(map[string]interface{})
		for _, field := range []struct{ name, value string }{{"operation", subject.Operation}, {"sub_operation", subject.SubOperation}} {
			property, _ := properties[field.name].(map[string]interface{})
			switch values := property["enum"].(type) {
			case []string:
				if slices.Contains(values, field.value) {
					operation = field.value
				}
			case []interface{}:
				if slices.Contains(values, interface{}(field.value)) {
					operation = field.value
				}
			}
			if operation != "" {
				break
			}
		}
		break
	}
	security.ReportGuardianDecision(dc.MessageSource, "tool_call", toolName, operation, result)
}
