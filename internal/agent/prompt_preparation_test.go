package agent

import (
	"encoding/json"
	"strings"
	"testing"

	"aurago/internal/config"
	"aurago/internal/prompts"

	openai "github.com/sashabaranov/go-openai"
)

func TestCatalogReadOnlyUsesLiveValues(t *testing.T) {
	cfg := &config.Config{}
	for _, tc := range []struct {
		name string
		flag *bool
	}{
		{"docker", &cfg.Docker.ReadOnly},
		{"docker_compose_list", &cfg.Docker.ReadOnly},
		{"memory", &cfg.Tools.Memory.ReadOnly},
		{"sql_query", &cfg.SQLConnections.ReadOnly},
		{"manage_sql_connections", &cfg.SQLConnections.ReadOnly},
	} {
		for _, want := range []bool{false, true, false} {
			*tc.flag = want
			if got := catalogReadOnly(cfg, &ToolCatalogEntry{Name: tc.name}); got != want {
				t.Fatalf("%s read-only = %v, want %v", tc.name, got, want)
			}
		}
	}
}

func TestSchemaBaseTokensFollowWireChanges(t *testing.T) {
	tools := []openai.Tool{{Type: openai.ToolTypeFunction, Function: &openai.FunctionDefinition{Name: "test"}}}
	cache := newTokenCountCache(16)
	for _, desc := range []string{"Short.", strings.Repeat("Longer Erklärung. ", 60), "Short."} {
		tools[0].Function.Description = desc
		data, err := json.Marshal(tools)
		if err != nil {
			t.Fatal(err)
		}
		for _, model := range []string{"claude", "gpt-4o", "gemini", "deepseek"} {
			want := prompts.CountTokensForModel(string(data), model)
			if prompts.ModelTokenCount(schemaBaseTokens(tools), model) != want || cache.Count(string(data), model) != want {
				t.Fatalf("wrong schema count for %s", model)
			}
		}
	}
	if len(cache.counts) != 2 {
		t.Fatalf("expected two base counts, got %d", len(cache.counts))
	}
}
