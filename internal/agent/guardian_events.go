package agent

import (
	"slices"

	"aurago/internal/security"

	"github.com/sashabaranov/go-openai"
)

func reportGuardianToolDecision(dc *DispatchContext, subject ToolCall, result security.GuardianResult) {
	if !security.GuardianEventsObserved() {
		return
	}
	toolName, operation := catalogToolIdentity(dispatchCatalogSchemas(dc), subject)
	security.ReportGuardianDecision(dc.MessageSource, "tool_call", toolName, operation, result)
}

// Trust only names and operation values from the local schema.
func catalogToolIdentity(schemas []openai.Tool, subject ToolCall) (string, string) {
	toolName, operation := "", ""
	for _, tool := range schemas {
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
	return toolName, operation
}
