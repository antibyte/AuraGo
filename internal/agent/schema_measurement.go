package agent

import (
	"encoding/json"

	openai "github.com/sashabaranov/go-openai"
)

// The agent owns a read-only view between tool selection and final validation.
// Repeated history/layout checks all use this exact projection. Drop the
// view before the final wire check, hooks, dispatch or any new selection.
type schemaMeasurement struct {
	first *openai.Tool
	n     int
	base  int
	rough int
}

func measureSelectedSchemas(tools []openai.Tool) *schemaMeasurement {
	if len(tools) == 0 {
		return nil
	}
	data, err := json.Marshal(tools)
	if err != nil {
		return nil
	}
	base, exact := serializedSchemaTokens(data)
	if !exact {
		// Retry an unavailable encoder on the next budget check.
		return nil
	}
	return &schemaMeasurement{first: &tools[0], n: len(tools), base: base, rough: roughTokenEstimate(len(data))}
}

func (m *schemaMeasurement) matches(tools []openai.Tool) bool {
	return m != nil && len(tools) == m.n && len(tools) != 0 && m.first == &tools[0]
}

func (b *RequestBudget) baseTokensForTools(tools []openai.Tool) int {
	if b.preparing.matches(tools) {
		return b.preparing.base
	}
	return schemaBaseTokens(tools)
}

func (b *RequestBudget) estimatedTokensForTools(tools []openai.Tool) int {
	if b.preparing.matches(tools) {
		return b.preparing.rough
	}
	return estimateToolSchemaListTokens(tools)
}

// The initial pass measures every definition. For duplicate names retain the
// last measurement, matching schemaByName in filterToolSchemasWithReport.
type toolSchemaSizes map[string]int

func (sizes toolSchemaSizes) bytes(schema openai.Tool, initial bool) int {
	if !initial && schema.Function != nil {
		if n, ok := sizes[schema.Function.Name]; ok {
			return n
		}
	}
	b, err := json.Marshal(schema)
	n := len(b)
	if err != nil {
		n = -1
	}
	if sizes != nil && schema.Function != nil {
		sizes[schema.Function.Name] = n
	}
	return n
}
