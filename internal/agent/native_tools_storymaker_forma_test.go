package agent

import (
	"slices"
	"testing"

	"aurago/internal/storymaker"
)

func TestStorymakerFormaSchemaStaysInsideCatalogAuthoring(t *testing.T) {
	tests := []struct {
		mode, phase string
		grant, want bool
	}{
		{storymaker.ModeCatalog, storymaker.PhaseFill, true, true},
		{storymaker.ModeCatalog, storymaker.PhaseCheck, true, true},
		{storymaker.ModeCatalog, storymaker.PhaseRevise, true, true},
		{storymaker.ModeCatalog, storymaker.PhaseOutline, true, false},
		{storymaker.ModeCatalog, storymaker.PhaseCast, true, false},
		{storymaker.ModeFree, storymaker.PhaseFill, true, false},
		{storymaker.ModeCatalog, storymaker.PhaseFill, false, false},
	}
	for _, tt := range tests {
		for _, compact := range []bool{false, true} {
			tools := StorymakerPhaseToolSchemasFor(tt.mode, tt.phase, compact, StorymakerNames{FormaProps: tt.grant})
			params := storymakerToolParams(tools, StorymakerFormaTool)
			if (params != nil) != tt.want {
				t.Fatalf("%s/%s grant=%v compact=%v: Forma schema exists=%v", tt.mode, tt.phase, tt.grant, compact, params != nil)
			}
			if !tt.want {
				continue
			}
			storymakerRequireClosed(t, StorymakerFormaTool, params)
			properties := params["properties"].(map[string]interface{})
			if len(properties) != 3 || properties["name"] == nil || properties["source"] == nil {
				t.Fatalf("Forma schema should accept only operation, name and source: %v", properties)
			}
			operations := storymakerSchemaAt(params, "operation")["enum"].([]string)
			if !slices.Equal(operations, []string{"reference", "generate"}) {
				t.Fatalf("Forma operations = %v", operations)
			}
		}
	}
	if _, builtin := allBuiltinToolNameSet()[StorymakerFormaTool]; builtin {
		t.Fatal("Forma prop generation escaped into the ordinary tool catalog")
	}
}
