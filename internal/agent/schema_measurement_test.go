package agent

import (
	"encoding/json"
	"strings"
	"testing"

	openai "github.com/sashabaranov/go-openai"
)

func TestSchemaMeasurementBoundToPreparation(t *testing.T) {
	makeTool := func(name string) openai.Tool {
		return openai.Tool{Type: openai.ToolTypeFunction, Function: &openai.FunctionDefinition{Name: name, Parameters: map[string]any{"type": "object"}}}
	}
	selected := []openai.Tool{makeTool("first"), makeTool("second")}
	b := &RequestBudget{preparing: measureSelectedSchemas(selected)}
	if b.preparing == nil {
		t.Fatal("missing exact measurement")
	}
	check := func(view []openai.Tool) {
		t.Helper()
		if got, want := b.baseTokensForTools(view), schemaBaseTokens(view); got != want {
			t.Fatalf("base %d != %d", got, want)
		}
		if got, want := b.estimatedTokensForTools(view), estimateToolSchemaListTokens(view); got != want {
			t.Fatalf("estimate %d != %d", got, want)
		}
	}
	check(selected)
	check(selected[:1])
	check(nil)
	check([]openai.Tool{selected[1], makeTool("different_longer_tool")})
	b.MaxSchemaTokens = b.preparing.rough
	if err := b.validateProjectedSchemaBudget(selected); err != nil {
		t.Fatal(err)
	}
	b.preparing = nil
	selected[0].Function.Parameters.(map[string]any)["description"] = strings.Repeat("changed", 100)
	check(selected)
	if err := b.validateProjectedSchemaBudget(selected); err == nil {
		t.Fatal("final validation reused stale schema size")
	}
	selected[0].Function.Parameters = make(chan int)
	if measureSelectedSchemas(selected) != nil {
		t.Fatal("malformed tools received a cached size")
	}
	if err := b.validateProjectedSchemaBudget(selected); err == nil {
		t.Fatal("malformed schema passed")
	}
}

type countedParameters struct{ calls int }

func (p *countedParameters) MarshalJSON() ([]byte, error) {
	p.calls++
	return json.Marshal(map[string]string{"type": "object"})
}

func TestAdaptiveSchemaMeasurementsReusedOnlyWithinSelection(t *testing.T) {
	params := &countedParameters{}
	tools := []openai.Tool{{Type: openai.ToolTypeFunction, Function: &openai.FunctionDefinition{Name: "sample", Parameters: params}}}
	filter := func() toolSchemaFilterReport {
		got := filterToolSchemasWithReport(tools, toolSchemaFilterOptions{HardAlwaysTools: []string{"sample"}}, nil)
		if len(got.Tools) != 1 || got.Report.OriginalSchemaBytes != got.Report.FinalSchemaBytes {
			t.Fatal("selection changed")
		}
		return got.Report
	}
	before := filter()
	if params.calls != 1 {
		t.Fatalf("encoded %d times in one pass", params.calls)
	}
	tools[0].Function.Description = "a longer description"
	after := filter()
	if params.calls != 2 || after.FinalSchemaBytes <= before.FinalSchemaBytes {
		t.Fatal("a second selection must see the mutation")
	}
}
