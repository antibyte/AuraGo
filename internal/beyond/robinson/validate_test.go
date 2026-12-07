package robinson

import (
	"encoding/json"
	"errors"
	"testing"
)

func TestParseCall(t *testing.T) {
	c, err := ParseCall("walk_to", []byte(`{"x":3,"y":4}`))
	if err != nil {
		t.Fatal(err)
	}
	if c.Tool != "walk_to" || c.Args.X == nil || *c.Args.X != 3 || c.Args.Y == nil || *c.Args.Y != 4 {
		t.Fatalf("call = %+v", c)
	}
	for _, raw := range []string{"", "  ", "null"} {
		c, err := ParseCall("look", []byte(raw))
		if err != nil || c.Args.Radius != nil {
			t.Fatalf("ParseCall(%q) = %+v, %v", raw, c, err)
		}
	}
	if c, err := ParseCall("look", []byte(`{"radius":3,"unknown":true}`)); err != nil || c.Args.Radius == nil || *c.Args.Radius != 3 {
		t.Fatalf("unknown fields must be ignored: %+v, %v", c, err)
	}
	for _, raw := range []string{`{"radius":"far"}`, `[1,2]`, `"look"`, `{`} {
		if _, err := ParseCall("look", []byte(raw)); !errors.Is(err, ErrInvalidCall) {
			t.Fatalf("ParseCall(%q) error = %v", raw, err)
		}
	}
	if _, err := ParseCall("look", []byte(`{"object_id":1.5}`)); !errors.Is(err, ErrInvalidCall) {
		t.Fatalf("a fractional id must be rejected: %v", err)
	}
}

func TestToolSchemasCoverEveryTool(t *testing.T) {
	schemas := ToolSchemas()
	if len(schemas) != len(ToolNames) {
		t.Fatalf("%d schemas for %d tools", len(schemas), len(ToolNames))
	}
	for i, s := range schemas {
		if s.Name != ToolNames[i] {
			t.Fatalf("schema %d is %q, want %q", i, s.Name, ToolNames[i])
		}
		if s.Description == "" {
			t.Fatalf("tool %q has no description", s.Name)
		}
		if !KnownTool(s.Name) {
			t.Fatalf("tool %q is unknown", s.Name)
		}
		if s.Parameters["type"] != "object" {
			t.Fatalf("tool %q has no object schema", s.Name)
		}
		if _, ok := s.Parameters["properties"].(map[string]any); !ok {
			t.Fatalf("tool %q has no properties", s.Name)
		}
		if _, err := json.Marshal(s.Parameters); err != nil {
			t.Fatalf("tool %q: %v", s.Name, err)
		}
	}
}

func TestToolListMatchesTheSchemas(t *testing.T) {
	list := ToolList()
	schemas := ToolSchemas()
	if len(list) != len(schemas) {
		t.Fatalf("%d entries for %d tools", len(list), len(schemas))
	}
	for i := range list {
		if list[i].Name != schemas[i].Name {
			t.Fatalf("entry %d is %q, want %q", i, list[i].Name, schemas[i].Name)
		}
		props, ok := schemas[i].Parameters["properties"].(map[string]any)
		if !ok {
			t.Fatalf("tool %q has no properties", list[i].Name)
		}
		if len(list[i].Params) != len(props) {
			t.Fatalf("tool %q lists %v for %v", list[i].Name, list[i].Params, props)
		}
		for _, p := range list[i].Params {
			if _, ok := props[p]; !ok {
				t.Fatalf("tool %q lists the unknown parameter %q", list[i].Name, p)
			}
		}
	}
}

func TestKnownTool(t *testing.T) {
	if !KnownTool(ToolDrink) || KnownTool("fly") || KnownTool("") {
		t.Fatal("KnownTool is wrong")
	}
}
